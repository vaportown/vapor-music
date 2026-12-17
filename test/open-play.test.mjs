// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayback} from '../audio/play.mjs';
import {createStream} from '../audio/stream.mjs';

// A stand-in for the browser's audio clock and worker, so the scheduling can be checked without either.
function stage() {
  const context = {
    currentTime: 0, state: 'running', destination: {}, started: [],
    createGain: () => ({gain: {value: 1}, connect() {}}),
    createBuffer: (channels, length) => ({length, getChannelData: () => new Float32Array(length)}),
    createBufferSource() { const source = {connect() {}, start: when => context.started.push({when, source}), stop() { source.stopped = true; }}; return source; },
    resume: async () => {}
  };
  const worker = {sent: [], postMessage(message) { worker.sent.push(message); }, terminate() {}};
  const chunk = (id, at, seconds = .25) => worker.onmessage({data: {type: 'chunk', id, at, left: new Float32Array(Math.round(seconds * 44100)), right: new Float32Array(Math.round(seconds * 44100)), levels: []}});
  return {context, worker, chunk};
}

test('a shared worker window setting does not change ordinary playback clocks', async t => {
  const {context, worker, chunk} = stage();
  const errors = [];
  const playback = createPlayback({worker, context, ahead:6, onError:error => errors.push(error.message)});
  t.after(() => playback.dispose());
  playback.load('a');
  chunk(worker.sent[0].id, 0);
  await playback.play();
  assert.deepEqual(errors, []);
  assert.equal(playback.playing, true);
  assert.deepEqual(worker.sent.at(-1), {type:'clock', time:0});
});

test('playback keeps one clock through pause, seek and a growing score', async () => {
  const {context, worker, chunk} = stage();
  let ends = 0;
  const playback = createPlayback({worker, context, onEnd: () => ends++});
  playback.load('a');
  const load = worker.sent.at(-1);
  assert.deepEqual([load.type, load.from], ['load', 0]);
  chunk(load.id, 0); chunk(load.id, .25);
  assert.equal(context.started.length, 0, 'nothing sounds before play');
  await playback.play();
  assert.equal(context.started.length, 2);
  assert.ok(Math.abs(context.started[1].when - context.started[0].when - .25) < 1e-9, 'slices follow each other exactly');
  context.currentTime = 1.06;
  assert.ok(Math.abs(playback.time - 1) < 1e-6);

  // The score grows: the same stream carries on, and an end reported for the shorter score is ignored.
  playback.extend('ab');
  const extend = worker.sent.at(-1);
  assert.equal(extend.type, 'extend');
  chunk(load.id, .5);
  assert.equal(context.started.length, 3, 'a slice already on its way when the score grew is still played');
  worker.onmessage({data: {type: 'end', id: load.id, at: 2, epoch: 0}});
  context.currentTime = 5; playback.play(); await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(ends, 0, 'the old ending no longer applies');
  worker.onmessage({data: {type: 'end', id: load.id, at: 6, epoch: extend.epoch}});
  context.currentTime = 7.2; await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(ends, 1);
  assert.equal(playback.playing, false);
  assert.ok(Math.abs(playback.time - 6) < 1e-6, 'the clock stops at the end');

  // Pause is exact: what was scheduled is dropped and rendered again from the paused moment.
  playback.load('ab', 3); await playback.play();
  context.currentTime += 1;
  assert.equal(playback.time, 3, 'the clock waits for the first slice of sound');
  const loads = () => worker.sent.filter(message => message.type === 'load');
  chunk(loads().at(-1).id, 3, 2);
  context.currentTime += 1; await playback.pause();
  const again = loads().at(-1);
  assert.equal(again.type, 'load');
  assert.ok(Math.abs(again.from - playback.time) < 1e-9 && Math.abs(playback.time - 3.94) < .05);
  chunk(again.id - 1, 4);                                  // a slice of the stream that was abandoned
  await playback.play();
  assert.ok(!context.started.some(s => s.when > context.currentTime + 1), 'slices of an abandoned stream are not played');
  playback.dispose();
});

test('playback methods stand on their own and remember the score they were given', async () => {
  const {context, worker, chunk} = stage();
  const {load, extend, play, pause, seek, dispose} = createPlayback({worker, context});
  load('a');
  chunk(worker.sent.at(-1).id, 0, 2);
  await play();
  context.currentTime = 1.06;
  extend('ab');
  await pause();
  assert.deepEqual([worker.sent.at(-1).type, worker.sent.at(-1).text], ['load', 'ab'], 'a pause reloads the score as it has grown');
  assert.ok(Math.abs(worker.sent.at(-1).from - 1) < 1e-6);
  seek(4);
  assert.deepEqual([worker.sent.at(-1).type, worker.sent.at(-1).text, worker.sent.at(-1).from], ['load', 'ab', 4]);
  dispose();
});

test('levels are those of the moment being heard, not of the slice last rendered', async () => {
  const {context, worker} = stage();
  const playback = createPlayback({worker, context});
  playback.load('a');
  const id = worker.sent.at(-1).id, slice = (at, level) => worker.onmessage({data: {type: 'chunk', id, at, left: new Float32Array(44100), right: new Float32Array(44100), levels: [level]}});
  slice(0, .1); slice(1, .2); slice(2, .3);
  await playback.play();
  context.currentTime = .56;
  assert.deepEqual(playback.levels, [.1]);
  context.currentTime = 1.56;
  assert.deepEqual(playback.levels, [.2]);
  playback.dispose();
});

function streamStage(t, followBuffer) {
  const {context, worker} = stage();
  const queue = [], edits = [], errors = [];
  context.createBuffer = (channels, length) => {
    const pcm = Array.from({length:channels}, () => new Float32Array(length));
    return {length, getChannelData:ch => pcm[ch]};
  };
  const stream = createStream((data, transfer) => {
    if (data.type === 'rewind') edits.push(data);
    queue.push(() => worker.onmessage({data: structuredClone(data, {transfer})}));
  }, {defer:fn => queue.push(fn)});
  worker.postMessage = m => queue.push(() => stream.handle(m));
  const drain = () => { while (queue.length) queue.shift()(); };
  const playback = createPlayback({worker, context, followBuffer, onError:error => errors.push(error.message)});
  t.after(() => playback.dispose());
  return {context, worker, playback, drain, edits, errors};
}

test('a deck following its buffer accepts replacement audio at the revised ending', async t => {
  const {context, playback, drain, edits, errors} = streamStage(t, true);
  const score = 'v19.Out/tempo=120/human=0/keys:piano/A=chords:C;keys:x;bars:1/B=A;bars:4;into:fade/form=A.B';
  const next = score.replace(';into:fade', '').replace('form=A.B', 'C=A/form=A.B.C');
  playback.load(score);
  drain();
  await playback.play();
  drain();
  assert.equal(playback.bufferedTo, 6.25);
  context.currentTime = .46;
  playback.extend(next);
  drain();
  assert.deepEqual(edits.map(edit => edit.at), [2]);
  assert.deepEqual(errors, []);
  assert.equal(playback.playing, true);
  assert.ok(Math.abs(playback.time - .4) < 1 / 44100);
  assert.ok(playback.bufferedTo >= 6.4);
});

test('a replacement cannot declare an unrendered gap to be buffered', async t => {
  for (const at of [NaN, -1, 2.25]) {
    const {context, worker, chunk} = stage();
    const errors = [];
    const playback = createPlayback({context, worker, followBuffer:true, onError:error => errors.push(error.message)});
    t.after(() => playback.dispose());
    playback.load('a');
    const {id} = worker.sent[0];
    chunk(id, 0, 2);
    await playback.play();
    playback.extend('ab');
    worker.onmessage({data:{type:'rewind', id, jump:false, epoch:1, at}});
    chunk(id, at);
    assert.equal(playback.playing, false);
    assert.equal(playback.bufferedTo, 2);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /rewind/);
  }
});

test('lifting a fade blends the scheduled bass into the revision before the next attack', async t => {
  const {context, worker, playback, drain, edits, errors} = streamStage(t, false);
  const rate = 44100;
  const score = 'v19.Out/tempo=120/human=0/bass:sub.rev0/A=chords:C;bass:1---;bars:1/B=A;into:fade/form=A.B';
  const next = score.replace('B=A;into:fade', 'B=A').replace('form=A.B', 'C=A/form=A.B.C');
  playback.load(score);
  drain();
  await playback.play();
  drain();
  // The worker clock just ticked. Request a change between ticks.
  context.currentTime = .06 + 2.7;
  worker.postMessage({type:'clock', time:2.7});
  drain();
  context.currentTime = .06 + 2.73;
  const count = context.started.length;
  playback.extend(next);
  drain();
  assert.deepEqual(errors, []);
  const {at, jump} = edits[0];
  assert.equal(jump, false);
  assert.ok(Math.abs(playback.time - 2.73) < 1 / rate);
  const before = context.started.slice(0, count).find(({source}) => source.at < at && source.until === at);
  const after = context.started[count];
  assert.ok(Math.abs(after.when - (.06 + at)) < 1 / rate);
  for (const ch of [0,1]) {
    const offset = Math.round((at - before.source.at) * rate);
    const last = before.source.buffer.getChannelData(ch)[offset - 1];
    const pcm = after.source.buffer.getChannelData(ch);
    assert.ok(Math.abs(last - pcm[0]) < .005, 'no step at the splice');
    assert.ok(pcm.subarray(400, 1200).some(x => Math.abs(x) > .2), 'the full bass comes through');
  }
  assert.ok(at > 3.72 && at < 3.73);
});

test('a score that grows too late takes back what was scheduled past the join', async () => {
  const {context, worker, chunk} = stage();
  const playback = createPlayback({worker, context});
  playback.load('a');
  const id = worker.sent.at(-1).id;
  for (let at = 0; at < 4; at++) chunk(id, at, 1);
  await playback.play();
  context.currentTime = 1.06;                               // one second in; slices are scheduled up to four
  playback.extend('ab');
  worker.onmessage({data: {type: 'rewind', id, at: 2.5, jump: false}});
  const sounding = context.started.map(({source}) => [source.at, source.stopped === true, source.until]);
  assert.deepEqual(sounding, [[0, false, 1], [1, false, 2], [2, true, 2.5], [3, true, 4]], 'the slice across the join is cut there and the one after it is dropped');
  chunk(id, 2.5, 1);
  assert.ok(Math.abs(context.started.at(-1).when - (2.5 + .06)) < 1e-9, 'the new slice lands on the join');
  assert.ok(Math.abs(playback.time - 1) < 1e-6, 'the clock does not move');

  // The old score had ended and the listener sat in the silence after it: playback goes back to where the music stopped.
  worker.onmessage({data: {type: 'end', id, at: 6, epoch: 1}});
  context.currentTime = 7.5; await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(playback.ended, true);
  playback.extend('abc');
  worker.onmessage({data: {type: 'rewind', id, at: 4, jump: true}});
  assert.equal(playback.time, 4);
  chunk(id, 4, 1);
  await playback.play();
  assert.equal(worker.sent.filter(message => message.type === 'load').length, 1, 'it carries on in the same stream instead of starting over');
  assert.ok(Math.abs(context.started.at(-1).when - (context.currentTime + .06)) < 1e-9);
  context.currentTime += .56;
  assert.ok(Math.abs(playback.time - 4.5) < 1e-6);
  playback.dispose();
});

test('seeking past the end finishes cleanly, and resuming a grown score waits for the worker', async () => {
  const {context, worker, chunk} = stage();
  let ends = 0;
  const playback = createPlayback({worker, context, onEnd: () => ends++});
  playback.load('a');
  chunk(worker.sent.at(-1).id, 0, 2);
  await playback.play();
  context.currentTime = 1;
  playback.seek(60);
  worker.onmessage({data: {type: 'end', id: worker.sent.at(-1).id, at: 6, epoch: 0}});
  assert.equal(playback.ended, true);
  assert.equal(playback.playing, false);
  assert.equal(playback.time, 6);
  assert.equal(ends, 1);

  context.currentTime = 40;
  playback.extend('ab');
  await playback.play();
  assert.equal(playback.time, 6, 'the clock waits at the seam instead of jumping by wall time');
  playback.dispose();
});

test('preparing a second take can skip late slices and join an exact clock without cumulative rounding',async t=>{
  const {context, worker, chunk}=stage();
  const listeners=new Set();
  context.addEventListener=(_,fn)=>listeners.add(fn);
  context.removeEventListener=(_,fn)=>listeners.delete(fn);
  const deck=createPlayback({worker,context});
  t.after(()=>deck.dispose());
  deck.load('b',10);
  const {id}=worker.sent[0];
  chunk(id,10);
  await assert.rejects(deck.play(1,10.3),/requested audio/);
  assert.equal(context.started.length,0);
  chunk(id,10.25);
  chunk(id,10.50);
  const target=10.375;
  await deck.play(1,target);
  assert.equal(context.started.length,2);
  assert.ok(Math.abs(deck.contextTime(target)-1)<1e-9);
  assert.ok(Math.abs(context.started[1].when-1.125)<1e-9);
  assert.equal(context.started[0].source.buffer.length,5512);
  assert.equal(listeners.size,1);
  deck.dispose();
  assert.equal(listeners.size,0);
});

test('a lone deck reports worker failures, retires stale slices, and can load again after a bad score',async()=>{
  for(const type of ['error','messageerror','score']) {
    const {context,worker,chunk}=stage();
    const bus=new EventTarget();
    worker.addEventListener=bus.addEventListener.bind(bus);
    worker.removeEventListener=bus.removeEventListener.bind(bus);
    const failures=[];
    const deck=createPlayback({worker,context,onError:e=>failures.push(e.message)});
    try {
      deck.load('a');
      const id=worker.sent.at(-1).id;
      await deck.play();
      const fail=()=>type==='score'?worker.onmessage({data:{id,type:'error',message:'bad score'}}):bus.dispatchEvent(new Event(type));
      fail();
      assert.equal(deck.playing,false,type);
      await assert.rejects(deck.play(),/worker|bad score/i);
      chunk(id,0);
      assert.equal(context.started.length,0);
      assert.equal(failures.length,1);
      if(type==='score'){
        deck.load('b');
        chunk(worker.sent.at(-1).id,0);
        await deck.play();
        assert.equal(deck.playing,true);
        assert.equal(context.started.length,1);
      }
      deck.dispose();
      fail();
      assert.equal(failures.length,1);
    } finally { deck.dispose(); }
  }
});

test('resampling ends a trimmed monitor slice on the next start and never extends it during a fade', async t => {
  t.mock.method(globalThis, 'setTimeout', close => close());
  const {context, worker, chunk} = stage();
  context.sampleRate = 48000;
  const create = context.createBufferSource;
  context.createBufferSource = () => {
    const source = create();
    source.stops = [];
    source.stop = when => source.stops.push(when);
    return source;
  };
  const deck = createPlayback({worker, context, stage:true, followBuffer:true});
  deck.load('a', 113.4);
  const {id} = worker.sent.at(-1);
  chunk(id, 113.4);
  chunk(id, 113.65);
  await deck.play(2.3343356009, 113.4 + 4072 / 44100);
  const [a, b] = context.started;
  deck.dispose(b.when + .02);
  assert.deepEqual(a.source.stops, [b.when]);
  assert.deepEqual(b.source.stops, [b.when + .02]);
});

for (const mode of ['single', 'dj']) {
  const extra = mode === 'dj' ? {createWorker:() => stage().worker} : {};
  function routed() {
    const s = stage(), {context} = s;
    const destination = {context, connections:0};
    context.createGain = () => ({
      gain:{}, disconnect(){},
      connect(target) {
        if (target === destination) {
          if (destination.reject) throw new Error('Rejected connection');
          destination.connections++;
        }
      },
    });
    context.createBiquadFilter = () => ({...context.createGain(), frequency:{}});
    context.close = () => { context.state = 'closed'; };
    return {...s, destination};
  }

  test(mode + ' playback uses the destination clock and leaves it open', async () => {
    const {context, destination, worker} = routed();
    const p = createPlayback({worker, destination, ...extra});
    try {
      await p.unlock();
      assert.equal(p.context, context);
      assert.equal(destination.connections, 1);
    } finally { p.dispose(); }
    assert.equal(context.state, 'running');
  });

  test(mode + ' playback can reconnect after a failed audio route', async t => {
    const {context, destination, worker} = routed();
    const p = createPlayback({context, destination, worker, ...extra});
    t.after(() => p.dispose());
    destination.reject = true;
    await assert.rejects(p.unlock(), /Rejected connection/);
    destination.reject = false;
    await p.unlock();
    assert.equal(destination.connections, 1);
  });

  test(mode + ' playback stops partially scheduled sound if a queued buffer fails', async t => {
    const {context, worker, chunk} = routed(), errors = [];
    const p = createPlayback({context, worker, ...extra, onError:e => errors.push(e)});
    t.after(() => p.dispose());
    const allocate = context.createBuffer;
    context.createBuffer = (...args) => {
      if (context.started.length) throw new Error('Allocation failed');
      return allocate(...args);
    };
    p.load('A');
    chunk(worker.sent[0].id, 0); chunk(worker.sent[0].id, .25);
    await assert.rejects(p.play(), /Allocation failed/);
    assert.equal(p.playing, false);
    assert.ok(context.started[0].source.stopped);
    await assert.rejects(p.play(), /Allocation failed/);
    assert.equal(errors.length, 1);
    context.createBuffer = allocate;
    p.load('B');
    chunk(worker.sent.at(-1).id, 0);
    await p.play();
    assert.equal(p.playing, true);
    assert.equal(context.started.length, 2);
  });
}

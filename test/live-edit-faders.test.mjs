// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {mixRange, mixValue, adjustMix} from '../studio/decisions.mjs';
import {performanceFor} from '../studio/core.mjs';
import {createFader} from '../audio/live-fader.mjs';
import {loopStream, readLoop} from '../audio/live-loop.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';

const score = 'v19/human=0/p:tri.rev0.dly0/A=chords:C*4;p:C4---------------';
const p = performanceFor(score);
const cache = noteCache(4);
const rate = 44100;
const power = (pcm) => pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length;

test('gain and pan keep the shape of every scene and track ramp within bounds', () => {
  const text = 'v19/p:piano.vol-6~-2.pan-5~12/q:tri/A=chords:C;p:C4;q:C5/B=A;p.vol:-8~10;p.pan:-60~-20';
  const prior = performanceFor(text);
  assert.deepEqual(mixRange(prior, 'p', 'vol'), {at: -6, min: -58, max: 2});
  assert.deepEqual(mixRange(prior, 'p', 'pan'), {at: -5, min: -45, max: 83});
  const moved = performanceFor(adjustMix(adjustMix(text, 'p', 'vol', 8), 'p', 'pan', -40));
  assert.equal(mixValue(moved, 'p', 'vol'), 2);
  assert.equal(mixValue(moved, 'p', 'pan'), -45);
  assert.deepEqual(moved.sections[1].params.p.pan, ['-100~-60']);
  assert.deepEqual(moved.sections[1].params.p.vol, ['0~18']);
  assert.deepEqual(moved.events, prior.events);
  assert.throws(() => adjustMix(text, 'p', 'pan', -41), /pan/);
  assert.throws(() => adjustMix(text, 'p', 'vol', 9), /gain/);
  assert.throws(() => adjustMix(text, 'p', 'master', 1), /mixer/);
});

test('the fader takes twelve milliseconds to settle and can reverse midway with no step', () => {
  const fader = createFader({part: 0, word: 'vol', delta: -60}, rate);
  const ramp = Math.round(0.012 * rate);
  const block = (count) => {
    const a = new Float32Array(count).fill(1),
      b = a.slice();
    fader.process(a, b, count);
    assert.deepEqual(a, b);
    return a;
  };
  const first = block(200);
  const second = block(ramp - 200);
  assert.ok(first[0] > 0.99 && first[199] > 0.6);
  assert.ok(Math.abs(second.at(-1) - 0.001) < 1e-6);
  fader.move(0);
  const rise = block(70);
  fader.move(-12);
  const fall = block(ramp);
  assert.ok(Math.abs(fall[0] - rise.at(-1)) < 0.001);
  assert.ok(Math.abs(fall.at(-1) - 10 ** (-12 / 20)) < 1e-6);
  assert.throws(() => fader.move(Infinity), /mixer/);
  assert.throws(() => createFader({part: -1, word: 'pan', delta: 0}, rate), /mixer/);
});

test('live pan runs before the master and does not change the original mix or note cache', () => {
  const original = createRenderer(p, {rate, cache}).render(rate);
  const fader = createFader({part: 0, word: 'pan', delta: 100}, rate);
  const edit = createRenderer(p, {rate, cache, fader});
  const [l, r] = edit.render(rate);
  // The master centers low frequencies. Compare with a written pan
  // after the twelve-millisecond move and the master have settled.
  const written = performanceFor(adjustMix(score, 'p', 'pan', 100));
  const expected = createRenderer(written, {rate, cache}).render(rate);
  for (const [i, pcm] of [l, r].entries()) {
    const ratio = power(pcm.subarray(rate / 2)) / power(expected[i].subarray(rate / 2));
    assert.ok(Math.abs(ratio - 1) < 0.001);
  }
  assert.ok(power(l.subarray(rate / 2)) < power(r.subarray(rate / 2)) * 0.2);
  fader.move(-100);
  const [l2, r2] = edit.render(rate);
  assert.ok(power(r2.subarray(rate / 2)) < power(l2.subarray(rate / 2)) * 0.2);
  const again = createRenderer(p, {rate, cache}).render(rate);
  assert.deepEqual(again, original);
});

test('a moving fader uses a short buffer and one clock until the gesture ends', () => {
  const queue = [],
    messages = [];
  const handle = loopStream((data) => messages.push(data), {
    cache,
    compile: () => p,
    defer: (fn) => queue.push(fn),
  });
  const flush = () => {
    let n = 0;
    while (queue.length) {
      assert.ok(++n < 50);
      queue.shift()();
    }
  };
  handle({type: 'load', id: 1, text: score, from: 0.3, control: {part: 0, word: 'vol', delta: 0}});
  flush();
  const normal = messages.at(-1);
  const before = messages.length;
  assert.ok(before <= 4 && normal.left.length === 1764);
  for (let delta = 0; delta >= -50; delta--) handle({type: 'fader', id: 1, delta});
  handle({type: 'clock', id: 1, time: 0.455});
  flush();
  assert.ok(power(messages.at(-1).left) < power(normal.left) * 0.001);
  assert.ok(messages.length - before <= 5);
  for (let i = 1; i < messages.length; i++) {
    assert.ok(Math.abs(messages[i].at - messages[i - 1].at - 0.04) < 1 / rate);
  }
  handle({type: 'fader', id: 1, delta: NaN});
  flush();
  assert.equal(messages.at(-1).type, 'error');
});

test('warming a loop head cannot finish a fader ramp in the outgoing audio', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/p:pulse.rev0.dly0.gate100/A=chords:C;p:C4--');
  const first = 6615, length = 16230;
  function play(split) {
    const fader = createFader({part: 0, word: 'vol', delta: 0}, rate);
    const read = readLoop(song, cache, [first / rate, (first + length) / rate], first / rate, fader);
    read(length - 570);
    fader.move(-60);
    // The split leaves 346 frames of the 353-frame crossfade to play.
    const tail = split ? [read(224), read(346)] : [read(570)];
    const head = read(2400);
    fader.move(0);
    const restored = read(2800);
    assert.ok(power(head[0].subarray(-512)) < .001 * power(restored[0].subarray(-512)));
    return [...tail, head, restored];
  }
  const expected = play(false), actual = play(true);
  const samples = (blocks, channel) => blocks.flatMap(block => [...block[channel]]);
  for (const channel of [0, 1]) {
    const a = samples(expected, channel), b = samples(actual, channel);
    assert.equal(b.length, a.length);
    assert.equal(b.findIndex((sample, i) => sample !== a[i]), -1);
  }
});

test('a held fader can reverse before the bar wraps without rendering the downbeat late', () => {
  const queue = [];
  const blocks = [];
  const send = loopStream(data => { assert.equal(data.type, 'chunk'); blocks.push(data); },
    {cache, compile: () => p, defer: fn => queue.push(fn)});
  const flush = () => {
    let turns = 0;
    while (queue.length) {
      assert.ok(++turns < 80);
      queue.shift()();
    }
  };
  send({type:'load', id:4, text:score, from:1.8, loop:[1.8,4.1], control:{part:0, word:'vol', delta:-30}});
  for (let tick = 0; tick <= 42; tick++) {
    send({type:'clock', id:4, time:1.8 + tick / 25});
    flush();
  }
  const heard = 1.8 + 42 / 25;
  const queued = blocks.at(-1);
  assert.ok(queued.at + queued.left.length / rate <= heard + 0.161, 'the old level is queued through the last beat');
  send({type:'fader', id:4, delta:0});
  for (let tick = 43; tick <= 64; tick++) {
    send({type:'clock', id:4, time:1.8 + tick / 25});
    flush();
  }
  const raised = blocks.find(block => block.at > heard + .18);
  assert.ok(power(raised.left) > 20 * power(queued.left));
  let frame = Math.round(rate * 1.8);
  for (const block of blocks) {
    assert.equal(Math.round(block.at * rate),frame);
    frame += block.left.length;
  }
  assert.ok(frame > 4.1 * rate);
  send({type:'stop', id:4});
});

test('building a mix from an active performance preserves the original and binds roll edits to the committed project', async () => {
  const {mixDraft} = await import('../studio/decisions.mjs');
  const {editorPerformance, readEditorProject, roll, stepEdit} = await import('../studio/roll.mjs');
  const text = 'v19/human=0/p:piano.vol-6~-2.pan-5~12/A=chords:C,F;p:x-..,x-../B=A;p.vol:-8~10;p.pan:-60~-20';
  const prior = editorPerformance(text);
  const scope = {section:0,part:'p',start:0,end:2};
  for (const [word,delta] of [['vol',8],['pan',-40]]) {
    const moved = mixDraft(prior, 'p', word, delta);
    assert.equal(moved, adjustMix(text, 'p', word, delta));
    const {project,performance} = readEditorProject(JSON.stringify({version:1,score:moved,credits:[]}));
    assert.equal(project.score,moved);
    const notes = roll(performance,scope);
    assert.ok(notes.every(n=>n.step));
    const note = notes[1];
    assert.ok(stepEdit('x-..,x-..',note,'pitch',note.event.pitch+1));
    assert.deepEqual(prior.track,editorPerformance(text).track);
    assert.deepEqual(prior.events,editorPerformance(text).events);
  }
  assert.throws(()=>mixDraft(prior, 'p', 'pan', -41),/pan/);
  assert.throws(()=>readEditorProject(JSON.stringify({version:1,score:text,credits:[{}]})),/credit/);
});

test('stopping with the next room in flight drops its remaining turns and a late fader move', () => {
  const queue = [], blocks = [];
  const send = loopStream(data => blocks.push(data), {
    cache, compile: () => p, defer: fn => queue.push(fn),
  });
  send({type:'load', id:3, text:score, from:2.2, loop:[2.2,3.8], control:{part:0, word:'vol', delta:0}});
  for (let i = 0; i < 50 && (!blocks.length || blocks.at(-1).at < 2.3); i++) queue.shift()();
  assert.equal(queue.length,1);
  const n = blocks.length;
  queue.shift()();
  assert.equal(queue.length,1);
  assert.equal(blocks.length,n);
  send({type:'stop', id:3});
  send({type:'fader', id:3, delta:-15});
  queue.shift()();
  assert.equal(queue.length,0);
  assert.equal(blocks.length,n);
});

test('sliced preparation and synchronous preparation produce the same steady stereo loop', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/p:tri.pan14.rev26.dly12.gate100/A=chords:C*4;p:C4---------------');
  const make = () => readLoop(song, cache, [.28, .58], .28, createFader({part: 0, word: 'pan', delta: -27}, rate));
  const normal = make(), warm = make();
  assert.deepEqual(warm(1764), normal(1764));
  let turns = 0;
  while (warm.canWarm()) {
    assert.ok(++turns < 10);
    warm.warm();
  }
  assert.ok(turns > 1 && warm.loopReady());
  for (let i = 0; i < 8; i++) assert.deepEqual(warm(1764), normal(1764));
});

for (const effects of ['rev0.dly100', 'rev100.dly0']) {
  test('moving a fader replaces the prepared ' + effects + ' history at the loop join', () => {
    const song = performanceFor('v19/tempo=120/human=0/auto=off/echo=4.fb0.rev0/p:tri.' +
      effects + '.gate100/A=chords:C*4;p:C4---------------');
    function play(initial) {
      const queue = [], blocks = [];
      const send = loopStream(data => { assert.equal(data.type, 'chunk'); blocks.push(data); },
        {cache, compile: () => song, defer: fn => queue.push(fn)});
      send({type:'load', id:8, from:2, loop:[2,4], control:{part:0, word:'vol', delta:initial}});
      for (let tick = 0; tick <= 65; tick++) {
        if (tick === 15) send({type:'fader', id:8, delta:-60});
        send({type:'clock', id:8, time:2 + tick / 25});
        for (let turns = 0; queue.length; turns++) {
          assert.ok(turns < 150);
          queue.shift()();
        }
      }
      return blocks.filter(block => block.at >= 4);
    }
    const moved = play(0), low = play(-60);
    assert.ok(moved.length >= 12);
    for (const [i, block] of moved.entries()) {
      assert.equal(block.at, low[i].at);
      for (const channel of ['left','right'])
        assert.equal(block[channel].findIndex((value,j) => value !== low[i][channel][j]), -1);
    }
  });
}

test('a drag updates the current loop without rebuilding the next room on every clock tick', () => {
  const queue = [], blocks = [];
  const send = loopStream(data => { assert.equal(data.type, 'chunk'); blocks.push(data); },
    {cache, compile: () => p, defer: fn => queue.push(fn)});
  function flush() {
    let turns = 0;
    while (queue.length) {
      assert.equal(queue.length, 1);
      assert.ok(++turns < 150);
      queue.shift()();
    }
    return turns;
  }
  send({type:'load', id:6, from:2, loop:[2,5], control:{part:0, word:'pan', delta:0}});
  flush();
  for (let tick = 1; tick <= 30; tick++) {
    send({type:'clock', id:6, time:2 + tick / 25});
    flush();
  }
  for (let tick = 31; tick <= 48; tick++) {
    send({type:'fader', id:6, delta:tick});
    send({type:'clock', id:6, time:2 + tick / 25});
    const count = blocks.length;
    const turns = flush();
    assert.ok(turns <= blocks.length - count + 1, 'repeated room preparation during drag');
  }
  for (let tick = 49; tick <= 54; tick++) {
    send({type:'clock', id:6, time:2 + tick / 25});
    flush();
  }
  assert.ok(blocks.at(-1).loopReady);
  send({type:'stop', id:6});
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createStream} from '../audio/stream.mjs';
import {createPlayback} from '../audio/play.mjs';
import {createRenderer} from '../audio/mixer.mjs';
import {perform} from '../track/perform.mjs';
import {parseTrack} from '../track/parse.mjs';

const rate = 44100;
const source = 'v19.Out/tempo=120/human=0/keys:epiano/A=chords:Am;keys:x-x-x---;bars:4';
const next = 'v19.In/tempo=120/human=0/pad:warm/A=chords:C;pad:x;bars:4';
const pcm = score => createRenderer(perform(parseTrack(score)), {rate}).render(rate * 4);
const outgoing = pcm(source), incoming = pcm(next);
const plan = (strategy, args) => ({version: 1, strategy, at: 1, duration: .6, incomingAt: .25, outgoingBpm: 120, incomingBpm: 120, ...args});

// Stand-ins record the actual graph, buffers, automation and sample-clock markers
// scheduled by the two decks. Workers deliver stereo PCM from the package renderer.
function stage(traceName) {
  const param = () => ({
    value: 1, changes: [],
    setValueAtTime(v, t) { this.changes.push({v,t}); },
    linearRampToValueAtTime(v,t) { this.changes.push({v,t,ramp:true}); },
    setValueCurveAtTime(values, at, duration) {
      values.forEach((v,i) => this.changes.push({v, t: at + duration*i/(values.length-1), ramp:i>0}));
    },
    cancelScheduledValues(t) { this.changes = this.changes.filter(e => e.t < t); },
    at(t) {
      let v=this.value, when=0;
      for (const e of this.changes) {
        if (e.t > t) return !e.ramp || e.t === when ? v : v+(e.v-v)*(t-when)/(e.t-when);
        v=e.v; when=e.t;
      }
      return v;
    },
  });
  const node = () => ({connect(target) { this.target=target; }, disconnect() { this.target=null; }});
  const listeners = new Set();
  const context = {
    currentTime: 0, state: 'suspended', destination: node(), sources: [], gains: [],
    addEventListener(type, fn) { if (type === 'statechange') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'statechange') listeners.delete(fn); },
    setState(state) { this.state = state; for (const fn of listeners) fn(); },
    async resume() { this.state='running'; for (const fn of listeners) fn(); },
    createGain() { const g={...node(), gain:param()}; this.gains.push(g); return g; },
    createBiquadFilter() { return {...node(), gain:{...param(),value:0}, frequency:param()}; },
    createBuffer(channels, length, sampleRate) {
      const data=Array.from({length:channels},()=>new Float32Array(length));
      return {length, sampleRate, getChannelData: ch=>data[ch]};
    },
    createBufferSource() {
      const s={...node(), start(t, offset=0) { this.when=t; this.offset=offset; }, stop() { this.stopped=true; }};
      this.sources.push(s); return s;
    },
    advance(time) {
      this.currentTime=time;
      for (const s of this.sources) if (!s.stopped && s.onended && s.when + s.buffer.length/rate <= time) {
        s.stopped=true; s.onended();
      }
    },
    drySample(t) {
      let sample=0;
      for (const s of this.sources) {
        if (!s.target || s.stopped || t < s.when || !s.buffer) continue;
        let position=Math.floor((t-s.when+s.offset)*rate);
        if(s.loop) position%=s.buffer.length;
        if(position>=s.buffer.length) continue;
        let gain=1, n=s.target;
        while(n && n!==this.destination) { if(n.gain && n.type!=='lowshelf') gain*=n.gain.at(t); n=n.target; }
        if(n) sample+=gain*s.buffer.getChannelData(0)[position];
      }
      return sample;
    }
  };
  const workers=[], events=[], observations=[]; let ends=0, interrupts=0, recording=false;
  function worker() {
    const w={messages:[], postMessage(m){this.messages.push(m);}, terminate(){this.terminated=true;},
      send(type, data) {
        const id=this.messages.findLast(m=>m.type==='load').id;
        this.onmessage({data:{id,type,...data}});
      },
      chunk(data, from=0, seconds=2) {
        const offset=Math.round(from*rate), end=offset+Math.round(seconds*rate);
        this.send('chunk',{at:from,left:data[0].slice(offset,end),right:data[1].slice(offset,end),levels:[.3]});
      }};
    workers.push(w); return w;
  }
  const playback=createPlayback({
    context, worker:worker(), createWorker:worker,
    onTransition:s=>events.push(s),
    onEnd:()=>ends++,
    onInterrupt:()=>interrupts++,
    onTrace:(action, state) => { if (recording) observations.push({action, state}); },
  });
  return {playback, context, workers, events, observations,
    get ends(){return ends;},
    get interrupts(){return interrupts;},
    async start(seconds = 2) {
      playback.load(source); workers[0].chunk(outgoing, 0, seconds); await playback.play();
      if (traceName) { recording = true; observations.push({state: playback.snapshotState()}); }
    },
    flushTrace() {
      if (!traceName || !process.env.VAPOR_MUSIC_TRACE_DIR) return;
      mkdirSync(process.env.VAPOR_MUSIC_TRACE_DIR, {recursive: true});
      writeFileSync(join(process.env.VAPOR_MUSIC_TRACE_DIR, `${traceName}.json`), JSON.stringify(observations, null, 2) + '\n');
    }};
}
const rms = data => Math.sqrt(data.reduce((a,x)=>a+x*x,0)/data.length);

test('unlock is silent; two independently rendered decks hand off on one clock for each strategy', async () => {
  const levels = {};
  for (const strategy of ['blend','cut','echo']) {
    const s=stage(), p=s.playback, ctx=s.context;
    try {
      await p.unlock();
      assert.equal(ctx.state,'running'); assert.equal(p.playing,false); assert.equal(ctx.sources.length,0);
      await s.start();
      const mix=p.transition(next,plan(strategy));
      const queued=s.workers[1];
      assert.equal(queued.messages[0].from,.25);
      assert.ok(queued.messages[0].prebuffer>=.6);
      assert.equal(p.transitionState.phase,'preparing');
      queued.chunk(incoming,.25,.4);
      assert.equal(p.transitionState.phase,'preparing','partial incoming PCM cannot fade the outgoing');
      queued.chunk(incoming,.65,1.2);
      assert.equal(p.transitionState.phase,'scheduled');
      assert.equal(p.text,source);
      const start=1.06, end=start+.6;
      ctx.advance(start+.001);
      assert.equal(p.transitionState.phase,'mixing');
      const blocks=[];
      for(let t=start-.04;t<end+.04;t+=.02) {
        const samples=Array.from({length:256},(_,i)=>ctx.drySample(t+i/rate));
        assert(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<=1.001),'finite peak-bounded mix');
        blocks.push(rms(samples));
      }
      assert(Math.min(...blocks)>.0005,'both sides of the join carry audible PCM');
      levels[strategy]=blocks;
      if(strategy==='echo') {
        const wet=ctx.sources.find(s=>s.when===start && s.buffer.length===Math.round(.6*rate));
        assert(wet,'a finite printed echo starts on the incoming downbeat');
        const taps=wet.buffer.getChannelData(0), beat=Math.round(.25*rate), pos=Math.round(.12*rate);
        assert(Math.abs(taps[pos])>.00001);
        assert(Math.abs(taps[pos+beat]/taps[pos]-.58)<1e-4,'second half-beat echo decays');
      }
      ctx.advance(end+.001);
      assert.equal((await mix).status,'complete');
      assert.equal(p.transitionState,null); assert.equal(p.text,next);
      assert(Math.abs(p.time-(.25+.601))<1/rate);
      assert.equal(s.workers[0].terminated,true); assert(!queued.terminated);
      assert.deepEqual(s.events.map(e=>e.phase),['preparing','scheduled','mixing','complete']);
      assert.equal(s.ends,0);
    } finally {p.dispose();}
  }
  assert.notDeepEqual(levels.cut,levels.echo);
  assert.notDeepEqual(levels.blend,levels.cut);
});

test('a late incoming worker leaves already scheduled, audible outgoing PCM across runout and reports the recovered beat', async () => {
  const s=stage(),p=s.playback;
  try {
    await s.start();
    const cue=plan('blend',{at:.75,duration:.5});
    const promise=p.transition(next,cue);
    const guard=s.context.sources.find(source=>source.loop && !source.stopped);
    assert(guard && rms(guard.buffer.getChannelData(0))>.005);
    s.workers[0].send('end',{at:2,epoch:0});
    s.context.advance(2.7);
    const held=Array.from({length:512},(_,i)=>s.context.drySample(2.65+i/rate));
    assert(rms(held)>.001,'the outgoing phrase survives runout without a new worker message');
    s.workers[1].chunk(incoming,.25,2);
    const actual=p.transitionState.plan;
    assert.equal(p.transitionState.phase,'scheduled');
    assert(actual.at>2.7 && actual.delaySeconds===actual.at-cue.at);
    assert.equal(actual.delaySeconds%(.5),0);
    s.context.advance(actual.at+.06+cue.duration+.001);
    assert.equal((await promise).status,'complete'); assert.equal(s.ends,0);
    assert.equal(p.text,next);
  } finally {p.dispose();}
});

test('transport invalidation and incoming errors discard stale audio and preserve the current score', async () => {
  for(const operation of ['cancel','pause','seek','load','worker error','dispose']) {
    const s=stage(),p=s.playback;
    try {
      await s.start();
      const result=p.transition(next,plan('cut')); const pending=s.workers[1];
      if(operation==='cancel') p.cancelTransition();
      if(operation==='pause') await p.pause();
      if(operation==='seek') p.seek(1);
      if(operation==='load') p.load(source);
      if(operation==='worker error') pending.send('error',{message:'Could not render'});
      if(operation==='dispose') p.dispose();
      const expected=operation==='worker error'?'failed':'cancelled';
      assert.equal((await result).status,expected); assert.equal(s.events.at(-1).phase,expected);
      assert(pending.terminated); const before=s.context.sources.length; pending.chunk(incoming,.25);
      assert.equal(s.context.sources.length,before); assert.equal(p.text,source); assert.equal(p.transitionState,null);
      if(operation==='pause') assert.equal(p.playing,false);
    } finally {p.dispose();}
  }
});

test('cancelling in an audible overlap keeps the outgoing clock and ignores retired markers', async () => {
  const s = stage(), p = s.playback;
  try {
    await s.start();
    const mix = p.transition(next, plan('blend'));
    s.workers[1].chunk(incoming, .25, 2);
    s.context.advance(1.25);
    assert.equal(p.transitionState.phase, 'mixing');
    const before = p.time;
    p.cancelTransition();
    assert.equal((await mix).status, 'cancelled');
    assert.equal(p.time, before);
    assert.equal(p.playing, true);
    s.context.advance(1.9);
    assert.equal(p.text, source);
    assert.equal(p.transitionState, null);
    assert.deepEqual(s.events.map(e => e.phase), ['preparing', 'scheduled', 'mixing', 'cancelled']);
  } finally { p.dispose(); }
});

test('late echo prints decaying half-beat taps from the guard even after the original renderer ended', async () => {
  const s = stage(), p = s.playback;
  try {
    await s.start();
    const cue = plan('echo', {at: .75, duration: .6});
    const handoff = p.transition(next, cue);
    s.workers[0].send('end', {at: 2, epoch: 0});
    s.context.advance(2.7);
    await new Promise(resolve => setTimeout(resolve, 150));
    s.workers[1].chunk(incoming, .25, 2);
    const actual = p.transitionState.plan;
    const tap = s.context.sources.find(source => !source.loop && source.buffer.length === Math.round(.6 * rate));
    const printed = tap.buffer.getChannelData(0);
    const i = Math.round(.12 * rate);
    for (let k = rate / 4; k < printed.length; k += rate / 4)
      assert(Math.abs(printed[k] - printed[k-1]) < .001, 'a tapped guard loop joins at its current phase');
    assert(Math.abs(printed[i]) > 1e-5);
    assert(Math.abs(printed[i+rate/4]/printed[i] - .58) < 1e-4);
    s.context.advance(.06 + actual.at + actual.duration + .001);
    assert.equal((await handoff).status, 'complete');
  } finally { p.dispose(); }
});

test('ahead-of-time outro blend never arms an early loop guard and conforms to DualDeckTransition', async () => {
  const s = stage('ahead-outro-blend'), p = s.playback;
  try {
    await s.start(4);
    const mix = p.transition(next, plan('blend', {at: 2.5, duration: .6}), {origin: 'auto'});
    assert.equal(p.transitionState.origin, 'auto');
    assert.equal(s.context.sources.some(src => src.loop && !src.stopped), false, 'healthy ahead-of-time audio never loops early');
    s.workers[1].chunk(incoming, .25, 2);
    assert.equal(p.transitionState.phase, 'scheduled');
    s.context.advance(2.56 + .001);
    assert.equal(p.transitionState.phase, 'mixing');
    assert(p.transitionProgress.progress > 0 && p.transitionProgress.progress < 1);
    s.context.advance(2.56 + .6 + .001);
    assert.equal((await mix).status, 'complete');
    s.flushTrace();
  } finally { p.dispose(); }
});

test('partial overlap waits for full incoming prebuffer before scheduling crossfade', async () => {
  const s = stage('partial-overlap-wait'), p = s.playback;
  try {
    await s.start(4);
    p.transition(next, plan('blend', {at: 2.5, duration: .6}), {origin: 'auto'});
    s.workers[1].chunk(incoming, .25, .3);
    assert.equal(p.transitionState.phase, 'preparing');
    s.workers[1].chunk(incoming, .55, 1.5);
    assert.equal(p.transitionState.phase, 'scheduled');
    s.flushTrace();
  } finally { p.dispose(); }
});

test('natural-end cue schedules without deadlocking on nonexistent outgoing audio past endAt', async () => {
  const s = stage('natural-end-cue'), p = s.playback;
  try {
    await s.start(4);
    s.workers[0].send('end', {at: 4, epoch: 0});
    const mix = p.transition(next, plan('echo', {at: 3.6, duration: .8}), {origin: 'auto'});
    s.workers[1].chunk(incoming, .25, 2);
    assert.equal(p.transitionState.phase, 'scheduled');
    s.context.advance(3.66 + .001);
    assert.equal(p.transitionState.phase, 'mixing');
    s.context.advance(3.66 + .8 + .001);
    assert.equal((await mix).status, 'complete');
    s.flushTrace();
  } finally { p.dispose(); }
});

test('playback.playing stays true when outgoing ends slightly before the crossfade tail finishes', async () => {
  const s = stage('tail-end-during-mix'), p = s.playback;
  try {
    await s.start(2);
    s.workers[0].send('end', {at: 2, epoch: 0});
    const mix = p.transition(next, plan('blend', {at: 1.6, duration: .8}), {origin: 'auto'});
    s.workers[1].chunk(incoming, .25, 2);
    assert.equal(p.transitionState.phase, 'scheduled');
    s.context.advance(1.66 + .01);
    assert.equal(p.transitionState.phase, 'mixing');
    s.context.advance(2.1);
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(p.playing, true, 'incoming deck keeps playback active across outgoing tail end');
    s.context.advance(1.66 + .8 + .01);
    assert.equal((await mix).status, 'complete');
    assert.equal(s.ends, 0);
    s.flushTrace();
  } finally { p.dispose(); }
});

test('replacing a pre-queued auto track terminates its worker and promotes the explicit cue', async () => {
  const s = stage('replace-before-mix'), p = s.playback;
  try {
    await s.start(4);
    const autoMix = p.transition(next, plan('blend', {at: 2.8, duration: .6}), {origin: 'auto'});
    const autoWorker = s.workers[1];
    const explicitMix = p.transition(next, plan('cut', {at: 1.8, duration: .4}), {origin: 'explicit', replace: true});
    assert.equal((await autoMix).replaced, true);
    assert.equal(autoWorker.terminated, true);
    assert.equal(p.transitionState.origin, 'explicit');
    s.workers[2].chunk(incoming, .25, 2);
    assert.equal(p.transitionState.phase, 'scheduled');
    s.context.advance(1.86 + .01);
    assert.equal(p.transitionState.phase, 'mixing');
    s.context.advance(1.86 + .4 + .01);
    assert.equal((await explicitMix).status, 'complete');
    s.flushTrace();
  } finally { p.dispose(); }
});

test('runout guard arms near buffer edge, survives outgoing endAt, and recovers onto beat grid', async () => {
  const s = stage('runout-guard-recovery'), p = s.playback;
  try {
    await s.start(2);
    s.workers[0].send('end', {at: 2, epoch: 0});
    const mix = p.transition(next, plan('blend', {at: 1.6, duration: .5}), {origin: 'auto'});
    s.context.advance(1.0);
    await new Promise(resolve => setTimeout(resolve, 150));
    s.context.advance(2.2);
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(p.playing, true);
    s.workers[1].chunk(incoming, .25, 2);
    const actual = p.transitionState.plan;
    assert.equal(p.transitionState.phase, 'scheduled');
    s.context.advance(.06 + actual.at + .01);
    assert.equal(p.transitionState.phase, 'mixing');
    s.context.advance(.06 + actual.at + actual.duration + .01);
    assert.equal((await mix).status, 'complete');
    s.flushTrace();
  } finally { p.dispose(); }
});

test('AudioContext interruption pauses cleanly and resumes when play() is invoked again', async () => {
  const s = stage('interrupt-and-resume'), p = s.playback;
  try {
    await s.start(4);
    s.context.advance(1.643);
    const pausedAt = p.time;
    assert.ok(pausedAt > 1.5);
    s.context.setState('interrupted');
    assert.equal(s.interrupts, 1);
    assert.equal(p.playing, false);
    assert.equal(p.time, pausedAt);
    assert.equal(s.workers[0].messages.findLast(m=>m.type === 'load').from, pausedAt);
    s.workers[0].chunk(outgoing, pausedAt, 2);
    await p.play();
    assert.equal(p.playing, true);
    s.context.advance(2.203);
    assert.ok(Math.abs(p.time - (pausedAt + .5)) < 1/rate);
    s.flushTrace();
  } finally { p.dispose(); }
});

function runout(s) {
  const p = s.playback;
  s.context.advance(1.10);
  const original = p.transition(next, plan('blend',{at:1.6,duration:.5}), {origin:'auto'});
  s.context.advance(2.2);
  s.workers[0].send('end', {at:2,epoch:0});
  assert.equal(p.snapshotState().outState,'ended');
  assert.equal(p.snapshotState().guardActive,true);
  assert.equal(p.playing,true);
  return original;
}

test('an explicit replacement retains the audible loop when the outgoing deck has ended', async()=>{
  const s=stage('replace-under-guard'), p=s.playback;
  try {
    await s.start(2);
    const original=runout(s);
    const loop=s.context.sources.find(v=>v.loop && !v.stopped);
    const change=p.transition(source, plan('cut',{at:1.62,duration:.4}), {replace:true,origin:'explicit'});
    assert.equal((await original).replaced,true);
    assert.equal(s.workers[1].terminated,true);
    assert.equal(p.playing,true);
    assert.ok(!loop.stopped);
    assert.equal(s.context.sources.filter(v=>v.loop && !v.stopped).length,1);
    assert.ok(Array.from({length:48},(_,i)=>s.context.drySample(2.21+i*.001)).some(x=>Math.abs(x)>.001));
    assert.equal(s.ends,0);
    s.workers[2].chunk(incoming,.25,2);
    assert.equal(p.transitionState.phase,'scheduled');
    const when=.06+p.transitionState.plan.at;
    s.context.advance(when+.01);
    assert.equal(p.transitionState.phase,'mixing');
    s.context.advance(when+.41);
    assert.equal((await change).status,'complete');
    assert.equal(loop.stopped,true);
    assert.equal(p.text,source);
    s.flushTrace();
  } finally {p.dispose();}
});

test('an invalid replacement leaves a previously armed transition in control',async()=>{
  const s=stage(), p=s.playback;
  try {
    await s.start(2);
    const original=runout(s);
    const saved=p.transitionState;
    const invalid=await p.transition(source,plan('blend',{at:NaN}),{replace:true});
    assert.equal(invalid.status,'failed');
    assert.equal(p.transitionState,saved);
    assert.equal(p.playing,true);
    p.cancelTransition();
    assert.equal((await original).status,'cancelled');
  } finally {p.dispose();}
});

test('a delayed blend loops the last bar instead of fading from a buffered room tail', async () => {
  const s = stage('late-room-tail'), p = s.playback;
  try {
    await s.start(2);
    const tail = new Float32Array(4 * rate);
    s.workers[0].send('chunk', {at: 2, left: tail, right: tail, levels: [0]});
    s.workers[0].send('end', {at: 6, epoch: 0});
    s.context.advance(1.12);
    const mix = p.transition(next, plan('blend', {at: 1, duration: 1, outgoingSeconds: 2}), {origin: 'auto'});
    assert.ok(p.snapshotState().guardActive);
    s.context.advance(2.00);
    s.workers[1].chunk(incoming, .25, 2);
    const cue = p.transitionState.plan;
    assert.ok(cue.at > 2);
    assert.equal(p.transitionState.phase, 'scheduled');
    assert.ok(p.snapshotState().guardActive);
    assert.ok(rms(Array.from({length: 1024}, (_, i) => s.context.drySample(2.4 + i / rate))) > .001);
    s.context.advance(.06 + cue.at + .01);
    s.context.advance(.06 + cue.at + cue.duration + .01);
    assert.equal((await mix).status, 'complete');
    assert.equal(p.snapshotState().guardActive, false);
    s.flushTrace();
  } finally { p.dispose(); }
});

for (const interrupt of [false, true]) {
  const action = interrupt ? 'interrupt' : 'pause';
  test(action + ' during a runout resumes at the audible beat after the original deck has ended', async () => {
    const s = stage(action + '-under-guard'), p = s.playback;
    try {
      await s.start(2);
      const mix = runout(s);
      s.context.advance(2.55);
      const audible = p.time;
      assert.ok(audible > .35 && audible < .6);
      if (interrupt) s.context.setState('interrupted');
      else await p.pause();
      assert.equal((await mix).status, 'cancelled');
      assert.equal(p.playing, false);
      assert.equal(p.ended, false);
      assert.ok(Math.abs(p.time - audible) < 1/rate);
      assert.equal(s.workers[0].messages.findLast(m => m.type === 'load').from, audible);
      assert.equal(s.ends, 0);
      s.workers[0].chunk(outgoing, audible, 1);
      await p.play();
      s.context.advance(2.71);
      assert.ok(Math.abs(p.time - audible - .1) < 1/rate);
      s.flushTrace();
    } finally { p.dispose(); }
  });
}

const syncopation = 'v19.In/tempo=162/human=0/drums:k808/p:piano/A=chords:Db;p:x;drums:~house;bars:8';
const pickup = plan('pickup',{at:.5,duration:3,pickupBars:2,barSeconds:1.5,
  incomingAt:0,outgoingBpm:160,incomingBpm:162});
function preparePickup(worker) {
  const turns = [];
  const stream = createStream(m => worker.onmessage({data:m}), {ahead:4, defer:f => turns.push(f)});
  stream.handle(worker.messages.at(-1));
  while (turns.length) turns.shift()();
}

// Drive the deck clocks separately from delivery. A pickup can be longer
// than the normal six seconds of audio rendered ahead of the listener.
function deckClock(t) {
  const timers = new Set();
  t.mock.method(globalThis, 'setInterval', fn => { timers.add(fn); return fn; });
  t.mock.method(globalThis, 'clearInterval', fn => timers.delete(fn));
  return () => { for (const tick of [...timers]) if (timers.has(tick)) tick(); };
}

test('a two-bar pickup at 75 BPM primes both workers before the downbeat', async t => {
  const tick = deckClock(t);
  const s = stage(), p = s.playback, [out] = s.workers;
  const turns = [];
  const stream = createStream(msg => out.onmessage({data:msg}), {defer:fn => turns.push(fn)});
  const run = () => {
    for (const m of out.messages.splice(0)) stream.handle(m);
    while (turns.length) turns.shift()();
  };
  try {
    p.load('v19.Out/tempo=75/drums:k808/A=drums:~house;bars:8');
    run();
    await p.play();
    const cue = plan('pickup', {at:6.4, duration:6.4, pickupBars:4, barSeconds:3.2,
      outgoingBpm:75, incomingBpm:143, incomingAt:0, outgoingSeconds:25.6});
    const mix = p.transition(syncopation.replace('162','143'), cue);
    preparePickup(s.workers[1]);
    for (let k = 1; k <= 50 && p.transitionState?.phase === 'preparing'; k++) {
      s.context.advance(k * .12);
      tick();
      run();
    }
    assert.equal(p.transitionState?.phase, 'scheduled');
    tick();
    assert.equal(out.messages.at(-1).prebuffer, undefined, 'scheduling releases the extra lookahead');
    s.context.advance(12.9);
    const result = await mix;
    assert.equal(result.status, 'complete');
    assert.equal(result.plan.at, 6.4);
  } finally { p.dispose(); }
});

test('late blends keep one full beat in reserve and release it on replacement or cancellation', async t => {
  const tick = deckClock(t);
  const s = stage(), p = s.playback, [out] = s.workers;
  try {
    await s.start(4);
    const first = p.transition(next, plan('blend', {at:4, duration:30, outgoingBpm:20}));
    s.context.advance(.48);
    tick();
    const priming = out.messages.at(-1);
    assert.equal(priming.time, p.time);
    assert.ok(priming.prebuffer > 33 && priming.prebuffer <= 34);
    const second = p.transition(next, plan('cut', {at:2}), {replace:true});
    assert.equal((await first).status, 'cancelled');
    tick();
    assert.ok((out.messages.at(-1).prebuffer ?? 0) < 2);
    p.cancelTransition();
    assert.equal((await second).status, 'cancelled');
    tick();
    assert.equal(out.messages.at(-1).prebuffer, undefined);
  } finally { p.dispose(); }
});

test('a rendered cue can wait for its phrase while an empty incoming deck times out', async t => {
  const tick = deckClock(t);
  for (const ready of [true, false]) {
    const s = stage(), p = s.playback, [out] = s.workers;
    try {
      await s.start(4);
      const mix = p.transition(next, plan('blend', {at:50, duration:1}));
      if (ready) s.workers[1].chunk(incoming, .25, 2);
      for (let i=1; i<=24 && p.transitionState; i++) {
        s.context.advance(i*2);
        tick();
        out.send('chunk', {at:i*2+2, left:outgoing[0].subarray(0,2*rate), right:outgoing[1].subarray(0,2*rate), levels:[.3]});
      }
      if (ready) {
        assert.equal(p.transitionState?.phase, 'scheduled');
        s.context.advance(51.1);
      }
      assert.equal((await mix).status, ready ? 'complete' : 'failed');
    } finally { p.dispose(); }
  }
});

test('a long buffered overlap keeps the meters on the playing slice', async () => {
  const s = stage(), p = s.playback, [out] = s.workers;
  try {
    p.load(source);
    const signal = new Float32Array(rate/4).fill(.1);
    for (let at=0; at<=34; at+=.25)
      out.send('chunk', {at, left:signal, right:signal, levels:[at]});
    await p.play();
    for (const at of [0, 3.5, 10, 31]) {
      s.context.advance(at+.1);
      assert.equal(p.levels[0], at);
    }
  } finally { p.dispose(); }
});

test('a drum pickup schedules the full band at the handoff without advancing its clock twice', async () => {
  const s=stage('drum-pickup'), p=s.playback, ctx=s.context;
  try {
    await s.start(4);
    const mix=p.transition(syncopation,pickup);
    const worker=s.workers[1];
    assert.deepEqual(worker.messages[0].pickup,pickup);
    preparePickup(worker);
    assert.equal(p.transitionState.phase,'scheduled');
    const lead = ctx.sources.find(n => n.at === -3);
    const downbeat = ctx.sources.find(n => n.at === 0 && n !== ctx.sources[0] && !n.stopped);
    assert.ok(lead && downbeat);
    assert.ok(Math.abs(downbeat.when-lead.when-3)<1/rate);
    ctx.advance(lead.when+2);
    assert.equal(p.text,source);
    assert.equal(p.transitionState.phase,'mixing');
    ctx.advance(downbeat.when+.07);
    assert.equal((await mix).status,'complete');
    assert.equal(p.text,syncopation);
    assert.ok(Math.abs(p.time-.07)<1/rate);
    assert.equal(s.workers[0].terminated,true);
    s.flushTrace();
  } finally { p.dispose(); }
});

test('an older worker cannot mix incompatible harmonies, and pausing retires the pickup', async () => {
  const s=stage(), p=s.playback;
  try {
    await s.start(4);
    const bad=p.transition(syncopation,pickup);
    s.workers[1].chunk(incoming,0,4);
    assert.equal(p.transitionState,null);
    assert.equal((await bad).status,'failed');
    assert.equal(p.playing,true);
    const mix=p.transition(syncopation,pickup);
    preparePickup(s.workers[2]);
    s.context.advance(1);
    assert.equal(p.transitionState.phase,'mixing');
    await p.pause();
    assert.equal((await mix).status,'cancelled');
    assert.equal(p.text,source);
    assert.ok(s.context.sources.filter(n=>n.at<0 || n.when>1).every(n=>n.stopped));
    assert.equal(s.workers[2].terminated,true);
  } finally { p.dispose(); }
});

for (const strategy of ['cut', 'echo', 'blend']) {
  test('a late ' + strategy + ' allocation moves both decks to the same future beat', async (t) => {
    const s = stage(), p = s.playback, ctx = s.context;
    t.after(() => p.dispose());
    await s.start(4);
    ctx.currentTime = .32;
    const mix = p.transition(next, plan(strategy, {at:.44, duration:.46}));
    const make = ctx.createBuffer.bind(ctx);
    const length = Math.round((strategy === 'echo' ? .46 : 1.5) * rate);
    let delayed = false;
    t.mock.method(ctx, 'createBuffer', (channels, frames, hz) => {
      if (!delayed && frames === length) {
        delayed = true;
        ctx.currentTime += .37;
      }
      return make(channels, frames, hz);
    });
    s.workers[1].chunk(incoming, .25, 1.5);
    assert.equal(delayed, true);
    if (p.transitionState.phase === 'preparing') s.workers[1].chunk(incoming, 1.75, .25);
    const cue = p.transitionState.plan.at;
    assert.equal(cue, .94);
    const at = cue + .06, end = at + .46;
    const entry = ctx.sources.find(n => n.at === .25);
    assert.ok(Math.abs(entry.when - at) < 1 / rate);
    ctx.advance(at + .01);
    assert.equal(p.transitionState.phase, 'mixing');
    ctx.advance(end + .001);
    assert.equal((await mix).status, 'complete');
    assert.ok(Math.abs(p.time - (.25 + .461)) < 1 / rate);
  });
}

test('a cancelled partial deck never connects an unstarted source to the master', async (t) => {
  const s = stage(), p = s.playback;
  t.after(() => p.dispose());
  await s.start(4);
  const mix = p.transition(next, plan('blend'));
  const pending = s.workers[1];
  pending.chunk(incoming, .25, .25);
  assert.equal(p.transitionState.phase, 'preparing');
  const partial = s.context.sources.find(source => source.buffer.length === rate / 4);
  assert.ok(partial);
  assert.equal(partial.when, undefined);
  assert.equal(partial.target, undefined);
  p.cancelTransition();
  assert.equal((await mix).status, 'cancelled');
  pending.chunk(incoming, .5, 2);
  s.context.advance(1.8);
  assert.equal(p.text, source);
  assert.equal(partial.when, undefined);
  assert.equal(partial.target, undefined);
});

for (const action of ['cancel', 'pause', 'seek', 'interrupt']) {
  test(action + ' after the handoff deadline cannot bring back A while markers wait', async (t) => {
    const s = stage(action === 'interrupt' ? 'interrupt-after-handoff' : undefined), p = s.playback, ctx = s.context;
    t.after(() => p.dispose());
    await s.start(4);
    const mix = p.transition(next, plan('blend'));
    s.workers[1].chunk(incoming, .25, 2);
    // The audio thread has rendered both fader curves. Leave both
    // marker callbacks in the main thread's event queue.
    ctx.currentTime = 1.36;
    assert.equal(p.transitionProgress.phase, 'mixing');
    assert.ok(Math.abs(p.transitionProgress.progress - .5) < 1e-8);
    ctx.currentTime = 1.86;
    if (action === 'pause') await p.pause();
    else if (action === 'interrupt') ctx.setState('interrupted');
    else if (action === 'seek') p.seek(.64);
    else p.cancelTransition();
    assert.equal((await mix).status, 'complete');
    assert.equal(p.text, next);
    assert.equal(p.playing, action !== 'pause' && action !== 'interrupt');
    assert.ok(Math.abs(p.time - (action === 'seek' ? .64 : 1.05)) < 1e-8);
    assert.equal(s.workers[0].terminated, true);
    assert.ok(!s.workers[1].terminated);
    ctx.advance(1.96);
    assert.equal(p.text, next);
    assert.equal(p.transitionState, null);
    if (action === 'interrupt') {
      assert.equal(s.interrupts, 1);
      const from = s.workers[1].messages.findLast(m => m.type === 'load').from;
      assert.ok(Math.abs(from - 1.05) < 1e-8);
      s.workers[1].chunk(incoming, from, 2);
      await p.play();
      ctx.advance(2.52);
      assert.ok(Math.abs(p.time - 1.55) < 1e-8);
      assert.equal(p.text, next);
      s.flushTrace();
      assert.deepEqual(s.events.map(e => e.phase), ['preparing', 'scheduled', 'complete']);
    } else assert.deepEqual(s.events.map(e => e.phase), ['preparing', 'scheduled', 'mixing', 'complete']);
  });
}

test('printing successive echo taps does not step the gain on a nonzero sample', async t => {
  const s = stage(), p = s.playback;
  t.after(() => p.dispose());
  p.load(source);
  const steady = new Float32Array(rate * 2).fill(.8);
  s.workers[0].chunk([steady, steady.map(v => -v)]);
  await p.play();
  const done = p.transition(next, plan('echo'));
  s.workers[1].chunk(incoming, .25, 2);
  const printed = s.context.sources.find(n => n.buffer.length === Math.round(.6 * rate)).buffer;
  for (const channel of [0, 1]) {
    const tap = printed.getChannelData(channel);
    let step = 0;
    for (let i = 1; i < tap.length; i++) step = Math.max(step, Math.abs(tap[i] - tap[i-1]));
    assert.ok(step < .002, 'largest sample step across all taps was ' + step);
    assert.ok(Math.abs(tap[Math.round(.37 * rate)] / tap[Math.round(.12 * rate)] - .58) < 1e-4);
  }
  s.context.advance(1.7);
  assert.equal((await done).status, 'complete');
});

for (const failure of ['start', 'clock', 'first marker', 'second marker']) {
  test('a failed incoming ' + failure + ' never announces or retains a scheduled handoff', async () => {
    const s = stage(), p = s.playback, ctx = s.context;
    try {
      await s.start(4);
      const change = p.transition(next, plan('blend'));
      const worker = s.workers[1];
      const create = ctx.createBufferSource.bind(ctx);
      const post = worker.postMessage.bind(worker);
      let markers = 0;
      ctx.createBufferSource = () => {
        const node = create(), start = node.start.bind(node);
        node.start = (...args) => {
          if (node.buffer.length === 1) {
            if (++markers === (failure === 'first marker' ? 1 : failure === 'second marker' ? 2 : 0))
              throw new Error(failure);
          } else if (failure === 'start') throw new Error(failure);
          start(...args);
        };
        return node;
      };
      worker.postMessage = message => {
        if (failure === 'clock' && message.type === 'clock') throw new Error(failure);
        post(message);
      };
      worker.chunk(incoming, .25, 2);
      const result = await change;
      assert.equal(result.status, 'failed');
      assert.equal(result.message, failure);
      assert.deepEqual(s.events.map(e => e.phase), ['preparing','failed']);
      assert.ok(!ctx.sources.some(v => v.onended && !v.stopped));
      assert.ok(worker.terminated);
      ctx.advance(1.9);
      assert.equal(p.transitionState, null);
      assert.equal(p.text, source);
      assert.ok(p.playing);
      // The outgoing voice survives, including the next cue.
      ctx.createBufferSource = create;
      const retry = p.transition(next, plan('cut', {at:2.5}));
      s.workers[2].chunk(incoming, .25, 2);
      ctx.advance(3.5);
      assert.equal((await retry).status, 'complete');
      assert.equal(p.text, next);
    } finally { p.dispose(); }
  });
}

test('marks follow the incoming clock when the fader crosses, even before the markers run', async t => {
  deckClock(t);
  for (const strategy of ['echo','blend','cut','pickup']) {
    const s = stage(), p = s.playback, ctx = s.context;
    t.after(() => p.dispose());
    await s.start(4);
    const drums = strategy === 'pickup';
    const cue = drums ? pickup : plan(strategy);
    const handoff = p.transition(drums ? syncopation : next,cue);
    if (drums) preparePickup(s.workers[1]);
    else s.workers[1].chunk(incoming,.25,2);
    const start = cue.at + .06;
    const crossing = drums ? cue.duration : strategy === 'blend' ? cue.duration / 2 : .045;
    ctx.currentTime = start + crossing - .005;
    assert.equal(p.transitionProgress.incomingMarkTime,undefined);
    ctx.currentTime = start + crossing + .005;
    const from = drums ? 0 : cue.incomingAt + crossing;
    assert.ok(Math.abs(p.transitionProgress.incomingMarkTime - from - .005) < 1/rate,strategy);
    ctx.currentTime = start + cue.duration + .033;
    assert.equal(p.transitionProgress.progress,1);
    const time = p.transitionProgress.incomingMarkTime;
    assert.equal(p.transitionState.phase,'scheduled');
    ctx.advance(ctx.currentTime);
    assert.equal((await handoff).status,'complete');
    assert.ok(Math.abs(p.time - time) < 1/rate,strategy);
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackCue} from '../studio/live-score.mjs';
import {Transport} from '../studio/transport.mjs';
import {performanceFor} from '../studio/core.mjs';
import {renderAll} from '../audio/mixer.mjs';

class PCM {
  constructor({length, sampleRate}) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.data = [new Float32Array(length), new Float32Array(length)];
    this.written = [0, 0];
  }
  copyToChannel(data, ch, offset) {
    assert.equal(this.written[ch], offset);
    this.data[ch].set(data, offset);
    this.written[ch] += data.length;
  }
  getChannelData(ch) {
    return this.data[ch];
  }
}

function fixture(t) {
  const requests = [],
    starts = [],
    errors = [];
  class Worker {
    postMessage(data) {
      requests.push({worker: this, data});
    }
    terminate() {
      this.closed = true;
    }
  }
  class Context {
    state = 'running';
    currentTime = 0;
    watchers = new Set();
    addEventListener(name, handler) {
      if (name === 'statechange') this.watchers.add(handler);
    }
    removeEventListener(name, handler) {
      if (name === 'statechange') this.watchers.delete(handler);
    }
    change(state) {
      this.state = state;
      for (const handler of this.watchers) handler();
    }
    async resume() {
      if (this.state === 'closed') throw new Error('Context closed');
      this.state = 'running';
    }
    createBuffer(channels, length, sampleRate) {
      return new PCM({length, sampleRate});
    }
    createBufferSource() {
      return {
        connect(destination) {
          this.output = destination;
        },
        start(when, offset) {
          starts.push({node: this, when, offset, gain: this.output?.gain?.value});
        },
        stop() {
          this.stopped = true;
        },
      };
    }
    createGain() {
      return {
        connect() {},
        disconnect() {},
        gain: {
          value: 1,
          cancelScheduledValues() {},
          setTargetAtTime() {},
          events: [],
          setValueAtTime(value, when) {
            this.events.push({kind: 'hold', value, when, prior: this.value});
          },
          linearRampToValueAtTime(value, when) {
            this.events.push({kind: 'ramp', value, when});
            this.value = value;
          },
        },
      };
    }
  }
  for (const [key, value] of Object.entries({
    Worker,
    WORKER: '',
    AudioBuffer: PCM,
    AudioContext: Context,
    self: {},
  })) {
    const previous = globalThis[key];
    globalThis[key] = value;
    t.after(() => (previous === undefined ? delete globalThis[key] : (globalThis[key] = previous)));
  }
  const audio = new Transport(
    () => {},
    (error) => errors.push(error),
  );
  audio.start = 0;
  // The test clock releases one second of audio per pull, with no timers.
  function tick(length = 4000) {
    const {worker, data} = requests.shift();
    if (!data.discard) {
      const left = new Float32Array(1000).fill(data.id);
      worker.onmessage({data: {id: data.id, offset: data.offset ?? 0, left, right: left, rate: 1000, length}});
    }
    return data;
  }
  return {audio, requests, starts, errors, tick};
}

test('the worker transfers A and B prefixes first and the WAV buffers equal uninterrupted renders', async (t) => {
  const {audio, requests, errors} = fixture(t);
  await import('../studio/worker.mjs');
  const a = 'v19/tempo=187/human=0/keys:sinepluck.dly24/A=chords:C,F;keys:K1-3-;into:fade',
    b = a.replace('K1-3-', 'K5-2-');
  audio.render([a, b], null, 1.21);
  const order = [];
  while (requests.length) {
    const {worker, data} = requests.shift();
    order.push(data.id);
    self.postMessage = (m, transfer) => worker.onmessage({data: structuredClone(m, {transfer})});
    self.onmessage({data});
    if (order.length === 2) {
      assert.ok(audio.buffer(0));
      assert.equal(audio.buffer(1), undefined);
      assert.equal(audio.buffers[0], undefined);
    }
    if (order.length === 4) {
      assert.ok(audio.buffer(1));
      assert.equal(audio.buffers[1], undefined);
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(order.slice(0, 4), [1, 1, 2, 2]);
  for (const [i, text] of [a, b].entries()) {
    const {left, right} = renderAll(performanceFor(text), {rate: 44100, tail: 2});
    const buf = audio.buffers[i];
    assert.deepEqual(buf.written, [left.length, right.length]);
    assert.deepEqual(buf.getChannelData(0), left);
    assert.deepEqual(buf.getChannelData(1), right);
  }
});

test('one node per take, including a late B and finishing both renders while looping', async (t) => {
  const {audio, requests, starts, tick} = fixture(t);
  audio.render(['a', 'b'], null, 1.75);
  audio.start = audio.offset = 0.25;
  tick();
  tick();
  await audio.play();
  assert.equal(starts.length, 1);
  assert.equal(starts[0].node.buffer.duration, 1.5);
  audio.ctx.currentTime = 1.91;
  tick();
  tick();
  assert.equal(starts.length, 2);
  assert.ok(Math.abs(starts[1].offset - 0.41) < 1e-6);
  const b = audio.buffer(1);
  audio.choose(1);
  while (requests.length) tick();
  assert.equal(audio.buffers[1], b);
  assert.equal(starts.length, 2);
  audio.pause();
  assert.ok(starts.every(({node}) => node.stopped));
  audio.loop = false;
  await audio.play();
  assert.equal(starts[3].node.buffer, b);
});

test('Keep, Undo, and a second reply keep the playing loop on the same audio clock', async (t) => {
  const {audio, requests, starts, tick} = fixture(t);
  audio.render(['a', 'b'], null, 1.5);
  audio.start = audio.offset = 0.5;
  while (requests.length) tick();
  await audio.play();
  audio.ctx.currentTime = 27.4;
  audio.choose(1);
  const first = audio.time,
    origin = audio.origin,
    b = audio.nodes[1];
  audio.render(['b'], null, 1.5, {preserve: true, remember: true});
  assert.ok(audio.playing);
  assert.equal(audio.nodes[0], b);
  assert.equal(audio.origin, origin);
  assert.equal(audio.time, first);
  audio.ctx.currentTime += 0.125;
  audio.render(['a', 'b'], null, 1.5, {preserve: true});
  assert.ok(audio.playing);
  assert.equal(audio.origin, origin);
  assert.ok(Math.abs(audio.time - first - 0.125) < 1e-6);
  assert.equal(audio.nodes[1], b);
  audio.render(['a', 'b', 'c'], null, 1.5, {preserve: true});
  assert.equal(audio.nodes[1], b);
  while (requests.length) tick();
  assert.equal(starts.length, 3);
  assert.ok(starts.every((x) => !x.node.stopped));
  assert.equal(audio.origin, origin);
  audio.pause();
  assert.ok(starts.every((x) => x.node.stopped));
});

test('an in-flight edit can replace a playing loop without muting it while the new loop renders', async (t) => {
  const {audio, requests, tick, starts} = fixture(t);
  audio.render(['a'], null, 1.5);
  while (requests.length) tick();
  await audio.play();
  audio.ctx.currentTime = 2;
  const when = audio.time;
  audio.render(['b'], null, 1.5, {preserve: true});
  tick();
  assert.equal(audio.time, when);
  assert.ok(audio.playing && !starts[0].node.stopped);
  tick();
  assert.equal(starts.length, 2);
  assert.ok(starts[0].node.stopped);
  assert.ok(Math.abs(starts[1].offset - when - 0.025) < 1e-6);
  audio.pause();
});

test('a changed range waits for every required frame and a pending play can be interrupted', async (t) => {
  const {audio, tick, starts} = fixture(t);
  audio.render(['a'], null, 0.75);
  tick();
  assert.ok(audio.buffer(0));
  audio.loop = false;
  assert.equal(audio.buffer(0), undefined);
  audio.loop = true;
  audio.end = 2.75;
  assert.equal(audio.buffer(0), undefined);
  await audio.play();
  assert.equal(audio.pending, true);
  tick();
  assert.equal(starts.length, 0);
  audio.pause();
  tick();
  assert.equal(starts.length, 0);
  audio.end = 3.5;
  await audio.play();
  tick();
  assert.equal(starts.length, 1);
  assert.equal(audio.playing, true);
  assert.equal(audio.pending, false);
});

test('Keep reuses the in-flight take and a different project ignores late renders and resumes', async (t) => {
  const {audio, requests, starts, tick} = fixture(t);
  audio.render(['a', 'b'], null, 1);
  tick();
  tick();
  const b = audio.buffer(1);
  audio.render(['b'], null, 1);
  assert.equal(audio.buffer(0), b);
  const late = tick();
  assert.equal(late.id, 1);
  assert.equal(tick().discard, true);
  assert.equal(tick().id, 2);
  const resume = audio.play();
  const previous = audio.worker;
  audio.render(['new'], null, 1);
  await resume;
  assert.equal(previous.closed, true);
  assert.equal(starts.length, 0);
  tick();
  assert.equal(audio.buffer(0), undefined);
  tick();
  assert.ok(audio.buffer(0));
  assert.notEqual(audio.buffer(0), b);
  assert.equal(requests.length, 1);
});

test('a share preview runs at the next block, cancels without playback, and reuses the completed song', async (t) => {
  const {audio, requests, tick, starts} = fixture(t);
  audio.render(['a'], null, 1);
  await audio.listen('cancel');
  tick();
  audio.stopPreview();
  assert.equal(tick().text, 'cancel');
  assert.equal(tick().discard, true);
  assert.equal(starts.length, 0);
  await audio.listen('excerpt');
  tick();
  assert.equal(tick(1000).text, 'excerpt');
  assert.equal(starts.length, 1);
  assert.equal(audio.buffers[0], undefined);
  audio.stopPreview();
  while (requests.length) tick();
  await audio.listen('a');
  assert.equal(starts[1].node.buffer, audio.buffers[0]);
  assert.equal(starts[0].gain, starts[1].gain, 'streaming and rendered takes play at the same level');
  assert.equal(requests.length, 0);
  starts[1].node.onended();
  assert.equal(audio.previewing, false);
});

test('worker errors cancel a queued play and a retry starts a fresh render', async (t) => {
  const {audio, errors, requests, tick, starts} = fixture(t);
  audio.render(['bad', 'b'], null, 1);
  await audio.play();
  const {worker, data} = requests.shift();
  worker.onmessage({data: {id: data.id, error: 'Invalid score'}});
  assert.equal(audio.pending, false);
  assert.deepEqual(errors, ['Invalid score']);
  assert.equal(tick().text, 'b');
  audio.choose(1);
  await audio.play();
  assert.equal(starts.length, 1);
  audio.render(['bad'], null, 1);
  assert.equal(tick().id, 2); // An outstanding B block belongs to the previous worker.
  assert.equal(audio.buffer(0), undefined);
  assert.equal(tick().text, 'bad');
  assert.ok(audio.buffer(0));
});

test('a preview stopped before the context resumes cannot start a render', async (t) => {
  const {audio, requests, starts} = fixture(t);
  const pending = audio.listen('cancel');
  audio.stopPreview();
  await pending;
  assert.equal(audio.previewing, false);
  assert.equal(requests.length, 0);
  assert.equal(starts.length, 0);
});

function chunk({worker, data}, delta = 0, seconds = .25) {
  const left = new Float32Array(Math.round(seconds * 44100));
  worker.onmessage({
    data: {id: data.id, type: 'chunk', at: data.from + delta, left, right: left, levels: []},
  });
}

test('a deep seek starts at the cue, preserves the loop range, and ignores late playback', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 12);
  audio.start = 4;
  await audio.seek(95);
  assert.equal(audio.loop, false);
  assert.equal(audio.time, 95);
  assert.equal(audio.playing, false);
  assert.equal(requests.length, 1);
  assert.equal(audio.canPlay(0), true);
  assert.equal(audio.buffer(0), undefined);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  assert.equal(first.data.from, 95);
  assert.equal(first.data.text, 'a');
  await audio.seek(120);
  assert.ok(first.worker.closed);
  chunk(first);
  assert.equal(starts.length, 0);
  const second = requests.find(({data}) => data.from === 120);
  chunk(second, 0, 2);
  assert.equal(starts.length, 1);
  assert.ok(audio.playing);
  audio.ctx.currentTime = 0.56;
  assert.equal(audio.time, 120.5);
  await audio.choose(1);
  const other = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  assert.ok(other);
  assert.equal(second.worker, other.worker);
  assert.notEqual(second.data.id, other.data.id);
  assert.equal(audio.time, 120.5);
  assert.equal(starts.length, 1);
  assert.equal(audio.take, 1);
  assert.ok(audio.switching);
  // The new renderer needs more than a second. Let it catch the running
  // clock before retiring A. Replaying an early slice would repeat a beat.
  audio.ctx.currentTime += 1.1;
  for (let i = 0; i < 5; i++) chunk(other, i * 0.25);
  assert.equal(starts.length, 1);
  assert.ok(!second.worker.closed && !starts[0].node.stopped);
  chunk(other, 1.25);
  assert.equal(starts.length, 3);
  assert.ok(Math.abs(audio.time - 121.6) < 1e-5);
  assert.equal(audio.switching, false);
  assert.ok(starts[1].when > audio.ctx.currentTime);
  assert.ok(Math.abs(starts[1].node.buffer.duration - starts[1].offset + starts[1].when - starts[2].when) < 1e-6);
  assert.equal(audio.start, 4);
  assert.equal(audio.end, 12);
  audio.pause();
  assert.ok(other.worker.closed);
  assert.ok(starts.every(({node}) => node.stopped));
});

test('a canceled comparison cannot restart a stream after the listener goes back or stops', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 1);
  await audio.seek(0.5);
  await audio.play();
  const a = requests.find((x) => x.data.type === 'load');
  chunk(a);
  audio.choose(1);
  const b = requests.find((x) => x.data.type === 'load' && x.data.text === 'b');
  audio.choose(0);
  assert.ok(requests.some(({data}) => data.id === b.data.id && data.type === 'stop'));
  chunk(b);
  assert.equal(starts.length, 1);
  assert.ok(!a.worker.closed);
  audio.choose(1);
  const c = requests.findLast((x) => x.data.type === 'load');
  assert.notEqual(c.data.id, b.data.id);
  audio.pause();
  chunk(c);
  assert.equal(starts.length, 1);
  assert.ok(c.worker.closed && a.worker.closed);
});

test('completing the WAV never duplicates a playing stream, and later seeks reuse the WAV', async (t) => {
  const {audio, requests, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  await audio.seek(2);
  await audio.play();
  const live = requests.find(({data}) => data.type === 'load');
  chunk(live);
  tick(1000);
  assert.equal(starts.length, 1);
  assert.ok(audio.buffers[0]);
  await audio.seek(0.5);
  // Retire the stream, retaining its instrument cache while playing.
  assert.ok(requests.some(({data}) => data.id === live.data.id && data.type === 'stop'));
  chunk(live, 0.25);
  assert.equal(starts.length, 2);
  assert.equal(starts[1].offset, 0.5);
  assert.equal(starts[1].node.buffer, audio.buffers[0]);
  assert.equal(starts[0].gain, starts[1].gain, 'streaming and rendered takes play at the same level');
});

test('a stopped seek cannot resume after its context wakes or after a stream error', async (t) => {
  const {audio, requests, errors, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  await audio.seek(14);
  const pending = audio.play();
  audio.pause();
  await pending;
  assert.equal(requests.length, 1);
  await audio.play();
  const live = requests.find(({data}) => data.type === 'load');
  live.worker.onerror();
  assert.equal(audio.pending, false);
  assert.equal(errors.length, 1);
  chunk(live);
  assert.equal(starts.length, 0);
});

test('a switch before the first streamed sample starts the prepared take on the same future downbeat', async (t) => {
  const {audio, requests, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 1);
  await audio.seek(0);
  tick(1000);
  audio.choose(1);
  await audio.play();
  const b = requests.find((x) => x.data.type === 'load');
  chunk(b);
  audio.ctx.currentTime = 0.01;
  audio.choose(0);
  assert.equal(starts.length, 2);
  assert.equal(starts[1].offset, 0);
  assert.equal(starts[1].when, starts[0].when);
  assert.equal(audio.time, 0);
  assert.ok(audio.playing);
});

test('looping a late passage never waits for the export to render every earlier bar', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 120.25;
  audio.render(['a', 'b'], null, 121.75);
  await audio.play();
  const loop = requests.find(({data}) => data.type === 'load');
  assert.ok(loop, 'the selected loop has a foreground renderer');
  assert.deepEqual(loop.data.loop, [120.25, 121.75]);
  assert.equal(loop.data.from, 120.25);
  chunk(loop, 0, 7);
  assert.equal(audio.playing, true);
  assert.equal(starts.length, 1);
  assert.equal(audio.buffers[0], undefined);
  assert.equal(audio.canPlay(0), true);
  audio.ctx.currentTime = 4.36;
  assert.ok(Math.abs(audio.time - 121.55) < 1e-6);
  audio.choose(1);
  const b = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  assert.ok(b);
  assert.ok(audio.switching);
  // The replacement arrives across two loop joins.
  audio.ctx.currentTime = 6.5;
  for (let i = 0; i < 10; i++) chunk(b, i * 0.25);
  assert.equal(audio.switching, false);
  assert.ok(Math.abs(audio.time - 120.69) < 1e-6);
  assert.equal(audio.start, 120.25);
  assert.equal(audio.end, 121.75);
  assert.equal(audio.buffers[1], undefined);
  assert.deepEqual(errors, []);
  audio.pause();
  assert.ok(loop.worker.closed && b.worker.closed);
  assert.ok(starts.every(({node}) => node.stopped));
});

test('replacing an incoming edit preserves the sounding take and ignores late slices', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 85;
  audio.render(['a'], null, 88);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  assert.ok(first);
  chunk(first);
  audio.ctx.currentTime = 0.5;
  audio.render(['b'], null, 88, {preserve: true});
  const old = requests.find(({data}) => data.text === 'b' && data.type === 'load');
  audio.render(['c'], null, 88, {preserve: true});
  const fresh = requests.find(({data}) => data.text === 'c' && data.type === 'load');
  assert.ok(old && fresh);
  chunk(old);
  assert.equal(starts.length, 1);
  assert.equal(audio.live.text, 'a');
  assert.equal(audio.switching, true);
  chunk(fresh);
  assert.equal(starts.length, 2);
  assert.equal(audio.live.text, 'c');
  assert.deepEqual(errors, []);
  audio.pause();
  chunk(fresh, 0.25);
  assert.equal(starts.length, 2);
  assert.ok(starts.every(({node}) => node.stopped));
});

test('a second pending edit does not drop the audible PCM before either edit is ready', async (t) => {
  const {audio, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 2);
  tick();
  tick();
  await audio.play();
  const heard = starts[0].node;
  audio.render(['b'], null, 2, {preserve: true, remember: true});
  audio.render(['c'], null, 2, {preserve: true, remember: true});
  assert.equal(heard.stopped, undefined);
  assert.ok(audio.switching && audio.playing);
  for (let i = 0; i < 8 && starts.length < 2; i++) tick();
  assert.equal(starts.length, 2);
  assert.equal(heard.stopped, true);
});

test('the outgoing take stays reserved until the requested audio can play', async (t) => {
  const {audio, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b', 'c'], null, 1, {take: 1});
  tick();
  tick();
  await audio.play();
  assert.equal(audio.outgoingTake, 0);
  audio.choose(2);
  assert.equal(audio.take, 2);
  assert.equal(audio.outgoingTake, 1);
  tick();
  assert.equal(audio.outgoingTake, 0);
  assert.equal(audio.heard, audio.jobs[2]);
});

test('muting during a take switch preserves the outgoing score until it leaves the workspace', async (t) => {
  const {audio, tick} = fixture(t);
  t.after(() => audio.pause());
  const [a, b, c] = [{}, {}, {}];
  const views = (...scores) => scores.map((performance) => ({performance}));
  audio.render(['a', 'b', 'c'], null, 1, {take: 1, views: views(a, b, c)});
  tick();
  tick();
  await audio.play();
  audio.choose(2);
  audio.render(['mute-a', 'mute-b', 'mute-c'], null, 1, {preserve: true, take: 2, views: views(a, b, c)});
  assert.equal(audio.heard.text, 'b');
  assert.equal(audio.outgoingTake, 1);
  audio.render(['mute-a', 'mute-c'], null, 1, {preserve: true, take: 1, views: views(a, c)});
  assert.equal(audio.outgoingTake, 0);
});

test('the song stays audible if a new audition fails while rendering', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 1);
  await audio.seek(11);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first);
  audio.choose(1);
  const next = requests.find(({data}) => data.text === 'b' && data.type === 'load');
  next.worker.onmessage({data: {id: next.data.id, type: 'error', message: 'Invalid take'}});
  assert.ok(audio.playing);
  assert.equal(audio.live.text, 'a');
  assert.ok(!first.worker.closed && !starts[0].node.stopped);
  assert.equal(errors.length, 1);
  chunk(next);
  assert.equal(starts.length, 1);
});

test('retargeting a running loop keeps the old phrase sounding through late and superseded jumps', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 70;
  audio.render(['a', 'b'], null, 74);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first, 0, 1.25);
  audio.ctx.currentTime = 0.56;
  audio.move({start: 89, end: 91, from: 89});
  assert.equal(audio.time, 70.5);
  assert.ok(audio.playing && audio.switching);
  const middle = requests.find(({data}) => data.from === 89);
  audio.ctx.currentTime += 0.5;
  audio.move({start: 120, end: 122, from: 120.5, take: 1});
  const last = requests.find(({data}) => data.from === 120.5);
  chunk(middle);
  assert.equal(starts.length, 1);
  assert.equal(audio.time, 71);
  assert.ok(!starts[0].node.stopped);
  chunk(last, 0, 2);
  assert.equal(starts.length, 2);
  assert.ok(starts[1].when > audio.ctx.currentTime);
  assert.equal(audio.time, 120.5);
  audio.ctx.currentTime = starts[1].when + 1.75;
  assert.ok(Math.abs(audio.time - 120.25) < 0.0001);
  assert.equal(audio.take, 1);
  assert.ok(audio.playing && !audio.switching);
});

test('moving a short loop while its score renders switches as soon as the new range is ready', async (t) => {
  const {audio, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  tick();
  await audio.play();
  audio.ctx.currentTime = starts[0].when + .3;
  audio.move({start: 2, end: 3, from: 2});
  assert.equal(audio.switching, true);
  tick();
  assert.equal(starts.length, 1);
  assert.ok(!starts[0].node.stopped);
  tick();
  assert.equal(starts.length, 2);
  assert.equal(starts[0].node.stopped, true);
  assert.equal(audio.switching, false);
  assert.equal(starts[1].node.buffer.duration, 1);
  assert.equal(starts[1].offset, 0);
  audio.ctx.currentTime = starts[1].when + .25;
  assert.equal(audio.time, 2.25);
  tick();
  assert.equal(starts.length, 2);
});

test('an incoming proposal cannot restart a superseded loop while the last bar renders', async (t) => {
  const {audio, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  tick();
  await audio.play();
  audio.move({start: 1, end: 2, from: 1});
  audio.move({start: 3, end: 4, from: 3});
  audio.render(['a', 'reply'], null, 4, {preserve: true, keepPreview: true});
  tick();
  tick();
  assert.equal(starts.length, 1);
  assert.ok(!starts[0].node.stopped);
  tick();
  assert.equal(starts.length, 2);
  assert.equal(audio.time, 3);
  assert.equal(audio.switching, false);
  assert.equal(audio.take, 0);
});

test('moving a loop on prepared PCM replaces the range once and preserves the outgoing clock when released', async (t) => {
  const {audio, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  for (let i = 0; i < 4; i++) tick();
  await audio.play();
  audio.ctx.currentTime = starts[0].when + 0.8;
  audio.move({start: 2, end: 3.25, from: 2});
  assert.equal(starts.length, 2);
  assert.equal(starts[1].node.buffer.length, 1250);
  assert.equal(starts[1].offset, 0);
  assert.ok(audio.playing);
  audio.ctx.currentTime = starts[1].when + 1.5;
  assert.equal(audio.time, 2.25);
  audio.move({loop: false});
  assert.equal(starts.length, 3);
  assert.ok(Math.abs(starts[2].offset - 2.275) < 1e-5);
  assert.ok(audio.playing && !audio.switching);
  const prior = audio.time;
  audio.move({start: 0, end: 1});
  assert.equal(audio.time, prior);
  assert.equal(starts.length, 3);
});

test('the visible playhead follows audio reaching the output and ignores stale device timestamps', async (t) => {
  const {audio, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 2);
  tick();
  tick();
  await audio.play();
  audio.ctx.currentTime = starts[0].when + 2.03;
  audio.ctx.getOutputTimestamp = () => ({
    contextTime: audio.ctx.currentTime - 0.08,
    performanceTime: performance.now(),
  });
  assert.ok(Math.abs(audio.cursor - 1.95) < 0.005);
  assert.ok(Math.abs(audio.time - 0.03) < 0.0001);
  audio.ctx.getOutputTimestamp = () => ({contextTime: 1, performanceTime: performance.now() - 2000});
  assert.equal(audio.cursor, audio.time);
  audio.pause();
  assert.equal(audio.cursor, audio.offset);
});

test('an entire fader gesture shares one monitor and builds headroom before the final render', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 60;
  audio.render(['a'], null, 66);
  await audio.play();
  const heard = requests.find(({data}) => data.text === 'a' && data.type === 'load');
  chunk(heard);
  audio.ctx.currentTime = 0.2;
  audio.previewMix({part: 0, word: 'vol', delta: -2});
  const gesture = requests.find(({data}) => data.control?.word === 'vol');
  assert.ok(gesture);
  chunk(gesture);
  assert.equal(starts.length, 2);
  for (let delta = -3; delta > -22; delta--) audio.previewMix({part: 0, word: 'vol', delta});
  assert.equal(requests.filter(({data}) => data.control).length, 1);
  assert.equal(requests.filter(({data}) => data.type === 'fader').length, 19);
  audio.render(['b'], null, 66, {preserve: true});
  assert.ok(audio.playing && audio.switching && !starts[1].node.stopped);
  assert.ok(requests.some(({data}) => data.type === 'settle' && data.id === gesture.data.id));
  assert.ok(!requests.some(({data}) => data.type === 'load' && data.text === 'b'));
  for (let i = 1; i <= 5; i++) chunk(gesture, 0.25 * i);
  const next = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  assert.ok(next);
  chunk(next);
  assert.ok(audio.playing && !audio.switching);
  assert.equal(audio.live.text, 'b');
  audio.pause();
  chunk(gesture, 1.75);
  assert.ok(starts.every(({node}) => node.stopped));
});

test('new PCM starts silent on the frame before its gain ramp and the old voice holds until the cut', async (t) => {
  const {audio, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  for (let i = 0; i < 4; i++) tick();
  await audio.play();
  const first = starts[0];
  const old = first.node.output.gain.events;
  assert.deepEqual(old[0], {kind: 'hold', value: 0, when: first.when, prior: 0});
  audio.ctx.currentTime = first.when + 0.837;
  audio.move({start: 2, end: 3, from: 2});
  const changed = starts[1];
  const next = changed.node.output.gain.events;
  assert.equal(next[0].prior, 0);
  assert.ok(Math.abs(old.at(-2).value - 0.9) < 1e-6);
  assert.equal(old.at(-2).when, changed.when);
  assert.equal(old.at(-1).when, next.at(-1).when);
  assert.equal(old.at(-1).value, 0);
  assert.equal(next.at(-1).value, 0.9);
});

test('a failed export of the pending take never silences the active loop, and another choice can recover', async (t) => {
  const {audio, requests, tick, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 2);
  tick();
  tick();
  await audio.play();
  audio.ctx.currentTime = 0.47;
  audio.choose(1);
  const prior = audio.heard;
  const {worker, data} = requests.shift();
  assert.equal(data.text, 'b');
  worker.onmessage({data: {id: data.id, error: 'Invalid change'}});
  assert.equal(errors.length, 1);
  assert.equal(audio.playing, true);
  assert.equal(audio.heard, prior);
  assert.equal(audio.switchFailed, true);
  assert.equal(starts[0].node.stopped, undefined);
  audio.choose(0);
  assert.equal(audio.switching, false);
  assert.equal(audio.switchFailed, false);
  assert.equal(starts.length, 1);
  assert.equal(audio.time, 0.47 - starts[0].when);
});

test('an independent WAV worker failure leaves the playing monitor and its clock intact', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 42;
  audio.render(['a'], null, 46);
  await audio.play();
  const stream = requests.find(({data}) => data.type === 'load');
  chunk(stream, 0, .5);
  const writer = requests[0].worker;
  audio.ctx.currentTime = starts[0].when + 0.4;
  writer.onerror();
  assert.equal(audio.time, 42.4);
  assert.equal(audio.playing, true);
  assert.equal(audio.live.text, 'a');
  assert.equal(errors.length, 1);
  assert.equal(starts[0].node.stopped, undefined);
  chunk(stream, 0.5);
  assert.equal(starts.length, 2);
});

test('a fader can warm quietly before a gesture without replacing playback on hover', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 58;
  audio.render(['a'], null, 62);
  await audio.play();
  const first = requests.find(({data}) => data.text === 'a' && data.type === 'load');
  chunk(first, 0, .75);
  audio.ctx.currentTime = 0.2;
  const level = {part: 1, word: 'vol'};
  audio.primeMix(level);
  const firstWarm = requests.find(({data}) => data.control?.prime);
  assert.equal(firstWarm.data.control.delta, 0);
  chunk(firstWarm);
  audio.ctx.currentTime += 0.05;
  audio.primeMix(level);
  assert.equal(requests.filter(({data}) => data.control).length, 1);
  assert.ok(
    requests.some(
      ({data}) => data.type === 'clock' && data.id === firstWarm.data.id && data.time === audio.unwrapped,
    ),
  );
  assert.equal(starts.length, 1);
  audio.cancelPrime();
  assert.equal(audio.mixing, null);
  chunk(firstWarm, 0.25);
  assert.equal(starts.length, 1);
  assert.ok(!starts[0].node.stopped);
  audio.primeMix(level);
  const next = requests.findLast(({data}) => data.control?.prime);
  assert.notEqual(firstWarm.data.id, next.data.id);
  chunk(next);
  audio.ctx.currentTime += 0.3;
  audio.previewMix({...level, delta: -7});
  audio.cancelPrime();
  assert.equal(requests.filter(({data}) => data.control).length, 2);
  assert.ok(
    requests.some(
      ({data}) => data.type === 'clock' && data.id === next.data.id && data.time === audio.unwrapped,
    ),
  );
  assert.ok(
    requests.some(({data}) => data.type === 'fader' && data.id === next.data.id && data.delta === -7),
  );
  chunk(next, 0.25);
  assert.equal(starts.length, 2);
  assert.equal(audio.live.text, 'a');
  assert.ok(starts[0].node.stopped);
});

test('a fader grabbed beside a loop seam keeps the outgoing audio until the next downbeat is warm', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = 70;
  audio.offset = 73.65;
  audio.render(['a'], null, 74);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first);
  chunk(first, 0.25);
  audio.ctx.currentTime = starts[0].when + 0.01;
  audio.previewMix({part: 0, word: 'pan', delta: -21});
  const next = requests.find(({data}) => data.control);
  chunk(next);
  assert.equal(audio.incoming?.fader, true);
  assert.equal(starts.length, 2);
  assert.ok(!starts[0].node.stopped);
  chunk(next, 0.25);
  assert.equal(audio.live.fader, true);
  assert.equal(starts.length, 4);
  assert.ok(starts[0].node.stopped);
});

test('an interrupted device keeps the position and a closed context can reopen on the next Play', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 15;
  audio.render(['a'], null, 18);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first);
  const original = audio.ctx;
  original.currentTime = starts[0].when + 0.15;
  original.change('interrupted');
  assert.equal(audio.playing, false);
  assert.equal(audio.offset, 15.15);
  assert.equal(starts[0].node.stopped, true);
  original.change('running');
  assert.equal(audio.playing, false);
  chunk(first, 0.25);
  assert.equal(starts.length, 1);
  original.change('closed');
  await audio.play();
  assert.notEqual(audio.ctx, original);
  const next = requests.findLast(({data}) => data.type === 'load');
  assert.equal(next.data.from, 15.15);
  chunk(next);
  original.change('interrupted');
  assert.equal(audio.playing, true);
  assert.equal(starts.length, 2);
});

test('interruption stops both precomputed PCM and a share preview and preserves their buffers', async (t) => {
  const {audio, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  tick(1000);
  await audio.play();
  audio.ctx.currentTime = starts[0].when + 0.6;
  audio.ctx.change('interrupted');
  assert.equal(audio.playing, false);
  assert.equal(audio.time, 0.6);
  assert.equal(starts[0].node.stopped, true);
  await audio.listen('a');
  assert.equal(audio.previewing, true);
  audio.ctx.change('closed');
  assert.equal(audio.previewing, false);
  assert.equal(starts[1].node.stopped, true);
  await audio.play();
  assert.equal(audio.playing, true);
  assert.equal(starts.length, 3);
  assert.ok(Math.abs(starts[2].offset - 0.6) < 1e-6);
});

test('the needle and visible score follow the prior audible take through several queued device switches', async (t) => {
  const {audio, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  const views = [{model: 'left'}, {model: 'right'}];
  audio.render(['a', 'b'], null, 2, {views});
  for (let i = 0; i < 8; i++) tick();
  await audio.play();
  const zero = starts[0].when;
  audio.ctx.getOutputTimestamp = () => ({
    contextTime: audio.ctx.currentTime - 0.18,
    performanceTime: performance.now(),
  });
  audio.ctx.currentTime = zero + 0.48;
  audio.move({loop: false});
  audio.ctx.currentTime += 0.05;
  audio.move({loop: true});
  audio.ctx.currentTime += 0.05;
  audio.move({start: 2, end: 3, from: 2, take: 1});
  audio.ctx.currentTime += 0.05;
  assert.ok(
    Math.abs(audio.cursor - 0.45) < 0.005,
    'repeated switches cannot pin the needle to a future frame',
  );
  assert.equal(audio.display.view, views[0]);
  audio.ctx.currentTime = zero + 0.81;
  assert.equal(audio.display.view, views[1]);
  assert.ok(Math.abs(audio.cursor - 2.025) < 0.005);
  audio.pause();
  assert.equal(audio.display.view, undefined);
});

test('feedback follows the sounding take and never stamps a reused shortcut', async (t) => {
  const {audio, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  const texts = ['Verse', 'Answer'].map(name => 'v19.' + name + '/tempo=120/p:piano/A=chords:C,F;p:C4,D4');
  const pair = texts.map(text => performanceFor(text));
  audio.render(texts, null, 2, {views: pair.map(performance => ({performance}))});
  for (let i = 0; i < 8; i++) tick();
  await audio.play();
  const zero = starts[0].when;
  audio.ctx.getOutputTimestamp = () => ({
    contextTime: audio.ctx.currentTime - .18,
    performanceTime: performance.now(),
  });
  audio.ctx.currentTime = zero + .58;
  audio.move({start: 2, end: 3, from: 2, take: 1});
  audio.ctx.currentTime += .05;
  assert.equal(audio.take, 1);
  const cue = () => {
    const {take, title, time, bar} = feedbackCue(audio, pair);
    return [take, title, Math.floor(time), bar];
  };
  assert.deepEqual(cue(), [0, 'Verse', 0, 1]);
  pair[0] = performanceFor(texts[0].replace('Verse', 'Replacement'));
  assert.deepEqual(cue(), [-1, 'Verse', 0, 1]);
  audio.ctx.currentTime = zero + .81;
  assert.deepEqual(cue(), [1, 'Answer', 2, 2]);
  audio.pause();
  assert.deepEqual(cue(), [1, 'Answer', 2, 2]);
});

test('retrying a failed WAV restarts at zero with a fresh job and ignores late audio from the previous run', async (t) => {
  const {audio, requests, tick, errors, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  const first = tick(2000);
  await audio.play();
  const late = requests.shift();
  late.worker.onmessage({data: {id: first.id, error: 'output interrupted'}});
  assert.equal(errors.length, 1);
  assert.ok(audio.playing);
  assert.equal(audio.retry(), true);
  assert.equal(audio.retry(), false);
  const {id, text} = requests[0].data;
  assert.notEqual(id, first.id);
  assert.equal(text, 'a');
  late.worker.onmessage({data: {id: first.id, error: 'stale'}});
  assert.equal(errors.length, 1);
  tick(2000);
  tick(2000);
  assert.ok(audio.buffers[0].getChannelData(0).every((v) => v === id));
  assert.equal(starts.length, 1);
  assert.ok(!starts[0].node.stopped);
});

test('a failed initial renderer can be retried by pressing Play again', async (t) => {
  const {audio, requests, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  await audio.play();
  const {worker, data} = requests.shift();
  worker.onmessage({data: {id: data.id, error: 'bad first attempt'}});
  assert.equal(audio.pending, false);
  await audio.play();
  assert.ok(audio.pending);
  assert.equal(tick().text, 'a');
  assert.ok(audio.playing);
  assert.equal(starts.length, 1);
});

test('a trial blend keeps the original proposal ready to cancel on the same clock', async (t) => {
  const {audio, requests, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 1, {take: 1});
  while (requests.length) tick(1000);
  const saved = audio.jobs[1],
    pcm = audio.buffers[1];
  await audio.play();
  audio.ctx.currentTime = starts[1].when + 0.32;
  audio.render(['a', 'mix'], null, 1, {take: 1, preserve: true, hold: saved});
  assert.ok(audio.jobs.includes(saved));
  assert.equal(audio.takeCount, 2);
  assert.equal(tick(1000).text, 'mix');
  assert.equal(audio.heard.text, 'mix');
  assert.equal(starts.length, 3);
  const origin = audio.origin;
  audio.ctx.currentTime += 0.34;
  audio.render(['a', 'b'], null, 1, {take: 1, preserve: true});
  assert.equal(audio.heard, saved);
  assert.equal(audio.buffers[1], pcm);
  assert.equal(starts.length, 3);
  assert.equal(requests.length, 0);
  assert.equal(audio.origin, origin);
});

test('a cue loading when the prior song runs out still starts from the requested bar', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  await audio.seek(20);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first);
  audio.ctx.currentTime = starts[0].when + 0.15;
  audio.move({from: 3, loop: false});
  const cue = requests.find(({data}) => data.type === 'load' && data.from === 3);
  assert.ok(cue);
  audio.ctx.currentTime += 0.15;
  first.worker.onmessage({data: {id: first.data.id, type: 'end', at: 20.25}});
  assert.ok(audio.switching);
  chunk(cue);
  assert.equal(starts.length, 2);
  assert.ok(Number.isFinite(starts[1].when));
  assert.equal(audio.time, 3);
  assert.equal(audio.playing, true);
});

test('a malformed seek leaves a playing comparison untouched', async (t) => {
  const {audio, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 1);
  tick();
  await audio.play();
  for (const invalid of [-1, NaN, 1e90, Infinity, '3']) {
    await assert.rejects(audio.seek(invalid), RangeError);
    assert.equal(audio.playing, true);
    assert.equal(starts.length, 1);
    assert.ok(!starts[0].node.stopped);
  }
});

test('long takes stream a two-second loop from the start and switch without buffering the song', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  const views = [1799, 1799].map(seconds => ({performance: {seconds}}));
  audio.render(['a','b'], null, 2, {views});
  assert.equal(requests.length, 0, 'no background renders of the whole song');
  assert.ok(audio.canPlay(0));
  await audio.play();
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].data.loop, [0, 2]);
  chunk(requests[0]);
  assert.equal(starts.length, 1);
  audio.choose(1);
  const b = requests.find(({data}) => data.text === 'b');
  assert.ok(b);
  chunk(b);
  assert.equal(audio.heard, audio.jobs[1]);
  audio.ctx.currentTime = 0.5;
  audio.render(['new'], null, 2, {views:views.slice(0,1), preserve: true, remember: true});
  const next = requests.find(({data}) => data.text === 'new');
  assert.ok(next?.data.loop);
  chunk(next);
  assert.equal(audio.heard.text, 'new');
  assert.deepEqual(audio.buffers, [undefined, undefined]);
  assert.equal(audio.jobs.every(job => !job.buf), true);
  assert.deepEqual(errors, []);
});

test('a long shared cut with no timeline releases the prefix, streams, and cancels its own worker', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.stopPreview());
  class NoWholeSong {
    constructor() { throw new Error('tried to allocate the whole song'); }
  }
  const pcm = globalThis.AudioBuffer;
  globalThis.AudioBuffer = NoWholeSong;
  await audio.listen('long shared score');
  const first = requests.shift();
  const left = new Float32Array(44100);
  first.worker.onmessage({data: {id:first.data.id, offset:0, left, right:left, rate:44100, length:1802 * 44100}});
  assert.ok(requests.some(({data}) => data.id === first.data.id && data.discard));
  const live = requests.find(({data}) => data.type === 'load');
  assert.equal(live.data.text, 'long shared score');
  globalThis.AudioBuffer = pcm;
  await Promise.resolve();
  await Promise.resolve();
  chunk(live);
  assert.equal(starts.length, 1);
  assert.equal(audio.previewing, true);
  audio.stopPreview();
  assert.ok(live.worker.closed);
  assert.ok(starts[0].node.stopped);
  chunk(live, .25);
  assert.equal(starts.length, 1);
  assert.equal(audio.previewing, false);
  assert.deepEqual(errors, []);
});


test('a second take warms behind the live clock only with enough lead and cuts on the same sample', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  let tick;
  t.mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return null; });
  audio.render(['a', 'b'], null, 14);
  await audio.seek(6);
  await audio.play();
  const a = requests.find(({data}) => data.type === 'load');
  chunk(a);
  audio.ctx.currentTime = .16;
  tick();
  assert.equal(requests.some(({data}) => data.type === 'load' && data.text === 'b'), false);
  for (let i = 1; i < 5; i++) chunk(a, i / 4);
  tick();
  const reserve = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  assert.equal(reserve.data.from, 6.1);
  for (let i = 0; i < 5; i++) chunk(reserve, i / 4);
  assert.equal(starts.length, 5);
  audio.ctx.currentTime = .43751;
  tick();
  const origin = audio.live.contextTime(0);
  audio.choose(1);
  await Promise.resolve();
  const expected = audio.ctx.currentTime + .025 - origin;
  assert.ok(Math.abs(starts[5].when - origin - expected) <= .5 / 44100);
  assert.ok(Math.abs(audio.live.contextTime(0) - origin) < 1e-9);
  assert.equal(audio.heard, audio.jobs[1]);
  assert.equal(requests.filter(({data}) => data.type === 'load').length, 2);
  assert.deepEqual(errors, []);
});

test('a late reply or discard cannot resurrect an unheard proposal after an edit', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  let tick;
  t.mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return null; });
  audio.render(['a', 'b'], null, 10);
  await audio.seek(0);
  await audio.play();
  const a = requests.find(({data}) => data.type === 'load');
  for (let i = 0; i < 5; i++) chunk(a, i / 4);
  audio.ctx.currentTime = .31;
  tick();
  const reserve = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  chunk(reserve);
  audio.render(['a', 'later'], null, 10, {preserve:true});
  audio.choose(1);
  chunk(reserve, .25);
  await Promise.resolve();
  assert.equal(starts.length, 5);
  assert.equal(audio.heard, audio.jobs[0]);
  const fresh = requests.find(({data}) => data.type === 'load' && data.text === 'later');
  chunk(fresh);
  assert.equal(audio.heard, audio.jobs[1]);
  assert.equal(starts.length, 6);
  assert.deepEqual(errors, []);
});

test('browsing studies holds the sounding piece through two choices and starts at the new highlight', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['old'], null, 7);
  await audio.seek(34);
  await audio.play();
  const old = requests.find(({data}) => data.type === 'load');
  for (let i = 0; i < 4; i++) chunk(old, i / 4);
  audio.ctx.currentTime = .2;
  const prior = {start:0, end:7, loop:false};
  audio.render(['first'], null, 25, {audition:{prior, from:15}});
  assert.ok(audio.playing && audio.switching);
  const first = requests.find(({data}) => data.type === 'load' && data.text === 'first');
  assert.equal(first.data.from, 15);
  audio.render(['next'], null, 7, {audition:{prior:{start:15, end:25, loop:false}, from:3.5}});
  const next = requests.find(({data}) => data.type === 'load' && data.text === 'next');
  assert.ok(audio.playing && audio.switching);
  assert.equal(next.worker, old.worker);
  assert.equal(next.data.from, 3.5);
  chunk(first);
  assert.equal(starts.length, 4);
  assert.ok(!starts[0].node.stopped);
  audio.ctx.currentTime = .45;
  assert.ok(Math.abs(audio.time - 34.39) < 1e-8);
  chunk(next);
  assert.equal(starts.length, 5);
  assert.equal(starts[4].when, .45 + .025);
  assert.ok(Math.abs(audio.live.contextTime(3.5) - starts[4].when) < 1e-9);
  assert.equal(audio.heard, audio.jobs[0]);
  assert.equal(audio.switching, false);
  assert.deepEqual(errors, []);
});

test('pause while browsing retires a sounding PCM loop and cancels the next piece at its cue', async (t) => {
  const {audio, requests, starts, tick, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['old'], null, 1);
  tick();
  await audio.play();
  audio.ctx.currentTime = 3.84;
  const prior = {loop:true, start:0, end:1};
  const time = audio.time;
  audio.render(['new'], null, 27, {audition:{prior, from:18}});
  const next = requests.find(({data}) => data.type === 'load');
  assert.equal(audio.time, time);
  assert.equal(next.data.from, 18);
  assert.equal(next.data.loop, undefined);
  assert.equal(starts.length, 1);
  audio.pause();
  chunk(next);
  assert.equal(audio.time, 18);
  assert.equal(starts.length, 1);
  assert.deepEqual(errors, []);
});

test('a slow audio allocation leaves the old stream on the clock until B can cover the switch', async (t) => {
  const {audio, starts, requests, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 10);
  await audio.seek(5);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  for (let i = 0; i < 6; i++) chunk(first, i * .25);
  const origin = audio.live.contextTime(0);
  audio.ctx.currentTime = .4;
  audio.choose(1);
  const next = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  const make = audio.ctx.createBuffer.bind(audio.ctx);
  t.mock.method(audio.ctx, 'createBuffer', (...args) => {
    audio.ctx.currentTime += .15;
    audio.ctx.createBuffer = make;
    return make(...args);
  });
  const left = Float32Array.from({length: 11025}, (_, i) => i + 1);
  next.worker.onmessage({
    data: {id: next.data.id, type: 'chunk', at: next.data.from, left, right: left, levels: []},
  });
  assert.equal(audio.heard, audio.jobs[0]);
  assert.equal(starts[0].node.stopped, undefined);
  chunk(next, .25);
  const cut = audio.clocks.at(-1);
  assert.equal(audio.heard, audio.jobs[1]);
  assert.ok(cut.when > audio.ctx.currentTime);
  assert.ok(Math.abs(audio.live.contextTime(0) - origin) < 1e-8);
  assert.ok(Math.abs(starts[6].when - cut.when) <= .5 / 44100);
  assert.ok(Math.abs(starts[6].offset + next.data.from - (cut.when - origin)) <= 1 / 44100);
  const capture = audio.live.captureLoop(next.data.from + .24, .04);
  assert.equal(capture.getChannelData(0).at(-1), Math.round(.24 * 44100));
  assert.deepEqual(errors, []);
});

test('moving a cached loop waits for the last copy before fading the first one', async (t) => {
  const {audio, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 1);
  for (let i = 0; i < 8; i++) tick();
  await audio.play();
  audio.ctx.currentTime = .51;
  const make = audio.ctx.createBuffer.bind(audio.ctx);
  t.mock.method(audio.ctx, 'createBuffer', (...args) => {
    audio.ctx.currentTime += .09;
    return make(...args);
  });
  audio.move({start: 2, end: 3, from: 2, take: 1});
  assert.equal(starts.length, 4);
  const when = starts[2].when;
  assert.ok(when > audio.ctx.currentTime);
  assert.equal(starts[3].when, when);
  assert.equal(starts[0].node.output.gain.events.at(-2).when, when);
  assert.equal(audio.time, 2);
  assert.equal(audio.clocks.at(-1).when, when);
});

test('a failed audio allocation while staging B leaves A audible', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 10);
  await audio.seek(5);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first);
  audio.choose(1);
  const next = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  const failure = new RangeError('Buffer too large');
  t.mock.method(audio.ctx, 'createBuffer', () => { throw failure; });
  chunk(next);
  await Promise.resolve();
  assert.deepEqual(errors, [failure]);
  assert.equal(audio.heard, audio.jobs[0]);
  assert.ok(audio.playing);
  assert.equal(starts[0].node.stopped, undefined);
  assert.equal(audio.switching, true);
  assert.equal(audio.switchFailed, true);
  assert.ok(!audio.jobs[1].error, 'export can finish separately');
  audio.choose(1);
  assert.equal(audio.switching, true);
  assert.equal(audio.switchFailed, false);
});

test('a sleeping tab resumes at the last delivered frame even when B arrives before A recovers', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  let tick;
  t.mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return null; });
  const views = ['A', 'B'].map(id => ({id, performance: {seconds: 1799}}));
  audio.render(['a', 'b'], null, 2, {views});
  await audio.seek(1200);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  for (let i = 0; i < 9; i++) chunk(first, i / 4);
  const frontier = 1202.25;
  audio.ctx.currentTime = 120.15;
  audio.ctx.getOutputTimestamp = () => ({
    contextTime: audio.ctx.currentTime - .04,
    performanceTime: performance.now(),
  });
  tick();
  const clock = requests.findLast(({data}) => data.type === 'clock' && data.id === first.data.id);
  assert.equal(clock.data.time, frontier);
  assert.equal(audio.display.time, frontier);
  assert.equal(audio.time, frontier);
  audio.choose(1);
  const next = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  assert.equal(next.data.from, frontier);
  chunk(next);
  assert.equal(audio.heard, audio.jobs[1]);
  assert.equal(starts.length, 10);
  const when = starts[9].when;
  assert.ok(when > audio.ctx.currentTime);
  assert.ok(Math.abs(audio.live.contextTime(frontier) - when) < 1e-8);
  assert.equal(audio.display.time, frontier);
  chunk(first, 2.25);
  assert.equal(starts.length, 10);
  audio.ctx.currentTime = when + .1;
  assert.ok(Math.abs(audio.time - frontier - .1) < 1e-8);
  assert.deepEqual(errors, []);
});

test('resuming a late stream holds its clock until the next sample, including on device interruption', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 12);
  await audio.seek(80);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first);
  audio.ctx.currentTime = 1.8;
  assert.equal(audio.time, 80.25);
  chunk(first, .25);
  assert.equal(audio.time, 80.25);
  audio.ctx.currentTime = starts[1].when + .1;
  assert.ok(Math.abs(audio.time - 80.35) < 1e-8);
  audio.ctx.currentTime += 8;
  audio.ctx.change('interrupted');
  assert.equal(audio.playing, false);
  assert.equal(audio.offset, 80.5);
  assert.deepEqual(errors, []);
});

test('a short final cue takes over the old loop even when the whole tail is shorter than the guard', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  let tick;
  t.mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return null; });
  audio.render(['a'], null, 10);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first, 0, 2);
  audio.ctx.currentTime = .31;
  await audio.seek(59.94);
  const cue = requests.find(({data}) => data.type === 'load' && data.from === 59.94);
  chunk(cue, 0, .06);
  assert.equal(starts.length, 1);
  cue.worker.onmessage({data: {id: cue.data.id, type: 'end', at: 60}});
  assert.equal(starts.length, 2);
  assert.equal(starts[0].node.stopped, true);
  assert.equal(audio.switching, false);
  assert.equal(audio.time, 59.94);
  audio.ctx.currentTime = starts[1].when + .07;
  tick();
  assert.equal(audio.playing, false);
  assert.equal(audio.time, 0);
  assert.deepEqual(errors, []);
});

test('releasing the last loop cannot leave it playing after the final frame passes during warm-up', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 99;
  audio.render(['a'], null, 100);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first, 0, 5);
  audio.ctx.currentTime = .99;
  audio.move({loop: false});
  const cue = requests.find(({data}) => data.type === 'load' && !data.loop);
  audio.ctx.currentTime = 3.3;
  chunk(cue, 0, 2.07);
  cue.worker.onmessage({data: {id: cue.data.id, type: 'end', at: 102}});
  assert.equal(starts.length, 1);
  assert.equal(starts[0].node.stopped, true);
  assert.equal(audio.switching, false);
  assert.equal(audio.playing, false);
  assert.equal(audio.time, 0);
  assert.deepEqual(errors, []);
});

for (const cached of [false, true]) for (const failureFirst of [false, true]) {
  test('a failed cue ' + (failureFirst ? 'before' : 'after') + ' the prior ' + (cached ? 'cached' : 'streaming') + ' song ends leaves no phantom playback', async (t) => {
    const {audio, requests, starts, errors, tick} = fixture(t);
    t.after(() => audio.pause());
    audio.loop = false;
    audio.render(['old'], null, 1);
    if (cached) for (let i = 0; i < 4; i++) tick();
    else await audio.seek(20);
    await audio.play();
    const old = requests.find(({data}) => data.type === 'load');
    if (!cached) chunk(old);
    audio.ctx.currentTime = starts[0].when + (cached ? 3.9 : .15);
    const prior = {loop: false, start: 0, end: 1};
    audio.render(['new'], null, 12, {audition: {prior, from: 3}});
    const cue = requests.find(({data}) => data.type === 'load' && data.from === 3);
    const fail = () => cue.worker.onmessage({data: {id: cue.data.id, type: 'error', message: 'Could not read cue'}});
    if (failureFirst) {
      fail();
      assert.ok(audio.playing);
      assert.equal(starts[0].node.stopped, undefined);
    }
    audio.ctx.currentTime += .15;
    if (cached) starts[0].node.onended?.();
    else old.worker.onmessage({data: {id: old.data.id, type: 'end', at: 20.25}});
    if (!failureFirst) {
      assert.equal(audio.playing, false);
      assert.equal(audio.pending, true);
      assert.equal(audio.time, 3);
      fail();
    }
    assert.equal(errors.length, 1);
    assert.equal(audio.playing, false);
    assert.equal(audio.switching, false);
    assert.equal(audio.pending, false);
    assert.equal(audio.time, 3);
    chunk(cue);
    assert.equal(starts.length, 1);
    await audio.play();
    const retry = requests.findLast(({data}) => data.type === 'load');
    assert.equal(retry.data.from, 3);
    chunk(retry);
    assert.ok(audio.playing);
    assert.equal(audio.live.text, 'new');
  });
}

test('an incoming take behind the clock only allocates audio buffers for playable slices', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a', 'b'], null, 12);
  await audio.seek(43);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first, 0, 6);
  const origin = audio.live.contextTime(0);
  audio.ctx.currentTime = .26;
  audio.choose(1);
  const next = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  const allocations = t.mock.method(audio.ctx, 'createBuffer');
  audio.ctx.currentTime += 4.16;
  for (let i = 0; i < 16; i++) chunk(next, i / 4);
  assert.equal(allocations.mock.callCount(), 0);
  assert.equal(starts.length, 1);
  assert.equal(audio.heard, audio.jobs[0]);
  chunk(next, 4);
  chunk(next, 4.25);
  assert.equal(allocations.mock.callCount(), 2);
  assert.equal(starts.length, 3);
  assert.equal(audio.heard, audio.jobs[1]);
  assert.ok(Math.abs(audio.live.contextTime(0) - origin) < 1e-8);
  assert.deepEqual(errors, []);
});

test('releasing a fader near a loop seam warms the next downbeat before starting a second renderer', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.offset = audio.start = 70;
  audio.render(['a'], null, 73.6, {views: [{performance: {seconds: 235}}]});
  await audio.play();
  const loads = () => requests.filter(({data}) => data.type === 'load');
  const [first] = loads();
  chunk(first, 0, 2.25);
  audio.ctx.currentTime = .26;
  audio.previewMix({part: 0, word: 'vol', delta: -5});
  const drag = loads()[1];
  chunk(drag);
  chunk(drag, .25, 1.91);
  audio.ctx.currentTime = 2.36;
  assert.equal(audio.live.fader, true);
  audio.endMix();
  assert.equal(requests.filter(({data}) => data.type === 'settle').length, 1);
  chunk(drag, 2.16, .77);
  assert.ok(audio.live.bufferedTo > audio.unwrapped + .8);
  assert.equal(loads().length, 2);
  assert.equal(starts.at(-1).node.stopped, undefined);
  chunk(drag, 2.93, .47);
  const next = loads()[2];
  assert.ok(next);
  assert.equal(next.data.from, audio.unwrapped);
  chunk(next);
  assert.equal(audio.live.fader, false);
  assert.deepEqual(errors, []);
});

function pausedCue(t) {
  const state = fixture(t), {audio} = state;
  const previous = globalThis.document, page = new EventTarget(), timers = [];
  globalThis.document = page;
  t.after(() => {
    audio.pause();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  t.mock.method(globalThis, 'setTimeout', (run, delay) => {
    const handle = {run, delay};
    timers.push(handle);
    return handle;
  });
  t.mock.method(globalThis, 'clearTimeout', (handle) => { handle.cancelled = true; });
  const views = ['a', 'b'].map(() => ({performance: {seconds: 225}}));
  audio.render(['a', 'b'], null, 184, {views});
  audio.move({from: 162, loop: false});
  return {...state, page, timers};
}

test('a paused cue prepares only the last selection and transfers once after Play', async (t) => {
  const {audio, requests, starts, timers, page, errors} = pausedCue(t);
  audio.preparePlay();
  const first = timers.at(-1);
  audio.move({from: 170});
  audio.preparePlay();
  audio.preparePlay();
  assert.equal(timers.length, 2);
  assert.ok(first.cancelled);
  first.run();
  assert.equal(requests.length, 0);
  const warm = timers.at(-1);
  warm.run();
  assert.equal(requests[0].data.from, 170);
  const expiry = timers.at(-1);
  assert.ok(warm.delay > 0 && expiry.delay > warm.delay);
  chunk(requests[0]);
  assert.equal(audio.ctx, undefined);
  assert.equal(audio.pending, false);
  assert.equal(audio.playing, false);
  assert.equal(starts.length, 0);
  await audio.play();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.ok(expiry.cancelled);
  expiry.run();
  assert.equal(requests.filter((x) => x.data.type === 'load').length, 1);
  assert.equal(starts.length, 1);
  assert.ok(audio.playing && !requests[0].worker.closed);
  assert.equal(audio.time, 170);
  page.hidden = false;
  audio.previewSound('tone');
  const count = timers.length;
  audio.preparePlay();
  assert.equal(timers.length, count, 'a sound gesture cannot prime another cue');
  audio.pause();
  chunk(requests[0], 0.25);
  assert.equal(starts.length, 1);
  assert.deepEqual(errors, []);
});

test('a paused cue can expire while the audio device is waiting to resume', async (t) => {
  const {audio, requests, starts, timers} = pausedCue(t);
  audio.preparePlay();
  timers.at(-1).run();
  chunk(requests[0]);
  let wake;
  audio.ctx = new AudioContext();
  audio.ctx.resume = () => new Promise((resolve) => { wake = resolve; });
  const play = audio.play();
  timers.at(-1).run();
  assert.ok(requests[0].worker.closed);
  audio.pause();
  wake();
  await play;
  assert.equal(starts.length, 0);
  assert.equal(audio.pending, false);
});

test('a paused cue expires or closes immediately on hide, changing the take, or stopping', (t) => {
  const {audio, requests, starts, page, timers} = pausedCue(t);
  audio.move({from: 0});
  audio.preparePlay();
  assert.equal(timers.length, 0, 'a streamed opening also waits for Play');
  audio.move({from: 162});
  page.hidden = true;
  audio.preparePlay();
  assert.equal(timers.length, 0);
  for (const cancel of [
    () => timers.at(-1).run(),
    () => { page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); },
    () => audio.choose(1),
    () => audio.pause(),
  ]) {
    page.hidden = false;
    audio.preparePlay();
    timers.at(-1).run();
    const load = requests.at(-1);
    assert.equal(load.data.type, 'load');
    assert.ok(!load.worker.closed);
    chunk(load);
    cancel();
    assert.ok(load.worker.closed);
    chunk(load, 0.25);
  }
  assert.equal(starts.length, 0);
  assert.equal(audio.ctx, undefined);
});

test('a paused cue yields to a nearly ready export without keeping a second worker', async (t) => {
  const {audio, requests, starts, tick, timers} = pausedCue(t);
  audio.render(['ordinary'], null, 10);
  audio.move({start: 6, end: 10, loop: true, from: 6});
  audio.preparePlay();
  timers.at(-1).run();
  const reserve = requests.pop();
  chunk(reserve);
  for (let i = 0; i < 6; i++) tick(12000);
  await audio.play();
  assert.ok(reserve.worker.closed);
  assert.ok(audio.pending);
  assert.equal(starts.length, 0);
  for (let i = 0; i < 4; i++) tick(12000);
  assert.ok(audio.playing);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].node.buffer.duration, 4);
});

test('a paused cue skips a normal opening and a blocked worker can retry on Play', async (t) => {
  const {audio, requests, starts, errors, timers} = pausedCue(t);
  audio.render(['ordinary'], null, 12);
  await audio.seek(0);
  audio.preparePlay();
  assert.equal(timers.length, 0);
  await audio.seek(16);
  const Worker = globalThis.Worker;
  globalThis.Worker = class { constructor() { throw new Error('Worker unavailable'); } };
  audio.preparePlay();
  timers.at(-1).run();
  globalThis.Worker = Worker;
  assert.deepEqual(errors, []);
  await audio.play();
  chunk(requests.find((x) => x.data.type === 'load'));
  assert.equal(starts.length, 1);
  assert.ok(audio.playing);
});

// Studio asks for a cue after a seek, a selection, an edit, and a pause.
// Each slice carries the number in its score's name so a test can tell
// which score a started buffer came from.
function tagged({worker, data}, delta = 0) {
  const left = new Float32Array(11025).fill(Number(data.text.slice(1)));
  worker.onmessage?.({data: {id: data.id, type: 'chunk', at: data.from + delta, left, right: left, levels: []}});
}
const tagOf = (start) => start.node.buffer.getChannelData(0)[0];

test('a pause can prepare the position Play resumes from without sounding', async (t) => {
  const {audio, requests, starts, timers, errors} = pausedCue(t);
  const views = ['v1', 'v2'].map(() => ({performance: {seconds: 225}}));
  audio.render(['v1', 'v2'], null, 184, {views});
  audio.move({from: 162, loop: false});
  const loads = () => requests.filter((x) => x.data.type === 'load');
  await audio.play();
  tagged(loads()[0]);
  assert.ok(audio.playing);
  assert.equal(starts.length, 1);
  audio.ctx.currentTime += 0.2;
  const resume = audio.time;
  assert.ok(resume > 162 && resume < 162.25);
  audio.pause();
  assert.ok(loads()[0].worker.closed);
  audio.preparePlay(0);
  assert.equal(timers.at(-1).delay, 0, 'a pause has no selection to wait for');
  assert.equal(loads().length, 1);
  timers.at(-1).run();
  assert.equal(timers.at(-1).delay, 8000);
  const prepared = loads()[1];
  assert.equal(prepared.data.from, resume);
  assert.equal(prepared.data.text, 'v1');
  tagged(prepared);
  tagged(loads()[0], 0.25);
  assert.equal(starts.length, 1, 'nothing sounds until Play');
  assert.equal(audio.playing || audio.pending, false);
  await audio.play();
  assert.equal(loads().length, 2, 'Play takes the prepared audio without another request');
  assert.equal(starts.length, 2);
  assert.ok(audio.playing && !prepared.worker.closed);
  assert.equal(audio.time, resume);
  assert.deepEqual(errors, []);
});

test('an edit at rest closes the prepared cue, and Play takes the edited score prepared after it', async (t) => {
  const {audio, requests, starts, timers, errors} = pausedCue(t);
  const views = ['v1', 'v2'].map(() => ({performance: {seconds: 225}}));
  const loads = () => requests.filter((x) => x.data.type === 'load');
  audio.render(['v1', 'v2'], null, 184, {views});
  audio.move({from: 162, loop: false});
  audio.preparePlay();
  timers.at(-1).run();
  const old = loads()[0];
  tagged(old);
  audio.render(['v3', 'v2'], null, 184, {views});
  audio.offset = 162;
  assert.ok(old.worker.closed, 'the prepared audio belongs to the previous score');
  audio.preparePlay();
  timers.at(-1).run();
  const next = loads()[1];
  assert.equal(next.data.text, 'v3');
  assert.equal(next.data.from, 162);
  tagged(old, 0.25);
  tagged(next);
  assert.equal(starts.length, 0);
  assert.equal(audio.ctx, undefined);
  await audio.play();
  assert.equal(loads().length, 2);
  assert.equal(starts.length, 1);
  assert.equal(tagOf(starts[0]), 3);
  assert.ok(audio.playing);
  assert.deepEqual(errors, []);
});

test('edits, seeks, pauses, and late slices in any order never start stale audio or sound before Play', async (t) => {
  const {audio, requests, starts, timers, errors} = pausedCue(t);
  const views = ['v1', 'v2'].map(() => ({performance: {seconds: 225}}));
  let version = 1, seed = 20261218, heard = 0, asked = false;
  const random = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * n);
  };
  const edit = () => {
    audio.render(['v' + ++version, 'v2'], null, 184, {views});
    audio.offset = 1 + random(180);
    asked = false;
  };
  const sent = new Map();
  const steps = [
    edit,
    () => { if (!audio.playing && !audio.pending) audio.move({from: 1 + random(180), loop: false}); },
    () => audio.preparePlay(),
    () => audio.preparePlay(),
    () => {
      const waiting = timers.filter((timer) => !timer.cancelled && !timer.ran && (timer.delay === 240 || timer.delay === 8000));
      const timer = waiting[random(waiting.length)];
      if (timer) { timer.ran = true; timer.run(); }
    },
    // Any worker can answer late, including one that was closed.
    () => {
      const loads = requests.filter((x) => x.data.type === 'load');
      const load = loads[loads.length - 1 - random(Math.min(3, loads.length))];
      if (!load) return;
      const count = sent.get(load) ?? 0;
      sent.set(load, count + 1);
      tagged(load, count / 4);
    },
    async () => { asked = true; await audio.play(); },
    () => { audio.pause(); asked = false; },
  ];
  edit();
  for (let i = 0; i < 4000; i++) {
    await steps[random(steps.length)]();
    if (!asked) assert.equal(starts.length, heard, 'audio started without Play at step ' + i);
    for (const start of starts.slice(heard))
      assert.equal(tagOf(start), version, 'a previous score started at step ' + i);
    heard = starts.length;
    if (audio.ctx) audio.ctx.currentTime += 0.01;
  }
  assert.ok(heard > 50, 'the walk reached playback ' + heard + ' times');
  assert.deepEqual(errors, []);
});

test('a cold monitor plays the rendered opening once and joins the live stream on the next frame', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  let tick;
  t.mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return null; });
  audio.render(['a', 'b'], null, 8);
  await audio.seek(0);
  const rate = 44100;
  const left = Float32Array.from({length: 4 * rate}, (_, i) => i);
  const right = left.map((x) => -x);
  for (let offset = 0; offset < left.length; offset += rate) {
    const {worker, data} = requests.shift();
    worker.onmessage({data: {id:data.id, offset, rate, length:8 * rate,
      left:left.subarray(offset, offset + rate), right:right.subarray(offset, offset + rate)}});
  }
  const cancelled = audio.play();
  queueMicrotask(() => audio.pause());
  await cancelled;
  assert.equal(starts.length, 0, 'pause can cancel the queued opening');
  await audio.play();
  const live = requests.findLast((x) => x.data.type === 'load');
  assert.ok(audio.playing);
  assert.equal(audio.live.bufferedTo, 1.5);
  assert.deepEqual(audio.live.levels, []);
  // Let the second renderer take more than two seconds to catch up.
  for (const time of [0.16, 1.41]) {
    audio.ctx.currentTime = time;
    tick();
  }
  assert.equal(requests.some((x) => x.data.type === 'load' && x.data.text === 'b'), false);
  assert.equal(audio.live.bufferedTo, 3);
  for (let i = 0; i < 12; i++) {
    const {buffer} = starts[i].node;
    assert.equal(buffer.duration, 0.25);
    assert.deepEqual(buffer.data[0], left.subarray(i * rate / 4, (i + 1) * rate / 4));
    assert.deepEqual(buffer.data[1], right.subarray(i * rate / 4, (i + 1) * rate / 4));
    chunk(live, i / 4);
  }
  assert.equal(starts.length, 12);
  chunk(live, 3);
  audio.ctx.currentTime = 2.16;
  tick();
  assert.equal(starts.length, 13);
  assert.equal(starts.at(-1).when, starts[0].when + 3);
  assert.equal(audio.live.bufferedTo, 3.25);
  audio.pause();
  chunk(live, 3.25);
  await audio.seek(0.5);
  await audio.play();
  assert.equal(starts.length, 13, 'a seek gets its own room history');
  assert.deepEqual(errors, []);
});

test('a sound gesture can replace a running loop without changing the WAV or the selected take', async t => {
  const {audio, requests, tick, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['dry'], null, 1);
  tick(1000);
  await audio.play();
  const first = starts[0].node, saved = audio.buffers[0];
  const loads = () => requests.filter(r => r.data.type === 'load');
  audio.previewSound('wet');
  assert.equal(loads()[0].data.text,'wet');
  assert.equal(first.stopped,undefined);
  audio.previewSound('wetter');
  chunk(loads()[0]);
  assert.equal(first.stopped,undefined);
  chunk(loads()[1]);
  assert.ok(first.stopped && audio.playing);
  assert.equal(audio.live.text,'wetter');
  assert.equal(audio.jobs[0].text,'dry');
  assert.equal(audio.switching,false);
  assert.equal(audio.buffers[0],saved);
  audio.endSound();
  assert.equal(audio.live,null);
  assert.equal(audio.currentNode[0].buffer.length,1000);
  assert.ok(audio.playing);
  assert.deepEqual(errors,[]);
});

test('a sound preview can finish warming after commit and keeps clock and view through an agent reply', async t => {
  const {audio,requests,errors} = fixture(t);
  t.after(() => audio.pause());
  const view = {performance:{seconds:235}};
  audio.render(['a'],null,15,{views:[view]});
  const loads = () => requests.filter(r => r.data.type === 'load');
  await audio.play();
  chunk(loads()[0],0,1);
  audio.ctx.currentTime = .2;
  audio.previewSound('tone');
  audio.render(['a','b'],null,15,{views:[view,view],preserve:true,keepPreview:true});
  const edited = {performance:{seconds:235}};
  audio.render(['tone','b'],null,15,{views:[edited,view],preserve:true});
  audio.endSound();
  assert.equal(loads().length,2);
  chunk(loads()[1],0,1);
  assert.ok(audio.playing && !audio.switching);
  assert.equal(audio.display.view,edited);
  assert.equal(audio.live.text,'tone');
  audio.previewSound('temporary');
  const canceled = loads().at(-1);
  assert.equal(canceled.data.text,'temporary');
  audio.choose(1);
  chunk(canceled,0,1);
  assert.equal(audio.live.text,'tone');
  const other = loads().at(-1);
  assert.equal(other.data.text,'b');
  chunk(other,0,1);
  assert.equal(audio.live.text,'b');
  assert.deepEqual(errors,[]);
});

test('canceling a held sound restores the original stream across a loop without rerendering', async t => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  const view = {performance:{seconds:235}};
  audio.render(['dry'], null, 114, {views:[view]});
  audio.start = audio.offset = 113.4;
  const original = audio.jobs[0];
  const loads = () => requests.filter(r => r.data.type === 'load');
  await audio.play();
  for (let i = 0; i < 8; i++) chunk(loads()[0], i / 4);
  const origin = audio.live.contextTime(0);
  audio.ctx.currentTime = .2;
  audio.previewSound('wet');
  for (let i = 0; i < 6; i++) chunk(loads()[1], i / 4);
  assert.equal(audio.live.text, 'wet');
  audio.render(['dry', 'reply'], null, 114, {views:[view, view], preserve:true, keepPreview:true});
  audio.ctx.currentTime = .891;
  const first = starts.length;
  audio.endSound();
  await Promise.resolve();
  assert.equal(audio.live.text, 'dry');
  assert.equal(loads().length, 2);
  assert.equal(audio.heard, original);
  assert.equal(audio.display.view, view);
  assert.equal(audio.take, 0);
  assert.equal(audio.switching, false);
  assert.ok(Math.abs(starts[first].when - .916) <= .5 / 44100);
  assert.ok(Math.abs(audio.live.contextTime(0) - origin) < 1e-9);
  assert.deepEqual(errors, []);
});

test('a take change supersedes a sound cancellation even before its first returned slice', async t => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  const view = {performance:{seconds:235}};
  audio.render(['dry', 'reply'], null, 114, {views:[view, view]});
  audio.start = audio.offset = 113.4;
  const loads = () => requests.filter(r => r.data.type === 'load');
  await audio.play();
  const dry = loads()[0];
  chunk(dry, 0, 1);
  audio.ctx.currentTime = .2;
  audio.previewSound('wet');
  chunk(loads()[1], 0, 1);
  audio.ctx.currentTime = .38;
  const first = starts.length;
  audio.endSound();
  audio.choose(1);
  await Promise.resolve();
  chunk(dry, 1);
  assert.equal(starts.length, first);
  assert.equal(audio.live.text, 'wet');
  const reply = loads().at(-1);
  assert.equal(reply.data.text, 'reply');
  assert.equal(loads().length, 3);
  chunk(reply, 0, 1);
  assert.equal(audio.live.text, 'reply');
  assert.equal(audio.heard, audio.jobs[1]);
  assert.deepEqual(errors, []);
});

async function movingSound(t) {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  const view = {performance:{seconds:235}};
  audio.render(['dry'], null, 114, {views:[view]});
  audio.start = audio.offset = 113.4;
  const loads = () => requests.filter(r => r.data.type === 'load');
  await audio.play();
  const dry = loads()[0];
  for (let i = 0; i < 8; i++) chunk(dry, i / 4);
  const origin = audio.live.contextTime(0);
  audio.ctx.currentTime = .2;
  audio.previewSound('wet');
  const wet = loads()[1];
  for (let i = 0; i < 8; i++) chunk(wet, i / 4);
  audio.ctx.currentTime = .46;
  const gain = audio.live.output.gain;
  audio.previewSound('wetter');
  await Promise.resolve();
  const next = loads().at(-1);
  assert.equal(next.data.text, 'wetter');
  return {audio, loads, requests, starts, errors, gain, wet, next, origin};
}

test('successive sounds keep the score ready without a third renderer or a cut to a silent deck', async t => {
  const {audio, loads, requests, errors, gain, wet, next, origin} = await movingSound(t);
  const stopped = requests.find(r => r.data.type === 'stop' && r.data.id === wet.data.id);
  assert.ok(stopped && requests.indexOf(stopped) < requests.indexOf(next));
  assert.equal(audio.clocks.length, 2);
  assert.ok(gain.events.at(-1).when > 1);
  audio.ctx.currentTime = .68;
  for (let i = 0; i < 6; i++) chunk(next, i / 4);
  assert.equal(audio.live.text, 'wetter');
  assert.ok(Math.abs(gain.events.at(-1).when - .713) < 1e-9);
  audio.ctx.currentTime = .86;
  audio.endSound();
  await Promise.resolve();
  assert.equal(audio.live.text, 'dry');
  assert.equal(loads().length, 3);
  assert.ok(Math.abs(audio.live.contextTime(0) - origin) < 1e-9);
  assert.deepEqual(errors, []);
});

test('canceling while a second sound warms fades the prior preview on this clock', async t => {
  const {audio, loads, starts, errors, gain, wet, next, origin} = await movingSound(t);
  audio.ctx.currentTime = .52;
  const count = starts.length;
  audio.endSound();
  chunk(wet, 2);
  chunk(next);
  await Promise.resolve();
  assert.equal(audio.live.text, 'dry');
  assert.equal(loads().length, 3);
  assert.equal(starts.length, count);
  assert.equal(gain.events.at(-1).value, 0);
  assert.equal(audio.live.output.gain.events.at(-1).value, 1);
  for (const g of [gain, audio.live.output.gain])
    assert.ok(Math.abs(g.events.at(-1).when - .553) < 1e-9);
  assert.ok(Math.abs(audio.live.contextTime(0) - origin) < 1e-9);
  assert.deepEqual(errors, []);
});

test('equal scores keep independent gains and feedback through a review and a change of take', async t => {
  const {audio,requests,tick,errors} = fixture(t);
  t.after(() => audio.pause());
  const texts = ['A','B','B'];
  const views = texts.map((_,i) => ({performance:{index:i}}));
  audio.render(texts,null,2,{take:1,views});
  while (requests.length) tick();
  await audio.play();
  const gain = () => audio.nodes.map(node=>node?.[1].gain.value);
  assert.deepEqual(gain(),[0,.9,0]);
  const original = audio.nodes.slice();
  audio.render(texts,null,2,{take:0,preserve:true,views});
  assert.equal(requests.length,0);
  assert.deepEqual(gain(),[.9,0,0]);
  audio.choose(1);
  assert.deepEqual(gain(),[0,.9,0]);
  assert.equal(audio.heard.view,views[1]);
  audio.choose(2);
  assert.deepEqual(gain(),[0,0,.9]);
  assert.equal(audio.heard.view,views[2]);
  assert.equal(audio.nodes[2],original[2]);
  assert.deepEqual(errors,[]);
});

test('a second slot can reuse completed PCM but cannot borrow an unfinished render', t => {
  const {audio,requests,tick} = fixture(t);
  audio.render(['A','B'],null,2);
  tick();
  tick();
  tick();
  assert.equal(audio.jobs[1].frames,1000);
  audio.render(['A','B','B'],null,2,{preserve:true});
  assert.equal(new Set(audio.jobs).size,3);
  assert.notEqual(audio.jobs[1].buf,audio.jobs[2].buf);
  while (requests.length) tick();
  assert.ok(audio.buffers.every(Boolean));
  const done = audio.buffers[1];
  audio.render(['A','B'],null,2,{preserve:true});
  audio.render(['A','B','B'],null,2,{preserve:true});
  assert.equal(new Set(audio.jobs).size,3);
  assert.equal(audio.buffers[1],done);
  assert.equal(audio.buffers[2],done);
  assert.equal(requests.length,0);
});

for (const early of [true, false]) {
  test('a cached song ends ' + (early ? 'before' : 'after') + ' a successful cue without cancelling it', async t => {
    const {audio, tick, requests, errors, starts} = fixture(t);
    t.after(() => audio.pause());
    audio.loop = false;
    audio.render(['old'], null, 1);
    for (let i = 0; i < 4; i++) tick();
    await audio.play();
    const finished = starts[0].node.onended;
    audio.ctx.currentTime = 3.85;
    audio.render(['new'], null, 12, {audition:{prior:{loop:false, start:0, end:1}, from:3}});
    const cue = requests.find(({data}) => data.type === 'load' && data.from === 3);
    if (early) {
      audio.ctx.currentTime = 4.05;
      finished();
      assert.equal(audio.pending, true);
      assert.equal(audio.playing, false);
      assert.equal(audio.time, 3);
    }
    chunk(cue);
    audio.ctx.currentTime = 4.1;
    finished();
    assert.equal(audio.pending, false);
    assert.equal(audio.playing, true);
    assert.equal(audio.switching, false);
    assert.equal(audio.live.text, 'new');
    assert.deepEqual(errors, []);
  });
}

test('a cached song returns to the start without a drawing callback', async t => {
  const {audio, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.loop = false;
  audio.render(['old'], null, 1);
  for (let i = 0; i < 4; i++) tick();
  await audio.play();
  const finished = starts[0].node.onended;
  audio.ctx.currentTime = 4.1;
  finished();
  assert.equal(audio.playing, false);
  assert.equal(audio.time, 0);
  await audio.play();
  finished();
  assert.equal(audio.playing, true);
  assert.equal(starts.length, 2);
});

for (const method of ['choose', 'edit', 'reorder']) {
  test('a muted take that ended first cannot restart the clock on ' + method, async t => {
    const {audio, starts, tick} = fixture(t);
    t.after(() => audio.pause());
    audio.loop = false;
    audio.render(['a','b'], null, 1, {take:1});
    for (let i = 0; i < 8; i++) tick();
    await audio.play();
    const [muted, heard] = starts.map(x => x.node.onended);
    audio.ctx.currentTime = 4.1;
    muted();
    if (method === 'choose') audio.choose(0);
    else if (method === 'edit') audio.render(['a','b'], null, 1, {preserve:true});
    else audio.render(['b','a'], null, 1, {take:1, preserve:true});
    heard();
    assert.equal(audio.playing, false);
    assert.equal(audio.pending, false);
    assert.equal(audio.time, 0);
    assert.equal(starts.length, 2);
    await audio.play();
    muted();
    heard();
    assert.ok(audio.playing);
    assert.equal(starts.length, 4);
    assert.equal(starts[2].offset, 0);
  });
}

for (const cached of [false, true]) {
  test('an incoming source that cannot start leaves the ' + (cached ? 'cached' : 'streamed') + ' song audible', async t => {
    const {audio, requests, tick, starts, errors} = fixture(t);
    t.after(() => audio.pause());
    audio.loop = false;
    audio.render(['old'], null, 1);
    if (cached) for (let i = 0; i < 4; i++) tick();
    await audio.play();
    if (!cached) chunk(requests.find(({data}) => data.type === 'load'));
    const sounding = audio.heard;
    const start = starts[0];
    audio.ctx.currentTime = start.when + (cached ? 3.8 : .1);
    audio.render(['next'], null, 12, {audition: {prior:{start:0, end:1, loop:false}, from:3}});
    const cue = requests.find(({data}) => data.type === 'load' && data.from === 3);
    const create = audio.ctx.createBufferSource.bind(audio.ctx);
    const failure = new Error('The incoming source could not start');
    audio.ctx.createBufferSource = () => ({...create(), start() { throw failure; }});
    chunk(cue);
    await Promise.resolve();
    assert.deepEqual(errors, [failure]);
    assert.ok(audio.switchFailed);
    assert.equal(audio.heard, sounding);
    assert.ok(audio.playing);
    assert.equal(start.node.stopped, undefined);
    assert.equal(audio.incoming, null);
  });
}

test('a failed cache allocation restarts the worker at sample zero while A keeps playing', async t => {
  const {audio, starts, requests, errors} = fixture(t);
  t.after(() => audio.pause());
  await import('../studio/worker.mjs?cache-retry');
  const a = 'v19.Three/tempo=120/human=0/p:piano.rev0/A=chords:C,G;p:C4.D4,E4.F4';
  const b = a.replace('C4.D4', 'G4.A4');
  const c = a.replace('C4.D4', 'A3.F3');
  function block() {
    const {worker, data} = requests.shift();
    // The worker advances before the main thread receives the samples.
    let reply;
    self.postMessage = (message, transfer) => { reply = structuredClone(message, {transfer}); };
    self.onmessage({data});
    if (reply) worker.onmessage({data: reply});
    return {worker, data, reply};
  }
  function drain() {
    let count = 0;
    while (requests.length) {
      assert.ok(++count < 32);
      block();
    }
  }
  audio.render([a], null, 2);
  drain();
  await audio.play();
  audio.ctx.currentTime = 1;
  audio.render([a, b, c], null, 2, {preserve:true});
  audio.choose(1);
  const failure = new RangeError('AudioBuffer allocation failed');
  globalThis.AudioBuffer = class {
    constructor() {
      globalThis.AudioBuffer = PCM;
      throw failure;
    }
  };
  const late = block();
  assert.equal(late.data.text, b);
  assert.deepEqual(errors, [failure]);
  assert.ok(audio.switchFailed);
  assert.equal(audio.heard, audio.jobs[0]);
  assert.equal(starts[0].node.stopped, undefined);
  assert.equal(starts[0].node.output.gain.value, .9);
  assert.ok(requests.some(r => r.data.discard && r.data.id === late.data.id));
  drain();
  assert.ok(audio.buffers[2]);
  assert.equal(audio.buffers[1], undefined);
  assert.equal(audio.jobs[1].frames, 0);
  // A new reply in the other slot cannot authorize a retry of B.
  const reply = a.replace('C4.D4', 'F4.G4');
  audio.render([a, b, reply], null, 2, {take:1, preserve:true, keepPreview:true});
  drain();
  assert.ok(audio.buffers[2]);
  assert.ok(audio.switchFailed);
  assert.equal(audio.jobs[1].id, late.data.id);
  assert.equal(audio.heard, audio.jobs[0]);
  assert.equal(starts[0].node.output.gain.value, .9);
  audio.choose(1);
  assert.notEqual(requests[0].data.id, late.data.id);
  assert.equal(requests[0].data.text, b);
  late.worker.onmessage({data: late.reply});
  assert.equal(audio.jobs[1].frames, 0);
  drain();
  assert.equal(audio.heard, audio.jobs[1]);
  assert.equal(audio.switching, false);
  assert.deepEqual(errors, [failure]);
  const {left, right} = renderAll(performanceFor(b), {rate:44100, tail:2});
  assert.deepEqual(audio.buffers[1].getChannelData(0), left);
  assert.deepEqual(audio.buffers[1].getChannelData(1), right);
});

test('stale and malformed cache blocks cannot advance a take or stop a second render', t => {
  const {audio, requests, errors, tick} = fixture(t);
  const left = new Float32Array(1000);
  for (const bad of [
    {offset: 999}, {offset: 1001}, {offset: null}, {left: null}, {left: new Float32Array(0)},
    {left: new Float32Array(999), right:new Float32Array(999)},
    {right: new Float32Array(999)}, {length: 3000}, {rate: 2000}, {length: NaN},
    {left: new Float32Array(1000).fill(NaN)}, {right: new Float32Array(1000).fill(Infinity)},
  ]) {
    const failed = errors.length;
    audio.render(['broken', 'other'], null, 2);
    const first = tick();
    const {worker} = requests.shift();
    const sample = {id:first.id, offset:0, left, right:left, rate:1000, length:4000};
    for (const data of [null, {}, {...sample, id: -1}, sample]) worker.onmessage({data});
    assert.equal(errors.length, failed);
    assert.equal(audio.running, audio.jobs[0]);
    assert.equal(audio.running.frames, 1000);
    worker.onmessage({data:{...sample, offset:1000, ...bad}});
    assert.equal(errors.length, failed + 1);
    assert.ok(audio.jobs[0].error);
    assert.equal(audio.buffer(0), undefined);
    assert.ok(tick().discard);
    while (requests.length) tick();
    assert.ok(audio.buffers[1]);
    audio.render([], null, 0);
  }
});

for (const stage of ['copy', 'start']) {
  test('a failed loop ' + stage + ' leaves A audible while both proposals finish rendering', async t => {
    const {audio, requests, errors, tick, starts} = fixture(t);
    t.after(() => audio.pause());
    audio.render(['a'], null, 2);
    while (requests.length) tick();
    await audio.play();
    audio.ctx.currentTime = 1;
    audio.render(['a', 'b', 'c'], null, 2, {preserve:true});
    const a = audio.currentNode, clock = audio.clocks.at(-1);
    audio.choose(1);
    const failure = new Error('Cannot prepare B');
    if (stage === 'copy') t.mock.method(audio.ctx, 'createBuffer', () => { throw failure; }, {times:1});
    else {
      const create = audio.ctx.createBufferSource.bind(audio.ctx);
      t.mock.method(audio.ctx, 'createBufferSource', () => ({...create(), start() { throw failure; }}), {times:1});
    }
    while (requests.length) tick();
    assert.deepEqual(errors, [failure]);
    assert.ok(audio.playing && audio.switchFailed);
    assert.equal(audio.currentNode, a);
    assert.equal(audio.clocks.at(-1), clock);
    assert.equal(starts[0].node.stopped, undefined);
    assert.equal(a[1].gain.value, .9);
    assert.ok(audio.buffers[1] && audio.buffers[2]);
    audio.choose(1);
    assert.equal(audio.heard, audio.jobs[1]);
    assert.equal(audio.switching, false);
    assert.equal(requests.length, 0);
    assert.equal(audio.currentNode[1].gain.value, .9);
  });
}

test('a rejected loop move keeps a scheduled cut and its display clock, then retries both sources', async t => {
  const {audio, requests, errors, tick, starts} = fixture(t);
  t.after(() => audio.pause());
  const views = [{name:'a'}, {name:'b'}];
  audio.render(['a', 'b'], null, 1, {views});
  while (requests.length) tick();
  await audio.play();
  audio.ctx.currentTime = .51;
  audio.ctx.getOutputTimestamp = () => ({
    contextTime:audio.ctx.currentTime - .1, performanceTime:performance.now(),
  });
  audio.choose(1);
  const clocks = audio.clocks.slice(), nodes = audio.nodes.slice(), origin = audio.origin;
  const failure = new Error('Cannot start the next loop');
  const create = audio.ctx.createBufferSource.bind(audio.ctx);
  let count = 0;
  audio.ctx.createBufferSource = () => ++count === 2 ? {...create(), start() { throw failure; }} : create();
  audio.move({start:2, end:3, from:2, take:0});
  assert.deepEqual(errors, [failure]);
  assert.ok(audio.switchFailed);
  assert.deepEqual(audio.clocks, clocks);
  assert.equal(audio.origin, origin);
  assert.equal(audio.heard, audio.jobs[1]);
  assert.equal(audio.outgoingTake, 1);
  assert.equal(audio.display.view, views[0]);
  assert.equal(audio.currentNode, nodes[1]);
  assert.equal(nodes[1][1].gain.value, .9);
  assert.ok(nodes.every(([src]) => !src.stopped));
  assert.equal(starts[2].node.stopped, true);
  audio.ctx.currentTime = 1.4;
  assert.equal(audio.display.view, views[1]);
  assert.ok(Math.abs(audio.time - .375) < 1e-6);
  audio.choose(0);
  assert.equal(audio.switching, false);
  assert.equal(audio.time, 2);
  assert.equal(audio.display.view, views[1]);
  audio.ctx.currentTime = 1.64;
  assert.equal(audio.display.view, views[0]);
  assert.ok(nodes.every(([src]) => src.stopped));
  assert.equal(audio.currentNode[1].gain.value, .9);
});

test('a partial stereo copy cancels a pending Play and neither channel survives the retry', async t => {
  const {audio, requests, errors, starts, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a'], null, 2);
  await audio.play();
  tick(2000);
  const partial = audio.jobs[0].buf;
  const failure = new Error('Cannot store the second channel');
  const copy = partial.copyToChannel.bind(partial);
  partial.copyToChannel = (data, ch, offset) => {
    if (ch === 1) throw failure;
    copy(data, ch, offset);
  };
  const old = tick(2000);
  assert.deepEqual(partial.written, [2000, 1000]);
  assert.deepEqual(errors, [failure]);
  assert.equal(starts.length, 0);
  assert.equal(audio.pending, false);
  assert.equal(audio.jobs[0].buf, undefined);
  assert.ok(tick().discard);
  await audio.play();
  const fresh = tick(2000);
  assert.notEqual(fresh.id, old.id);
  tick(2000);
  assert.ok(audio.playing);
  assert.equal(requests.length, 0);
  assert.ok(audio.buffers[0].data.every(channel => channel.every(sample => sample === fresh.id)));
});

test('a preview that cannot start releases its controls and lets the song finish rendering', async t => {
  const {audio, requests, errors, starts, tick} = fixture(t);
  t.after(() => audio.stopPreview());
  audio.render(['song'], null, 2);
  await audio.listen('selection');
  const failure = new Error('Cannot start the preview');
  const create = audio.ctx.createBufferSource.bind(audio.ctx);
  t.mock.method(audio.ctx, 'createBufferSource', () => ({
    ...create(), start() { throw failure; }, stop() { assert.fail('An unstarted preview cannot stop'); },
  }), {times:1});
  tick();
  tick(1000);
  assert.deepEqual(errors, [failure]);
  assert.equal(audio.previewing, false);
  assert.equal(audio.previewJob, null);
  while (requests.length) tick();
  assert.ok(audio.buffers[0]);
  await audio.listen('song');
  assert.equal(starts[0].node.buffer, audio.buffers[0]);
});

test('a failed switch from a stream to a cached song can resume after device interruption', async t => {
  const {audio, requests, starts, errors, tick} = fixture(t);
  t.after(() => audio.pause());
  audio.loop = false;
  const views = [{performance:{seconds:1799}}, {performance:{seconds:4}}];
  audio.render(['stream', 'cached'], null, 1, {views});
  for (let i = 0; i < 4; i++) tick();
  await audio.play();
  chunk(requests.find(({data}) => data.type === 'load'));
  const prior = audio.live;
  const failure = new Error('Cannot start cached audio');
  const create = audio.ctx.createBufferSource.bind(audio.ctx);
  t.mock.method(audio.ctx, 'createBufferSource', () => ({...create(), start() { throw failure; }}), {times:1});
  audio.ctx.currentTime = starts[0].when + .12;
  audio.choose(1);
  assert.deepEqual(errors, [failure]);
  assert.equal(audio.live, prior);
  assert.equal(audio.display.view, views[0]);
  assert.equal(starts[0].node.stopped, undefined);
  assert.ok(audio.switchFailed);
  const at = audio.time;
  audio.ctx.change('interrupted');
  assert.equal(audio.playing, false);
  assert.equal(audio.switchFailed, false);
  await audio.play();
  assert.equal(audio.time, at);
  assert.equal(audio.display.view, views[1]);
  assert.equal(starts.at(-1).node.buffer, audio.buffers[1]);
  assert.equal(starts.at(-1).offset, at);
});

test('a hovered gain step is silent until an exact score commits on the same loop', async (t) => {
  const {audio, requests, starts, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 55;
  audio.render(['a'], null, 61);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first,0,1.5);
  audio.ctx.currentTime = starts[0].when + .2;
  audio.primeStep('lower');
  const warm = requests.find(({data}) => data.text === 'lower' && data.type === 'load');
  assert.ok(warm);
  chunk(warm,0,.75);
  audio.cancelPrime();
  chunk(warm,.75);
  assert.equal(starts.length,1);
  assert.equal(audio.live.text,'a');
  assert.equal(audio.switching,false);
  assert.equal(audio.jobs.length,1);
  audio.primeStep('lower');
  const next = requests.findLast(({data}) => data.text === 'lower' && data.type === 'load');
  assert.notEqual(next.data.id,warm.data.id);
  chunk(next,0,.75);
  assert.equal(starts.length,1);
  audio.ctx.currentTime += .15;
  audio.render(['lower'],null,61,{preserve:true});
  await Promise.resolve();
  assert.equal(requests.filter(({data}) => data.type === 'load' && data.text === 'lower').length,2);
  assert.equal(audio.live.text,'lower');
  assert.equal(starts.length,2);
  assert.ok(Math.abs(audio.unwrapped-55.35)<1/44100);
  assert.deepEqual(errors,[]);
});

test('a newer take cannot inherit a prepared gain step or its late audio', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = audio.offset = 45;
  audio.render(['a','b'], null, 49);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first,0,1.5);
  audio.ctx.currentTime = starts[0].when + .2;
  audio.primeStep('lower');
  const warm = requests.find(({data}) => data.text === 'lower' && data.type === 'load');
  chunk(warm,0,.75);
  audio.choose(1);
  chunk(warm,.75);
  audio.cancelPrime();
  await Promise.resolve();
  assert.equal(starts.length,1);
  const next = requests.findLast(({data}) => data.text === 'b' && data.type === 'load');
  chunk(next);
  assert.equal(audio.live.text,'b');
  assert.equal(starts.length,2);
});

test('a prepared loop lets a fader switch with 60 ms of audio left to play', async (t) => {
  const {audio, requests, starts} = fixture(t);
  t.after(() => audio.pause());
  audio.start = 70;
  audio.offset = 73.65;
  audio.render(['a'], null, 74);
  await audio.play();
  const first = requests.find(({data}) => data.type === 'load');
  chunk(first, 0, .5);
  audio.ctx.currentTime = starts[0].when + .01;
  audio.primeStep('low-headroom');
  assert.ok(!requests.some(({data}) => data.text === 'low-headroom'));
  audio.previewMix({part: 0, word: 'pan', delta: -21});
  const {worker, data} = requests.find(({data}) => data.control);
  const left = new Float32Array(1764);
  const send = offset => worker.onmessage({
    data: {id: data.id, type: 'chunk', at: data.from + offset, left, right: left, levels: [], loopReady: true},
  });
  send(0);
  send(.04);
  assert.ok(!starts[0].node.stopped);
  send(.08);
  assert.ok(starts[0].node.stopped);
  assert.equal(audio.live.fader, true);
  assert.ok(Math.abs(audio.unwrapped - 73.66) < 1 / 44100);
});

test('a single retry can return to a cached prefix after a later stereo copy failed', async t => {
  const {audio, requests, tick, errors} = fixture(t);
  t.after(() => audio.pause());
  audio.render(['a','b'], null, 1);
  tick();
  tick();
  await audio.play();
  const src = audio.currentNode;
  audio.ctx.currentTime = .2;
  t.mock.method(audio.jobs[0].buf, 'copyToChannel', () => { throw new RangeError('copy failed'); }, {times:1});
  tick();
  for (let i = 0; requests.length && i < 20; i++) tick();
  assert.equal(errors.length, 1);
  assert.ok(audio.playing && audio.jobs[0].error);
  assert.equal(src[1].gain.value, .9);
  audio.choose(1);
  assert.equal(audio.heard, audio.jobs[1]);
  audio.ctx.currentTime = .65;
  audio.choose(0);
  tick();
  assert.ok(audio.buffer(0));
  assert.equal(audio.heard?.text, 'a');
  assert.equal(audio.switching, false);
  assert.equal(audio.currentNode[1].gain.value, .9);
  assert.equal(audio.nodes[1][1].gain.value, 0);
});

for (const mode of ['sound','fader']) {
  test('pause if a canceled ' + mode + ' cannot return to the cached loop', async t => {
    const {audio, requests, tick, starts, errors} = fixture(t);
    t.after(() => audio.pause());
    audio.render(['dry'], null, 1);
    tick(1000);
    await audio.play();
    audio.ctx.currentTime = .2;
    if (mode === 'sound') audio.previewSound('wet');
    else audio.previewMix({part:0, word:'vol', delta:-6});
    const request = requests.find(r => r.data.type === 'load');
    chunk(request);
    assert.ok(starts[0].node.stopped);
    const original = audio.ctx.createBufferSource.bind(audio.ctx);
    t.mock.method(audio.ctx, 'createBufferSource', () => ({
      ...original(), start() { throw new Error('cannot start dry'); },
    }), {times:1});
    if (mode === 'sound') audio.endSound();
    else audio.endMix();
    const count = starts.length;
    chunk(request, .25);
    assert.equal(starts.length, count);
    assert.equal(audio.playing, false);
    assert.equal(errors.length, 1);
    await audio.play();
    assert.ok(audio.playing);
    assert.equal(audio.heard.text, 'dry');
    assert.ok(!audio.live);
  });
}

for (const mode of ['sound', 'fader']) {
  for (const failure of ['copy', 'worker']) {
    for (const first of [true, false]) {
      const order = first ? 'before' : 'after';
      test('restore the score when WAV ' + failure + ' fails ' + order + ' canceling ' + mode, async t => {
        const {audio, requests, tick, errors} = fixture(t);
        t.after(() => audio.pause());
        audio.render(['dry'], null, first ? 1 : 6);
        const writer = requests[0].worker;
        function write() {
          const index = requests.findIndex(r => r.worker === writer);
          assert.notEqual(index, -1);
          requests.unshift(...requests.splice(index,1));
          tick(8000);
        }
        const latest = () => requests.findLast(r => r.data.type === 'load');
        if (first) write();
        await audio.play();
        if (!first) {
          chunk(latest(), 0, .5);
          // Four seconds left. The monitor will normally wait for
          // this prefix to finish instead of starting a new worker.
          write();
          write();
        }
        audio.ctx.currentTime = .2;
        if (mode === 'sound') audio.previewSound('wet');
        else audio.previewMix({part:0, word:'vol', delta:-6});
        const preview = latest();
        chunk(preview);
        const cancel = () => mode === 'sound' ? audio.endSound() : audio.endMix();
        if (!first) cancel();
        if (failure === 'copy') {
          t.mock.method(audio.jobs[0].buf,'copyToChannel', () => { throw new RangeError('copy'); });
          write();
        } else writer.onerror();
        if (first) cancel();
        assert.equal(errors.length, 1);
        assert.ok(audio.jobs[0].error);
        for (let i = 1; i <= 6; i++) chunk(preview, .25 * i);
        // A sound preview may have reserved the dry worker. Its queued
        // slices arrive in a microtask without another load request.
        await Promise.resolve();
        if (!audio.currentNode) {
          if (audio.incoming) {
            const back = latest();
            assert.ok(back && back !== preview && back.data.text === 'dry' && !back.data.control);
            chunk(back, 0, .5);
          }
          assert.equal(audio.live?.text, 'dry');
          assert.equal(audio.live.fader, false);
        }
        assert.equal(audio.playing, true);
        assert.equal(audio.switching, false);
        assert.equal(audio.heard?.text, 'dry');
        assert.equal(audio.take, 0);
        assert.equal(audio.jobs[0].error, true);
        assert.equal(errors.length, 1);
      });
    }
  }
}

for (const failure of ['gain', 'stream']) {
  test('stop a canceled fader if both the WAV and restoring ' + failure + ' fail', async t => {
    const {audio, requests, errors} = fixture(t);
    t.after(() => audio.pause());
    audio.render(['dry'], null, 6);
    const writer = requests[0].worker;
    const latest = () => requests.findLast(r => r.data.type === 'load');
    await audio.play();
    chunk(latest(), 0, .5);
    audio.ctx.currentTime = .2;
    audio.previewMix({part:0, word:'vol', delta:-6});
    const preview = latest();
    chunk(preview);
    writer.onerror();
    assert.ok(audio.playing && audio.live.fader);
    if (failure === 'gain')
      t.mock.method(audio.ctx, 'createGain', () => { throw new Error('Output unavailable'); }, {times:1});
    audio.endMix();
    if (failure === 'stream') {
      const back = latest();
      assert.ok(back !== preview && !back.data.control);
      back.worker.onmessage({data: {id: back.data.id, type: 'error', message: 'Monitor failed'}});
    }
    chunk(preview, .25);
    assert.equal(audio.playing, false);
    assert.ok(!audio.live && !audio.incoming);
    assert.equal(errors.length, 2);
  });
}

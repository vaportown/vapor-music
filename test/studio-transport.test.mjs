// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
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
    async resume() {}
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
          setValueAtTime() {},
          linearRampToValueAtTime(value) {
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
      worker.onmessage({data: {id: data.id, left, right: left, rate: 1000, length}});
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

function chunk({worker, data}, delta = 0) {
  const left = new Float32Array(11025);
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
  chunk(second);
  assert.equal(starts.length, 1);
  assert.ok(audio.playing);
  audio.ctx.currentTime = 0.56;
  assert.equal(audio.time, 120.5);
  await audio.choose(1);
  const other = requests.find(({data}) => data.type === 'load' && data.text === 'b');
  assert.ok(other);
  assert.notEqual(second.worker, other.worker);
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
  assert.ok(Math.abs(starts[1].node.buffer.length / 44100 + starts[1].when - starts[2].when) < 1e-6);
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
  assert.ok(b.worker.closed);
  chunk(b);
  assert.equal(starts.length, 1);
  assert.ok(!a.worker.closed);
  audio.choose(1);
  const c = requests.findLast((x) => x.data.type === 'load');
  assert.notEqual(c.worker, b.worker);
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
  assert.ok(live.worker.closed);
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

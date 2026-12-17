// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor} from '../check.mjs';
import {createCloud} from '../audio/fx.mjs';
import {loopStream, readLoop} from '../audio/live-loop.mjs';
import {rate} from '../audio/live-clock.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';

for (const [bus, send] of [
  ['echo=4d.fb75.ping35.wow8.rev12', 'dly120'],
  ['cloud=size420.dens100.scatter260.pitch12.mix67.fb0.rev0', 'grain90']
]) test('entering a rest keeps the ' + bus.split('=')[0] + ' from the previous bar', () => {
  const text = 'v19.Reply/tempo=90/human=0/auto=off/space=booth/' + bus + '/p:pluck.rev0.' + send +
    '/A=chords:Am,F,G,C;p:.,A3-E4.......,.,.';
  const p = performanceFor(text), cache = noteCache(8);
  const play = createRenderer(p, {rate, cache});
  const start = 5.42, n = rate * 2;
  play.render(Math.round(rate * start));
  const line = play.render(n);
  const loop = readLoop(p, cache, [start, start + 2.2], start)(n);
  let signal = 0, error = 0;
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < n; i++) {
    signal += line[ch][i] ** 2;
    error += (loop[ch][i] - line[ch][i]) ** 2;
  }
  assert.ok(signal > .1);
  assert.ok(error < .001 * signal, 'lost return in the loop');
});

test('a late start follows the grain schedule of the same seed', () => {
  const hz = 11025, offset = 3 * hz + 71, n = offset + 2 * hz;
  const input = new Float32Array(n);
  for (let i = offset; i < n; i++) input[i] = .4 * Math.cos(i / 7);
  function render(from) {
    const cloud = createCloud(hz, {size: 91, pitch: 7, mix: 71, scatter: 42}, 19, from);
    const l = new Float32Array(n), r = new Float32Array(n);
    cloud.process(input.subarray(from), input.subarray(from), l.subarray(from), r.subarray(from), n - from);
    return [l, r];
  }
  const full = render(0), late = render(offset);
  for (let ch = 0; ch < 2; ch++) {
    assert.ok(full[ch].some(Boolean));
    for (let i = offset; i < n; i++)
      if (Math.abs(late[ch][i] - full[ch][i]) > 1e-6) assert.fail('grain shifted at ' + i);
  }
});

test('a high scattered grain cannot wrap around into new sound', () => {
  const hz = 11025, n = hz * 4;
  const cloud = createCloud(hz, {size: 900, dens: 1, scatter: 400, pitch: 24, mix: 100}, 5);
  const input = new Float32Array(n).fill(.4), l = new Float32Array(n), r = new Float32Array(n);
  cloud.process(input, input, l, r, n);
  // Seed 5 sends the first grain forward. Even at four times the speed
  // it cannot reach a sample recorded after this grain began.
  for (const out of [l, r]) {
    assert.ok(!out.subarray(0, Math.floor(hz * .9)).some(Boolean));
    assert.ok(out.subarray(hz).some(Boolean));
  }
});

test('nonfinite controls cannot stall the grain clock or poison a warmed return', () => {
  const hz = 8000;
  const bad = {dens:NaN, pitch:Infinity, size:NaN, scatter:NaN, fb:NaN, spread:NaN, mix:NaN};
  const expected = createCloud(hz).settings;
  assert.deepEqual(createCloud(hz,bad).settings,expected);
  const n = hz * 2, input = new Float32Array(n).fill(.1);
  function atCue(settings) {
    const cloud = createCloud(hz, settings, 41, 10917);
    const left = new Float32Array(n), right = new Float32Array(n);
    cloud.process(input,input,left,right,n);
    assert.ok(left.some(Boolean) && left.every(Number.isFinite));
    return [left,right];
  }
  assert.deepEqual(atCue(bad),atCue({}));
});

test('extreme cloud settings leave a finite signal', () => {
  const hz = 8000, n = 3 * hz, input = new Float32Array(n).fill(.1);
  for (const [pitch, scatter] of [[1e200, 1e200], [-1e200, -1e200], [Infinity, 0], [12, NaN]]) {
    const cloud = createCloud(hz, {pitch, scatter, mix: 100});
    const l = new Float32Array(n), r = new Float32Array(n);
    cloud.process(input, input, l, r, n);
    for (const out of [l, r]) {
      assert.ok(out.every(Number.isFinite));
      assert.ok(out.some(Boolean));
    }
  }
});

test('only active sends warm extra history and the next cue stays interruptible', () => {
  const cache = noteCache(8), long = '/echo=1.fb95/cloud=size900.pitch24.scatter400.fb100';
  function firstChunk(buses, send) {
    const text = 'v19.Reply/tempo=90/human=0/space=booth' + buses + '/p:pluck.rev0.' + send +
      '/A=chords:Am,F,G,C,Am,F,G,C;p:A3,.,A3,.,A3,.,A3,.';
    const p = performanceFor(text), turns = [], messages = [];
    const handle = loopStream(m => messages.push(m), {cache, compile: () => p, defer: f => turns.push(f)});
    handle({type: 'load', id: 1, text, from: 12});
    turns.shift()();
    handle({type: 'stop', id: 1});
    handle({type: 'load', id: 2, text, from: 12});
    let count = 0;
    while (!messages.length) {
      // At most eight seconds of history, one retired job, and one block.
      assert.ok(++count <= Math.ceil(8 * rate / 8192) + 2);
      turns.shift()();
    }
    const [chunk] = messages;
    assert.equal(chunk.type, 'chunk');
    assert.equal(chunk.id, 2);
    assert.equal(chunk.at, 12);
    return count;
  }
  const dry = firstChunk('', 'dly0.grain0');
  assert.equal(firstChunk(long, 'dly0.grain0'), dry);
  assert.ok(firstChunk(long, 'dly0~95.grain0') > dry);
  assert.ok(firstChunk(long, 'dly0.grain45') > dry);
});

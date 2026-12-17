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

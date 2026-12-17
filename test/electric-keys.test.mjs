// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {isDeepStrictEqual} from 'node:util';
import {tau} from '../audio/dsp.mjs';
import {renderNote, shapePatch} from '../audio/patches.mjs';

const keys = ['epiano', 'wurli'], rate = 22050;
function play(id, note = {}, words = [], sampleRate = rate) {
  return renderNote(shapePatch(id, words), {pitch: 57, hz: 220, dur: 1.1, vel: .65, seed: 2776, ...note}, sampleRate);
}

function power(pcm, start = .04, length = .18) {
  const a = Math.round(start * rate), b = Math.round((start + length) * rate);
  let sum = 0;
  for (let i = a; i < b; i++) sum += (pcm[i] ?? 0) ** 2;
  return sum / (b - a);
}

// Hann-windowed power at a multiple of A3, including between harmonics.
function partial(pcm, ratio, start = .04, length = .18) {
  const w = tau * 220 * ratio / rate, a = Math.round(start * rate), n = Math.round(length * rate);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    const v = pcm[a + i] * (.5 - .5 * Math.cos(tau * i / n));
    x += v * Math.cos(w * i);
    y += v * Math.sin(w * i);
  }
  return 8 * (x * x + y * y) / (n * n);
}

test('both pickups grow brighter with a harder blow, continuously through medium touch', () => {
  for (const id of keys) {
    const soft = play(id, {vel: .28}), hard = play(id, {vel: .93});
    assert.ok(power(hard) > 3 * power(soft), id);
    assert.ok(partial(hard, 3) / power(hard) > 8 * partial(soft, 3) / power(soft), id);
    const a = play(id, {vel: .6199}), b = play(id, {vel: .6201});
    assert.ok(power(a.map((v, i) => v - b[i])) < power(a) * .0001, id);
  }
});

test('the struck tine sheds its upper mode quickly and the reed carries the third harmonic', () => {
  const tine = play('epiano'), reed = play('wurli');
  const attack = partial(tine, 7.27, 0, .057);
  assert.ok(attack > .0001 * power(tine) && attack > 100 * partial(tine, 7.27, .4, .057));
  assert.ok(partial(tine, 3.515) < .001 * power(tine));
  assert.ok(partial(reed, 3) > partial(reed, 2) && partial(reed, 3) > 2 * partial(tine, 3));
  for (const pcm of [tine, reed]) {
    const held = power(pcm, .82) / power(pcm);
    assert.ok(held > .18 && held < .85, held);
  }
});

test('a repeated key varies independently of the hammer noise and replays from its seed', () => {
  for (const id of keys) {
    const dry = seed => play(id, {seed}, [['nz', [0]]]);
    const a = dry(71), b = dry(72);
    assert.ok(isDeepStrictEqual(a, dry(71)), id);
    assert.ok(power(a.map((v, i) => v - b[i])) > .00001 * power(a), id);
    assert.ok(!isDeepStrictEqual(a, play(id, {seed: 71})), id);
  }
});

test('hammer brightness, FM, and sustain shape different parts of the stroke', () => {
  for (const id of keys) {
    const hit = bright => play(id, {}, [['bright', [bright]], ['nz', [0]]]);
    assert.ok(partial(hit(90), 3) > 2 * partial(hit(10), 3), id);
  }
  const note = words => play('wurli', {}, words);
  const a = note([['fmx', [0]]]), b = note([['fmx', [90]]]);
  assert.ok(power(a.map((v, i) => v - b[i]), .003, .045) > .001 * power(a));
  const decay = ['dec', [40]];
  assert.ok(power(note([decay]), .18) < .01 * power(note([decay, ['sus', [70]]]), .18));
});

test('the damper leaves the attack intact and a ringing tine ignores the written length', () => {
  for (const id of keys) {
    const short = play(id, {dur: .08}), held = play(id);
    assert.ok(isDeepStrictEqual(short.subarray(0, 1764), held.subarray(0, 1764)), id);
    assert.ok(power(short, .22, .045) < .001 * power(held, .22, .045), id);
  }
  const ringing = dur => play('epiano', {dur, ring: true}, [], 11025);
  assert.ok(isDeepStrictEqual(ringing(.08), ringing(1.3)));
});

test('preview and mix rates tolerate a fast release, an out-of-band pitch, and bad input', () => {
  const words = ['bright', 'nz', 'fmx'].map(k => [k, [100]]).concat([['atk', [0]], ['rel', [1]]]);
  for (const id of keys) for (const sampleRate of [8000, 11025, 44100, 96000]) {
    const note = {dur: .016, vel: 1, pitch: 45, hz: 110};
    const pcm = play(id, note, words, sampleRate);
    assert.ok(pcm.length < sampleRate * .1 && pcm.some(v => Math.abs(v) > .05), id);
    assert.ok(pcm.every(v => Number.isFinite(v) && Math.abs(v) < 4), id);
    assert.ok(pcm[0] === 0 && pcm.at(-1) === 0 && Math.abs(pcm.at(-2)) < .001, id);
    for (const hz of [NaN, 0, sampleRate * .51]) {
      assert.ok(play(id, {...note, hz}, words, sampleRate).every(v => v === 0), id);
    }
  }
});

test('a hard reed strike retains its level at the lowest stem rate', () => {
  const note = {pitch: 61, hz: 277.18, vel: .95, dur: .3};
  const meanSquare = sampleRate => {
    const x = play('wurli', note, [], sampleRate).subarray(0, sampleRate * .2);
    return x.reduce((sum, v) => sum + v * v, 0) / x.length;
  };
  assert.ok(Math.abs(10 * Math.log10(meanSquare(8000) / meanSquare(44100))) < .8);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseTrack, perform} from '../index.mjs';
import {renderStems} from '../audio/mixer.mjs';
import {amplifier, oversample} from '../audio/engines/amplifier.mjs';
import {softClipper, tau} from '../audio/dsp.mjs';

function dry(p, rate) {
  return renderStems(p, {rate, tail: 0}).stems.get('g').left;
}

// Fit the best possible linear blend of the two single notes to
// the chord. Trim and pan alone must not register as interaction.
function residual(chord, a, b) {
  const dot = (x, y) => {
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += x[i] * y[i];
    return sum;
  };
  const aa = dot(a, a), bb = dot(b, b), ab = dot(a, b);
  const u = dot(chord, a), v = dot(chord, b);
  const captured = (u * u * bb + v * v * aa - 2 * u * v * ab) / (aa * bb - ab * ab);
  return 1 - captured / dot(chord, chord);
}

test('a power chord drives one amplifier per part', () => {
  for (const name of ['clean', 'crunch', 'heavy', 'shoegaze']) {
    const score = 'v19.Pair/tempo=144/human=0/g:' + name +
      '.vol-1.pan0.rev0.dly0.comp0.cho0.wow0.strum0/A=bars:1;g:K1---';
    const p = perform(parseTrack(score));
    const play = (...pitches) => {
      const events = pitches.map(pitch => ({...p.events[0], pitch, d: .34, vel: .86, ring: false}));
      // Keep the mixer's low cut identical across all three renders.
      events.push({...events[0], pitch: 40, t: 1.1});
      return dry({...p, events}, 24000).subarray(0, 24000);
    };
    const extra = residual(play(40, 47), play(40), play(47));
    assert.ok(name === 'clean' ? Math.abs(extra) < 1e-7 : extra > .03, name + ' interaction ' + extra);
  }
});

// Drive a sine through a symmetric curve. Below Nyquist only odd
// harmonics are legitimate. A whole number of cycles avoids leakage.
function foldedEnergy(shape, bin, n) {
  const harmonic = tau * bin / n;
  const samples = new Float64Array(n);
  let energy = 0;
  for (let i = -n; i < n; i++) {
    const y = shape(12 * Math.sin(i * harmonic));
    if (i >= 0) {
      samples[i] = y;
      energy += y * y;
    }
  }
  let folded = energy;
  for (let h = 1; h * bin < n / 2; h += 2) {
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      a += samples[i] * Math.cos(h * i * harmonic);
      b += samples[i] * Math.sin(h * i * harmonic);
    }
    folded -= 2 * (a * a + b * b) / n;
  }
  return {folded: folded / energy, level: energy / n};
}

test('the guitar drive rejects folded harmonics at preview and export rates', () => {
  for (const bin of [137, 279, 633, 1031]) {
    const before = foldedEnergy(softClipper(), bin, 4096);
    const after = foldedEnergy(oversample(softClipper()), bin, 4096);
    assert.ok(after.level > .85 * before.level);
    assert.ok(after.folded < .22 * before.folded, bin + ' fold ' + after.folded / before.folded);
  }
});

test('the amplifier starts silent, keeps its state across slices, and leaves the next slice alone', () => {
  for (const rate of [8000, 44100, 96000]) {
    const patch = {drive: .94, cab: true};
    const samples = Float32Array.from({length: rate / 4}, (_, i) =>
      i < 700 || i > rate / 8 ? 0 : .13 * Math.sin(i * tau * 140 / rate));
    const whole = samples.slice(), split = amplifier(patch, rate);
    amplifier(patch, rate)(whole);
    for (let at = 0; at < samples.length; at += 131) {
      split(samples.subarray(at), Math.min(131, samples.length - at));
    }
    assert.deepEqual(samples, whole);
    assert.ok(whole.subarray(0, 700).every(x => x === 0));
    assert.ok(whole.every(Number.isFinite));
    assert.ok(whole.subarray(-50).every(x => Math.abs(x) < .00001));
  }
});

test('lifting the hand opens a sustained chord in the next scene and keeps cached muted attacks intact', () => {
  const score = 'v19.Grip/tempo=144/key=Em/human=0/g:heavy.reg46.pan0.rev0.comp0.strum0.gate95.palm83/' +
    'A=bars:1;g:K1+5---/B=bars:1;g.palm:0;g:K1+5---/form=A.B.A';
  const p = perform(parseTrack(score));
  const rate = 24000, stem = dry(p, rate);
  const energy = p.sections.map(s => {
    const first = Math.round((s.start + .52) * rate);
    return stem.subarray(first, first + .25 * rate).reduce((e, x) => e + x * x, 0);
  });
  assert.equal(energy.length, 3);
  assert.ok(energy[1] > 10 && energy[1] > 100 * Math.max(energy[0], energy[2]), energy.join('/'));
});

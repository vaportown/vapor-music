// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {biquad, noiseSource, section} from '../audio/dsp.mjs';

test('a biquad keeps both delays across blocks, single samples, and changes of coefficients', () => {
  const rand = noiseSource(197);
  const initial = biquad('bandpass', 1450, 48000, .9);
  const scalar = section(initial), filter = section(initial);
  for (const kind of ['bandpass', 'lowpass', 'highpass', 'peak']) {
    const coefficients = biquad(kind, 3700 + 1400 * rand(), 48000, 1.4, -4);
    scalar.set(coefficients);
    filter.set(coefficients);
    for (const length of [1, 127, 128, 0, 1031, 24]) {
      const stroke = Float32Array.from({length}, () => rand());
      const expected = stroke.map(x => scalar.run(x));
      filter.block(stroke);
      assert.deepEqual(stroke, expected);
      const x = rand();
      assert.equal(filter.run(x), scalar.run(x));
    }
  }
});

test('a biquad clears tiny delays only at the end of each block', () => {
  for (const gain of [1e-21, 1e-20]) {
    const filter = section([0, gain, -gain, 0, 0]);
    const impulse = new Float32Array([1, 0, 0, 1]);
    filter.block(impulse);
    assert.deepEqual(impulse, new Float32Array([0, gain, -gain, 0]));
    const expected = gain < 1e-20 ? 0 : gain;
    assert.equal(filter.run(0), expected);
    assert.equal(filter.run(0), expected ? -expected : 0);
  }
});

test('a filter processes only complete samples within the requested prefix', () => {
  const coefficients = biquad('highpass', 870, 44100);
  const scalar = section(coefficients), filter = section(coefficients);
  const rand = noiseSource(293);
  for (const [requested, count] of [[3, 3], [0, 0], [19, 7], [2.75, 2], [-1, 0], [NaN, 0]]) {
    const buffer = Float32Array.from({length: 7}, () => rand());
    const expected = buffer.slice();
    for (let i = 0; i < count; i++) expected[i] = scalar.run(expected[i]);
    filter.block(buffer, requested);
    assert.deepEqual(buffer, expected);
    const x = rand();
    assert.equal(filter.run(x), scalar.run(x));
  }
});

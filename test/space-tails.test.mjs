// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpace, spaces} from '../audio/fx.mjs';

test('a centered attack leaves a balanced stereo tail after the wall reflections', () => {
  const rate = 16000, pulse = new Float32Array(rate);
  pulse[0] = 1;
  for (const type of Object.keys(spaces)) {
    const room = createSpace(rate, {type});
    const left = new Float32Array(rate), right = new Float32Array(rate);
    room.process(pulse, pulse, left, right, rate, {time: 0});

    // Count only the diffuse return. A nearer wall can favor either side.
    const start = Math.round(rate * (room.settings.pre + 130) / 1000);
    let l = 0, r = 0, cross = 0;
    for (let i = start; i < rate; i++) {
      l += left[i] ** 2;
      r += right[i] ** 2;
      cross += left[i] * right[i];
    }
    const balance = 10 * Math.log10(l / r);
    assert.ok(Math.abs(balance) < 1, type + ' stereo balance ' + balance + ' dB');
    assert.ok(Math.abs(cross) < .4 * Math.sqrt(l * r), type + ' tail channels correlate');
  }
});

test('a short dark plate keeps a band between its low cut and its damping filter', () => {
  for (const rate of [11025, 44100]) {
    const room = createSpace(rate, {type: 'plate', size: 98, decay: 2, damp: 95});
    const length = Math.round(.5 * rate), pulse = new Float32Array(length);
    pulse[0] = 1;
    const left = new Float32Array(length), right = new Float32Array(length);
    room.process(pulse, pulse, left, right, length, {time: 0});
    for (const samples of [left, right]) {
      let energy = 0, difference = 0;
      for (let i = 1; i < length; i++) {
        energy += samples[i] ** 2;
        difference += (samples[i] - samples[i - 1]) ** 2;
      }
      assert.ok(energy > 1e-6, 'plate vanishes at ' + rate + ' Hz');
      assert.ok(difference < .3 * energy, 'plate lost its damping at ' + rate + ' Hz');
    }
  }
});

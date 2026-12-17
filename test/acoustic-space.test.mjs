// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInserts, createSpace} from '../audio/fx.mjs';
import {softClipper, tau} from '../audio/dsp.mjs';
import {springFilter} from '../audio/rooms.mjs';

const rooms = ['booth', 'chamber', 'courtyard', 'scoring', 'spring'];
const even = [256], uneven = [1, 73, 400, 35, 129];
function impulse(make, rate, seconds, blocks, send = 1) {
  const length = Math.round(rate * seconds);
  const left = new Float32Array(length), right = new Float32Array(length);
  const effect = make(rate);
  for (let k = 0, start = 0; start < length; k++) {
    const n = Math.min(length - start, blocks[k % blocks.length]);
    const l = new Float32Array(n), r = new Float32Array(n);
    if (!start) { l[0] = 1; r[0] = send; }
    effect.process(l, r, left.subarray(start, start + n), right.subarray(start, start + n), n, {time: start / rate});
    start += n;
  }
  return {left, right};
}
const power = samples => samples.reduce((total, x) => total + x * x, 0);

test('room geometry changes the early paths and every reply is independent of the block size', () => {
  const rate = 16000, first = new Set(), duration = {};
  for (const type of rooms) {
    const run = blocks => impulse(r => createSpace(r, {type}), rate, 3, blocks);
    const {left, right} = run(even), total = power(left);
    assert.ok(total > .003 && total < 3 && power(right) > .003, type);
    const ragged = run(uneven);
    for (let i = 0; i < left.length; i++) {
      if (Math.abs(left[i] - ragged.left[i]) > 1e-6 || Math.abs(right[i] - ragged.right[i]) > 1e-6)
        assert.fail(type + ' depends on render blocks at sample ' + i);
    }
    const time = left.findIndex(v => Math.abs(v) > 1e-5);
    first.add(time);
    const other = right.reduce((s, v, i) => s + v * left[i], 0);
    assert.ok(Math.abs(other) < .94 * Math.sqrt(total * power(right)), type);
    duration[type] = power(left.subarray(rate / 2)) / total;
    assert.ok(power(left.subarray(rate * 2.7)) < .00005 * total, type);
  }
  assert.equal(first.size, rooms.length);
  assert.ok(duration.booth < duration.chamber && duration.chamber < duration.scoring);
  assert.ok(duration.courtyard < duration.scoring);
});

test('room overrides stay bounded with a one-sided send, a small room, and a long tail', () => {
  for (const type of rooms) {
    const render = hz => createSpace(hz, {type, decay: 300, damp: 0, mod: 100, size: 3, pre: 400});
    const {left, right} = impulse(render, 11025, 4, uneven, 0);
    for (const samples of [left, right]) {
      assert.equal(power(samples.subarray(0, 2646)), 0, type + ' respects pre-delay');
      const energy = power(samples);
      assert.ok(energy > .0001 && energy < 8, type + ' energy ' + energy);
    }
  }
});

test('antiderivative limiting rejects the folded third harmonic', () => {
  // Bin 13 of 64 puts the third harmonic above Nyquist at bin 39.
  const clip = softClipper();
  let regular = 0, averaged = 0;
  for (let i = -64; i < 64; i++) {
    const x = 2 * Math.cos(tau * i * 13 / 64);
    const y = clip(x);
    if (i < 0) continue;
    const projection = Math.cos(tau * (i - .5) * 39 / 64);
    regular += x / Math.sqrt(1 + x * x) * Math.cos(tau * i * 39 / 64);
    averaged += y * projection;
  }
  assert.ok(Math.abs(averaged) < .65 * Math.abs(regular));
  for (let i = 0; i < 200; i++) assert.ok(Number.isFinite(clip(.3)));
});

test('the spring disperses an impulse without changing its energy and resets to silence', () => {
  const rate = 48000, transition = 3000;
  const filter = springFilter(rate, transition);
  const impulse = Float32Array.from({length: rate / 8}, (_, i) => filter.run(i ? 0 : 1));
  assert.ok(Math.abs(power(impulse) - 1) < 1e-5);
  // Group delay is the real part of the first moment in the frequency
  // domain divided by the transfer function.
  const delay = hz => {
    let real = 0, imag = 0, first = 0, second = 0;
    for (let i = 0; i < impulse.length; i++) {
      const phase = tau * hz * i / rate;
      const x = impulse[i] * Math.cos(phase), y = impulse[i] * Math.sin(phase);
      real += x;
      imag += y;
      first += i * x;
      second += i * y;
    }
    return (first * real + second * imag) / (real * real + imag * imag);
  };
  assert.ok(delay(transition) > 40 * delay(150));
  filter.run(1);
  filter.clear();
  for (let i = 0; i < 256; i++) assert.equal(filter.run(0), 0);
});

test('a double stays audible across silence, then bypass clears the two copies', () => {
  const rate = 22050;
  const insert = createInserts(rate, 77);
  const fire = (at, n, active) => {
    const l = new Float32Array(n), r = new Float32Array(n);
    if (at === 0) l[0] = r[0] = 1;
    insert.process(l, r, n, name => active && name === 'double' ? [85] : null, {time: at / rate});
    return [l, r];
  };
  fire(0, 8, true);
  assert.ok(insert.pending);
  const [early, late] = fire(8, 1800, true);
  assert.ok(power(early) > .01 && power(late) > .01);
  assert.ok(early.findIndex(x => Math.abs(x) > .01) < late.findIndex(x => Math.abs(x) > .01));
  assert.ok(!insert.pending);
  fire(0, 8, true);
  fire(8, 8, false);
  assert.ok(!insert.pending);
  for (const side of fire(16, 1800, true)) assert.equal(power(side), 0);
});

test('tape saturation releases through silence and a bypass drops its magnetic history', () => {
  const rate = 44100;
  function patch() {
    const insert = createInserts(rate, 17);
    return (x, active = true) => {
      const l = Float32Array.from(x), r = new Float32Array(l.length);
      insert.process(l, r, l.length, word => active && word === 'tape' ? [82] : null, {time: 0});
      assert.equal(power(r), 0);
      return {samples: l, pending: insert.pending};
    };
  }
  const run = patch(), impulse = run([1]);
  assert.ok(impulse.pending);
  assert.ok(impulse.samples[0] > 0 && impulse.samples[0] < 1);
  const silent = new Float32Array(256), release = run(silent);
  assert.ok(power(release.samples) > 0 && !release.pending);
  assert.deepEqual(release.samples, patch()([1, ...silent]).samples.slice(1));
  run([-1]);
  run([0], false);
  assert.equal(power(run(silent).samples), 0);
});

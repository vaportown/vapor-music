// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {render} from '../audio/engines/drums.mjs';
import {balance, stats} from '../audio/meter.mjs';

const rate = 44100;
const hit = (style, lane, v = .83, seed = 34, hz = rate) =>
  render({style}, {lane, vel: v, seed, dur: .2}, hz);
const mono = x => Array.isArray(x) ? x[0] : x;

function decay(x, energy = .9) {
  const sum = x.reduce((a, v) => a + v * v, 0);
  let left = sum * energy;
  for (let i = 0; i < x.length; i++) {
    left -= x[i] ** 2;
    if (left <= 0) return i / rate;
  }
  return Infinity;
}

test('the two banks replay a fixed stroke and keep their recorded sounds private', () => {
  for (const style of ['lofi', 'linn']) for (const lane of ['k','s','r','c','lt','mt','ht','h','p','o']) {
    const a = mono(hit(style, lane)), b = mono(hit(style, lane, .83, 91));
    assert.ok(a.every((v, i) => v === b[i]), style + ' ' + lane + ' changes hits');
    a.fill(1);
    const c = mono(hit(style, lane));
    assert.ok(c.every((v, i) => v === b[i]));
    const quiet = mono(hit(style, lane, .37));
    assert.ok(c.some((v, i) => v !== quiet[i]), lane + ' responds to velocity');
  }
});

test('the low drum clears the next pickup and the wire hit closes well before the old noise tail', () => {
  const kick = mono(hit('lofi', 'k'));
  assert.ok(decay(kick) > .05 && decay(kick) < .155);
  const s = mono(hit('lofi', 's'));
  assert.ok(decay(s) < .097);
  const bright = mono(hit('linn', 's'));
  assert.ok(balance(bright, bright, rate).air > balance(s, s, rate).air + 4);
  for (const style of ['lofi', 'linn']) {
    const open = mono(hit(style, 'o')), hat = mono(hit(style, 'h'));
    assert.ok(decay(open) > 2 * decay(hat));
    assert.ok(balance(hat, hat, rate).bass < -37);
  }
});

test('sample clocks keep the transient in place across output rates', () => {
  for (const style of ['lofi', 'linn']) for (const lane of ['k','s','h','ht']) {
    const original = mono(hit(style, lane));
    for (const hz of [8000, 48000, 96000]) {
      const x = mono(hit(style, lane, .83, 34, hz));
      const m = stats(x, x, hz);
      assert.ok(m.finite && m.peakDb < 6 && m.peakDb > -24, lane + ' ' + hz + ' ' + m.peakDb);
      assert.ok(Math.abs(m.dc) < .003, lane + ' ' + hz + ' DC ' + m.dc);
      assert.ok(Math.abs(x.length / hz - original.length / rate) <= 1 / hz + 1 / rate);
      assert.ok(Math.abs(x.at(-1)) < 1e-6);
      if (hz === 8000) continue;
      const pair = [0,0,0];
      for (let i = 0; i < Math.min(x.length / hz, original.length / rate) * 300; i++) {
        const a = x[i * (hz / 300)], b = original[i * 147];
        pair[0] += a * b; pair[1] += a * a; pair[2] += b * b;
      }
      const corr = pair[0] / Math.sqrt(pair[1] * pair[2]);
      assert.ok(corr > .98, lane + ' at ' + hz + ' measured ' + corr);
    }
  }
});

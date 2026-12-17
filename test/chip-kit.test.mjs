// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {balance, stats} from '../audio/meter.mjs';
import {patches, renderNote} from '../audio/patches.mjs';
import {lanes} from '../track/catalog.mjs';

const tap = (lane, rate = 44100, vel = .8, seed = 13) =>
  renderNote(patches.chipkit, {vel, lane, seed, dur: .15}, rate);

test('the short shift register rings every 93 clocks and the long one visits all nonzero states', async () => {
  const {advance} = await import('../audio/engines/chip-kit.mjs');
  for (const [mode, period] of [[6, 93], [1, 32767]]) {
    let state = 1;
    for (let i = 1; i < period; i++) {
      state = advance(state, mode);
      assert.ok(state > 1 && state < 32768, 'unexpected state at ' + i);
    }
    assert.equal(advance(state, mode), 1);
  }
});

test('all chip drum lanes play in mono before the mixer and follow strike strength', () => {
  for (const lane of Object.keys(lanes).filter(id => !lanes[id].effect)) {
    const x = tap(lane, 11025);
    assert.ok(x instanceof Float32Array, lane);
    assert.ok(x.length < 11025, 'short tail on ' + lane);
    assert.equal(x.at(-1), 0);
    assert.deepEqual(x, tap(lane, 11025), lane);
    assert.notDeepEqual(x, tap(lane, 11025, .35), lane);
    const peak = Math.max(...x.map(Math.abs));
    assert.ok(.05 < peak && peak < 2.5, lane + ' peaks at ' + peak);
  }
});

function crossings(x, start, end, rate) {
  const points = [];
  for (let i = Math.round(start * rate); i < end * rate; i++)
    if (x[i - 1] < 0 && x[i] >= 0) points.push(i);
  return (points.length - 1) * rate / (points.at(-1) - points[0]);
}

test('the pitch drop settles before the next sixteenth and separates three pitched toms', () => {
  for (const rate of [11025, 44100, 48000]) {
    for (const [lane, pitch] of [['k', 65.4], ['lt', 110], ['mt', 147], ['ht', 220]]) {
      const x = tap(lane, rate);
      const early = crossings(x, .002, .035, rate);
      const late = crossings(x, .046, .102, rate);
      assert.ok(early > late * 1.26, [lane, early, late].join(' '));
      assert.ok(Math.abs(late / pitch - 1) < .04, [lane, late].join(' '));
      assert.ok(Math.abs(stats(x, x, rate).dc) < .006);
    }
  }
});

test('the high tick, noise backbeat, and open hat occupy separate lengths and bands', () => {
  const k = tap('k'), h = tap('h'), s = tap('s'), o = tap('o');
  assert.ok(h.length < .07 * 44100 && s.length > h.length * 2 && o.length > s.length);
  assert.notDeepEqual(s, tap('s', 44100, .8, 14));
  assert.ok(balance(h, h, 44100).air > -9);
  assert.ok(balance(k, k, 44100).bass - balance(h, h, 44100).bass > 16);
});

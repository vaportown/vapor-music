// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {render} from '../audio/engines/drums.mjs';
import {balance, spectrogram, stats} from '../audio/meter.mjs';
import {createRenderer} from '../audio/mixer.mjs';
import {parseTrack, perform} from '../track/index.mjs';

const hit = (lane, rate, vel, seed) => render({style: 'hand'}, {lane, vel, seed, dur: .2}, rate);
const voices = ['cgh', 'cgl', 'bgh', 'bgl', 'cl', 'cb', 'gu'];
const channels = out => Array.isArray(out) ? out : [out];
const power = x => x.reduce((sum, a) => sum + a * a, 0);
const bands = (x, rate) => balance(x, x, rate);

// Time to 90% of the energy in one strike, in milliseconds.
function decay(x, rate) {
  const threshold = power(x) * .9;
  let sum = 0;
  return 1000 * x.findIndex(a => (sum += a * a) >= threshold) / rate;
}

test('the hand releases an open conga tone between the muted taps and the brighter slap', () => {
  for (const rate of [8000, 16000, 44100]) for (const lane of ['cgl', 'cgh']) {
    const toe = hit(lane, rate, .25), heel = hit(lane, rate, .33);
    const open = hit(lane, rate, .62), slap = hit(lane, rate, .84);
    const ring = decay(open, rate);
    assert.ok(ring > 60 && ring < 150, lane + ' rings for ' + ring + ' ms');
    assert.ok(decay(toe, rate) < decay(heel, rate) - 10);
    assert.ok(decay(heel, rate) < ring - 20);
    assert.ok(decay(slap, rate) < ring - 10);
    const body = bands(open, rate), snap = bands(slap, rate);
    assert.ok(body.bass > -5);
    assert.ok(snap.mid > body.mid + 6 && snap.presence > body.presence + 9);
    assert.ok(snap.presence > -17, lane + ' loses its snap at ' + rate + ' Hz');
  }
});

test('the two open congas sound a fourth apart across repeated strokes', () => {
  const rate = 16000;
  function pitch(lane, seed) {
    const x = hit(lane, rate, 2 / 3, seed);
    const {low, high, rows, data} = spectrogram(x, x, rate, {columns: 1, rows: 96, low: 70, high: 380});
    return low * (high / low) ** ((data.indexOf(Math.max(...data)) + .5) / rows);
  }
  for (const seed of [1, 7920, 15839]) {
    const low = pitch('cgl', seed), high = pitch('cgh', seed);
    assert.ok(low > 118 && low < 146);
    assert.ok(high / low > 1.26 && high / low < 1.41);
  }
});

test('both bongos leave space for the next sixteenth in a fast martillo', () => {
  for (const rate of [11025, 48000]) for (const lane of ['bgh', 'bgl']) {
    const open = hit(lane, rate, .65), damped = hit(lane, rate, .3);
    const time = decay(open, rate);
    assert.ok(time > 23 && time < 76, lane + ' rings for ' + time + ' ms');
    assert.ok(decay(damped, rate) < time - 5);
    const body = bands(open, rate), accent = bands(hit(lane, rate, .84), rate);
    assert.ok(body.lowmid > -6);
    assert.ok(accent.presence > body.presence + 3);
  }
});

test('the bell body gives a shorter, higher sound than the open mouth', () => {
  for (const rate of [16000, 44100]) {
    const high = hit('cb', rate, .45), low = hit('cb', rate, .8);
    assert.ok(decay(high, rate) < decay(low, rate) - 10);
    assert.ok(bands(high, rate).presence > bands(low, rate).presence + 3);
    assert.ok(decay(low, rate) < 100);
  }
});

test('the claves sound through the midrange and die away between taps', () => {
  for (const rate of [16000, 44100]) {
    const x = hit('cl', rate, .65), wood = bands(x, rate);
    assert.ok(wood.mid > -9 && wood.presence > -9);
    assert.ok(decay(x, rate) > 8 && decay(x, rate) < 30);
  }
});

test('a quick güiro scrape swells over its ridges and excites the wood on both sides', () => {
  for (const rate of [16000, 44100]) {
    const [left, right] = hit('gu', rate, .68);
    for (const x of [left, right]) {
      const start = power(x.subarray(0, Math.round(rate * .06)));
      assert.ok(start < power(x) * .25);
      assert.ok(bands(x, rate).mid > -12);
      assert.ok(decay(x, rate) > 100);
    }
    assert.ok(Math.abs(stats(left, right, rate).correlation) < .9);
  }
});

test('hand strokes replay from their seeds with finite, tapered attacks and releases', () => {
  for (const rate of [8000, 44100, 96000]) for (const lane of voices) {
    const first = hit(lane, rate, .83);
    assert.deepEqual(first, hit(lane, rate, .83, 1));
    assert.notDeepEqual(first, hit(lane, rate, .83, 7920));
    for (const x of channels(first)) {
      const {finite, peakDb, dc} = stats(x, x, rate);
      assert.ok(finite && peakDb > -50 && peakDb < 12 && Math.abs(dc) < .002, lane);
      assert.equal(Math.abs(x[0]), 0);
      assert.equal(Math.abs(x.at(-1)), 0);
    }
    const a = channels(hit(lane, rate, .5 - 1e-6))[0], b = channels(hit(lane, rate, .5))[0];
    assert.ok(stats(a, b, rate).correlation > .995, lane);
  }
});

test('adding coincident claves and congas leaves each hand stroke in its own rotation', () => {
  const p = perform(parseTrack('v19.Marcha/human=0/d:perc/A=bars:2;d.cgh:32723265;d.cgl:...66...;d.cl:..6.6...'));
  assert.deepEqual(p.warnings, []);
  const kit = createRenderer(p, {rate: 11025, tail: 0}).parts[0];
  for (const lane of ['cgh', 'cgl', 'cl']) {
    const strokes = kit.voices.filter(v => v.lane === lane);
    assert.ok(strokes.length > 3);
    assert.deepEqual(strokes.map(s => s.rr), strokes.map((_, i) => i % 3));
  }
});

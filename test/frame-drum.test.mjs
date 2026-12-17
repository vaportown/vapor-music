// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {render} from '../audio/engines/drums.mjs';
import {balance, stats} from '../audio/meter.mjs';

const hit = (lane, rate, vel = .65, seed = 1009) =>
  render({style: 'skins'}, {lane, vel, seed, dur: .2}, rate);
const mono = out => Array.isArray(out) ? out[0] : out;
const strokes = ['lt', 'mt', 'ht', 'h', 'o', 'p'];
const bands = (x, rate) => balance(x, x, rate);

// Time to 90% of the hit energy, in milliseconds.
function decay(x, rate) {
  const threshold = x.reduce((sum, sample) => sum + sample * sample, 0) * .9;
  let sum = 0;
  return x.findIndex(sample => (sum += sample * sample) >= threshold) * 1000 / rate;
}

test('the centre speaks through the midrange and the rim carries a skin tone past the tap', () => {
  for (const rate of [8000, 44100, 96000]) {
    const low = hit('lt', rate), middle = hit('mt', rate), rim = hit('ht', rate);
    const body = bands(low, rate), edge = bands(rim, rate);
    assert.ok(body.bass > -9 && body.lowmid > -10 && body.mid > -16);
    assert.ok(edge.mid > -6 && edge.mid > edge.bass + 6);
    assert.ok(bands(rim.subarray(Math.round(.02 * rate)), rate).mid > -9);
    assert.ok(decay(low, rate) > decay(middle, rate));
    assert.ok(decay(low, rate) > decay(rim, rate) + 12);
    assert.ok(decay(rim, rate) > 25 && decay(rim, rate) < 90);
    assert.ok(decay(low, rate) < 145);
  }
});

test('a hand damps the head and a released jingle rings past the closed stroke', () => {
  for (const rate of [16000, 48000]) {
    const mute = hit('p', rate), click = hit('h', rate), [left, right] = hit('o', rate);
    assert.ok(decay(mute, rate) < decay(hit('mt', rate), rate) - 10);
    assert.ok(decay(left, rate) > decay(click, rate) + 30);
    assert.ok(bands(click, rate).presence > -8);
    assert.ok(bands(left.subarray(Math.round(.05 * rate)), rate).presence > -7);
    assert.ok(Math.abs(stats(left, right, rate).correlation) < .85);
  }
});

test('accents bring out finger contact and the timbre varies smoothly across medium velocities', () => {
  const rate = 44100;
  for (const lane of ['lt', 'ht']) {
    const soft = bands(hit(lane, rate, .24), rate), firm = bands(hit(lane, rate, .9), rate);
    assert.ok(firm.presence > soft.presence + 3, lane);
  }
  for (const lane of strokes) {
    const a = mono(hit(lane, rate, .5 - 1e-6)), b = mono(hit(lane, rate, .5));
    assert.ok(stats(a, b, rate).correlation > .995, lane);
  }
});

test('strokes vary with the seed and replay without clicks across preview and mix rates', () => {
  for (const rate of [8000, 48000, 96000]) for (const lane of strokes) {
    const out = hit(lane, rate, .85);
    assert.deepEqual(out, hit(lane, rate, .85));
    assert.notDeepEqual(out, hit(lane, rate, .85, 8928));
    for (const channel of Array.isArray(out) ? out : [out]) {
      const {finite, peakDb, dc} = stats(channel, channel, rate);
      assert.ok(finite && peakDb > -50 && peakDb < 12 && Math.abs(dc) < .002, lane);
      assert.equal(Math.abs(channel[0]), 0);
      assert.ok(Math.abs(channel.at(-1)) < .0001);
    }
  }
});

test('a quiet rim tap damps the head sooner than a released accent', () => {
  for (const rate of [16000, 44100]) for (const seed of [2559, 10478, 18397]) {
    const soft = hit('ht', rate, .25, seed), firm = hit('ht', rate, .9, seed);
    assert.ok(decay(soft, rate) < decay(firm, rate) - 6);
    assert.ok(bands(soft, rate).mid > -8);
  }
});

test('open jingles keep a stereo image across repeat hits and a default seed', () => {
  const rate = 16000;
  const first = render({style: 'skins'}, {lane: 'o', vel: .7, dur: .1}, rate);
  assert.deepEqual(first, hit('o', rate, .7, 1));
  const next = hit('o', rate, .7, 1 + 7919);
  assert.ok(Math.abs(stats(first[1], next[0], rate).correlation) < .65);
});

test('open jingles keep their last rebound at preview rates', () => {
  // Three mixer rotations of the open hat lane.
  for (const seed of [2435, 10354, 18273]) {
    const ring = rate => decay(mono(hit('o', rate, 7 / 12, seed)), rate);
    const mix = ring(48000);
    for (const rate of [8000, 16000]) assert.ok(Math.abs(ring(rate) - mix) < 20);
  }
});

test('cupped palms carry the pulse below a sharper finger strike at each output rate', () => {
  for (const rate of [8000,16000,44100,48000,96000]) for (const seed of [1,1009,2218,10137,18056]) {
    const cupped = hit('c', rate, .41, seed), open = hit('c', rate, .87, seed);
    for (const side of [0,1]) {
      const body = bands(cupped[side], rate), snap = bands(open[side], rate);
      assert.ok(body.mid > -6 && body.presence < -10);
      assert.ok(snap.presence > body.presence + 3);
      for (const x of [cupped[side],open[side]]) {
        const span = decay(x, rate);
        assert.ok(span > 3 && span < 13, '90% of the energy at ' + span + ' ms');
      }
    }
    assert.notDeepEqual(open[0],open[1]);
    assert.deepEqual(hit('c',rate,.41,seed), cupped);
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {arrangeSonicScenes} from '../runtime/musicbox/sonic-scenes.mjs';
import {environmentChannel, environmentKinds} from '../runtime/musicbox/environment.mjs';
import {grainCloud} from '../runtime/musicbox/granular-delay.mjs';
import {hasShore} from '../runtime/musicbox/analog-drone.mjs';

function phrase(position, atmosphere, edition = 16) {
  return {position, edition, atmosphere, qpm: 100, beats: 4, density: 3, writing: 'breakbeat', shoreSeed: 42,
    notes: [[2, 65, .2], [6, 36, 0], [6, 38, 1], [4, 70, 2], [6, 42, 2.5], [5, 67, 3]].map(
      ([voice, pitch, at]) => ({voice, pitch, at, length: .27, velocity: 66, mix: .9}))};
}

test('soundscapes leave genuine rests, keep Drone and Off clear, and preserve archival gestures', () => {
  const counts = [], kinds = new Set(), grainKinds = new Set(), wetSeats = new Set();
  for (let atmosphere = 0; atmosphere < 5; atmosphere++) {
    let busy = 0, surf = 0, grains = 0, duty = 0;
    for (let seed = 1; seed <= 16; seed++) {
      for (let position = 0; position < 64; position++) {
        const bar = phrase(position, atmosphere), copy = structuredClone(bar);
        arrangeSonicScenes(bar, {index: 1}, seed);
        arrangeSonicScenes(copy, {index: 1}, seed);
        assert.deepEqual(bar, copy);
        assert.equal(bar.shoreSeed, undefined);
        if (bar.environment) {
          const {kind, at, length, level, pan, seed: noise} = bar.environment;
          assert.ok(at >= 0 && length > 0 && at + length <= bar.beats);
          assert.ok(level > 0 && level <= 1 && Math.abs(pan) < .5 && Number.isInteger(noise));
          kinds.add(kind); busy++; duty += length / bar.beats;
          if (kind === 'surf') surf++;
        }
        const sends = bar.notes.filter(n => n.grain);
        assert.ok(sends.length <= 1);
        for (const n of sends) {
          assert.ok(n.grain.amount > 0 && n.grain.amount <= 1);
          assert.notEqual(n.pitch, 36);
          wetSeats.add(n.voice); grainKinds.add(n.grain.motion); grains++;
        }
      }
    }
    counts.push(busy);
    if (atmosphere === 4) assert.equal(grains, 0);
    else assert.ok(grains > 90 && grains < 240);
    assert.ok(duty < 1024 * .125 && surf < 1024 * .05);
  }
  assert.deepEqual([counts[0], counts[4]], [0, 0]);
  assert.ok(counts[1] > 0 && counts[1] < counts[2] && counts[2] < counts[3] && counts[3] < 230);
  assert.deepEqual(kinds, new Set(environmentKinds));
  assert.deepEqual(grainKinds, new Set(['reverse', 'lift', 'repeat']));
  assert.ok(wetSeats.has(6) && [...wetSeats].some(v => v !== 6));
  for (let edition = 1; edition < 16; edition++) {
    const bar = phrase(2, 3, edition), original = structuredClone(bar);
    arrangeSonicScenes(bar, {index: 1}, 37);
    assert.deepEqual(bar, original);
    assert.equal(hasShore(bar), edition >= 13);
  }
  assert.equal(hasShore(phrase(2, 3, 16)), false);
});

test('moving grain heads overlap, read only the captured transient and always empty their finite delay', () => {
  for (const motion of ['repeat', 'lift', 'reverse']) for (const qpm of [4, 68, 134, 1000]) {
    for (const available of [.022, .06, .19, 4]) {
      const gesture = {motion, seed: 17, amount: .72}, cloud = grainCloud(gesture, qpm, available);
      assert.ok(cloud.length >= 4 && cloud.length <= 6);
      assert.deepEqual(cloud, grainCloud(gesture, qpm, available));
      for (const [i, g] of cloud.entries()) {
        const last = g.read + g.length * g.speed;
        assert.ok(Math.min(g.read, last) >= 0 && Math.max(g.read, last) <= Math.min(.19, available));
        assert.ok(g.at - g.read >= 0 && g.at + g.length - last < 1.4);
        assert.ok(g.gain > 0 && g.gain <= .36 && (i === 0 || g.gain < cloud[i - 1].gain));
        if (i) assert.ok(g.at < cloud[i - 1].at + cloud[i - 1].length);
        assert.ok(cloud.filter(h => h.at <= g.at && h.at + h.length > g.at).length <= 4);
      }
      if (motion === 'reverse') assert.ok(cloud.every(g => g.speed < 0));
      if (motion === 'lift') assert.ok(cloud.some(g => g.speed >= 1.5));
      assert.ok(cloud.at(-1).at + cloud.at(-1).length < 1.3);
    }
  }
  assert.deepEqual(grainCloud({motion:'lift', amount:0}, 100, .18), []);
  const drum = grainCloud({motion:'reverse', seed:36, amount:1}, 96, .3, true);
  assert.ok(drum.every(g => g.read <= .084 && g.length < .06 && g.gain <= .5));
  assert.ok(drum.every(g => g.read + g.speed * g.length < .011));
});

test('all outdoor textures produce bounded, distinct stereo signals from small reproducible source zones', () => {
  const stats = [];
  for (const kind of environmentKinds) {
    const left = environmentChannel(kind, 1, 0), right = environmentChannel(kind, 1, 1);
    assert.deepEqual(left, environmentChannel(kind, 1, 0));
    assert.notDeepEqual(left, right);
    assert.notDeepEqual(left, environmentChannel(kind, 2, 0));
    let sum = 0, dx = 0;
    for (let i = 0; i < left.length; i++) {
      assert.ok(Number.isFinite(left[i]) && Math.abs(left[i]) < 1);
      sum += left[i] ** 2;
      if (i) dx += (left[i] - left[i - 1]) ** 2;
    }
    assert.ok(sum / left.length > .001);
    stats.push([sum / left.length, dx / sum]);
  }
  assert.ok(new Set(stats.map(([power]) => power.toFixed(3))).size === 4);
});

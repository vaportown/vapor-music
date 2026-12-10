// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {environmentRegions} from '../sound.mjs';
import {createEnvironment} from '../runtime/musicbox/environment.mjs';
import {createShoreWash} from '../runtime/musicbox/shore-wash.mjs';

// Capture the actual automation submitted to the audio graph, independently
// of its score timeline and readout. Interpolate just as a linear AudioParam.
function audioGraph() {
  function parameter() {
    const events = [];
    return {value: 0, setValueAtTime(value, at) { events.push([at, value]); },
      linearRampToValueAtTime(value, at) { events.push([at, value]); },
      cancelScheduledValues(t) { while (events.length && events.at(-1)[0] >= t) events.pop(); },
      at(t) {
        const a = events.findLast(([at]) => at <= t), b = events.find(([at]) => at > t);
        if (!a) return this.value;
        if (!b) return a[1];
        return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0]));
      }};
  }
  const nodes = [], node = fields => ({...fields, connect(target) { return target; }, disconnect() {}});
  return {nodes, sampleRate: 4000, currentTime: 0,
    createGain() { const n = node({gain: parameter()}); nodes.push(n); return n; },
    createBiquadFilter: () => node({Q: parameter(), frequency: parameter()}),
    createStereoPanner() { const n = node({pan: parameter()}); nodes.push(n); return n; },
    createBufferSource: () => node({playbackRate: parameter(), start() {}, stop() {}}),
    createBuffer: (_, length) => ({getChannelData: () => new Float32Array(length), copyToChannel() {}})};
}
const bar = (edition, number, more = {}) => ({edition, number, beats: 4, qpm: 120, ...more});
const selected = (regions, t) => regions.filter(region => region.start < t && t < region.end);

test('field regions and mixer use the submitted source cap, reservation, envelope and stereo pan', () => {
  const ctx = audioGraph(), field = createEnvironment(ctx, {}), records = [];
  for (const [i, kind] of ['wind', 'brook', 'insects', 'surf'].entries()) {
    const start = 4 * i;
    const b = bar(16, i, {qpm: 60, environment: {kind, seed: i, at: .4, length: 3.8, pan: -.9 + .6 * i, level: .57}});
    field.play(b.environment, b, start, t => .21 + .1 * Math.sin(t));
    records.push({bar: b, start});
    const overlapping = {...b, environment: {...b.environment, at: .51, level: .85, kind: 'insects'}};
    field.play(overlapping.environment, overlapping, start, () => 0);
    records.push({bar: overlapping, start});
  }
  const regions = environmentRegions(records);
  assert.deepEqual(regions.map(r => r.kind), ['wind','brook','insects','surf']);
  for (const r of regions) {
    assert.ok(Math.abs(r.end - r.start - 2.35) < 1e-12);
    assert.ok(Math.abs(r.pan) <= .6);
  }
  for (let t = .017; t < 16; t += .071) {
    const actual = ctx.nodes.filter(n => n.gain && n.gain.at(t) > 0);
    const read = field.readings(t);
    assert.equal(read.length, actual.length);
    assert.equal(read.length, selected(regions, t).length);
    if (read.length) {
      assert.ok(Math.abs(read[0].gain - actual[0].gain.at(t)) < 1e-12);
      assert.equal(read[0].pan, selected(regions, t)[0].pan);
    }
  }
  field.close();
  assert.deepEqual(field.readings(1.6), []);
});

test('archived shore real gaps, cross-bar swells and final .7s release follow both physical bands', () => {
  for (const edition of [13, 14, 15]) {
    const ctx = audioGraph(), shore = createShoreWash(ctx, {}), records = [];
    for (let i = 0; i < 7; i++) {
      const b = bar(edition, i, {atmosphere: 3, shoreSeed: 2});
      shore.schedule(2, 2*i, 2*i+2, t => .1 + .3 * (1 + Math.sin(t)));
      records.push({bar: b, start: 2*i, shoreStart: 0});
    }
    const regions = environmentRegions([...records, {bar: bar(edition, 7, {atmosphere: 0, shoreSeed: 2}), start: 14}]);
    assert.ok(regions.length >= 2);
    assert.ok(regions[0].start > 0 && regions[0].end < regions[1].start);
    assert.equal(regions.at(-1).end, 14.7);
    const clipped = environmentRegions(records.slice(3));
    const [body, bodyPan, foam, foamPan] = ctx.nodes;
    for (let t = .043; t < 16; t += .064) {
      const a = body.gain.at(t), b = foam.gain.at(t), power = a*a + b*b;
      const seen = shore.readings(t), planned = selected(regions, t);
      assert.equal(seen.length, Number(power > 0));
      assert.equal(planned.length, seen.length);
      if (t > 6) assert.equal(selected(clipped, t).length, seen.length);
      if (seen.length) {
        assert.equal(seen[0].kind, 'shore');
        assert.ok(Math.abs(Math.sqrt(power) - seen[0].gain) < 1e-11);
        assert.ok(Math.abs((a*a*bodyPan.pan.at(t) + b*b*foamPan.pan.at(t)) / power - seen[0].pan) < 1e-10);
      }
    }
    shore.close();
    assert.deepEqual(shore.readings(3), []);
  }
});

test('unsupported editions, absent events and silent gestures have no regions', () => {
  for (const edition of [1, 12, 13, 14, 15, 16, 17]) {
    for (const atmosphere of [0, 1, 2, 4]) {
      const b = bar(edition, 0, {atmosphere, shoreSeed: 319, environment: {kind: 'wind', at: 0, length: 1, level: 0, pan: 0}});
      assert.deepEqual(environmentRegions([{bar: b, start: 0}]), []);
    }
  }
});

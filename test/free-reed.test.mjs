// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {midiHz, tau} from '../audio/dsp.mjs';
import {maxFrames} from '../audio/engines/wave.mjs';
import {balance} from '../audio/meter.mjs';
import {patches, renderNote} from '../audio/patches.mjs';

const reeds = ['accordion', 'bandoneon', 'harmonica'];
function play(id, rate, pitch, changes = {}, note = {}) {
  const out = renderNote({...patches[id], ...changes}, {pitch, hz: midiHz(pitch), vel: .65, dur: 1, seed: 9113, ...note}, rate);
  return Array.isArray(out) ? out[0] : out;
}

function partial(x, rate, hz, start, seconds) {
  const first = Math.round(start * rate), n = Math.round(seconds * rate);
  let a = 0, b = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const s = x[first + i], w = 1 - Math.cos(tau * i / n), phase = tau * hz * (first + i) / rate;
    a += s * w * Math.cos(phase);
    b += s * w * Math.sin(phase);
    sum += s * s * w;
  }
  return {power: 2 * (a * a + b * b) / (n * sum), phase: Math.atan2(b, a) / tau};
}

test('the high bandoneon octave speaks independently under firm pressure', () => {
  const hz = midiHz(72);
  for (const rate of [11025, 44100]) {
    const rank = pressure => {
      const x = play('bandoneon', rate, 72, {pressure, drift: 0}, {seed: 1234});
      const root = t => partial(x, rate, hz, t, .1), octave = t => partial(x, rate, 2 * hz, t, .1);
      // Subtract the common motion of the two pitches. A fixed second
      // harmonic keeps the same relative phase through the stroke.
      const phase = t => octave(t).phase - 2 * root(t).phase;
      const delta = phase(.49) - phase(.18);
      return {relative: octave(.28).power / root(.28).power, motion: Math.abs(delta - Math.round(delta))};
    };
    const soft = rank(.035), loud = rank(.96);
    assert.ok(soft.relative < .25 && loud.relative > 5 * soft.relative);
    assert.ok(soft.motion < .015 && loud.motion > .04);
  }
});

test('the accordion narrows the distance between ranks in the treble and honors a written detune', () => {
  const rate = 22050, hz = midiHz(84);
  for (const changes of [{}, {detune: 14}]) {
    const x = play('accordion', rate, 84, {drift: 0, ...changes});
    const band = delta => partial(x, rate, hz - delta, .2, .72).power + partial(x, rate, hz + delta, .2, .72).power;
    const narrow = band(2.7), wide = band(8.5);
    assert.ok(changes.detune ? wide > 20 * narrow : narrow > 20 * wide);
  }
});

test('lighter tongues speak sooner and the three instruments carry different overtones', () => {
  const rate = 44100, hz = midiHz(60);
  const measure = (id, pitch) => play(id, rate, pitch, {voices: 1, drift: 0, vib: 0, chiff: 0});
  for (const id of reeds) {
    const attack = x => {
      const energy = (start, end) => x.subarray(Math.round(start * rate), Math.round(end * rate)).reduce((a, v) => a + v * v, 0);
      return energy(.014, .032) / energy(.23, .43);
    };
    assert.ok(attack(measure(id, 72)) > 4 * attack(measure(id, 48)), id);
  }
  const [box, band, harp] = reeds.map(id => measure(id, 60));
  const power = (x, h) => partial(x, rate, hz * h, .28, .1).power;
  assert.ok(power(box, 3) > 3 * power(box, 2));
  assert.ok(power(band, 2) > 2 * power(box, 2));
  assert.ok(balance(harp, harp, rate).air > balance(band, band, rate).air + 6);
});

test('a descending slide omits the octave above the playback limit and preserves the next attack', () => {
  const rate = 11025, hz = midiHz(103);
  for (const id of reeds) {
    const note = {dur: .031};
    const cut = play(id, rate, 72, {}, note);
    assert.equal(cut.length, maxFrames(patches[id], note, rate));
    assert.ok(cut[0] === 0 && Math.abs(cut.at(-1)) < 1e-6 && cut.some(v => Math.abs(v) > .01), id);
    const x = play(id, rate, 72, {voices: 1, glide: 4, pressure: 1, chiff: 0}, {glideFrom: 103});
    const power = f => partial(x, rate, f, .025, .035).power;
    assert.ok(power(hz) > .4 && power(rate - 2 * hz) < 1e-6, id);
    for (const invalid of [{hz: NaN}, {hz: rate}, {glideFrom: NaN}, {dur: 0}]) {
      assert.ok(play(id, rate, 72, {}, invalid).every(v => v === 0), id);
    }
    assert.deepEqual(play(id, rate, 72, {}, note), cut);
  }
});

test('a hard stroke leaves headroom at the raw instrument output', () => {
  for (const rate of [11025, 44100]) {
    for (const [id, pitch, dur, index] of [['accordion', 44, .4, 1], ['bandoneon', 55, .117, 0], ['harmonica', 49, 1.18, 3]]) {
      const note = {pitch, hz: midiHz(pitch), vel: 1, dur, seed: 1009 + 31 * pitch + 7919 * index};
      const out = renderNote(patches[id], note, rate);
      for (const x of Array.isArray(out) ? out : [out]) {
        assert.ok(x.some(v => Math.abs(v) > .1) && x.every(v => Math.abs(v) < 1), id + ' at ' + rate);
      }
    }
  }
});

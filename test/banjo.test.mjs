// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {membrane} from '../audio/engines/membrane.mjs';
import {patches, renderNote, shapePatch} from '../audio/patches.mjs';
import {midiHz, noiseSource, tau} from '../audio/dsp.mjs';

function pluck(pitch, rate, seed, glideFrom, patch = {}) {
  return renderNote({...patches.banjo, glide: .05, ...patch},
    {pitch, hz: midiHz(pitch), dur: .74, vel: .78, seed, glideFrom}, rate);
}

// Measure the partial with a fixed phase origin across windows. Relative
// phase at two points estimates the pitch even when an overtone is louder.
function measure(samples, rate, start, span, hz) {
  const from = Math.round(start * rate), n = Math.round(span * rate);
  let re = 0, im = 0, total = 0;
  for (let i = 0; i < n; ++i) {
    const w = 1 - Math.cos(tau * i / n), y = samples[from + i];
    const theta = tau * (from + i) * hz / rate;
    re += y * w * Math.cos(theta);
    im -= y * w * Math.sin(theta);
    total += w * y * y;
  }
  const power = total / n, partial = 2 * (re * re + im * im) / (n * n);
  return {power, partial, share: partial / power, phase: Math.atan2(im, re)};
}

test('the open first string gives up its bright third partial before its fundamental', () => {
  // Compare the direction of the decay with the first two plucks in
  // Fig. 9 of Politzer, Inharmonic Partials and Banjo Ring (2024).
  const hz = midiHz(62);
  for (const rate of [11025, 44100, 96000]) for (const seed of [7, 118, 201]) {
    const x = pluck(62, rate, seed);
    const first = measure(x, rate, 0, .043, hz), later = measure(x, rate, .19, .15, hz);
    const attack = measure(x, rate, 0, .043, hz * 3).partial / first.partial;
    const ring = measure(x, rate, .19, .15, hz * 3).partial / later.partial;
    assert.ok(attack > 1 && ring < .7 && attack > 3 * ring, [rate, seed, attack, ring]);
    const decay = measure(x, rate, .4, .15, hz).power / first.power;
    assert.ok(decay > .012 && decay < .12, [rate, seed, decay]);
  }
});

test('short decay settings keep the fractional delay stable on both polarizations', () => {
  for (const [pitch, rate] of [[55, 44100], [62, 44100], [62, 22050], [67, 24000], [40, 96000]]) {
    for (const dec of [5, 10, 20, 40, 60, 100]) {
      const patch = shapePatch('banjo', [['dec', [dec]]]);
      const note = {pitch, hz: midiHz(pitch), dur: .4, vel: .76, seed: 557};
      const x = renderNote(patch, note, rate);
      assert.ok(x.every(y => Math.abs(y) < 4), [pitch, rate, dec]);
    }
  }
});

test('a held D4 loses its metallic edge as the fundamental carries on', () => {
  const hz = midiHz(62);
  for (const rate of [22050, 44100, 48000]) {
    const x = renderNote(patches.banjo, {pitch: 62, hz, dur: 1.5, vel: .78, seed: 497}, rate);
    const root = measure(x, rate, 1.2, .16, hz);
    const third = measure(x, rate, 1.2, .16, 3 * hz);
    assert.ok(root.share > .65 && third.partial < .08 * root.partial, [rate, root.share, third.share]);
  }
});

test('a slide from outside the playable range cannot allocate an unbounded delay', () => {
  const note = pluck(62, 44100, 224, -512);
  assert.ok(note.length > 0 && note.every(Number.isFinite));
});

test('a string sliding in either direction lands on the written pitch as the head rings', () => {
  for (const rate of [8000, 44100, 96000]) for (const pitch of [50, 62, 74]) {
    for (const glideFrom of [pitch - 3, pitch + 2]) {
      const hz = midiHz(pitch), seed = 7403 + 37 * pitch;
      const x = pluck(pitch, rate, seed, glideFrom);
      const span = Math.round(.134 * hz) / hz;
      const a = measure(x, rate, .141, span, hz), b = measure(x, rate, .252, span, hz);
      const shift = b.phase - a.phase;
      const offset = Math.atan2(Math.sin(shift), Math.cos(shift)) / (tau * .111);
      const cents = 1200 * Math.log2(1 + offset / hz);
      assert.ok(b.share > .08 && Math.abs(cents) < 5, [rate, pitch, glideFrom, b.share, cents]);
      assert.ok(x.every(Number.isFinite));
    }
  }
});

test('the banjo bridge cannot add wave energy, including at maximum resonance', () => {
  for (const rate of [8000, 44100, 96000]) for (const pitch of [50, 55, 59, 62, 67, 72]) {
    const noise = noiseSource(811 * pitch), hz = midiHz(pitch);
    const head = membrane({...patches.banjo, resonance: 1}, pitch, hz, rate);
    assert.ok(Number.isFinite(head.delay) && Math.abs(head.delay) < rate / (4 * hz));
    let incident = 0, reflected = 0;
    for (let i = 0; i < rate / 5; i++) {
      const x = i < rate / 20 ? .4 * noise() + Math.sin(tau * i * hz / rate) : 0;
      const y = x - 2 * head.step(x);
      incident += x * x;
      reflected += y * y;
      if (!(i % 128)) assert.ok(reflected <= incident + 1e-7, [rate, pitch, i]);
    }
    assert.ok(reflected < .999 * incident, [rate, pitch, reflected / incident]);
  }
});

test('an octave slide passes through six semitones in both directions', () => {
  for (const rate of [22050, 44100, 48000]) for (const pitch of [62, 74]) {
    const x = pluck(pitch, rate, 557, 136 - pitch, {glide: .48});
    const hz = midiHz(68);
    const a = measure(x, rate, .224, .024, hz), b = measure(x, rate, .232, .024, hz);
    const shift = b.phase - a.phase;
    const offset = Math.atan2(Math.sin(shift), Math.cos(shift)) / (tau * .008);
    const cents = 1200 * Math.log2(1 + offset / hz);
    assert.ok(Math.abs(cents) < 25, [rate, pitch, cents]);
  }
});

test('fine tuning around an open string keeps the same gauge', () => {
  for (const pitch of [55, 59, 62, 67]) {
    const rate = 44100;
    function played(cents) {
      const tuning = Array(12).fill(0);
      tuning[pitch % 12] = cents;
      const x = pluck(pitch, rate, 557, undefined, {tuning});
      return measure(x, rate, .12, .1, 3 * midiHz(pitch) * 2 ** (cents / 1200));
    }
    let prior = played(-16);
    for (let cents = -15; cents <= 8; cents += 1) {
      const next = played(cents);
      const db = 10 * Math.log10(next.power / prior.power);
      assert.ok(Math.abs(db) < .8, [pitch, cents, db]);
      prior = next;
    }
  }
});

test('a short starting period excites the string during a downward slide', () => {
  for (const [rate, pitch, from] of [[8000,55,97],[44100,48,118]]) {
    const samples = pluck(pitch, rate, 557, from);
    assert.ok(samples.every(Number.isFinite));
    const target = samples.subarray(Math.round(rate * .13), Math.round(rate * .31));
    const rms = Math.sqrt(target.reduce((sum,x) => sum + x * x, 0) / target.length);
    assert.ok(rms > .001, [rate,pitch,from,rms]);
  }
});

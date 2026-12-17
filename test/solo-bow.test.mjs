// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {midiHz, tau} from '../audio/dsp.mjs';
import {patches, renderNote} from '../audio/patches.mjs';

const rate = 24000;
function play(id, pitch, patch = {}, change = {}) {
  return renderNote({...patches[id], vib: 0, drift: 0, ...patch},
    {pitch, hz: midiHz(pitch), vel: .74, seed: 5712 + pitch * 383, dur: .9, ...change}, rate);
}

// Project a Hann window onto the written partial, including fractional
// pitches. Normalize to the energy in that same window.
function partial(x, hz, at = .42, duration = .2) {
  const start = Math.round(at * rate), n = Math.round(duration * rate);
  let re = 0, im = 0, energy = 0;
  for (let j = 0; j < n; j++) {
    const y = x[start + j], w = y * (1 - Math.cos(tau * j / n));
    const phase = tau * hz * (start + j) / rate;
    re += w * Math.cos(phase);
    im -= w * Math.sin(phase);
    energy += w * y;
  }
  return {power: 2 * (re * re + im * im) / (n * energy), phase: Math.atan2(im, re) / tau};
}

const median = a => a.sort((x, y) => x - y)[a.length >> 1];
const lowStrings = {violin: 55, viola: 48, cello: 36, contrabass: 28, erhu: 62};

test('low strings speak through the air and body modes above the fundamental', () => {
  for (const [id, open] of Object.entries(lowStrings)) {
    const ratios = [open, open + 1, open + 2].map(pitch => {
      const x = play(id, pitch), hz = midiHz(pitch);
      const power = k => partial(x, k * hz).power;
      return (power(2) + power(3)) / power(1);
    });
    assert.ok(median(ratios) > 2, id + ' ratios ' + ratios);
  }
});

test('the brighter register moves up with the player on each instrument', () => {
  for (const [id, open, split] of [['violin', 55, 1650], ['viola', 48, 1200], ['cello', 36, 900]]) {
    const share = start => median([start, start + 2, start + 4].map(pitch => {
      const x = play(id, pitch), hz = midiHz(pitch);
      let high = 0;
      for (let k = Math.ceil(split / hz); k * hz < 7000; k++) high += partial(x, k * hz).power;
      return high;
    }));
    const low = share(open), high = share(open + 21);
    assert.ok(high > 2 * low && high > .15, id + ' upper energy ' + low + ' to ' + high);
  }
});

test('rosin builds from silence and a slide carries less bow noise than a fresh stroke', () => {
  for (const [id, open] of Object.entries(lowStrings)) {
    const pitch = open + 5;
    const onset = glideFrom => {
      const a = play(id, pitch, {}, {glideFrom});
      const b = play(id, pitch, {chiff: 0}, {glideFrom});
      let energy = 0;
      for (let j = 0; j < rate * .04; j++) energy += (a[j] - b[j]) ** 2;
      assert.equal(Math.abs(a[0]), 0, id + ' first sample');
      return energy;
    };
    const fresh = onset(null), slide = onset(pitch - 2);
    assert.ok(fresh > 15 * slide && slide > 0, id + ' contact ' + fresh + ', slur ' + slide);
  }
});

test('both channels of a bowed unison pass through the same body', () => {
  for (const id of Object.keys(lowStrings)) {
    const [l, r] = play(id, lowStrings[id] + 7, {voices: 3, spread: 0});
    assert.ok(l.every((x, i) => x === r[i]), id);
  }
});

test('invalid bowed pitches and slides leave silence without affecting the next stroke', () => {
  const before = play('cello', 50);
  const bad = [{hz: 0}, {hz: NaN}, {hz: rate}, {hz: Number.MIN_VALUE, glideFrom: 60},
    {glideFrom: Infinity}, {glideFrom: NaN}, {dur: 0}];
  for (const change of bad) {
    assert.ok(play('cello', 50, {}, change).every(x => x === 0));
  }
  assert.ok(play('cello', 50).every((x, i) => x === before[i]));
});

test('short releases damp the low modes before the buffer ends', () => {
  for (const [id, pitch] of Object.entries(lowStrings)) {
    const env = {...patches[id].env, a: .004, r: .001};
    const x = play(id, pitch, {env, resonance: 1}, {dur: .08});
    assert.ok(x.some(v => Math.abs(v) > .1));
    assert.ok(Math.abs(x.at(-1)) < 1e-6, id + ' ends on ' + x.at(-1));
  }
});

test('the string section carries the lower desks through their body modes', () => {
  for (const id of ['strings', 'trem']) {
    const roots = [43, 48, 52, 55, 60].map(pitch => {
      const x = play(id, pitch, {voices: 1});
      return partial(x, midiHz(pitch)).power;
    });
    assert.ok(median(roots) < .55, id + ' fundamental share ' + roots);
  }
});

test('tremolo bow changes alter the spectrum even after removing level changes', () => {
  const pitch = 62, hz = midiHz(pitch);
  function motion(trem) {
    const x = play('trem', pitch, {voices: 1, chiff: 0, breath: 0, trem}, {dur: 1.4});
    // Sample the fourth harmonic relative to the root at 100 Hz.
    const colour = Array.from({length: 100}, (_, j) => {
      const power = h => partial(x, h * hz, .28 + j / 100, .024).power;
      return 10 * Math.log10(power(4) / power(1));
    });
    const mean = colour.reduce((a, b) => a + b) / colour.length;
    let energy = 0;
    for (let f = 10; f <= 15; f++) {
      let re = 0, im = 0;
      for (const [i, y] of colour.entries()) {
        re += (y - mean) * Math.cos(tau * f * i / 100);
        im += (y - mean) * Math.sin(tau * f * i / 100);
      }
      energy += 2 * (re ** 2 + im ** 2) / colour.length ** 2;
    }
    return Math.sqrt(energy);
  }
  const still = motion(0), strokes = motion(patches.trem.trem);
  assert.ok(strokes > still * 2 && strokes > .35, 'colour motion ' + still + ' to ' + strokes);
});

test('retuning a free string changes its response at a shared partial', () => {
  // A4's second partial is close to the D string's third. Retune the
  // D and E strings away from the shared partials while holding A4.
  const tuning = Array(12).fill(0);
  tuning[2] = tuning[4] = 67;
  const patch = {breath: 0, chiff: 0};
  const normal = play('violin', 69, patch);
  const altered = play('violin', 69, {...patch, tuning});
  const tail = x => {
    let power = 0;
    for (let i = Math.round(rate * 1.02); i < rate * 1.08; i++) power += x[i] ** 2;
    return power;
  };
  assert.ok(tail(normal) > 2 * tail(altered), 'open string decay ' + tail(normal) + ' vs ' + tail(altered));
  const dry = play('violin', 69, {...patch, resonance: 0});
  const muted = play('violin', 69, {...patch, resonance: 0, tuning});
  assert.ok(dry.every((x, i) => x === muted[i]));
});

test('a long bow picks up the string again after the opening scrape has died', () => {
  const patch = {breath: 0};
  const x = play('cello', 48, patch, {dur: 7}), quiet = play('cello', 48, {...patch, chiff: 0}, {dur: 7});
  function noise(from, to) {
    let power = 0;
    for (let i = from * rate; i < to * rate; i++) power += (x[i] - quiet[i]) ** 2;
    return power;
  }
  const opening = noise(0, .5), middle = noise(1, 2), change = noise(2, 6.5);
  assert.ok(middle < .001 * opening && change > .01 * opening, 'rosin ' + [opening, middle, change]);
});

test('after a slide the sustained partials follow the tuned pitch', () => {
  for (const [id, open] of Object.entries(lowStrings)) {
    const pitch = open + 9, hz = midiHz(pitch - .37);
    const tuning = Array(12).fill(0);
    tuning[pitch % 12] = -37;
    const x = play(id, pitch, {tuning, glide: .29, breath: 0}, {glideFrom: pitch + 7, dur: 1.2});
    const bands = [1, 2, 3, 4].map(h => ({hz: h * hz, power: partial(x, h * hz).power}));
    const best = bands.sort((a, b) => b.power - a.power)[0].hz;
    const shift = partial(x, best, .89).phase - partial(x, best, .39).phase;
    const detune = 1200 * Math.log2(1 + (shift - Math.round(shift)) / (.5 * best));
    assert.ok(partial(x, best).power > .06 && Math.abs(detune) < 1.5, id + ' deviation ' + detune);
  }
});

test('a high entrance limits the bowed harmonics without darkening a repeated low note', () => {
  const pitch = 62, from = 99;
  const controls = {glide: 4, pressure: 1, breath: 0, chiff: 0};
  const held = play('violin', pitch, controls);
  const slide = play('violin', pitch, controls, {glideFrom: from});
  const hz = midiHz(from);
  // The fifth harmonic would fold back below Nyquist on the high note.
  assert.ok(partial(slide, hz, .021, .028).power > .015);
  assert.ok(partial(slide, rate - 5 * hz, .021, .028).power < 1e-5);
  assert.ok(partial(held, 5 * midiHz(pitch)).power > .003);
  assert.ok(play('violin', pitch, controls).every((x, i) => x === held[i]));
});

test('short, loud unisons stay bounded at preview and export rates', () => {
  for (const [id, open] of Object.entries({...lowStrings, strings: 43, trem: 55})) {
    for (const sampleRate of [11025, 48000]) {
      const patch = {...patches[id], voices: 3, detune: 31, resonance: 1, pressure: 1, bright: 0};
      const pitch = open + 9;
      const channels = renderNote(patch,
        {pitch, hz: midiHz(pitch), glideFrom: open, dur: .08, vel: 1, seed: 31459}, sampleRate);
      for (const channel of channels) {
        assert.ok(channel.some(x => Math.abs(x) > .04) && channel.every(x => Math.abs(x) < 4), id);
      }
    }
  }
});

test('the erhu keeps enough odd harmonics to distinguish G4 from G5', () => {
  for (const pitch of [66, 67, 68]) {
    const x = play('erhu', pitch, {breath: 0, chiff: 0});
    const power = k => partial(x, k * midiHz(pitch)).power;
    assert.ok(power(2) > .25, 'weak membrane response on ' + pitch);
    assert.ok(power(1) + power(3) + power(5) > .06, 'ambiguous octave on ' + pitch);
  }
});

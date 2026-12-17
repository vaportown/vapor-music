// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {patches, renderNote, shapePatch} from '../audio/patches.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';
import {createRenderer} from '../audio/mixer.mjs';
import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';

const rate = 24000;
const straight = {vib: 0, drift: 0, breath: 0, consonant: 0};
const sing = (id, hz, settings = {}, note = {}, fs = rate) => renderNote({...patches[id], ...settings},
  {pitch: 69 + 12 * Math.log2(hz / 440), hz, vel: .75, dur: 1.35, seed: 7111, ...note}, fs);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// Project onto the harmonics inside a band over a whole number of cycles.
// All pitch choices in these probes give an integer period count in 100 ms.
function band(samples, hz, low, high, time, fs = rate) {
  const count = fs / 10, start = Math.round(fs * time);
  let energy = 0, power = 0;
  for (let j = 0; j < count; j++) power += samples[start + j] ** 2;
  for (let f = Math.ceil(low / hz) * hz; f < high; f += hz) {
    let re = 0, im = 0;
    for (let j = 0; j < count; j++) {
      const x = samples[start + j], phase = tau * f * j / fs;
      re += x * Math.cos(phase);
      im += x * Math.sin(phase);
    }
    energy += re * re + im * im;
  }
  return 2 * energy / (power * count);
}

test('the open vowel projects above the root and the front vowel carries its own upper resonance', () => {
  const pitches = [100, 130, 160, 190, 220];
  const focus = (vowel, a, b) => mean(pitches.map(hz =>
    band(sing('voice', hz, {...straight, vowels: [vowel]}), hz, a, b, .48)));
  const open = focus('a', 550, 960);
  assert.ok(open > .34, 'fraction of ah between 550 and 960 Hz ' + open);
  const front = focus('i', 1650, 2650), back = focus('u', 1650, 2650);
  assert.ok(front > 10 * back, 'ee / oo near 2 kHz ' + front / back);
});

test('a sung ah to ee passes through intermediate mouth shapes', () => {
  const hz = 120;
  const x = sing('voice', hz, {...straight, vowels: ['a', 'i'], vowelGlide: .9});
  const [start, middle, end] = [.07, .49, 1.08].map(t => band(x, hz, 448, 626, t));
  assert.ok(middle > .25 && middle > (start + end) * 1.2, [start, middle, end].join(', '));
});

test('two singers can enter apart across the stereo field with detune off', () => {
  // Send each singer to a different channel to isolate their entrances.
  const gaps = [];
  for (let seed = 1; seed <= 9; seed++) {
    const [left, right] = sing('choir', 140, {...straight, detune: 0, voices: 2, spread: 1}, {seed: 991 * seed});
    const onset = x => x.findIndex(y => Math.abs(y) > .00025);
    const a = onset(left), b = onset(right);
    assert.ok(a >= 0 && b >= 0 && Math.max(a, b) < .08 * rate);
    gaps.push(Math.abs(a - b) / rate);
  }
  assert.ok(mean(gaps) > .005, 'mean entrance gap ' + mean(gaps) + ' s');
});

test('an unheard note produces no pitched foldback or aspiration even with a slide', () => {
  for (const id of ['voice', 'choir', 'oohs', 'hum']) {
    const out = sing(id, 7000, {}, {dur: .05, glideFrom: 50}, 11025);
    for (const channel of Array.isArray(out) ? out : [out]) {
      assert.ok(channel.every(x => x === 0), id);
    }
  }
});

test('the singing voice holds pitch and preserves the note envelope across output rates', () => {
  for (const fs of [11025, 24000, 44100, 48000]) {
    const hz = 380;
    const x = sing('voice', hz, {...straight, vowels: ['u']}, {dur: .7}, fs);
    const start = Math.round(.4 * fs), length = Math.round(.2 * fs);
    let a = 0, b = 0, power = 0;
    for (let i = 0; i < length; i++) {
      const sample = x[start + i], angle = tau * hz * i / fs;
      a += sample * Math.cos(angle);
      b += sample * Math.sin(angle);
      power += sample * sample;
    }
    const share = 2 * (a * a + b * b) / (length * power);
    assert.ok(share > .6, fs + ' Hz share ' + share);
    assert.ok(x.every(Number.isFinite) && Math.abs(x[0]) < .001 && Math.abs(x.at(-1)) < .005);
  }
});

test('one syllable can span slurred notes without changing fresh attacks', () => {
  for (const id of ['voice', 'choir', 'oohs', 'hum']) {
    const phrase = (amount, vowel, from = 57, port = 75) => {
      const patch = shapePatch(id, [['vowel', [vowel]], ['melisma', [String(amount)]], ['port', [String(port)]]]);
      const out = sing(id, 250, patch, {dur:.48, glideFrom:from}, 12000);
      return Array.isArray(out) ? out[0] : out;
    };
    const held = phrase(100, 'mo'), end = phrase(0, 'o');
    assert.ok(held.some(x => Math.abs(x) > .01));
    assert.ok(held.every(Number.isFinite));
    assert.ok(held.every((v, i) => v === end[i]));
    const original = phrase(0, 'mo');
    assert.ok(original.some((x, i) => Math.abs(x - held[i]) > .02), id);
    const partial = phrase(50, 'mo');
    assert.ok(partial.some((x, i) => Math.abs(x - held[i]) > .01));
    assert.ok(partial.some((x, i) => Math.abs(x - original[i]) > .01));
    assert.deepEqual(phrase(100, 'mo', null), phrase(0, 'mo', null));
    assert.deepEqual(phrase(100, 'mo', 57, 0), phrase(0, 'mo', 57, 0));
  }
});

test('changing the render block size leaves the sung notes and repeated entrances intact', () => {
  const song = perform(parseTrack('v19.Voices/tempo=160/human=0/a:choir.vowel=ao.rev0/b:hum.uni1.rev0/A=chords:C;a:C4C4C4C4;b:G3-'));
  function collect(size) {
    const cache = new Map();
    const r = createRenderer(song, {cache, rate: 12000, tail: .35});
    const data = [new Float32Array(r.length), new Float32Array(r.length)];
    for (let at = 0; at < r.length;) {
      const out = r.render(size);
      for (let i = 0; i < data.length; i++) data[i].set(out[i], at);
      at += out[0].length;
    }
    return {cache, data};
  }
  const {cache, data} = collect(317);
  const large = collect(4096);
  // Summing an overlapping release can round a mixed sample differently.
  // Individual notes must be bit-identical at either block size.
  assert.deepEqual(large.cache, cache);
  let error = 0;
  for (let i = 0; i < data.length; i++) {
    for (let j = 0; j < data[i].length; j++) error = Math.max(error, Math.abs(data[i][j] - large.data[i][j]));
  }
  assert.ok(error < 1e-6, 'maximum mixer difference ' + error);
  const strikes = [...cache.values()].filter(c => c.R);
  assert.equal(strikes.length, 3);
  assert.notDeepEqual(strikes[0].L, strikes[1].L);
});

test('seeking into a held sung note after a vowel edit and undo uses the matching take', () => {
  const cache = new Map();
  function resume(vowel, cache) {
    const song = perform(parseTrack('v19.Vowel/tempo=96/human=0/a:voice.vowel=' + vowel + '/A=chords:C;a:C4---'));
    return createRenderer(song, {rate: 12000, from: .4, cache}).render(2048);
  }
  const a = resume('a', cache);
  const i = resume('i', cache);
  assert.notDeepEqual(i, a);
  assert.deepEqual(i, resume('i', new Map()));
  assert.deepEqual(a, resume('a', cache));
});

test('a one millisecond attack and decay speak even when the sustain is zero', () => {
  for (const fs of [11025, 44100, 48000]) for (const id of ['voice', 'choir']) {
    const note = sing(id, 220, {env: {a: .001, d: .001, s: 0, r: .001}}, {dur: .06}, fs);
    const x = Array.isArray(note) ? note[0] : note;
    const power = x.reduce((sum, v) => sum + v * v, 0);
    assert.ok(power > .001 * fs * .002, id + ' at ' + fs + ' Hz energy ' + power);
    assert.ok(x.subarray(Math.round(.015 * fs)).every(v => Math.abs(v) < .001));
  }
});

test('upper-register harmonics stay below -60 dB at possible interpolation images', () => {
  // Look across the image bands of both 14.7 and 22.05 kHz.
  // A high partial beside Nyquist needs more samples per cycle.
  const fs = 44100;
  for (const hz of [520, 720, 950, 1370, 1500]) {
    const x = sing('voice', hz, straight, {seed: 5561}, fs);
    let worst = 0;
    for (const stride of [2, 3]) {
      const internal = fs / stride;
      for (let h = 1; h <= 8 && h * hz < internal / 2; h++) {
        const f = internal - h * hz;
        worst = Math.max(worst, band(x, f, f, f + 1, .4, fs));
      }
    }
    assert.ok(worst < 1e-6, hz + ' Hz image ' + 10 * Math.log10(worst) + ' dB');
  }
});

test('a soloist tapers the last part of a sustained vowel before the written release', () => {
  const taper = [130, 180, 240, 300, 380, 470].map((hz, i) => {
    const x = sing('voice', hz, {vib: 0}, {dur: 1.25, seed: 1009 + 31 * i});
    function power(a, b) {
      const span = x.subarray(Math.round(a * rate), Math.round(b * rate));
      return span.reduce((s, v) => s + v * v, 0) / span.length;
    }
    return 10 * Math.log10(power(.3, .8) / power(1.18, 1.25));
  });
  assert.ok(mean(taper) > 2, 'mean taper ' + mean(taper) + ' dB');
});

test('a vowel loses upper harmonics as the singer backs off', () => {
  const pitches = [120, 150, 180, 210, 240];
  const above = vel => mean(pitches.map(hz =>
    band(sing('voice', hz, straight, {vel}), hz, 1800, 3400, .43)));
  const difference = 10 * Math.log10(above(.84) / above(.33));
  assert.ok(difference > 4, 'change above 1800 Hz ' + difference + ' dB');
});

test('a ninth singer changes the section, and a slide respects the requested portamento', () => {
  const hz = midiHz(64), note = {dur: .42};
  const eight = sing('choir', hz, {voices: 8}, note);
  const nine = sing('choir', hz, {voices: 9}, note);
  assert.notDeepEqual(eight[0], nine[0]);
  const direct = sing('voice', hz, {glide: 0}, note);
  const off = sing('voice', hz, {glide: 0}, {...note, glideFrom: 60});
  const slide = sing('voice', hz, {glide: .22}, {...note, glideFrom: 60});
  assert.deepEqual(direct, off);
  assert.notDeepEqual(off, slide);
});

// Correlate at one period of the expected pitch. A short window
// limits pitch movement during slides. Bass notes need more cycles.
function agreement(samples, center, hz, halfWindow = 300) {
  const lag = Math.round(rate / hz), at = Math.round(rate * center);
  let a = 0, b = 0, product = 0;
  for (let i = at - halfWindow; i < at + halfWindow; i++) {
    const x = samples[i], y = samples[i + lag];
    product += x * y;
    a += x * x;
    b += y * y;
  }
  return product / Math.sqrt(a * b);
}

test('a low choral line keeps its bass pitch as the open vowel emphasizes upper harmonics', () => {
  for (const vowel of ['a', 'o']) for (const pitch of [43, 45, 47, 50, 52, 54]) {
    const hz = midiHz(pitch);
    const section = sing('choir', hz, {vowels: [vowel], voices: 4, detune: 10, vib: 9});
    const match = frequency => mean(section.map(x => agreement(x, .625, frequency, 3000)));
    const written = match(hz), octave = match(2 * hz);
    assert.ok(written > .8 && written > octave, [vowel, pitch, written, octave].join(' '));
  }
});

test('a sung slide crosses the midpoint in cents and settles by the written time', () => {
  for (const [from, to] of [[57, 69], [69, 57]]) {
    const x = sing('voice', midiHz(to), {...straight, vowels: ['u'], glide: .6}, {glideFrom: from, dur: .8});
    for (const [time, pitch] of [[.04, from], [.3, 63], [.65, to]]) {
      const match = agreement(x, time, midiHz(pitch));
      assert.ok(match > .87, 'pitch ' + pitch + ' at ' + time + ' s matched ' + match);
    }
  }
});

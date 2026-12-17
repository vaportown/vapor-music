// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {midiHz, tau} from '../audio/dsp.mjs';
import {contact} from '../audio/engines/contact.mjs';
import {patches, renderNote, shapePatch} from '../audio/patches.mjs';

const rate = 24000;
const note = pitch => ({pitch, hz: midiHz(pitch), seed: 3917, dur: .65, vel: .74});
function play(id, pitch, patch = {}, performance = {}) {
  return renderNote({...patches[id], drift: 0, vib: 0, ...patch}, {...note(pitch), ...performance}, rate);
}

// Power in a single harmonic as a fraction of the local tone. The Hann
// window lets the notes land between FFT bins without rounding the pitch.
function power(signal, hz, t = .35, duration = .10) {
  const n = Math.round(duration * rate), first = Math.round((t - duration / 2) * rate);
  let a = 0, b = 0, energy = 0;
  for (let i = 0; i < n; i++) {
    const s = signal[first + i], w = s * (1 - Math.cos(tau * i / n));
    const phase = tau * hz * i / rate;
    a += w * Math.cos(phase);
    b += w * Math.sin(phase);
    energy += w * s;
  }
  return 2 * (a * a + b * b) / (n * energy);
}

test('a brass bell radiates a band of adjacent harmonics in its middle register', () => {
  for (const [id, pitch] of [['trumpet', 65], ['trombone', 53], ['tuba', 41]]) {
    const sound = play(id, pitch), hz = midiHz(pitch);
    const [root, third, fourth, fifth] = [1, 3, 4, 5].map(k => power(sound, k * hz));
    assert.ok(root < .18 && third > .07 && third + fourth + fifth > .35,
      id + ' carries ' + [root, third, fourth, fifth].join(', '));
  }
});

test('the oboe and bassoon carry their double reed over the root at different frequencies', () => {
  for (const [id, pitch] of [['oboe', 67], ['bassoon', 52]]) {
    const sound = play(id, pitch), hz = midiHz(pitch);
    const main = power(sound, hz * 3) + power(sound, hz * 4), root = power(sound, hz);
    assert.ok(main > .4 && main > 2 * root, id + ' bands ' + main + ', root ' + root);
  }
});

test('the bottom of the baritone speaks above its fundamental and settles in tune', () => {
  for (const pitch of [36, 38, 41, 45]) {
    const x = play('barisax', pitch), hz = midiHz(pitch);
    const root = power(x, hz, .31, .18);
    const band = [2, 3, 4, 5].reduce((sum, h) => sum + power(x, h * hz, .31, .18), 0);
    assert.ok(root > .0001 && root < .057 && band > .39, [pitch, root, band].join(' '));
    const tuned = power(x, hz * 3, .31, .18);
    assert.ok(tuned > 6 * power(x, hz * 3 * 2 ** (1 / 12), .31, .18));
  }
  const high = play('barisax', 59);
  assert.ok(power(high, midiHz(59)) > .17);
});

test('clarinet even harmonics emerge near the cutoff of the open tone holes', () => {
  const second = pitch => power(play('clarinet', pitch), midiHz(pitch) * 2);
  const low = second(60), high = second(78);
  assert.ok(low < .01 && high > .01 && high > low * 8, low + ' to ' + high);
});

test('the low clarinet gains a third and fifth as it plays louder', () => {
  for (const pitch of [52, 57, 60, 64]) {
    const quiet = play('clarinet', pitch, {breath: 0, chiff: 0}, {vel: .32, dur: 2});
    const strong = play('clarinet', pitch, {breath: 0, chiff: 0}, {vel: .82, dur: 2});
    const hz = midiHz(pitch);
    const overtone = (x, h) => power(x, h * hz, .72, .072);
    assert.ok(overtone(quiet, 1) > .9 && overtone(strong, 3) > 4 * overtone(quiet, 3), 'third on ' + pitch);
    assert.ok(overtone(strong, 5) > 10 * overtone(quiet, 5), 'fifth on ' + pitch);
  }
});

test('a sustained clarinet note gains energy as its third harmonic grows', () => {
  for (const pitch of [52, 57, 60, 64]) {
    const x = play('clarinet', pitch, {breath: 0, chiff: 0}, {vel: .56, dur: 2});
    const hz = midiHz(pitch);
    // Follow the third relative to the fundamental, avoiding the tongue
    // and release. Peak normalization can reverse a written swell.
    const frames = [];
    for (let i = 4; i <= 26; i++) {
      const t = i / 16, n = rate / 16;
      let energy = 0;
      for (let j = 0; j < n; j++) energy += x[i * n + j] ** 2;
      const third = power(x, 3 * hz, t + 1 / 32, 1 / 16) / power(x, hz, t + 1 / 32, 1 / 16);
      frames.push({energy, third});
    }
    frames.sort((a, b) => a.third - b.third);
    const sum = xs => xs.reduce((s, e) => s + e.energy, 0);
    const gain = sum(frames.slice(-5)) / sum(frames.slice(0, 5));
    assert.ok(gain > 1.04 && gain < 2, pitch + ' power ratio ' + gain);
  }
});

test('the clarinet gains a second harmonic across the register break', () => {
  for (const vel of [.32, .74, .95]) {
    const second = pitch => power(play('clarinet', pitch, {}, {vel}), 2 * midiHz(pitch));
    const below = second(68), above = second(69);
    assert.ok(above > 5 * below && above < 16 * below, below + ' to ' + above);
  }
});

test('the quiet clarinet keeps its air to tone balance at different output rates', () => {
  const air = rate => {
    const playAt = breath => renderNote({...patches.clarinet, breath, chiff: 0},
      {...note(60), vel: .32, dur: 1.1}, rate);
    const x = playAt(patches.clarinet.breath), y = playAt(0);
    let noise = 0, tone = 0;
    for (let i = rate / 4; i < rate * .8; i++) {
      noise += (x[i] - y[i]) ** 2;
      tone += y[i] ** 2;
    }
    return noise / tone;
  };
  const low = air(16000), high = air(48000);
  assert.ok(high > .55 * low && high < 1.8 * low, low + ' to ' + high);
});

test('a held flute changes jet angle and intensity through a slow breath', () => {
  const sound = play('flute', 67, {breath: 0, chiff: 0, vib: 12}, {dur: 1.9});
  const hz = midiHz(67), partial = [], level = [];
  for (let i = 5; i < 37; i++) {
    const t = i * .05;
    partial.push(power(sound, hz * 2, t, .04) / power(sound, hz, t, .04));
    let energy = 0;
    for (let j = Math.round(rate * (t - .02)); j < Math.round(rate * (t + .02)); j++) energy += sound[j] ** 2;
    level.push(energy);
  }
  const spread = xs => 10 * Math.log10(Math.max(...xs) / Math.min(...xs));
  assert.ok(spread(partial) > 4 && spread(level) > 2, 'jet ' + spread(partial) + ', level ' + spread(level));
});

function vibratoPulse(id, midi, measure) {
  const sound = play(id, midi, {breath: 0, chiff: 0, vib: 14}, {dur: 2});
  // Follow the fundamental. Its change in phase across successive
  // windows measures the pitch offset independently of the loudness.
  const hz = midiHz(midi), n = Math.round(rate * .02);
  let x = 0, y = 0, previous = 0, pitch = 0, level = 0, both = 0, pp = 0, ll = 0;
  const frames = 64;
  for (let frame = 0; frame <= frames; frame++) {
    let a = 0, b = 0, energy = 0;
    for (let i = 0; i < n; i++) {
      const j = (24 + frame) * n + i;
      const w = sound[j] * (1 - Math.cos(tau * i / n)), phase = tau * hz * j / rate;
      a += w * Math.cos(phase);
      b -= w * Math.sin(phase);
      energy += w * sound[j];
    }
    const value = measure(2 * (a * a + b * b) / n, energy);
    if (frame) {
      const offset = Math.atan2(x * b - y * a, x * a + y * b);
      const gain = 5 * Math.log10(previous * value);
      both += offset * gain;
      pitch += offset;
      pp += offset ** 2;
      level += gain;
      ll += gain ** 2;
    }
    previous = value;
    x = a;
    y = b;
  }
  const variance = ll - level ** 2 / frames;
  const correlation = (both - pitch * level / frames) / Math.sqrt(variance * (pp - pitch ** 2 / frames));
  const depth = Math.sqrt(2 * variance / frames);
  return {correlation, depth};
}

test('the concert flute grows louder with the pitch of each vibrato pulse', () => {
  for (const pitch of [60, 67, 74]) {
    const {correlation, depth} = vibratoPulse('flute', pitch, root => root);
    assert.ok(correlation > .65 && depth > .4 && depth < 2.6, pitch + ': correlation ' + correlation + ', dB ' + depth);
  }
});

test('relaxing the jaw brightens and strengthens a sax note as the pitch falls', () => {
  for (const id of ['sax', 'altosax']) {
    for (const pitch of [58, 65, 72]) {
      const upper = vibratoPulse(id, pitch, (root, total) => (total - root) / root);
      const level = vibratoPulse(id, pitch, (_, total) => total);
      assert.ok(upper.correlation < -.5 && upper.depth > 1 && upper.depth < 4, id + ' partials at ' + pitch);
      assert.ok(level.correlation < -.25 && level.depth < 2, id + ' volume at ' + pitch);
    }
  }
});

test('the third harmonic overtakes the second lower on tenor than on alto', () => {
  function ratio(id, pitch) {
    const x = play(id, pitch, {breath: 0, chiff: 0}), hz = midiHz(pitch);
    return power(x, 3 * hz) / power(x, 2 * hz);
  }
  for (const pitch of [67, 69]) {
    assert.ok(ratio('sax', pitch) > 1.5 && ratio('altosax', pitch) < .5, 'third at ' + pitch);
  }
  assert.ok(ratio('altosax', 74) > 1.5);
});

// Time to half amplitude in five-millisecond windows.
function onsetMs(x) {
  const powers = [], n = rate / 200;
  for (let i = 0; i + n <= x.length; i += n) {
    let sum = 0;
    for (let j = i; j < i + n; j++) sum += x[j] ** 2;
    powers.push(sum);
  }
  const threshold = .25 * Math.max(...powers);
  const start = powers.findIndex(p => p > threshold);
  assert.ok(start >= 0);
  return 5 * start;
}

test('short clarinet notes speak promptly with or without a slur', () => {
  for (const pitch of [52, 60, 69]) {
    const onset = (vel, dur, glideFrom) => onsetMs(play('clarinet', pitch, {breath: 0, chiff: 0}, {vel, dur, glideFrom}));
    assert.ok(onset(.32, .17) < 25 && onset(.82, .085) < 20, 'tongued at ' + pitch);
    assert.ok(onset(.43, .17, pitch - 2) < 15, 'slur to ' + pitch);
  }
});

test('soft alto attacks take time on held notes and speak promptly under a slur', () => {
  const onset = (vel, dur, glideFrom) => onsetMs(play('altosax', 67, {breath: 0, chiff: 0}, {vel, dur, glideFrom}));
  const soft = onset(.3, 1.4), firm = onset(.9, 1.4);
  assert.ok(soft > 2 * firm && soft < 140 && firm > 10, soft + ' ms and ' + firm + ' ms');
  assert.ok(onset(.3, .18) < 25 && onset(.3, 1.4, 65) < 25);
});

test('the dizi membrane keeps a trace of buzz without a piercing high register', () => {
  const pitch = 85, sound = play('dizi', pitch), hz = midiHz(pitch);
  const buzz = [4, 5, 6, 7, 8].reduce((sum, h) => sum + power(sound, hz * h), 0);
  assert.ok(buzz > .00001 && buzz < .035, 'upper partials ' + buzz);
});

test('more breath pressure opens the upper register of the same note', () => {
  for (const [id, pitch] of [['trumpet', 65], ['oboe', 67], ['flute', 67], ['clarinet', 64], ['sax', 65], ['altosax', 74], ['barisax', 50]]) {
    const hz = midiHz(pitch);
    const ratio = pressure => {
      const sound = play(id, pitch, {pressure});
      const upper = [3, 4, 5, 6, 7, 8].reduce((sum, k) => sum + power(sound, hz * k), 0);
      return upper / power(sound, hz);
    };
    const soft = ratio(.05), firm = ratio(.95);
    assert.ok(firm > 1.8 * soft, id + ' upper harmonics ' + soft + ' to ' + firm);
  }
});

test('slurs soften the tongue noise and preserve the fingering change from MIDI zero', () => {
  const tuning = Array(12).fill(0);
  tuning[1] = -100;
  for (const id of ['trumpet', 'flute', 'clarinet']) {
    const noise = glideFrom => {
      const withAir = play(id, 66, {}, {glideFrom});
      const without = play(id, 66, {chiff: 0}, {glideFrom});
      let sum = 0;
      for (let i = 0; i < rate * .04; i++) sum += (withAir[i] - without[i]) ** 2;
      return sum;
    };
    const attack = noise(null), legato = noise(64);
    assert.ok(legato > 0 && attack > 20 * legato, id + ' attacks ' + attack + ' and ' + legato);
    const patch = shapePatch(id, [['port', [380]]]), tuned = shapePatch(id, [['port', [380]], ['tune', tuning]]);
    const slide = renderNote(patch, {...note(60), glideFrom: 0}, rate);
    assert.deepEqual(slide, renderNote(tuned, {...note(60), glideFrom: 1}, rate));
    assert.notDeepEqual(slide, renderNote(patch, note(60), rate));
  }
});

test('descending glides omit harmonics that would fold over at the starting pitch', () => {
  const pitch = 81, from = 99, hz = midiHz(from);
  const controls = {glide: 4, pressure: 1, breath: 0, chiff: 0};
  for (const id of ['sax', 'altosax', 'dizi', 'trumpet']) {
    const held = play(id, pitch, controls);
    const fall = play(id, pitch, controls, {glideFrom: from});
    const nearStart = f => power(fall, f, .045, .04);
    assert.ok(nearStart(hz) > .075, id + ' root ' + nearStart(hz));
    assert.ok(nearStart(rate - 5 * hz) < .00001, id + ' folded fifth ' + nearStart(rate - 5 * hz));
    assert.deepEqual(held, play(id, pitch, controls));
  }
});

test('a bad wind frequency leaves silence and cannot change the following membrane tone', () => {
  const before = contact('membrane', true, midiHz(76));
  for (const hz of [NaN, 0, Infinity, rate]) {
    const broken = play('dizi', 76, {}, {hz});
    assert.ok(broken.every(x => x === 0), String(hz));
  }
  for (const id of ['sax', 'altosax']) {
    assert.ok(play(id, 63, {}, {glideFrom: NaN}).every(x => x === 0));
  }
  assert.deepEqual(contact('membrane', true, midiHz(76)), before);
  assert.notDeepEqual(contact('membrane', true, midiHz(81)), before);
});

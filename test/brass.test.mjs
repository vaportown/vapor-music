// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {midiHz, tau} from '../audio/dsp.mjs';
import {patches, renderNote} from '../audio/patches.mjs';

const rate = 24000;

function play(id, pitch, vel = .74, controls = {}, performance = {}) {
  const patch = {...patches[id], drift: 0, vib: 0, breath: 0, chiff: 0, ...controls};
  return renderNote(patch, {pitch, hz: midiHz(pitch), vel, dur: .87, seed: 3917, ...performance}, rate);
}

function energy(x, t) {
  let sum = 0;
  const start = Math.round((t - .016) * rate);
  for (let j = start; j < start + .032 * rate; j++) sum += x[j] ** 2;
  return sum;
}

// Hann projections measure a band of partials independent of note level.
function band(x, pitch, from, to) {
  const n = Math.round(.14 * rate), start = Math.round(.35 * rate);
  let sum = 0;
  for (let h = from; h <= to; h++) {
    let a = 0, b = 0, level = 0;
    const step = tau * midiHz(pitch) * h / rate;
    for (let i = 0; i < n; i++) {
      const s = x[start + i], w = s * (1 - Math.cos(tau * i / n));
      a += w * Math.cos(step * i);
      b += w * Math.sin(step * i);
      level += w * s;
    }
    sum += 2 * (a * a + b * b) / (n * level);
  }
  return sum;
}

test('the upper modes of the low brass keep growing above mezzo forte', () => {
  for (const [id, pitch, from, to] of [['trombone', 53, 10, 19], ['tuba', 41, 7, 12], ['horn', 65, 4, 9]]) {
    const [soft, medium, loud] = [.37, .74, .96].map(v => band(play(id, pitch, v), pitch, from, to));
    assert.ok(soft > 0 && medium > 3 * soft && loud > 3 * medium, [id, soft, medium, loud].join(' '));
  }
});

test('the mute leaves a low core and a ringing band above the middle partials', () => {
  const pitch = 60, open = play('trumpet', pitch), muted = play('mutetrumpet', pitch);
  const middle = x => band(x, pitch, 2, 5);
  const ring = x => band(x, pitch, 8, 13);
  assert.ok(middle(open) > .3 && middle(muted) < .1 * middle(open));
  assert.ok(band(muted, pitch, 1, 1) > .2 && ring(muted) > 2 * middle(muted));
  assert.ok(ring(play('mutetrumpet', pitch, .96)) > 5 * ring(play('mutetrumpet', pitch, .37)));
  const high = play('mutetrumpet', 70, .96);
  assert.ok(band(high, 70, 1, 1) < .15 && band(high, 70, 8, 13) > .2);
});

test('the horn speaks promptly while the held trombone swells through its attack', () => {
  const early = x => energy(x, .042) / energy(x, .36);
  const horn = early(play('horn', 65)), bone = early(play('trombone', 53));
  assert.ok(horn > .33 && bone < .18, [horn, bone].join(' '));
});

// Track the phase of the fundamental over consecutive thirteen-cycle
// windows. The angle of their summed products gives the mean frequency
// error with more weight on the louder voices.
function center(x, hz) {
  const width = Math.round(13 * rate / hz), step = tau * hz / rate;
  let real = 0, imag = 0, a = 0, b = 0;
  for (let i = Math.round(.26 * rate); i + width < 1.96 * rate; i += width) {
    let c = 0, d = 0;
    for (let j = i; j < i + width; j++) {
      c += x[j] * Math.sin(step * j);
      d += x[j] * Math.cos(step * j);
    }
    real += a * c + b * d;
    imag += a * d - b * c;
    a = c;
    b = d;
  }
  return 1200 * Math.log2(1 + Math.atan2(imag, real) / (width * step));
}

test('a horn section centers its tuning without assigning flat notes to one side', () => {
  const pitch = 65, hz = midiHz(pitch), offsets = [];
  for (let stroke = 0; stroke < 3; stroke++) {
    const seed = 1009 + pitch * 31 + stroke * 7919;
    const [left, right] = play('horn', pitch, .74, {voices: 3, detune: 12}, {seed, dur: 2.27});
    const l = center(left, hz), r = center(right, hz);
    assert.ok(Math.abs(l + r) / 2 < 2.5, [l, r].join(' '));
    offsets.push(l - r);
  }
  assert.ok(Math.min(...offsets) < -1 && Math.max(...offsets) > 1, offsets.join(' '));
});

test('invalid brass attacks leave the next slide and pressure tables unchanged', () => {
  const note = extra => play('brass', 62, .82, {chiff: .12}, {glideFrom: 55, ...extra});
  const chord = note();
  for (const change of [{dur: 0}, {dur: Infinity}, {hz: NaN}, {hz: rate}, {glideFrom: Infinity}]) {
    for (const channel of note(change)) assert.ok(channel.every(x => x === 0));
  }
  assert.deepEqual(note(), chord);
});

test('two horns share the leading voice without pulling the mix to one side', () => {
  let l = 0, r = 0;
  const power = x => x.reduce((sum, v) => sum + v * v, 0);
  for (const pitch of [55, 58, 60, 62]) {
    const [left, right] = play('horn', pitch, .74, {voices: 2}, {seed: 1009 + pitch * 31});
    l += power(left);
    r += power(right);
  }
  assert.ok(Math.abs(10 * Math.log10(l / r)) < .75, [l, r].join(' '));
});

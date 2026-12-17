// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {biquad, midiHz, section, tau} from '../audio/dsp.mjs';
import {engines, renderNote, shapePatch, shaperChanges} from '../audio/patches.mjs';

const basses = ['fingerbass', 'pickbass', 'slap', 'fretless'];
function pluck(id, rate, {pitch = 33, vel = .78, seed = 7, dur = .82, glideFrom, ring = false, ...params} = {}) {
  const patch = shapePatch(id, Object.entries(params).map(([key, value]) => [key, Array.isArray(value) ? value : [value]]));
  const note = {pitch, hz: midiHz(pitch), vel, seed, dur, glideFrom, ring};
  const x = renderNote(patch, note, rate);
  const limit = engines[patch.engine].maxFrames(patch, note, rate);
  for (const channel of Array.isArray(x) ? x : [x]) assert.ok(channel.length <= limit);
  return x;
}
const power = x => x.reduce((acc, v) => acc + v * v, 0) / x.length;
const window = (x, rate, a, b) => x.subarray(Math.round(a * rate), Math.round(b * rate));
const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
function treble(x, rate, hz) {
  const y = x.slice();
  for (let i = 0; i < 2; i++) section(biquad('highpass', hz, rate, .7)).block(y);
  return y;
}
function component(x, rate, hz, start = 0) {
  let s = 0, c = 0;
  for (let j = 0; j < x.length; j++) {
    const a = tau * hz * (start + j) / rate, y = x[j] * (1 - Math.cos(tau * j / x.length));
    s += Math.sin(a) * y;
    c += Math.cos(a) * y;
  }
  return {phase: Math.atan2(-s, c), share: (s * s + c * c) * 2 / (x.length * x.length * power(x))};
}
const harmonic = (x, rate, hz) => component(x, rate, hz).share;

test('a fingered low string carries its second harmonic and loses level gradually', () => {
  const rate = 24000;
  const levels = [], second = [];
  for (let pitch = 28; pitch < 40; pitch++) {
    const x = pluck('fingerbass', rate, {pitch, seed: 1009 + 31 * pitch});
    const left = window(x, rate, .08, .22), right = window(x, rate, .46, .66);
    levels.push(power(right) / power(left));
    second.push(harmonic(left, rate, midiHz(pitch) * 2));
  }
  assert.ok(median(second) > .33);
  assert.ok(median(levels) > .34 && median(levels) < .79);
});

test('the pick and thumb bring out treble on the attack before the winding absorbs it', () => {
  for (const rate of [16000, 44100]) {
    const levels = id => {
      const x = pluck(id, rate), high = treble(x, rate, 1800);
      return [[0, .045], [.46, .66]].map(([a, b]) =>
        power(window(high, rate, a, b)) / power(window(x, rate, a, b)));
    };
    const finger = levels('fingerbass')[0];
    for (const id of ['pickbass', 'slap']) {
      const [attack, tail] = levels(id);
      assert.ok(attack > finger * 4 && attack > .0003, id + ' attack ' + attack);
      assert.ok(tail < attack * .15, id + ' tail ' + tail);
    }
  }
});

test('the palm damps each bass and dedicated fretless controls reach the sounding string', () => {
  const rate = 22050;
  for (const id of basses) {
    for (const key of ['pick', 'bright', 'palm', 'port', 'dec', 'rel', 'tune']) assert.ok(shaperChanges(id, key), id + ' ' + key);
    const open = pluck(id, rate);
    const muted = pluck(id, rate, {palm: 82});
    const loss = x => power(window(x, rate, .27, .36)) / power(window(x, rate, 0, .09));
    assert.ok(loss(muted) < .12 * loss(open), id + ' palm');
  }
  for (const key of ['atk', 'cut', 'res', 'env', 'sus', 'vib', 'det', 'uni', 'nz', 'sub', 'warp', 'bend'])
    assert.ok(shaperChanges('fretless', key), key);
});

test('a slide reaches pitch in both directions and a stopped string releases without a click', () => {
  for (const id of basses) for (const rate of [8000, 48000]) {
    const base = {pitch: 40, dur: .54, vib: 0, port: 220};
    for (const glideFrom of [33, 47]) {
      const x = pluck(id, rate, {...base, glideFrom});
      const sustain = window(x, rate, .31, .51);
      const expected = harmonic(sustain, rate, midiHz(base.pitch));
      assert.ok(expected > .035 && harmonic(sustain, rate, midiHz(glideFrom)) < expected * .05, id + ' slide');
      assert.ok(power(window(x, rate, .635, .69)) < power(sustain) * .001, id + ' damper');
      assert.ok(Math.abs(x.at(-1)) < .0001);
    }
  }
});

test('string stiffness raises the ninth partial by the same amount at preview and export rates', () => {
  function drift(rate) {
    const pitch = 33, root = midiHz(pitch);
    const x = pluck('pickbass', rate, {pitch, seed: 1009 + 31 * pitch});
    function projection(hz, from) {
      const a = Math.round(from * rate), n = Math.round(.145 * rate);
      const {phase, share} = component(x.subarray(a, a + n), rate, hz, a);
      assert.ok(share > .0002, hz + ' missing at ' + rate);
      return phase;
    }
    function shift(hz) {
      const d = projection(hz, .42) - projection(hz, .27);
      return Math.atan2(Math.sin(d), Math.cos(d)) / (tau * .15);
    }
    const error = shift(root);
    assert.ok(Math.abs(error) < .06);
    const above = shift(root * 9) - 9 * error;
    assert.ok(above > .7 && above < 2.8);
    return above;
  }
  assert.ok(Math.abs(drift(8000) - drift(48000)) < .24);
});

test('a firmer stroke changes both level and color, and repeated strokes keep their own attacks', () => {
  const rate = 24000, seed = 1009 + 31 * 33;
  for (const id of basses) {
    const hit = (vel, stroke) => window(pluck(id, rate, {seed: stroke, vel, dur: .16}), rate, .001, .13);
    const brightness = x => power(treble(x, rate, 1300)) / power(x);
    const light = hit(.34, seed), firm = hit(.94, seed);
    assert.ok(power(firm) > 2.4 * power(light), id + ' dynamics');
    assert.ok(brightness(firm) > 1.5 * brightness(light), id + ' color');
    assert.deepEqual(firm, hit(.94, seed));
    const next = hit(.94, seed + 7919);
    assert.ok(power(firm.map((x, i) => x - next[i])) > .0004 * power(firm), id + ' stroke');
  }
});

test('short preview delays keep the written pitch even beyond the bass register', () => {
  const rate = 8000, pitch = 84;
  for (const id of basses) {
    const x = pluck(id, rate, {pitch, dur: .24, vib: 0, bright: 100, pick: 3});
    const body = window(x, rate, .08, .21);
    assert.ok(x.every(Number.isFinite) && power(body) > .0001, id);
    assert.ok(harmonic(body, rate, midiHz(pitch)) > .86, id);
  }
});

test('a slide settles on the tuned pitch and a short gate keeps the same attack', () => {
  const rate = 16000, pitch = 35, tune = Array(12).fill(0);
  tune[pitch % 12] = 72;
  for (const id of basses) {
    const note = {pitch, tune, vib: 0, glideFrom: 40, port: 105};
    const long = pluck(id, rate, note);
    const body = window(long, rate, .23, .79);
    const target = harmonic(body, rate, midiHz(pitch + .72));
    assert.ok(target > .02 && harmonic(body, rate, midiHz(pitch)) < .14 * target, id);
    const short = pluck(id, rate, {...note, dur: .18});
    assert.deepEqual(short.subarray(0, .18 * rate + 1), long.subarray(0, .18 * rate + 1), id);
  }
});

test('a fretless pair keeps both voices at the start of a bend', () => {
  const rate = 16000, note = {uni: 2, det: 24, dur: .32, vib: 0};
  const dry = pluck('fretless', rate, note);
  const bent = pluck('fretless', rate, {...note, bend: 3});
  assert.equal(dry.length, 2);
  assert.notDeepEqual(dry[0], dry[1]);
  for (let i = 0; i < 2; i++) {
    const difference = dry[i].map((v, j) => v - bent[i][j]);
    assert.ok(power(window(difference, rate, 0, .155)) < 1e-12);
    assert.ok(power(window(difference, rate, .21, .3)) > .0001);
  }
});

test('the winding sounds while the finger moves and falls quiet when it stops', () => {
  const rate = 16000;
  const note = {pitch: 40, glideFrom: 28, vel: .8, seed: 19, port: 340};
  const x = pluck('fingerbass', rate, note), high = treble(x, rate, 1800);
  const level = (a, b) => power(window(high, rate, a, b)) / power(window(x, rate, a, b));
  assert.ok(level(.08, .25) > 8 * level(.39, .56));
  for (const id of basses) {
    const direct = {...note, port: 0};
    assert.deepEqual(pluck(id, rate, direct), pluck(id, rate, {...direct, glideFrom: undefined}), id);
  }
});

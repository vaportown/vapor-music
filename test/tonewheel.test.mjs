// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, createRenderer, patches, renderAll, renderNote, shapePatch} from '../index.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';
import {maxFrames} from '../audio/engines/wave.mjs';
import {createInserts} from '../audio/fx.mjs';

function key(pitch, rate, patch = {}, note = {}) {
  return renderNote({...patches.organ, vib: 0, ...patch},
    {pitch, hz: midiHz(pitch), seed: 227, vel: .72, dur: 1.5, ...note}, rate);
}

function amplitude(x, rate, hz, from = .3, seconds = 1) {
  const count = Math.round(seconds * rate), first = Math.round(from * rate);
  let re = 0, im = 0;
  for (let i = 0; i < count; i++) {
    const a = (1 - Math.cos(tau * i / count)) * x[first + i], angle = tau * hz * i / rate;
    re += a * Math.cos(angle);
    im += a * Math.sin(angle);
  }
  return 2 * Math.hypot(re, im) / count;
}

test('the drawbars borrow a geared fifth and fold the highest octave back at G', () => {
  const rate = 24000, a = key(69, rate);
  // A4 uses the generator for E6, a little below three times 440 Hz.
  const e = 20 * 64 * 69 / 67;
  assert.ok(amplitude(a, rate, e) > .07);
  assert.ok(amplitude(a, rate, 1320) < .1 * amplitude(a, rate, e));
  assert.ok(amplitude(a, rate, 220) > .07 && amplitude(a, rate, e / 2) > .07);
  const octave = {drawbars: {8: 1}};
  assert.ok(amplitude(key(78, rate, octave), rate, 20 * 192 * 108 / 70) > .2);
  const g = key(79, rate, octave);
  assert.ok(amplitude(g, rate, 3136) > .2 && amplitude(g, rate, 6272) < .001);
});

test('a firmer touch brings the contacts together sooner without raising the high drawbars through the sustain', () => {
  const rate = 44100;
  function attack(vel) {
    const sound = h => key(62, rate, {drawbars: {[h]: 1}}, {vel, dur: .08});
    const first = h => sound(h).findIndex(x => Math.abs(x) > .0001);
    return (first(.5) - first(8)) / rate;
  }
  const hard = attack(.95), soft = attack(.3);
  assert.ok(hard > .0006 && soft > 1.5 * hard && soft < .012, [soft, hard].join(' '));
  const ratio = vel => {
    const a = key(69, rate, {}, {vel});
    return amplitude(a, rate, 880) / amplitude(a, rate, 440);
  };
  assert.ok(Math.abs(ratio(.3) - ratio(.95)) < .05);
});

test('the key goes silent after a short gate and skips unplayable wheels through a bend', () => {
  for (const rate of [8000, 11025, 44100, 96000]) {
    const note = {dur: .019}, a = key(60, rate, {}, note);
    assert.equal(a.length, maxFrames(patches.organ, note, rate));
    assert.ok(a[0] === 0 && a.some(v => Math.abs(v) > .04) && Math.abs(a.at(-1)) < 1e-6);
    for (const invalid of [{hz: NaN}, {hz: rate}, {glideFrom: NaN}, {dur: 0}]) {
      assert.ok(key(60, rate, {}, invalid).every(v => v === 0));
    }
    assert.deepEqual(key(60, rate, {}, note), a);
    const p = shapePatch('organ', [['uni', [3]], ['det', [1200]], ['nz', [5]], ['vib', [200]]]);
    const stereo = key(65, rate, p, {...note, glideFrom: 92});
    assert.equal(stereo.length, 2);
    assert.notDeepEqual(stereo[0], stereo[1]);
    for (const x of stereo) assert.ok(x.every(Number.isFinite));
  }
  const folded = {drawbars: {8: 1}};
  assert.ok(key(78, 8000, folded).every(v => v === 0));
  assert.ok(key(79, 8000, folded).some(v => Math.abs(v) > .05));
});

function speaker(hz, rate, size) {
  const chain = createInserts(rate);
  const left = Float32Array.from({length: 5 * rate}, (_, i) => .4 * Math.sin(tau * hz * i / rate));
  const right = left.slice();
  for (let i = 0; i < left.length; i += size) {
    chain.process(left.subarray(i), right.subarray(i), Math.min(size, left.length - i),
      word => word === 'rotary' && [90], {time: i / rate});
  }
  return left;
}

test('the drum pulses below the crossover while the horn turns faster above it', () => {
  const rate = 16000;
  const bass = speaker(120, rate, 256), high = speaker(2400, rate, 256);
  const band = (x, freq) => amplitude(x, rate, freq, .5, 4);
  assert.ok(band(bass, 126.2) > .012 && band(bass, 126.2) > 5 * band(bass, 126.7));
  assert.ok(band(high, 2406.7) > .012 && band(high, 2406.7) > 5 * band(high, 2406.2));
  assert.deepEqual(high, speaker(2400, rate, 71));
});

test('the horn accelerates from its running position without jumping at the speed switch', () => {
  const rate = 16000, pivot = Math.round(.37 * rate);
  function spin(amount) {
    const chain = createInserts(rate);
    const left = Float32Array.from({length: rate}, (_, i) => .4 * Math.sin(tau * 1200 * i / rate));
    const right = left.slice();
    const play = (i, n, level) => chain.process(left.subarray(i), right.subarray(i), n,
      word => word === 'rotary' && [level], {time: i / rate});
    play(0, pivot, 59.99);
    play(pivot, rate - pivot, amount);
    return left;
  }
  const slow = spin(59.99), fast = spin(60.01);
  const changed = fast.map((x, i) => Math.abs(x - slow[i])).subarray(pivot);
  assert.ok(changed.subarray(0, .005 * rate).every(d => d < .004));
  assert.ok(changed.subarray(.2 * rate, .5 * rate).some(d => d > .2));
});

test('the cabinet drains during a rest and clears on bypass', () => {
  const chain = createInserts(24000);
  const pass = (level, amount) => {
    const left = new Float32Array(256).fill(level);
    chain.process(left, left.slice(), 256, name => name === 'rotary' && [amount], {time: 0});
    return left;
  };
  pass(.4, 80);
  assert.equal(chain.pending, true);
  assert.ok(pass(0, 80).some(x => Math.abs(x) > .1));
  pass(0, 80);
  assert.equal(chain.pending, false);
  pass(.4, 80);
  assert.ok(pass(.25, 0).every(x => x === .25));
  assert.equal(chain.pending, false);
  assert.ok(pass(0, 80).every(x => x === 0));
});

test('the same three strikes and rotor motion survive a rest, a seek, and irregular slices', () => {
  const text = 'v19.Keys/tempo=120/human=0/o:organ.vib0.drive0.rotary20~93.rev0/A=chords:C;o:K....A4---;bars:4' +
    '/B=A;o.rotary:82~27/C=A';
  const {performance, warnings} = check(text);
  assert.deepEqual(warnings, []);
  const rate = 12000, cache = new Map(), options = {rate, tail: .2, cache};
  const whole = renderAll(performance, options);
  assert.equal(cache.size, 3);
  const starts = [...cache.values()].map(pcm => pcm.L.subarray(0, 600));
  assert.notDeepEqual(starts[0], starts[1]);
  assert.notDeepEqual(starts[1], starts[2]);
  for (const from of [0, 8.23, 11.05, 16.3]) {
    const stream = createRenderer(performance, {...options, from, cache: new Map()});
    // Only this seek lands on a held note. Let the master compressor settle.
    if (from === 11.05) stream.render(rate / 2);
    let worst = 0;
    while (stream.position < stream.length) {
      const at = stream.position, [l, r] = stream.render(1723);
      for (let i = 0; i < l.length; i++) {
        worst = Math.max(worst, Math.abs(l[i] - whole.left[at + i]), Math.abs(r[i] - whole.right[at + i]));
      }
    }
    assert.ok(worst <= (from ? .002 : 0), from + ' diverged by ' + worst);
  }
});

test('a direct seek into a held note fills the cabinet before returning the first frame', () => {
  const {performance} = check('v19.Keys/tempo=120/human=0/master=glue0.sat0/' +
    'o:organ.vib0.drive0.rotary20~93.rev0/A=chords:C;o:KA4-------');
  for (const rate of [8000, 44100, 96000]) {
    const options = {rate, tail: 0, cache: new Map()};
    const all = renderAll(performance, options);
    // A block starts here, immediately after one second and the limiter lookahead.
    const stream = createRenderer(performance, {...options, from: 1.003});
    const at = stream.position, [l, r] = stream.render(Math.round(.02 * rate));
    let worst = 0;
    for (let i = 0; i < l.length; i++) {
      worst = Math.max(worst, Math.abs(l[i] - all.left[at + i]), Math.abs(r[i] - all.right[at + i]));
    }
    assert.ok(worst < .005, rate + ' Hz diverged by ' + worst);
  }
});

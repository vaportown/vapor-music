// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, createRenderer, render, renderAll, renderNote, shapePatch} from '../index.mjs';
import {createInserts} from '../audio/fx.mjs';

const rate = 24000;
const sine = (hz, gain) => Float32Array.from({length: rate}, (_, i) => gain * Math.sin(2 * Math.PI * hz * i / rate));
const energy = x => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
const bin = (x, hz) => {
  let a = 0, b = 0;
  for (let i = x.length / 2; i < x.length; i++) {
    const t = 2 * Math.PI * i * hz / rate;
    a += x[i] * Math.cos(t); b += x[i] * Math.sin(t);
  }
  return 4 * Math.hypot(a, b) / x.length;
};
function insert(x, settings, size = 256) {
  const processor = createInserts(rate);
  const out = x.slice(), right = x.slice();
  for (let i = 0; i < x.length; i += size) {
    const n = Math.min(size, x.length - i);
    processor.process(out.subarray(i), right.subarray(i), n, name => settings[name], {time: i / rate});
  }
  assert.deepEqual(out, right);
  return out;
}

test('fold adds odd harmonics, ring shifts both sidebands, and lift closes the level gap', () => {
  const x = sine(440, .22), folded = insert(x, {fold: [76]});
  assert.ok(bin(folded, 1320) > .02);
  assert.ok(bin(folded, 880) < 1e-4);
  const ring = insert(x, {ring: [100, 186]});
  assert.ok(bin(ring, 254) > .1 && bin(ring, 626) > .1);
  assert.ok(bin(ring, 440) < 1e-5);
  for (const hz of [60, 880, 6100]) {
    const soft = energy(insert(sine(hz, .005), {lift: [100]}).subarray(rate / 2));
    const loud = energy(insert(sine(hz, .7), {lift: [100]}).subarray(rate / 2));
    assert.ok(loud < .47 && soft > .006 && loud / soft < 64, String(hz));
  }
});

test('the disperser delays frequencies unevenly and preserves the energy of a click', () => {
  const x = new Float32Array(rate); x[0] = 1;
  const dispersed = insert(x, {disp: [100, 380]});
  assert.ok(Math.abs(energy(dispersed) / energy(x) - 1) < .0001);
  assert.ok(energy(dispersed.subarray(200, 700)) > .008);
});

test('synthesis and processing respond to the score without changing dry notes or their timing', () => {
  const plain = 'v19.Hot/tempo=168/human=0/a:filament.port100/A=chords:Em;a:K1--p5-3--/B=A';
  const text = plain.replace('port100', 'port100.warp60.fold30.disp55_450.ring12_311.lift40') +
    ';a.fold:18~89;a.warp:90;a.disp:60_210~1500';
  const a = render(plain, {rate, tail: .2}), b = render(text, {rate, tail: .2});
  assert.deepEqual(check(text).warnings, []);
  assert.deepEqual(a.performance.events, b.performance.events);
  assert.notDeepEqual(a.left, b.left);
  const note = {pitch: 69, hz: 440, vel: .9, dur: .23, seed: 47};
  const voice = amount => renderNote(shapePatch('filament', [['warp', [amount]]]), note, rate);
  const x = voice(0), y = voice(78);
  assert.deepEqual(x, renderNote(shapePatch('filament', []), note, rate));
  assert.ok(y.every(Number.isFinite) && energy(y) > .01);
  assert.notDeepEqual(x, y);
});

test('colour processors stay bounded, preserve silence, and keep state over odd buffer sizes', () => {
  const x = sine(220, .3);
  for (const [word, args] of Object.entries({disp: [120, 1], fold: [900], ring: [82, 50000], lift: [800]})) {
    const settings = {[word]: args}, a = insert(x, settings);
    assert.ok(a.every(v => Number.isFinite(v) && Math.abs(v) < 2));
    assert.deepEqual(a, insert(x, settings, 57));
    assert.deepEqual(x, insert(x, {[word]: [0]}));
    assert.equal(energy(insert(new Float32Array(rate), settings)), 0);
  }
});

test('reverse reverb builds into the drive and drains across irregular blocks', () => {
  function impulse(size, settings, hz = rate) {
    const chain = createInserts(hz);
    const l = new Float32Array(hz), r = new Float32Array(hz);
    l[0] = r[0] = 1;
    for (let i = 0; i < hz; i += size) {
      const n = Math.min(size, hz - i);
      chain.process(l.subarray(i), r.subarray(i), n, name => settings[name], {time: i / hz});
      if (i === 0) assert.ok(chain.pending);
    }
    assert.ok(!chain.pending);
    return [l, r];
  }
  const settings = {swell: [100]};
  const pair = impulse(256, settings);
  assert.deepEqual(pair, impulse(71, settings));
  assert.notDeepEqual(pair[0], pair[1]);
  for (const hz of [rate, 44100, 48000]) for (const side of impulse(256, settings, hz)) {
    const late = energy(side.subarray(hz * .2, hz * .3));
    assert.ok(late > 5 * energy(side.subarray(0, hz * .1)));
    assert.equal(energy(side.subarray(hz * .32)), 0);
    const power = energy(side) ** 2 * hz;
    assert.ok(power > .75 && power < 1.25, 'impulse energy ' + power);
  }
  const driven = impulse(57, {...settings, drive: [74]});
  for (const [i, side] of pair.entries()) assert.deepEqual(driven[i], insert(side, {drive: [74]}, 57));
});

test('the ring carrier follows the score clock through rests, sweeps, sliced renders, and seeks', () => {
  for (const hz of ['317', '211~523']) {
    const text = 'v19.Rest/tempo=120/human=0/a:filament.ring90_' + hz + '.dly0.rev0' +
      '/A=chords:Em;a:....1..3;bars:3/B=A;a.ring:90_170~582;bars:2/C=A;bars:3';
    const p = check(text).performance;
    const rate = 16000, whole = renderAll(p, {rate, tail: .25});
    for (const start of [0, 3.321]) {
      const stream = createRenderer(p, {rate, from: start, tail: .25});
      if (start) stream.render(rate * 5);
      let worst = 0;
      while (stream.position < whole.left.length) {
        const at = stream.position, [left] = stream.render(7001);
        for (let i = 0; i < left.length; i++) worst = Math.max(worst, Math.abs(left[i] - whole.left[at + i]));
      }
      assert.ok(worst < .002, 'maximum error at ' + start + ' = ' + worst);
    }
  }
});

test('a stereo synth with no dry oscillators puts its phase-modulated attack in the centre', () => {
  const patch = {...shapePatch('filament', [['uni', [3]], ['warp', [85]]]), osc: []};
  const [l, r] = renderNote(patch, {pitch: 69, hz: 440, vel: .8, dur: .15, seed: 6}, rate);
  assert.ok(energy(l) > .01);
  assert.deepEqual(l, r);
});

test('re-enabling an insert on silence cannot replay the previous scene', () => {
  for (const name of ['fold', 'lift', 'disp', 'swell']) {
    const chain = createInserts(rate);
    const block = (level, mix) => {
      const out = new Float32Array(256).fill(level);
      chain.process(out, out.slice(), out.length, key => key === name && [mix], {time: 0});
      return out;
    };
    block(.35, 100);
    block(0, 0);
    assert.equal(energy(block(0, 100)), 0, name);
  }
});

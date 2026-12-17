// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check, composeFromPlan, createRenderer, render, renderNote, shapePatch} from '../index.mjs';
import {createMaster} from '../audio/fx.mjs';
import {mixEdits} from '../audio/edits.mjs';

function process(into, block) {
  const edit = mixEdits([{start: 0, end: 1, tempo: 120, into}], 8000);
  const left = Float32Array.from({length: 8000}, (_, i) => i / 8000);
  const right = left.map(v => -v);
  for (let i = 0; i < 8000; i += block) {
    const L = left.subarray(i, i + block), R = right.subarray(i, i + block);
    edit.process(L, R, L.length, 0, i);
  }
  assert.ok(left.every((n, i) => n === -right[i]));
  return left;
}

test('stereo repeats, tape stop, and cut hit the same frames at any callback size', () => {
  for (const word of ['chop', 'chop7', 'brake', 'cut', 'chop6.brake.cut', 'chop999999999']) {
    const x = process(word, 127);
    assert.deepEqual(x, process(word, 8000));
    assert.deepEqual(x, process(word, 1));
    assert.equal(x[3999], Math.fround(3999 / 8000));
  }
  const chop = process('chop4', 257);
  assert.equal(chop[4100], chop[7100]);
  assert.equal(chop[4000], .5);
  assert.equal(chop[5000], 0);
  const brake = process('brake', 173);
  assert.equal(brake[6000], .6875);
  assert.ok(brake.at(-1) < .001);
  const cut = process('cut', 64);
  assert.ok(cut.slice(6000).every(v => v === 0));
  assert.ok(cut[5970] > .7);
});

test('a seek into a retrigger rebuilds its source, then stops the effect on the next scene', () => {
  const text = 'v19.Break/tempo=120/human=0/a:filament.rev0.dly0/A=chords:C;a:1;into:chop8/B=A;tempo:160;into:.';
  const {performance, warnings} = check(text);
  assert.deepEqual(warnings, []);
  const rate = 16000, r = createRenderer(performance, {rate, from: 1.75});
  assert.equal(r.position, 28000);
  const [out] = r.render(rate / 2);
  assert.ok(out.subarray(0, 4000).some(x => Math.abs(x) > .01));
  assert.ok(out.subarray(4200).some(x => Math.abs(x) > .01));
});

test('master pump ducks the return after the transient and recovers on time, including two close kicks', () => {
  const rate = 16000;
  function run(pump, kicks, size) {
    const master = createMaster(rate, {pump, recover: 150, glue: 0, sat: 0});
    const left = Float32Array.from({length: rate}, (_, i) => .04 * Math.sin(i * Math.PI / 8));
    const right = left.slice();
    for (let i = 0; i < rate; i += size) {
      const l = left.subarray(i, i + size);
      master.process(l, right.subarray(i, i + size), l.length, {kicks, time: i / rate});
    }
    assert.deepEqual(left, right);
    return left;
  }
  const kicks = [.25, .36], dry = run(0, kicks, 128), wet = run(95, kicks, 127);
  assert.deepEqual(dry, run(95, [], 64));
  assert.deepEqual(wet, run(95, kicks, 1024));
  const peak = (x, t) => Math.max(...x.slice(Math.round(t * rate), Math.round(t * rate) + 32));
  for (const t of kicks) {
    assert.ok(peak(wet, t + .005) > peak(dry, t + .005) * .98);
    assert.ok(peak(wet, t + .04) < peak(dry, t + .04) * .35);
  }
  assert.ok(peak(wet, .61) > peak(dry, .61) * .99);
});

test('a pad entering in a continuation leaves the piano on its side of the stage', () => {
  const section = (role, player) => ({role, play:[player], bars:2, energy:.5});
  const start = [section('intro','comp'), section('verse','comp')];
  const seat = sections => {
    const plan = {title:'Short', styles:[{style:'lofi',weight:1}], tempo:120, tonic:'C', mode:'major',
      band:[{role:'pad',instrument:'epiano'}, {role:'comp',instrument:'upright'}], sections};
    const {text} = composeFromPlan(plan, {seed:22});
    const {performance, warnings} = check(text);
    assert.deepEqual(warnings, []);
    const keys = createRenderer(performance, {rate:24000}).parts.find(p => p.id === 'keys');
    return [keys.index, keys.seat];
  };
  assert.deepEqual(seat([...start, section('chorus','pad')]), seat(start));
});

test('one plan uses the same endings and controls as a text score', () => {
  const plan = {tempo: 170, styles: [{style: 'hyperpop', weight: 1}],
    sections: [{role: 'verse', bars: 4, into: 'chop6'}, {role: 'chorus', bars: 4, into: 'brake'}]};
  const {text} = composeFromPlan(plan, {seed: 7});
  assert.deepEqual(check(text).performance.sections.map(sec => sec.into), ['chop6', 'brake']);
  const mix = render('v19.A/tempo=147/master=pump68.recover200/kick:kimpact/b:fuse/lead:shard.bend-12/A=chords:Gm;kick:~four;b:111p5;lead:1--p2;into:brake', {rate: 22050});
  assert.ok(mix.left.every(v => Number.isFinite(v) && Math.abs(v) <= .9));
  const note = {pitch: 69, hz: 440, dur: .4, vel: .8, seed: 7};
  const plain = renderNote(shapePatch('filament'), note, 24000);
  const bent = renderNote(shapePatch('filament', [['bend', ['-12']]]), note, 24000);
  assert.deepEqual(plain.slice(0, 4500), bent.slice(0, 4500));
  assert.notDeepEqual(plain.slice(6700), bent.slice(6700));
});

test('unsupported edit counts produce a diagnostic instead of a silent change of gesture', () => {
  const base = 'v19.T/p:piano/A=chords:Am;p:x;into:';
  for (const ending of ['chop0', 'chop1', 'chop33', 'brake4', 'cut2'])
    assert.equal(check(base + ending).warnings.length, 1, ending);
  for (const ending of ['chop', 'chop2', 'chop32', 'build4.chop6.brake.cut'])
    assert.deepEqual(check(base + ending).warnings, [], ending);
});

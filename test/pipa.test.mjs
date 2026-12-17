// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check, createRenderer} from 'vapor-music';
import {listeningSet} from '../examples/listening.mjs';

const rate = 16000;
function play(clip, options = {}, instrument = 'pipa') {
  const score = 'v19.Lun/tempo=106/human=0/p:' + instrument + '.rev0.gate0/A=chords:C;p:' + clip;
  const {performance, warnings} = check(score);
  assert.deepEqual(warnings, []);
  return createRenderer(performance, {rate, ...options});
}
const strokes = player => player.parts[0].voices.map(v => v.rr);

test('a measured pipa wheel has four distinct outward strokes and one returning thumb in either register', () => {
  for (const pitch of ['D4', 'A4']) {
    const clip = ('v080' + pitch).repeat(10) + '------';
    const cache = new Map();
    const r = play(clip, {cache});
    const keys = strokes(r);
    assert.equal(keys.length, 10);
    assert.equal(new Set(keys).size, 5);
    assert.deepEqual(keys.slice(5), keys.slice(0, 5));
    const start = r.parts[0].voices[6].start;
    const expected = r.render(r.length);
    assert.equal(cache.size, 5);
    const seek = play(clip, {cache, from: start / rate});
    assert.deepEqual(strokes(seek), keys);
    assert.equal(seek.position, start);
    const from = seek.render(5000);
    assert.deepEqual(from, play(clip, {from: start / rate}).render(5000));
    assert.deepEqual(expected, play(clip, {cache}).render(r.length));
    assert.equal(cache.size, 5);
  }
});

test('a partial wheel, a rest in the middle, a slow phrase, and other instruments use the ordinary attacks', () => {
  const short = 'D4D4D4D4----';
  assert.deepEqual(strokes(play(short)), [0, 1, 2, 0]);
  const ordinary = [0, 1, 2, 0, 1];
  assert.deepEqual(strokes(play('D4D4D4.D4D4----------')), ordinary);
  assert.deepEqual(strokes(play('D4D4D4D4D4---')), ordinary);
  assert.deepEqual(strokes(play('D4D4D4D4D4-----------', {}, 'kora')), ordinary);
  assert.deepEqual(strokes(play('D4D4D4D4--------D4---/B=A')), ordinary.concat([2, 0, 1, 2, 0]));
});

test('the two wheels in Paper Bridge keep the written accents and final held thumb after a seek', () => {
  const song = listeningSet.find(d => d.source.style === 'sizhu');
  const {performance} = check(song.a);
  const find = r => r.parts.find(p => p.inst === 'pipa').voices.filter(v => v.e.beat >= 156 && v.e.beat < 160);
  const group = find(createRenderer(performance, {rate}));
  const keys = group.map(v => v.rr);
  assert.equal(group.length, 10);
  assert.ok(group.at(-1).e.d > .8 && group[0].e.vel > group[1].e.vel && group[5].e.vel > group[6].e.vel);
  assert.equal(new Set(keys).size, 5);
  assert.deepEqual(keys.slice(0, 5), keys.slice(5));
  assert.deepEqual(find(createRenderer(performance, {from: group[7].e.t, rate})).map(v => v.rr), keys);
});

test('an oud tremolo turns the risha around and resets with a fresh downstroke after a rest', () => {
  const r = play('D4D4D4_D4D4D4_._D4D4D4_D4D4D4_._._.', {}, 'oud');
  const keys = strokes(r);
  assert.equal(keys.length, 12);
  assert.deepEqual(keys.slice(0, 6), keys.slice(6));
  assert.equal(new Set(keys.slice(0, 6)).size, 4);
  assert.deepEqual(keys.map(n => n % 2), Array.from({length:12}, (_, i) => keys[i % 2] % 2));
  assert.notEqual(keys[0] % 2,keys[1] % 2);
});

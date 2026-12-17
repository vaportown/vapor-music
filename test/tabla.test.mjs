// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check, createRenderer} from 'vapor-music';
import {generate} from '../compose/index.mjs';
import {loudness, renderNote, renderStems, shapePatch} from '../audio/index.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';
import {maxFrames} from '../audio/engines/modal.mjs';
import {takeHash} from '../samples/index.mjs';
import {noteChanges} from '../studio/arrangement.mjs';

function play(pitch, mark, rate, pressure = 88, opts = {}) {
  const note = {pitch, hz: midiHz(pitch), vel: .74, seed: 7, dur: .15, ring: !mark, short: mark === 'q', ...opts};
  const patch = shapePatch('tabla', [['pressure', [pressure]]]);
  const data = renderNote(patch, note, rate);
  assert.equal(data.length, maxFrames(patch, note, rate));
  assert.ok(data.every(Number.isFinite));
  return data;
}

function energy(data, rate, start, end) {
  let e = 0;
  for (let i = Math.round(rate * start); i < Math.round(rate * end); i++) e += data[i] ** 2;
  return e;
}

function power(data, rate, hz, start = .02, span = .08) {
  let x = 0, y = 0;
  const n = Math.round(span * rate);
  for (let i = 0; i < n; i++) {
    const v = data[i + Math.round(start * rate)] * (1 - Math.cos(tau * i / n));
    x += v * Math.cos(tau * i * hz / rate);
    y += v * Math.sin(tau * i * hz / rate);
  }
  return x * x + y * y;
}

test('the same treble head can sound the second and third modes at one written pitch', () => {
  for (const rate of [11025, 44100]) for (const pitch of [57, 62, 66]) {
    const hz = midiHz(pitch);
    const tin = play(pitch, '', rate), na = play(pitch, 'q', rate);
    assert.ok(power(tin, rate, hz * 2) > 4 * power(tin, rate, hz * 3));
    assert.ok(power(na, rate, hz * 3) > 4 * power(na, rate, hz * 2));
    // Resting a finger on the skin suppresses the lowest mode in each stroke.
    for (const mark of ['', 'q']) {
      const light = play(pitch, mark, rate, 10), damped = play(pitch, mark, rate, 90);
      assert.ok(power(light, rate, hz) > 16 * power(damped, rate, hz));
    }
  }
});

test('a palm on the bass head stops the resonance but leaves the first contact audible', () => {
  for (const rate of [16000, 48000]) {
    const ge = play(38, '', rate), ke = play(38, 'q', rate);
    assert.ok(energy(ke, rate, 0, .015) > .04 * energy(ge, rate, 0, .015));
    assert.ok(energy(ke, rate, .07, .12) < .01 * energy(ge, rate, .07, .12));
    const flat = play(38, '', rate, 0);
    const hz = midiHz(38);
    assert.ok(power(flat, rate, hz, 0) > power(ge, rate, hz, 0));
    // Separate the two low pitches by more than one Hann bin.
    assert.ok(power(ge, rate, hz, .2, .12) > 8 * power(ge, rate, hz * .82, .2, .12));
  }
});

test('gate edits, pressure, and a late seek select the same tabla strokes on a warm cache', () => {
  const cache = new Map(), rate = 16000;
  const score = 'v19.Hands/tempo=95/human=0/top:tabla.pressure88.rev0/b:tabla.pressure88.rev0/' +
    'A=chords:D;top:v090qD4.v090D4.v090D4.v090qD4.;b:D2.D2.D2.qD2.';
  const music = check(score);
  assert.deepEqual(music.warnings, []);
  const events = music.performance.events.filter(e => e.part === 0);
  assert.deepEqual(events.map(e => e.ring), [false, true, true, false]);
  const run = (p, options) => createRenderer(p, {rate, ...options});
  const start = run(music.performance, {cache});
  const pair = start.render(start.length);
  const n = cache.size;
  const from = events[2].t + .021;
  assert.deepEqual(run(music.performance, {cache, from}).render(1200),
    run(music.performance, {from}).render(1200));
  assert.equal(cache.size, n);
  for (const edit of [score.replace('pressure88', 'pressure10'), score.replace('qD4.', 'D4.')]) {
    const updated = check(edit).performance;
    const fresh = run(updated).render(5000);
    assert.notDeepEqual(fresh[0], pair[0].subarray(0, 5000));
    assert.deepEqual(fresh, run(updated, {cache}).render(5000));
  }
  assert.deepEqual(pair, run(music.performance, {cache}).render(start.length));
});

test('the strike starts and ends at rest and gets louder with a firmer touch', () => {
  const rate = 44100;
  for (const pitch of [45, 62]) for (const mark of ['', 'q']) {
    const light = play(pitch, mark, rate, 88, {vel: .28});
    const firm = play(pitch, mark, rate, 88, {vel: .9});
    assert.equal(Math.abs(firm[0]), 0);
    assert.equal(Math.abs(firm.at(-1)), 0);
    assert.ok(energy(firm, rate, 0, .06) > 4 * energy(light, rate, 0, .06));
  }
});

const hands = 'v19.Palm/tempo=120/human=0/b:tabla.pressure86.rev0';
const strike = (clip, gate = '') => check(hands + gate + '/A=chords:D;b:' + clip).performance;

test('a written q changes the attack even when gate45 gives both notes the same duration', () => {
  const ge = strike('A2.......', '.gate45'), ke = strike('qA2.......', '.gate45');
  assert.equal(ge.events[0].d, ke.events[0].d);
  assert.equal(ge.events[0].ring, ke.events[0].ring);
  assert.equal(noteChanges(ge.events, ke.events, true).removed.length, 1);
  assert.notEqual(takeHash(ge, 'b'), takeHash(ke, 'b'));
  assert.notEqual(takeHash(ge, 'b'), takeHash(strike('A2.......', '.gate45.pressure21'), 'b'));
  const cache = new Map(), rate = 16000;
  const play = (p, cache) => createRenderer(p, {rate, cache}).render(rate / 4)[0];
  const open = play(ge, cache), muted = play(ke, cache);
  assert.deepEqual(muted, play(ke));
  assert.deepEqual(open, play(ge));
  assert.ok(energy(open, rate, .07, .11) > 5 * energy(muted, rate, .07, .11));
});

test('a stop later in the scene leaves the ringing bass attack intact', () => {
  const rate = 16000;
  const play = end => createRenderer(strike('A2.......' + end), {rate}).render(rate / 4)[0];
  // Compare the decay relative to the attack, independent of automatic gain.
  for (const end of ['', ';into:stop']) {
    const data = play(end);
    assert.ok(energy(data, rate, .1, .16) > .06 * energy(data, rate, 0, .06), end);
  }
});

test('a palm cuts off a preceding Ge on the same drum only', () => {
  const rate = 16000;
  const decay = second => {
    const data = createRenderer(strike('A2' + second + '......'), {rate}).render(rate)[0];
    return power(data, rate, 110, .36) / power(data, rate, 110, .16);
  };
  assert.ok(decay('qA2') < .001);
  assert.ok(decay('qD4') > .02);
  // The palm itself has finished before the seek. It must still stop the first stroke.
  const late = createRenderer(strike('A2qA2......'), {rate, from: .46}).render(rate / 5)[0];
  assert.ok(energy(late, rate, 0, .2) < 1e-7);
});

test('a compound stroke keeps its level when the hands play close in pitch', () => {
  const rate = 16000;
  const level = high => {
    const mix = renderStems(strike(('D3+' + high + '.').repeat(4)), {rate, tail: 0});
    const {left, right} = mix.stems.get('b');
    return loudness(left, right, rate).integrated;
  };
  assert.ok(Math.abs(level('E3') - level('F3')) < 2);
});

test('a saved skin patch without a pressure control uses the default hand position', () => {
  const patch = {...shapePatch('tabla')};
  delete patch.pressure;
  for (const pitch of [45, 62]) {
    const note = {pitch, hz: midiHz(pitch), vel: .8, seed: 21, dur: .1};
    const stroke = renderNote(patch, note, 16000);
    assert.ok(stroke.every(Number.isFinite));
    assert.deepEqual(stroke, renderNote(shapePatch('tabla'), note, 16000));
  }
});

test('Yaman keeps the treble on Sa and the bass on Pa across the two heads', () => {
  for (const [key, sa] of [['C', 60], ['D', 62], ['E', 64], ['Gs', 56]]) {
    const {performance: p, warnings} = check(generate({style: 'yaman', key: key + '.lyd', seed: 6}));
    assert.deepEqual(warnings, []);
    const hand = id => p.events.filter(e => p.parts[e.part].id === id);
    const right = hand('treble'), left = hand('bass');
    assert.ok(right.every(e => e.pitch === sa));
    assert.ok(left.every(e => e.pitch < 52 && e.pitch % 12 === (sa + 7) % 12));
    assert.ok(left.some(e => e.short));
    const first = right.slice(0, 16);
    assert.equal(first.map(e => e.short ? 'n' : 't').join(''), 'nttnnttnnttnnttn');
  }
});

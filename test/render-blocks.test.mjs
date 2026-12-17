// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor} from '../check.mjs';
import {createRenderer, noteCache, renderAll, renderStems} from '../audio/mixer.mjs';
import {createFader} from '../audio/live-fader.mjs';

// Include a tempo change off the second, a chopped return, and an echo tail.
const song = performanceFor('v19/tempo=157/human=0/space=plate.decay22/echo=8d.fb55/cloud=size60.dens55' +
  '/master=tape28.pump30/d:kimpact.comp65/p:pulse.duck42.wow24.rev65.dly43.grain39.vol-8~1' +
  '/A=chords:C;d.k:x..x..x.;p:C4--G4-E4..;p.lp:450~7100;into:chop5' +
  '/B=A;tempo:182;p:D4-------;p.lp:3600~330;into:.');
const sizes = [7, 1, 512, 104, 333, 257, 1023];

function compare(player, [left, right]) {
  const start = player.position;
  for (let i = 0; player.position < start + left.length; i++) {
    const at = player.position - start;
    const n = Math.min(sizes[i % sizes.length], left.length - at);
    const block = player.render(n);
    assert.equal(player.position, start + at + n);
    for (const [channel, expected] of [left, right].entries()) {
      const actual = block[channel];
      assert.equal(actual.length, n);
      const mismatch = actual.findIndex((sample, j) => sample !== expected[at + j]);
      assert.equal(mismatch, -1, 'channel ' + channel + ' differs at frame ' + (start + at + mismatch));
    }
  }
}

test('playback slices match export through automation, a scene change, and effect tails', () => {
  for (const rate of [11025, 44100]) {
    const options = {rate, tail: .52, cache: noteCache(4)};
    const {left, right} = renderAll(song, options);
    assert.ok(left.subarray(-1000).some(x => Math.abs(x) > .001));
    const player = createRenderer(song, options);
    compare(player, [left, right]);
    assert.equal(player.render(1), null);
    const seek = {...options, from: song.sections[0].end - .12};
    const whole = createRenderer(song, seek), sliced = createRenderer(song, seek);
    compare(sliced, whole.render(whole.length));
    assert.equal(sliced.render(), null);
  }
});

test('reversing a fader during a ramp sounds the same across different read sizes', () => {
  const rate = 44100;
  const cache = noteCache(4);
  const make = () => {
    const fader = createFader({part: 1, word: 'pan', delta: 0}, rate);
    return {fader, player: createRenderer(song, {rate, cache, fader})};
  };
  const a = make(), b = make();
  for (const [delta, frames] of [[0, 1764], [100, 333], [-85, 1764], [0, 11025]]) {
    a.fader.move(delta);
    b.fader.move(delta);
    compare(b.player, a.player.render(frames));
  }
});

test('a fader move during a rest settles before the next kick', () => {
  const rate = 44100, cache = noteCache(4);
  const beat = performanceFor('v19/human=0/tempo=120/auto=off/d:kimpact.rev0.dly0/A=chords:C;d.k:..8.');
  function attack(delta) {
    const fader = createFader({part: 0, word: 'vol', delta: 0}, rate);
    const player = createRenderer(beat, {rate, cache, fader});
    player.render(rate / 4);
    fader.move(delta);
    const [left] = player.render(rate);
    const start = 3 * rate / 4;
    const hit = left.subarray(start, start + Math.round(.012 * rate));
    return Math.max(...hit.map(Math.abs));
  }
  const full = attack(0), quiet = attack(-60);
  assert.ok(full > .1 && quiet < full * .01, 'peak ' + quiet + ' vs ' + full);
});

test('sample rates and read lengths use whole frames without losing buffered audio', () => {
  const options = {rate: 11025, cache: noteCache(4)};
  assert.throws(() => createRenderer(song, {rate: 44100.5}), /sample rate/);
  const a = createRenderer(song, options), b = createRenderer(song, options);
  a.render(1);
  assert.throws(() => a.render(.5), /frame/);
  assert.throws(() => a.render(NaN), /frame/);
  assert.equal(a.position, 1);
  assert.equal(a.render(0), null);
  b.render(1);
  assert.deepEqual(a.render(512), b.render(512));
});

test('a closed or pedal hat stays shut when playback resumes inside the open hit', () => {
  const options = {rate: 22050, from: 1, cache: noteCache(4)};
  for (const kit of ['k909', 'brushes']) {
    const score = 'v19/tempo=120/human=0/auto=off/d:' + kit + '.rev0.dly0/A=chords:C;d.o:x.......';
    const peak = text => {
      const [left] = createRenderer(performanceFor(text), options).render(512);
      return Math.max(...left.map(Math.abs));
    };
    assert.ok(peak(score) > .001, kit);
    for (const closed of ['h', 'p']) assert.ok(peak(score + ';d.' + closed + ':..x.....') < 1e-5, kit + ' ' + closed);
  }
});

test('a scene boundary inside the last block of a closing hat cannot shorten its tail', () => {
  const options = {rate: 22050, tail: 0, cache: noteCache(4)};
  // At 162 BPM the next bar starts 1 ms after the hat meets the threshold.
  const kit = 'v19/tempo=162/human=0/auto=off/d:k909.rev0.drive0.comp0.dly0/';
  const joined = performanceFor(kit + 'A=chords:C,C;d.o:......x.,........;d.h:.......x,........');
  const split = performanceFor(kit + 'A=chords:C;d.o:......x.;d.h:.......x/B=chords:C;d.o:........;d.h:........');
  assert.deepEqual(split.events, joined.events);
  const [a, b] = [joined, split].map(song => renderStems(song, options).stems.get('d'));
  for (const side of ['left', 'right']) assert.equal(a[side].findIndex((x, i) => x !== b[side][i]), -1, side);
});

test('a seek during a closing hat picks up the elapsed decay, including the quiet end', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/d:k909.rev0.dly0/A=chords:C;d.o:x.......;d.h:..x.....');
  const rate = 44100, cache = noteCache(4);
  for (const gap of [0, .02, .08, .16, .19, .24, .30]) {
    const player = createRenderer(song, {rate, cache, from: .5 + gap});
    player.render(1);
    const part = player.parts[0], [open, closed] = part.voices;
    if (gap >= .19) assert.ok(!part.active.includes(open));
    else {
      assert.ok(part.active.includes(open));
      const elapsed = open.start + open.at - closed.start;
      assert.ok(Math.abs(open.fade - Math.exp(-elapsed / (.02 * rate))) < 1e-10);
    }
  }
});

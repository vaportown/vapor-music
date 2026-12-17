// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor} from '../check.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';

const rate = 12000;

test('a late seek keeps a freely ringing note or extended release on its original sample', () => {
  for (const [patch, pitch] of [
    ['bells.gate0', 'C4'], ['piano.gate0', 'C2'], ['steel.gate0.dec15000', 'C3'],
    ['pulse.rel10000', 'C4'], ['flute.rel10000', 'C4'],
  ]) {
    const score = 'v19/tempo=120/human=0/auto=off/p:' + patch + '.rev0.dly0/A=chords:C*6;p:' + pitch + '.......,.,.,.,.,.';
    const song = performanceFor(score), cache = noteCache(4);
    assert.equal(song.events.length, 1);
    const play = from => createRenderer(song, {rate, from, cache});
    const a = play(8.9);
    a.render(Math.round(.55 * rate));
    assert.ok(a.parts[0].active.length, patch);
    const b = play(9.45);
    assert.equal(b.position, a.position);
    const [signal] = b.render(480);
    a.render(480);
    assert.ok(signal.some(x => Math.abs(x) > .0001), patch);
    assert.equal(b.parts[0].active[0].at, a.parts[0].active[0].at, patch);
  }
});

test('a late edit renders the sounding stroke without refilling the cache with expired notes', () => {
  for (const patch of ['pulse', 'epiano', 'wurli', 'steel', 'violin', 'marimba']) {
    const score = 'v19/tempo=120/human=0/auto=off/p:' + patch +
      '.gate25.rev0.dly0/A=chords:C*4;p:v075C4...,v076C4...,v077C4...,v078C4...';
    const cache = noteCache(2);
    const player = createRenderer(performanceFor(score), {rate, from: 6.05, cache});
    const [signal] = player.render(256);
    assert.ok(signal.some(x => Math.abs(x) > .0001), patch);
    assert.equal(cache.size, 1, patch);
  }
});

test('seeking a timed sweep skips an old kick and keeps the sweep', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/d:k909.rev0.dly0/A=chords:C;d.k:x.......;d.rise:x');
  const cache = noteCache(2);
  const player = createRenderer(song, {rate, from: 1.5, cache});
  player.render(128);
  assert.deepEqual(player.parts[0].active.map(v => v.lane), ['rise']);
  assert.equal(cache.size, 1);
});

test('a held pedal cannot revive a spent string or erase a recent key return', () => {
  const score = 'v19/tempo=120/human=0/auto=off/p:piano.pedal=9.action80.gate100.rev0.dly0/A=chords:C*13;p:C3...,.*11,D3...';
  const cache = noteCache(4);
  const player = createRenderer(performanceFor(score), {rate, from: 24.55, cache});
  player.render(1);
  assert.equal(player.parts[0].active.length, 2);
  assert.ok(player.parts[0].active.some(v => v.read));
  assert.equal(cache.size, 1);
});

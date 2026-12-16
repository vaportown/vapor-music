// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {demos} from '../studio/demos.mjs';
import {excerpt, performanceFor, replaceClip} from '../studio/core.mjs';
import {nearby, pieces, cueFor, gainFor, adjustGain, monitor} from '../studio/decisions.mjs';

const song = demos[0];
const a = performanceFor(song.a);
test('offer the two intersections at a scene boundary, never an expanded scene', () => {
  assert.deepEqual(pieces(a, 10, 14), [
    {section: 1, start: 10, end: 12},
    {section: 2, start: 12, end: 14},
  ]);
});

test('cue the actual changed attack with one beat of context, including removed notes', () => {
  const scope = {section: 1, part: 'lead', start: 8, end: 12};
  const b = performanceFor(
    replaceClip(song.a, {...scope, clip: 'K' + song.clip.split(',').slice(4).join(',')}),
  );
  const bar11 = a.sections[1].start + (6 * 4 * 60) / a.sections[1].tempo;
  const cue = cueFor(a, b, scope);
  assert.ok(cue >= bar11 - 0.6 && cue < bar11);
  assert.equal(cueFor(b, a, scope), cue);
  const text = 'v19/human=0/p:piano/A=chords:C,F;p:C4,D4';
  const p = performanceFor(text),
    q = performanceFor(text.replace(',D4', ',.'));
  assert.ok(Math.abs(cueFor(p, q, {section: 0, part: 'p', start: 0, end: 2}) - 1.8) < 1e-6);
});

test('share alternatives are standalone scores, preserve the chosen part, and leave edges explicit', () => {
  const failed = {start: 6, end: 10, part: ''};
  assert.throws(() => excerpt(song.a, failed));
  const choices = nearby(song.a, failed);
  assert.deepEqual([choices[0].start, choices[0].end], [5, 10]);
  for (const c of choices) {
    assert.equal(c.score, excerpt(song.a, c));
    assert.equal(c.part, '');
    assert.ok(Math.abs(c.start - failed.start) <= 1 && Math.abs(c.end - failed.end) <= 1);
  }
  const solo = nearby(song.a, {...failed, part: 'lead'});
  assert.ok(solo.length);
  assert.ok(solo.every((c) => performanceFor(c.score).track.parts.every((t) => t.id === 'lead')));
  assert.deepEqual(nearby('v19/p:piano/A=chords:C;p:K1', {start: 0, end: 1}), []);
});

test('a gain step affects the named part across scenes and leaves all the notes alone', () => {
  const text = 'v19/p:piano.vol-1/q:tri/A=chords:C;p:C4;q:C5/B=A;p.vol:-2~0';
  const p = performanceFor(text),
    next = adjustGain(text, 'p', -2);
  const changed = performanceFor(next);
  assert.equal(gainFor(p, 'p'), -1);
  assert.equal(gainFor(changed, 'p'), -3);
  assert.equal(gainFor(changed, 'q'), 0);
  assert.equal(changed.sections[1].params.p.vol[0], '-4~-2');
  assert.deepEqual(changed.events, p.events);
  assert.throws(() => adjustGain(text, 'p', 999));
  assert.throws(() => adjustGain(text, 'missing', 1));
  assert.equal(monitor(text, p, new Set(), null), text);
  assert.deepEqual(JSON.parse(monitor(text, p, new Set(['p']), null)).muted, [0]);
  assert.deepEqual(JSON.parse(monitor(text, p, new Set(['p']), 'p')).muted, [1]);
});

test('cue a small velocity change at the affected beat even without a new pitch', () => {
  const text = 'v19/human=0/d:k909/A=bars:3;d.s:x';
  const scope = {section: 0, part: 'd', lane: 's', start: 0, end: 3};
  const next = replaceClip(text, {...scope, clip: 'x,x,7'});
  const p = performanceFor(text),
    q = performanceFor(next);
  assert.ok(Math.abs(cueFor(p, q, scope) - 4.2) < 1e-6);
});

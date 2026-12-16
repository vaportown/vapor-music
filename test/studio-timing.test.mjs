// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack, formatTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {trackMidi} from '../track/midi.mjs';
import {renderAll} from '../audio/mixer.mjs';
import {openProject} from '../studio/project.mjs';
import {performanceFor, selectedClip, replaceClip, excerpt} from '../studio/core.mjs';
import {demos} from '../studio/demos.mjs';

function outside(p, {start, end, part, lane}) {
  const beats = p.sections[0].beatsPerBar;
  return p.events.filter(
    (e) =>
      e.beat < start * beats ||
      e.beat >= end * beats ||
      p.parts[e.part].id !== part ||
      (lane && e.lane !== lane),
  );
}

function tryEdit(text, scope) {
  const p = performanceFor(text);
  const result = replaceClip(text, scope);
  const next = performanceFor(result);
  assert.deepEqual(outside(next, scope), outside(p, scope));
  assert.equal(selectedClip(next, scope), scope.clip);
  const reopened = openProject(JSON.stringify({version: 1, score: result, credits: []}));
  assert.equal(reopened.score, result);
  const link = 'https://vapor.town/music/' + result;
  assert.equal(openProject(link).score, result);
  assert.deepEqual(perform(parseTrack(link)).events, next.events);
  assert.equal(formatTrack(parseTrack(result)), result);
  return result;
}

test('adding notes to Blue Atlas 5–8 preserves time, velocity, and every other note in the score URL', () => {
  const d = demos[0];
  const edit = {part: d.part, section: 1, start: 4, end: 8, clip: d.clip.split(',').slice(0, 4).join(',')};
  const score = tryEdit(d.a, edit);
  assert.match(score, /lead\.timing:5\.4\b/);
  const complete = replaceClip(d.a, {
    ...d,
    clip: edit.clip + ',' + selectedClip(performanceFor(d.a), {...edit, start: 8, end: 12}).slice(1),
  });
  const inside = (p) => p.events.filter((e) => p.parts[e.part].id === 'lead' && e.beat >= 16 && e.beat < 32);
  assert.deepEqual(inside(performanceFor(score)), inside(performanceFor(complete)));
  assert.doesNotMatch(excerpt(score, {start: 8, end: 12, part: 'lead'}), /timing/);
});

test('overlapping edits preserve earlier timing marks, repeated scenes, and unrelated lanes', () => {
  let score = 'v19/tempo=166/human=90/p:tri/d:k909/A=chords:C*6;p:C4;d:~house;d.s:x-x-/form=A.A';
  for (const change of [
    {part: 'p', start: 7, end: 9, clip: 'C4D4,F4G4'},
    {part: 'p', start: 6, end: 8, clip: 'C4D4E4,.'},
    {part: 'p', start: 8, end: 10, clip: 'F4,B4C5'},
    {part: 'd', lane: 'k', start: 7, end: 9, clip: 'x.x.,XXx.'},
    {part: 'd', lane: 's', start: 6, end: 8, clip: 'xxx.,xx..'},
    {part: 'd', lane: 's', start: 8, end: 9, clip: 'x.o..'},
    {part: 'd', lane: 'k', start: 6, end: 9, clip: 'xo,x,xo'},
  ])
    score = tryEdit(score, {section: 1, ...change});
  const p = performanceFor(score);
  assert.equal(p.sections[0].name, 'A');
  assert.notEqual(p.sections[1].name, 'A');
  assert.ok(p.sections[1].params.d.timing.length >= 2);
});

test('timing marks survive MIDI and audio export, and straight timing needs no marker', () => {
  const score = 'v19/tempo=240/human=90/p:tri/A=chords:C*3;p:C4';
  const edit = {part: 'p', section: 0, start: 0, end: 1, clip: 'D4E4'};
  const next = tryEdit(score, edit);
  const p = performanceFor(next),
    saved = perform(parseTrack('https://vapor.town/music/' + next));
  assert.deepEqual(trackMidi(p), trackMidi(saved));
  const audio = renderAll(p, {rate: 12000, tail: 0});
  const exported = renderAll(saved, {rate: 12000, tail: 0});
  assert.deepEqual(audio.left, exported.left);
  assert.deepEqual(audio.right, exported.right);
  assert.doesNotMatch(tryEdit(score.replace('human=90', 'human=0'), edit), /timing/);
});

test('invalid, repeated, and excessive timing marks give a warning without replaying the random sequence', () => {
  for (const value of [
    '2.-1',
    '1.3',
    '0.42',
    '2.120001',
    '2.1_2.2',
    '3.4_2.1',
    's.3.1',
    '2.01',
    '2.',
    '2.3.4',
    'NaN',
    '257.10',
    '2.9999999999999',
  ]) {
    assert.throws(() => performanceFor('v19/p:piano/A=chords:C*4;p:K1;p.timing:' + value), /timing/);
  }
  for (const value of ['2.42', 'snare.2.2', 'z.2.1', 's.2.2_s.2.3'])
    assert.throws(() => performanceFor('v19/d:k909/A=bars:4;d:~house;d.timing:' + value), /timing/);
});

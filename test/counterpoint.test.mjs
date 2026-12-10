// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {composeCounterpoint, counterpointSubject, inspectCounterpoint} from 'vapor-music/score';

const upperLower = (upper, lower) =>
  [upper, lower].flatMap((pitches, voice) => pitches.map((pitch, at) => ({voice, pitch, at, length: 1})));

test('interval lint reads independent motion, exposed parallel/directed perfects and crossing from pitches', () => {
  assert.equal(inspectCounterpoint(upperLower([67, 69], [60, 62])).parallelPerfects, 1);
  assert.equal(inspectCounterpoint(upperLower([66, 71], [62, 64])).directPerfects, 1);
  assert.equal(inspectCounterpoint(upperLower([67, 69], [60, 58])).contrary, 1);
  assert.equal(inspectCounterpoint(upperLower([67, 69], [60, 60])).oblique, 1);
  assert.equal(inspectCounterpoint(upperLower([60], [64])).crossed, 1);
  assert.equal(inspectCounterpoint(upperLower([85], [50])).outOfRange, 1);
});

test('a genuine preparation of the upper fourth and a descending resolution are both required', () => {
  const notes = [
    {voice: 0, pitch: 65, at: 0, length: 2},
    {voice: 0, pitch: 64, at: 2, length: 1},
    {voice: 1, pitch: 57, at: 0, length: 1},
    {voice: 1, pitch: 60, at: 1, length: 2}
  ];
  assert.equal(inspectCounterpoint(notes).suspensions, 1);
  assert.equal(inspectCounterpoint(notes).strongDissonances, 0);
  const abandoned = notes.filter((n) => !(n.voice === 0 && n.at === 2));
  assert.equal(inspectCounterpoint(abandoned).suspensions, 0);
  assert.equal(inspectCounterpoint(abandoned).strongDissonances, 1);
  assert.equal(
    inspectCounterpoint(
      notes
        .map((n) => (n.voice === 0 && n.at === 0 ? {...n, at: 0.99, length: 1.01} : n))
        .filter((n) => n.pitch !== 57)
    ).suspensions,
    0
  );
});

test('authors can supply a rhythmic subject; its dominant answer, inversion and cadence remain playable', () => {
  const subject = {degrees: [0, 1, 3, 2], onsets: [0, 0.25, 0.5, 0.75]};
  const input = {subject, key: {pc: 0, minor: false}, chord: [60, 64, 67], beats: 4, density: 3};
  const statement = composeCounterpoint(input);
  assert.deepEqual(composeCounterpoint({...input, scale: [60, 62, 64, 65, 67, 69, 71]}), statement);
  assert.deepEqual(
    statement.map((n) => n.at),
    [0, 1, 2, 3]
  );
  assert.deepEqual(
    statement.map((n) => n.pitch),
    [72, 74, 77, 76]
  );
  const answer = composeCounterpoint({...input, position: 1, chord: [67, 71, 74], previous: statement});
  const lower = answer.filter((n) => n.counterpointGesture === 'fifth-answer');
  assert.deepEqual(
    lower.map((n) => n.at),
    [0, 1, 2, 3]
  );
  assert.equal(lower[0].pitch % 12, 7);
  assert.ok(new Set(lower.map((n) => n.pitch)).size >= 3);
  const options = {...input, position: 2, previous: answer};
  const pitches = (dev) => composeCounterpoint({...options, development: dev}).map((n) => n.pitch);
  assert.notDeepEqual(pitches('mirror'), pitches('return'));
  for (let pc = 0; pc < 12; pc++) {
    const suspension = composeCounterpoint({
      ...input,
      position: 6,
      key: {pc, minor: false},
      chord: [60 + pc, 64 + pc, 67 + pc]
    });
    const seen = inspectCounterpoint(suspension);
    assert.equal(seen.suspensions, 1);
    assert.equal(seen.outOfRange, 0);
    assert.equal(seen.strongDissonances, 0);
  }
  assert.throws(() => composeCounterpoint({...input, subject: {degrees: [0], onsets: [1]}}), /subject/);
  assert.throws(() => composeCounterpoint({...input, chord: []}), /chord/);
  assert.deepEqual(counterpointSubject(88), counterpointSubject(88));
  assert.ok(new Set(Array.from({length: 80}, (_, i) => JSON.stringify(counterpointSubject(i)))).size > 23);
});

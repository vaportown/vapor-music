// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {noteScale, noteChanges} from '../studio/arrangement.mjs';
import {performanceFor} from '../studio/core.mjs';
import {demos} from '../studio/demos.mjs';

test('the note scale centers a single pitch and preserves intervals across registers', () => {
  const low = {pitch: 48},
    middle = {pitch: 60},
    high = {pitch: 72};
  assert.equal(noteScale([middle]).y(middle), 0.5);
  const y = noteScale([low, middle, high]).y;
  assert.equal(y(middle), 0.5);
  assert.ok(y(high) > 0 && y(high) < y(middle) && y(middle) < y(low) && y(low) < 1);
  const close = noteScale([low, {pitch: 49}]).y;
  assert.ok(close(low) < y(low));
});

test('drums share vertical space evenly, including hits with the same MIDI pitch', () => {
  const a = {lane: 'k', pitch: 36},
    b = {lane: 'c', pitch: 39},
    c = {lane: 'sn', pitch: 39},
    d = {lane: 'sh', pitch: 70};
  const hits = [a, b, c, d],
    y = noteScale(hits).y;
  assert.deepEqual(
    hits.map((e) => Math.round(y(e) * 100)),
    [80, 60, 40, 20],
  );
  assert.equal(noteScale([a, a]).y(a), 0.5);
});

test('the comparison matches repeated notes once, ignoring humanized timing and touch', () => {
  const note = {beat: 2, pitch: 67, t: 1, d: 0.6, vel: 0.7};
  const moved = {...note, t: 1.005, vel: 0.69};
  const duplicate = {...note};
  const {removed, added} = noteChanges([note, duplicate], [moved]);
  assert.equal(removed.length, 1);
  assert.equal(added.size, 0);
  for (const change of [{pitch: 66}, {beat: 3}, {d: 0.7}, {vel: 0.4}, {glideFrom: 62}]) {
    const after = {...note, ...change};
    const diff = noteChanges([note], [after]);
    assert.deepEqual(diff.removed, [note]);
    assert.ok(diff.added.has(after));
  }
});

test('a phrase edit marks only the notes it changes in Passenger Side', () => {
  const {part, section, a, b} = demos.find((d) => d.source.style === 'citypop');
  const events = (score) => {
    const p = performanceFor(score);
    return p.events.filter((e) => p.parts[e.part].id === part && e.section === section);
  };
  const before = events(a),
    after = events(b),
    {removed, added} = noteChanges(before, after);
  assert.ok(removed.length > 0 && removed.length < before.length);
  assert.ok(added.size > 0 && added.size < after.length);
  assert.equal(before.length - removed.length, after.length - added.size);
});

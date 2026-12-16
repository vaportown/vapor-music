// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceClip, selectedClip, performanceFor} from '../studio/core.mjs';
import {editorPerformance, roll, stepEdit, drumSteps, hitEdit, insertAt} from '../studio/roll.mjs';

const scope = {section: 0, part: 'p', start: 0, end: 2};
const song = 'v19/human=0/p:piano/A=chords:C,F;p:';
function edit(text, index, action, value) {
  const p = editorPerformance(text),
    clip = selectedClip(p, scope);
  const notes = roll(p, scope);
  const note = notes.find((n) => n.event === p.events[index]);
  const next = stepEdit(clip, note, action, value);
  return replaceClip(text, {...scope, clip: next});
}
test('an expanded repeat keeps its first bar, changes one chord voice, and retains its accent', () => {
  const text = song + 'aG4+C4-..*2';
  const next = edit(text, 3, 'pitch', 68);
  assert.equal(selectedClip(performanceFor(next), scope), 'aG4+C4-..,aAb4+C4-..');
  const expected = performanceFor(text).events;
  expected[3].pitch = 68;
  assert.deepEqual(performanceFor(next).events, expected);
});
test('a keyboard hand can change one finger without shifting a later hand', () => {
  const text = song + 'x-..,x-..';
  const p = editorPerformance(text);
  const notes = roll(p, scope);
  assert.ok(notes.length >= 6 && notes.every((n) => n.step));
  const event = p.events[1],
    i = p.events.indexOf(event);
  const next = edit(text, i, 'pitch', event.pitch + 1);
  const expected = performanceFor(text).events;
  expected[i].pitch++;
  assert.deepEqual(performanceFor(next).events, expected);
});
test('move, lengthen, shorten, remove, or add an attack without overwriting another one', () => {
  const original = song + 'C4-..,D4..E4';
  const clip = (index, action, n) => selectedClip(performanceFor(edit(original, index, action, n)), scope);
  assert.equal(clip(0, 'move', 1), '.C4-.,D4..E4');
  assert.equal(clip(0, 'length', 1), 'C4--.,D4..E4');
  assert.equal(clip(0, 'length', -1), 'C4...,D4..E4');
  assert.equal(clip(0, 'delete'), '....,D4..E4');
  assert.throws(() => clip(1, 'move', 3));
  assert.throws(() => clip(0, 'move', -1));
  assert.equal(insertAt('C4-..,D4..E4', 0.5, 66), 'C4-Fs4.,D4..E4');
  assert.equal(insertAt('.,.', 1.25, 63), '.,....Eb4...........');
  assert.throws(() => insertAt('C4-..,D4..E4', 0.25, 60));
});
test('a drum hit can move, cycle its accent, or toggle on a grouped triplet grid', () => {
  const clip = 'x-._.o._r--_..f,.';
  assert.equal(drumSteps(clip)[0].length, 12);
  assert.equal(drumSteps(clip)[1].length, 16);
  assert.equal(hitEdit(clip, 0, 4, 'move', 1), 'x-._..o_r--_..f,.');
  assert.equal(hitEdit(clip, 0, 0, 'accent'), 'X-._.o._r--_..f,.');
  assert.equal(hitEdit(clip, 0, 4, 'toggle'), 'x-._..._r--_..f,.');
  assert.equal(hitEdit(clip, 1, 4, 'toggle'), 'x-._.o._r--_..f,....x...........');
  assert.throws(() => hitEdit(clip, 0, 0, 'move', -1));
  assert.throws(() => hitEdit(clip, 0, 4, 'move', 2));
});

test('implicit silent groups and bars open as editable rests at the written beat', () => {
  const score = song + 'K1__2,';
  const p = editorPerformance(score);
  const text = selectedClip(p, scope);
  assert.equal(text, 'K1_._2,.');
  const notes = roll(p, scope);
  assert.equal(notes.length, 2);
  assert.equal(stepEdit(text, notes[1], 'pitch', 62), 'K1_._D4,.');
  assert.equal(insertAt(text, 0.5, 64), 'K1_E4_2,.');
  assert.deepEqual(performanceFor(song + text).events, p.events);
});

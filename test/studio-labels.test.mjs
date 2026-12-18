// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack} from '../track/parse.mjs';
import {replaceClip} from '../studio/core.mjs';
import {editStatus, fileName, keepReason, sceneTitle, takeTitle, takeWord, withTake} from '../studio/labels.mjs';

test('a file name carries the title and take and is safe on every system', () => {
  assert.equal(fileName('Blue Atlas', '', 'wav'), 'Blue Atlas.wav');
  assert.equal(fileName('Blue Atlas', 'B2', 'mid'), 'Blue Atlas B2.mid');
  assert.equal(fileName('', 'A', 'v19'), 'Music A.v19');
  assert.equal(fileName(undefined, '', 'vmusic'), 'Music.vmusic');
  assert.equal(fileName('../..\\etc/passwd', '', 'wav'), 'etc passwd.wav');
  assert.equal(fileName('a\u0000b\tc\u007f:d*e?f"g<h>i|j', '', 'wav'), 'a b c d e f g h i j.wav');
  assert.equal(fileName('...hidden', '', 'wav'), 'hidden.wav');
  assert.equal(fileName('ends with dots. . .', '', 'wav'), 'ends with dots.wav');
  assert.equal(fileName(' . / \\ ', '', 'wav'), 'Music.wav');
  for (const reserved of ['CON', 'prn', 'Aux', 'NUL', 'COM1', 'lpt9', 'con.txt', 'COM¹'])
    assert.equal(fileName(reserved, '', 'wav'), 'Music.wav', reserved);
  assert.equal(fileName('CON', 'B', 'wav'), 'CON B.wav');
  const long = fileName('é'.repeat(400) + '😀'.repeat(40), 'B1', 'vmusic');
  assert.ok(new TextEncoder().encode(long).length <= 120, long.length);
  assert.ok(long.endsWith(' B1.vmusic'));
  assert.ok(long.isWellFormed());
  assert.equal(fileName('😀'.repeat(60), '', 'wav').match(/\ud83d(?!\ude00)/), null);
});

test('a take is named for who made it', () => {
  assert.equal(takeWord({manual: true}), ' Your edit');
  assert.equal(takeWord({}), ' Proposal');
  assert.equal(takeWord({example: true}), ' Proposal');
  assert.equal(takeWord({manual: true}, {queued: true}), ' Hear take');
  assert.equal(takeWord({manual: true}, {two: true}), '');
  assert.equal(takeWord(undefined), ' Proposal');
});

test('a disabled Keep says what to do first', () => {
  assert.equal(keepReason({selected: 0, takes: 1}), 'Change a note or ask for a take first');
  assert.equal(keepReason({selected: 0, takes: 2}), 'Select B to keep it');
  assert.equal(keepReason({selected: 0, takes: 3}), 'Select B1 or B2 to keep it');
  assert.equal(keepReason({selected: 1, takes: 2}), '');
});

test('a label names the take only when there is more than one', () => {
  assert.equal(withTake('Share', 'A', 1), 'Share');
  assert.equal(withTake('Share', 'A', 2), 'Share A');
  assert.equal(withTake('Export WAV', 'B1', 3, ' · '), 'Export WAV · B1');
  assert.equal(withTake('Save project', 'A', 1, ' ', '…'), 'Save project…');
  assert.equal(withTake('Save project', 'B', 2, ' ', '…'), 'Save project B…');
});

test('an edited occurrence shows the name of the scene it came from', () => {
  const text = 'v19/p:piano/Verse=chords:C;p:K1/Chorus=Verse;p:K5/form=Verse.Chorus.Verse';
  const edited = parseTrack(replaceClip(text, {section: 2, part: 'p', clip: 'K3'}));
  assert.deepEqual(edited.form, ['Verse', 'Chorus', 'Edit1']);
  assert.deepEqual(edited.form.map(name => sceneTitle(edited, name)), ['Verse', 'Chorus', 'Verse']);
  const twice = parseTrack(replaceClip(replaceClip(text, {section: 2, part: 'p', clip: 'K3'}), {section: 0, part: 'p', clip: 'K7'}));
  assert.deepEqual(twice.form.map(name => sceneTitle(twice, name)), ['Verse', 'Chorus', 'Verse']);
  // A scene the writer named Edit1 keeps its name.
  const own = parseTrack('v19/p:piano/Edit1=chords:C;p:K1/form=Edit1');
  assert.equal(sceneTitle(own, 'Edit1'), 'Edit1');
  const loop = {scenes: [{name: 'Edit1', base: 'Edit2'}, {name: 'Edit2', base: 'Edit1'}]};
  assert.equal(sceneTitle(loop, 'Edit1'), 'Edit1');
  assert.equal(sceneTitle(loop, 'Missing'), 'Missing');
});

test('the footer and the tooltip say which take holds an edit made by hand', () => {
  assert.equal(editStatus({manual: true}, 'B'), 'Your edit is in B · Keep B');
  assert.equal(editStatus({manual: true}, 'B2'), 'Your edit is in B2 · Keep B2');
  assert.equal(editStatus({}, 'B'), '');
  assert.equal(editStatus(undefined, 'A'), '');
  assert.equal(takeTitle({manual: true}, 2), 'Hear your edit · 2');
  assert.equal(takeTitle({}, 2), 'Hear the proposal · 2');
  assert.equal(takeTitle({}, 3), 'Hear the second proposal · 3');
  assert.equal(takeTitle({manual: true}, 3), 'Hear your edit · 3');
});

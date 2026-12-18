// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {performanceFor} from '../check.mjs';
import {createRenderer} from '../audio/mixer.mjs';
import {patches, renderNote} from '../audio/patches.mjs';
import {calibrationProfiles, calibrationTrims, loadLevels, measureLevels} from '../audio/calibration.mjs';

const rate = 12000;
const reset = () => {
  calibrationTrims.clear();
  calibrationProfiles.clear();
};
const song = (patch, notes) => performanceFor('v19/tempo=120/human=0/auto=off/p:' + patch + '.gate100/A=chords:C,C;p:' + notes);
const mix = (patch, notes) => createRenderer(song(patch, notes), {rate}).render(2 * rate);
const rows = () => [...calibrationProfiles.values()];

test('held notes measure the one-second reference alone, and only at the pitches they play', () => {
  reset();
  const held = mix('warm', 'C4,G4');
  // The part spans seven semitones, so it has a middle reference pitch.
  // Neither note needs it, and neither is short enough for the 150 ms reference.
  assert.equal(calibrationProfiles.size, 2);
  for (const row of rows()) {
    assert.ok(row.shape.length > 0);
    assert.equal(row.shortShape, undefined);
    assert.equal(row.short, undefined);
  }
  const levels = measureLevels();

  // A short note asks for the 150 ms reference at its own pitch.
  const short = mix('warm', 'C4.......,G4');
  assert.equal(rows().filter((row) => row.shortShape).length, 1);
  assert.notDeepEqual(short, held);
  // A note between two reference pitches reads both of them.
  const between = mix('warm', 'C4-D4-,G4');
  assert.equal(calibrationProfiles.size, 3);

  // What the cache already holds never changes a mix.
  assert.deepEqual(mix('warm', 'C4,G4'), held);
  reset();
  assert.deepEqual(mix('warm', 'C4.......,G4'), short);
  reset();
  assert.deepEqual(mix('warm', 'C4-D4-,G4'), between);
  reset();
  assert.deepEqual(mix('warm', 'C4,G4'), held);

  // A table saved before the short note arrived gains that row when it does.
  reset();
  loadLevels(levels);
  assert.deepEqual(mix('warm', 'C4,G4'), held);
  assert.equal(measureLevels(), levels);
  assert.deepEqual(mix('warm', 'C4.......,G4'), short);
  assert.equal(rows().filter((row) => row.shortShape).length, 1);
  reset();
});

test('analog patches that differ only in glide time share their references', () => {
  reset();
  const notes = 'C4...E4.';
  const plain = mix('shard', notes);
  const size = calibrationProfiles.size;
  const slow = mix('shard.port80', notes);
  assert.equal(calibrationProfiles.size, size);
  // No note slides, so the glide time is not heard either.
  assert.deepEqual(slow, plain);
  const sliding = mix('shard.port80', 'C4...pE4.');
  assert.notDeepEqual(sliding, mix('shard', 'C4...pE4.'));
  assert.equal(calibrationProfiles.size, size);
  // A change of timbre is a different sound.
  mix('shard.det29', notes);
  assert.ok(calibrationProfiles.size > size);
  // Other engines read the glide time in more places.
  reset();
  mix('cello', notes);
  const bowed = calibrationProfiles.size;
  mix('cello.port80', notes);
  assert.ok(calibrationProfiles.size > bowed);
  reset();
});

test('the glide time never reaches an analog note that does not slide', () => {
  const shared = Object.entries(patches).filter(([, patch]) => patch.engine === 'va' && !patch.electric);
  assert.ok(shared.length > 20);
  for (const [id, patch] of shared) {
    for (const dur of [.15, 1]) {
      const sound = (glide) => renderNote({...patch, glide}, {pitch: 57, hz: 220, vel: .8, dur, seed: 1009}, 8000);
      const expected = sound(patch.glide);
      for (const glide of [0, .3]) assert.deepEqual(sound(glide), expected, id + ' at glide ' + glide);
    }
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createRenderer} from '../audio/mixer.mjs';
import {calibrationTrims, calibrationProfiles, measureLevels, loadLevels} from '../audio/calibration.mjs';
import {performanceFor} from '../studio/core.mjs';

const score = 'v19.Garden/d:skins/p:nylon.pick27/q:prism.cut1900/A=chords:C,F;d.c:..6.;p:C4-E4-;q:G3---';
const reset = () => {
  calibrationTrims.clear();
  calibrationProfiles.clear();
};

test('Studio caches measurements for the instrument, rate, and register without storing the score', () => {
  const mix = (text, rate) => createRenderer(performanceFor(text), {rate}).render(12001);
  const first = mix(score);
  const levels = measureLevels();
  assert.ok(!levels.includes('Garden'));
  assert.ok(!levels.includes('chords'));
  const profiles = structuredClone(calibrationProfiles);
  const trims = structuredClone(calibrationTrims);
  reset();
  loadLevels(levels);
  assert.deepEqual(calibrationProfiles, profiles);
  assert.deepEqual(calibrationTrims, trims);
  assert.deepEqual(mix(score), first);
  assert.equal(measureLevels(), levels);
  for (const [text,rate] of [
    [score.replace('pick27','pick78'), 44100],
    [score.replace('C4-E4-', 'C5-E5-'), 44100],
    [score, 16000],
  ]) {
    const actual = mix(text, rate);
    assert.ok(calibrationProfiles.size > profiles.size);
    reset();
    assert.deepEqual(mix(text, rate), actual);
    reset();
    loadLevels(levels);
  }
  const muted = score.replace('pick27','pick27.vol-7');
  assert.notDeepEqual(mix(muted),first);
  assert.equal(measureLevels(),levels,'the fader does not change the instrument');
  reset();
});

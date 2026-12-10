// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createBar, createPerformance, midiFile} from 'vapor-music/score';
import {readPerformance} from 'vapor-music/sound';

const ambience = {kind: 'brook', at: 1.5, length: 1, seed: 2, pan: .3, level: .4};
const note = {instrument: 'acoustic-strum', voice: 4, pitch: 64, velocity: 45,
  at: .03, length: .8, strumDirection: 'down', course: 5, fret: 0};
const grain = {motion: 'reverse', amount: .25, seed: 12};

test('interchange carries a written guitar stroke, live effect settings and the local environment', () => {
  const bar = createBar({qpm: 86, notes: [{...note, grain}], environment: ambience});
  const saved = readPerformance(JSON.stringify(createPerformance([bar])));
  assert.deepEqual(saved.bars[0].environment, ambience);
  assert.deepEqual(saved.bars[0].notes[0].grain, grain);
  assert.equal(saved.bars[0].notes[0].strumDirection, 'down');
  assert.deepEqual(midiFile(saved.bars), midiFile([bar]));
});

test('unsupported and invalid texture gestures are rejected on authoring and import', () => {
  const bar = createBar({notes: [note]});
  for (const event of [{...ambience, at: 4}, {...ambience, level: 2}, {...ambience, seed: -1}]) {
    assert.throws(() => createBar({notes: [note], environment: event}), /environmental sound/);
    assert.throws(() => createPerformance([{...bar, environment: event}]), /environmental sound/);
  }
  for (const gesture of [{...grain, motion: 'invalid'}, {...grain, amount: -1}, {...grain, seed: .1}]) {
    assert.throws(() => createBar({notes: [{...note, grain: gesture}]}), /granular delay/);
    assert.throws(() => createPerformance([{...bar, notes:[{...bar.notes[0], grain: gesture}]}]), /granular delay/);
  }
  assert.throws(() => createBar({edition: 15, notes:[{...note, grain}]}), /granular delay/);
});

test('new portamento curves start at the performed onset and advance in order', () => {
  const input = {...note, instrument: 'glide-synth', voice: 1, technique: 'portamento'};
  const bar = createBar({notes: [input]});
  for (const bend of [[], [[.1,50]], [[0,-100],[.5,10],[.25,0]], [[0,30],[0,0]]]) {
    assert.throws(() => createBar({notes: [{...input,bend}]}), /pitch bend/);
    assert.throws(() => readPerformance({format:'vapor-music',version:1,
      bars:[{...bar,notes:[{...bar.notes[0],bend}]}]}), /pitch bend/);
  }
  const old = createBar({edition: 15, notes: [{...note, instrument:'sine-pluck', bend:[]} ]});
  assert.ok(midiFile(readPerformance(createPerformance([old])).bars).length > 0);
});

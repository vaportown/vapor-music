// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createBar, createPerformance, createPhraseWriter, midiFile, readAddress, replay} from '../score.mjs';
import {readPerformance} from '../sound.mjs';

test('authored phrases hear their preceding notes and survive a JSON round trip', () => {
  const blank = createBar({title: 'Two interlocking plucks', notes: []});
  function bassAndHarp() {
    return createPhraseWriter({id: 'vapor/example/interlock', seed: 14,
      write({bars, previous, index, random}) {
        const lastPitch = previous.at(-1)?.notes.at(-1)?.pitch ?? 60;
        bars[0] = createBar({number: index, notes: [
          {voice: 3, instrument: 'muted-synth-bass', pitch: 48, at: 0, length: 3.75, velocity: 50},
          {voice: 4, instrument: 'celestial-harp', pitch: lastPitch + 2, at: .5 + (index % 3) / 4,
            length: .375, velocity: 45 + Math.floor(random() * 12), room: .2}
        ]});
      }});
  }
  function opening() {
    const write = bassAndHarp();
    return [...write([blank]), ...write([blank]), ...write([blank])];
  }
  const bars = opening(), original = createPerformance(bars);
  assert.deepEqual(original.bars.map(b => b.notes[1].pitch), [62, 64, 66]);
  assert.deepEqual(original.bars.map(b => b.notes[1].at), [.5, .75, 1]);
  assert.deepEqual(original.bars, opening());
  assert.deepEqual(blank.notes, []);
  bars[0].notes[0].pitch = 5;
  const imported = readPerformance(JSON.stringify(original));
  assert.equal(imported.version, 1);
  assert.equal(imported.bars[0].notes[0].pitch, 48);
  assert.deepEqual(midiFile(imported.bars), midiFile(opening()));
  assert.throws(() => readPerformance({...original, version: 2}), /version/);
  for (const palette of [[], Array(5).fill(null), [null, null, null, 52, 0]]) {
    const broken = {...original, bars: [{...original.bars[0], palette}]};
    assert.throws(() => readPerformance(broken), /instrument assignment/);
  }
  assert.throws(() => readPerformance({...original, bars: [{...original.bars[0], edition: 999}]}), /edition/);
  for (const bad of [{bend: 'slide'}, {taps: [2]}, {midiProgram: -1}]) {
    const b = structuredClone(original.bars[0]);
    Object.assign(b.notes[0], bad);
    assert.throws(() => createPerformance([b]), /invalid/);
  }
  bars[0].notes[0].length = 20;
  assert.throws(() => createPerformance(bars), /note/);
});

test('all published score editions survive the performed-format round trip', async () => {
  const fixtures = JSON.parse(await readFile(new URL('./fixtures/editions.json', import.meta.url)));
  for (const {path} of fixtures) {
    const bars = replay(await readAddress(path));
    const performed = readPerformance(JSON.stringify(createPerformance(bars)));
    assert.deepEqual(midiFile(performed.bars), midiFile(bars), path.slice(0, 12));
  }
});

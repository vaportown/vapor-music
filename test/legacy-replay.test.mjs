// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {Score, addressOf, midiFile, readAddress} from 'vapor-music/score';

const fixtures = JSON.parse(await readFile(new URL('./fixtures/editions.json', import.meta.url), 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Fixed against the edition-15 release before the standalone package existed.
// Quantize fractional beats so score comparisons tolerate sub-sample math differences.
function eventTrace(bars) {
  return bars.map(bar => [
    bar.qpm, bar.meter, bar.beats,
    bar.notes.map(note => [
      note.voice, note.tone, note.pitch, note.velocity,
      Math.round(note.at * 1e7), Math.round(note.length * 1e7),
      note.arpHand ?? null, note.droneRole ?? null, note.bassTie ?? null
    ])
  ]);
}

for (const fixture of fixtures) {
  test(fixture.label + ' reproduces the original signed score, events and MIDI', async () => {
    const take = await readAddress(fixture.path);
    assert.equal(await addressOf(take), fixture.path);
    const score = Score.fromAddress(take);
    const bars = take.entries.flatMap(entry => score.playEntry(entry));
    assert.equal(bars.length, fixture.bars);
    assert.equal(bars.reduce((count, bar) => count + bar.notes.length, 0), fixture.events);
    assert.equal(sha256(JSON.stringify(eventTrace(bars))), fixture.eventDigest);
    assert.equal(sha256(midiFile(bars)), fixture.midiDigest);
  });
}

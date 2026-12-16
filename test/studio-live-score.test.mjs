// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {demos} from '../studio/demos.mjs';
import {editorPerformance} from '../studio/roll.mjs';
import {timeline} from '../studio/transport.mjs';
import {scoreBar, writtenPhase} from '../studio/live-score.mjs';

test('Blue Atlas follows the playhead into Pre while the edited Verse stays selected', () => {
  const p = editorPerformance(demos[0].a);
  const grid = timeline(p);
  const {scene, lines} = scoreBar(p, grid, 12, 'drums', 'h');
  assert.equal(scene.name, 'Pre');
  assert.equal(scene.into, 'fill');
  assert.equal(scene.chords[0].name, 'Dm7');
  assert.deepEqual(
    lines.map((line) => line.part.id),
    ['drums', 'bass', 'reply', 'pad', 'arp'],
  );
  assert.equal(lines[0].clip, '8-7-8-8-8-7-8-8-');
  assert.equal(lines[0].steps[8].at, 0.5);
  assert.equal(lines[1].clip, '1.u1.1.u1.1.u1.1.u1.');
  assert.equal(lines[1].steps[2].word, 'u1');
  assert.equal(scoreBar(p, grid, 13).lines[1].clip, lines[1].clip);
  assert.equal(scoreBar(p, grid, 0).scene.name, 'Intro');
  assert.equal(scoreBar(p, grid, grid.bars - 1).scene.name, 'Outro');
});

test('the cursor tracks written steps through swing, shuffle, and a tempo change', () => {
  for (const setting of ['swing=65', 'shuffle=63', 'meter=6.8/swing=60']) {
    const p = editorPerformance(
      'v19/human=0/' + setting + '/p:piano/A=chords:C;p:C4D4E4F4G4A4B4C5/B=A;tempo:80',
    );
    const grid = timeline(p);
    for (const scene of p.sections) {
      const {lines} = scoreBar(p, grid, scene.startBar);
      for (const e of p.events.filter((note) => note.section === scene.index)) {
        const phase = writtenPhase(p.track, scene, grid.barAt(e.t) % 1);
        const expected = (e.beat - scene.startBeat) / scene.beatsPerBar;
        assert.ok(Math.abs(phase - expected) < 1e-6, setting);
        assert.equal(lines[0].steps.findLast((step) => step.at <= phase + 1e-8).at, expected);
      }
    }
  }
});

test('a seek includes a tie from the previous bar and picks up a changed take at the same bar', () => {
  const song = editorPerformance('v19/human=0/p:piano/A=chords:C,-;p:C4+E4---,--G4.');
  const grid = timeline(song);
  const {lines} = scoreBar(song, grid, 1);
  assert.equal(lines[0].clip, '--G4.');
  assert.deepEqual(
    lines[0].events.filter((e) => e.t < grid.starts[1]).map((e) => e.pitch),
    [60, 64],
  );
  const line = (score) => {
    const p = editorPerformance(score);
    return scoreBar(p, timeline(p), 5).lines.find((row) => row.part.id === 'lead');
  };
  assert.notEqual(line(demos[0].a).clip, line(demos[0].b).clip);
});

test('separate drum kits follow their own lanes and respect an explicit lane choice', () => {
  const p = editorPerformance('v19/kick:k80s/hat:k80s/A=kick.k:x...;hat.h:x.x.');
  const grid = timeline(p);
  const patterns = (part, lane) => scoreBar(p, grid, 0, part, lane).lines.map((row) => [row.lane, row.clip]);
  assert.deepEqual(patterns(), [
    ['k', 'x...'],
    ['h', 'x.x.'],
  ]);
  assert.deepEqual(patterns('kick', 's'), [
    ['s', '.'],
    ['h', 'x.x.'],
  ]);
});

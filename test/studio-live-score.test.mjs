// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {demos} from '../studio/demos.mjs';
import {editorPerformance, pitchName} from '../studio/roll.mjs';
import {timeline} from '../studio/transport.mjs';
import {scoreBar, writtenPosition} from '../studio/live-score.mjs';

test('Blue Atlas follows the playhead into Pre while the edited Verse stays selected', () => {
  const p = editorPerformance(demos[0].a);
  const grid = timeline(p);
  const {scene, lines} = scoreBar(p, 12, 'drums', 'h');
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
  assert.equal(scoreBar(p, 13).lines[1].clip, lines[1].clip);
  assert.equal(scoreBar(p, 0).scene.name, 'Intro');
  assert.equal(scoreBar(p, grid.bars - 1).scene.name, 'Outro');
});

test('the cursor tracks written steps through swing, shuffle, and a tempo change', () => {
  for (const setting of ['swing=65', 'shuffle=63', 'meter=6.8/swing=60']) {
    const p = editorPerformance(
      'v19/human=0/' + setting + '/p:piano/A=chords:C;p:C4D4E4F4G4A4B4C5/B=A;tempo:80',
    );
    for (const scene of p.sections) {
      const {lines} = scoreBar(p, scene.startBar);
      for (const e of p.events.filter((note) => note.section === scene.index)) {
        const {phase} = writtenPosition(p, e.t);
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
  const {lines} = scoreBar(song, 1);
  assert.equal(lines[0].clip, '--G4.');
  assert.deepEqual(
    lines[0].events.filter((e) => e.t < grid.starts[1]).map((e) => e.pitch),
    [60, 64],
  );
  const line = (score) => {
    const p = editorPerformance(score);
    return scoreBar(p, 5).lines.find((row) => row.part.id === 'lead');
  };
  assert.notEqual(line(demos[0].a).clip, line(demos[0].b).clip);
});

test('separate drum kits follow their own lanes and respect an explicit lane choice', () => {
  const p = editorPerformance('v19/kick:k80s/hat:k80s/A=kick.k:x...;hat.h:x.x.');
  const patterns = (part, lane) => scoreBar(p, 0, part, lane).lines.map((row) => [row.lane, row.clip]);
  assert.deepEqual(patterns(), [
    ['k', 'x...'],
    ['h', 'x.x.'],
  ]);
  assert.deepEqual(patterns('kick', 's'), [
    ['s', '.'],
    ['h', 'x.x.'],
  ]);
});

test('swing keeps going through sixteenth-note bar lines until the scene changes', () => {
  for (const meter of [3, 5, 6, 7]) {
    for (const grid of ['swing=65', 'shuffle=70']) {
      const score =
        'v19/human=0/meter=' +
        meter +
        '.16/' +
        grid +
        '/p:piano/A=chords:C,D,E,F;p:C4D4E4F4G4A4,C5D5E5F5G5A5/B=A;tempo:80';
      const p = editorPerformance(score);
      for (const e of p.events) {
        const scene = p.sections[e.section];
        const pos = writtenPosition(p, e.t);
        const written = (e.beat - scene.startBeat) / scene.beatsPerBar;
        const index = Math.floor(written + 1e-9);
        assert.equal(pos.bar, scene.startBar + index);
        assert.equal(pos.beat, 1 + Math.floor((written - index) * meter + 1e-8));
        assert.equal(pos.chord.name, ['C', 'D', 'E', 'F'][index]);
        const [line] = scoreBar(p, pos.bar).lines;
        assert.ok(line.events.includes(e));
        assert.equal(line.steps.findLast((step) => step.at <= pos.phase + 1e-8).word, pitchName(e.pitch));
      }
    }
  }
});

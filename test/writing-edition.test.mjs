// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {addressOf, createScore as compose, inspectCounterpoint, midiFile, readAddress, replay} from 'vapor-music/score';

const createScore = options => compose({...options,edition:16});
const bars = (score, n) => Array.from({length: n / 2}, () => score.nextPair()).flat();
const families = {counterpoint: 1, dialogue: 2, nocturne: 4, breakbeat: 6, phase: 8, chorale: 25};

test('six genuine ensembles appear under identical default guides and remain replayable as written', async () => {
  const examples = {};
  for (const [family, seed] of Object.entries(families)) {
    const score = createScore({seed}),
      opening = bars(score, 8);
    assert.equal(opening[0].edition, 16);
    assert.ok(opening.every((b) => b.writing === family));
    const restored = replay(await readAddress(await addressOf(score.take())));
    assert.deepEqual(restored, opening);
    assert.deepEqual(midiFile(restored), midiFile(opening));
    examples[family] = opening;
  }
  const notes = (f) => examples[f].flatMap((b) => b.notes);
  assert.ok(notes('phase').some((n) => n.arpHand === 'ground'));
  assert.ok(notes('nocturne').some((n) => n.arpHand === 'answer' && n.tone === 51));
  assert.ok(notes('breakbeat').filter((n) => n.writingRole === 'broken beat').length > 20);
  assert.ok(
    notes('dialogue').some((n) => n.writingRole === 'question') &&
      notes('dialogue').some((n) => n.writingRole === 'reply')
  );
  assert.ok(notes('chorale').filter((n) => n.writingRole === 'chorale').length >= 12);
  assert.ok(notes('counterpoint').some((n) => n.counterpointGesture === 'fifth-answer'));
  assert.equal(examples.counterpoint[6].counterpoint.suspensions, 1);
  const rest = notes('dialogue').filter(
    (n) => n.writingRole === 'question' || n.writingRole === 'reply'
  ).length;
  assert.ok(
    rest > 4 &&
      examples.dialogue[7].notes.every((n) => n.writingRole !== 'question' && n.writingRole !== 'reply')
  );
});

test('guide weighting moves rhythmic families toward Club while leaving a minority of inventions and breathing space', () => {
  function census(blend, density) {
    const counts = new Map();
    for (let seed = 1; seed <= 36; seed++) {
      const b = createScore({seed, blend, density, atmosphere: 0}).nextPair()[0];
      counts.set(b.writing, (counts.get(b.writing) ?? 0) + 1);
    }
    return counts;
  }
  const chamber = census(0, 1),
    club = census(4, 4);
  const rhythmic = (c) => (c.get('phase') ?? 0) + (c.get('breakbeat') ?? 0);
  assert.ok(rhythmic(club) >= rhythmic(chamber) + 6);
  assert.ok(chamber.size >= 5 && club.size >= 5);
  assert.ok(club.get('counterpoint') < 9 && chamber.get('counterpoint') < 13);
  for (let seed = 1; seed <= 8; seed++) {
    const drone = bars(createScore({seed, density: 4, atmosphere: 4}), 4);
    assert.ok(
      drone.every((b) => b.writing === 'drone' && b.notes.length && b.notes.every((n) => n.voice === 14))
    );
    const air = bars(createScore({seed, atmosphere: 3}), 4);
    assert.ok(air.every((b) => !b.notes.some((n) => n.voice === 6)));
  }
});

test('written guide changes and developmental decisions survive a movement-origin bookmark', async () => {
  const score = createScore({seed: 2, rule: () => ({writing: 'counterpoint', development: 'mirror'})});
  const first = bars(score, 8);
  assert.ok(first.every((b) => b.writing === 'counterpoint' && b.development === 'mirror'));
  assert.ok(first[0].notes.filter((n) => n.counterpointRole).every((n) => n.voice === 0));
  assert.equal(first[1].harmony.function, 'Dominant answer');
  const timeline = [];
  let at = 0;
  for (const bar of first) {
    timeline.push(...bar.notes.filter((n) => n.counterpointRole).map((n) => ({...n, at: at + n.at})));
    at += bar.beats;
  }
  const quality = inspectCounterpoint(timeline);
  assert.ok(quality.oblique > 2 && quality.independentAttacks > 3);
  assert.equal(
    quality.parallelPerfects +
      quality.directPerfects +
      quality.crossed +
      quality.outOfRange +
      quality.overlapping,
    0
  );
  score.nextPair({skip: true, atmosphere: 1});
  const played = score.nextPair({blend: 0, harmony: 2, density: 2});
  const loaded = await readAddress(await addressOf(score.take()));
  assert.ok(loaded.origin);
  assert.equal(loaded.entries[0].plan.development, 'mirror');
  assert.equal(loaded.entries[0].plan.writing, 'counterpoint');
  assert.deepEqual(replay(loaded), played);
});

test('Ambient harp repeats across three measures with space, alongside actual guitar strokes', () => {
  const air = bars(createScore({seed: 3, blend: 3, harmony: 3, density: 3, atmosphere: 3}), 28);
  const figure = (bar) => bar.notes.filter((n) => n.writingRole === 'ambient arpeggio');
  const melody = (bar) => figure(bar).map((n) => [n.at, n.pitch]);
  assert.equal(figure(air[22]).length, 0);
  assert.equal(figure(air[26]).length, 0);
  assert.deepEqual(melody(air[23]), melody(air[24]));
  assert.deepEqual(melody(air[25]), melody(air[24]));
  assert.deepEqual(
    figure(air[24]).map((n) => n.pitch),
    [58, 65, 61]
  );
  assert.ok(
    figure(air[24]).every(
      (n) =>
        n.arpHand === 'answer' &&
        n.voice === 4 &&
        n.tone === 51 &&
        n.velocity < 51 &&
        n.length < air[24].beats * 0.15
    )
  );
  const notes = air[24].notes;
  assert.ok(notes.some((n) => n.voice === 2 && n.tone === 53 && n.technique === 'strum'));
  assert.ok(notes.some((n) => n.voice === 1 && n.tone === 55));
  assert.ok(notes.some((n) => n.voice === 14 && n.droneRole === 'pedal'));
  const electric = bars(createScore({seed: 5, blend: 3, harmony: 3, density: 3, atmosphere: 3}), 24).at(-1);
  assert.ok(figure(electric).length && electric.notes.some((n) => n.tone === 54 && n.technique === 'strum'));
  const spare = bars(createScore({seed: 3, density: 0, atmosphere: 3}), 28);
  assert.ok(spare.every((b) => !figure(b).length));
});

test('a returning section remembers its ensemble after contrasting intervening phrases', () => {
  const take = bars(createScore({seed: 8}), 34);
  assert.deepEqual(
    [0, 16, 32].map((i) => [take[i].section, take[i].writing]),
    [
      ['A', 'phase'],
      ['B', 'breakbeat'],
      ['A', 'phase']
    ]
  );
  assert.ok(take[0].notes.some((n) => n.arpHand) && take[32].notes.some((n) => n.arpHand));
  assert.ok(take[16].notes.some((n) => n.writingRole === 'broken beat'));
  const invention = bars(createScore({seed: 1}), 62);
  assert.equal(invention[60].harmony.function, 'Subject on tonic');
  assert.ok(invention[60].notes.some(n => n.counterpointGesture === 'statement'));
  assert.equal(invention[61].harmony.function, 'Dominant answer');
  assert.ok(invention[61].notes.some(n => n.counterpointGesture === 'fifth-answer'));
});

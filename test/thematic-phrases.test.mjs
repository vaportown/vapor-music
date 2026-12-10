// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {addressOf, createPerformance, createScore, midiFile, readAddress, replay} from 'vapor-music/score';

const score = (seed, options = {}) => createScore({seed, edition: 17, ...options});
const bars = (s, n) => Array.from({length: n / 2}, () => s.nextPair()).flat();
const head = (b) => b.notes.filter((n) => n.motifRole === 'subject' || n.motifRole === 'answer');
const pitches = (ns) => ns.map((n) => n.pitch);
const themeVariant = (technique, cadential = 'resolve') =>
  bars(
    score(8, {
      rule: () => ({writing: 'phase', technique, cadential})
    }),
    8
  );

test('five developmental decisions change the actual onset, extent or tonal location of the same four pitches', () => {
  const recall = themeVariant('recall'),
    shift = themeVariant('displace'),
    fragment = themeVariant('fragment');
  const sequence = themeVariant('sequence'),
    stretch = themeVariant('stretch');
  for (const candidate of [shift, fragment, sequence, stretch])
    assert.deepEqual(pitches(head(candidate[0])), pitches(head(recall[0])));
  const base = head(recall[2]);
  assert.deepEqual(pitches(base), [74, 72, 75, 79]);
  assert.deepEqual(pitches(head(shift[2])), pitches(base));
  assert.ok(head(shift[2]).every((n, i) => n.at - base[i].at > 0.45));
  assert.deepEqual(pitches(head(fragment[2])), pitches(base.slice(0, 2)));
  assert.ok(head(sequence[2]).every((n, i) => n.pitch > base[i].pitch));
  const longer = [...head(stretch[2]), ...head(stretch[3]).map((n) => ({...n, at: n.at + stretch[2].beats}))];
  assert.deepEqual(pitches(longer), pitches(base));
  assert.ok(longer.every((n, i) => Math.abs(n.at - base[i].at * 2) < 0.09));
  assert.ok(head(fragment[3]).length === 0 && fragment[3].notes.some((n) => n.arpHand === 'ground'));
});

test('separately voiced echo answers the head actually performed, and the odd clock advances through its rests', () => {
  const written = bars(score(12), 32),
    original = head(written[0]),
    copy = head(written[1]);
  assert.equal(written[0].writing, 'nocturne');
  assert.deepEqual(pitches(original), [67, 71, 72, 67]);
  assert.deepEqual(
    copy.map((n) => n.motifSourcePitch),
    pitches(original)
  );
  assert.ok(
    copy.every((n, i) => n.voice !== original[i].voice && [3, 4].includes(original[i].pitch - n.pitch))
  );
  const shift = copy[0].at - original[0].at;
  assert.ok(shift > 0.2 && shift < 1);
  assert.ok(copy.every((n, i) => Math.abs(n.at - original[i].at - shift) < 0.003));
  const relay = written.flatMap((b) => b.notes.filter((n) => n.relayOrdinal !== undefined));
  assert.ok(relay.length >= 6);
  assert.deepEqual(
    relay.map((n) => n.relayOrdinal),
    relay.map((_, i) => i)
  );
  assert.ok(
    written.some(
      (b) => b.notes.some((n) => n.arpHand === 'ground') && !b.notes.some((n) => n.relayOrdinal !== undefined)
    )
  );
});

test('preparation, borrowed colour and a stepwise arrival remain audible on the same inner chair', () => {
  for (const [choice, names, steps] of [
    ['resolve', ['Preparing the subdominant', 'Borrowed subdominant', 'Plagal arrival'], [-1, -1]],
    ['linger', ['Preparing the dominant', 'Applied dominant of V', 'Half cadence'], [1, 1]],
    ['interrupt', ['Predominant', 'Dominant approach', 'Deceptive arrival'], [3, 1]]
  ]) {
    const last = themeVariant('recall', choice).slice(5),
      inner = last.map((b) => b.notes.find((n) => n.motifRole === 'cadence'));
    assert.deepEqual(
      last.map((b) => b.harmony.function),
      names
    );
    assert.deepEqual([inner[1].pitch - inner[0].pitch, inner[2].pitch - inner[1].pitch], steps);
    assert.ok(inner.every((n) => n.voice === inner[0].voice && n.tone === inner[0].tone));
    assert.ok(inner[2].length < 0.75 * last[2].beats);
    assert.ok(
      last[2].notes
        .filter((n) => n.arpHand || [0, 1, 5, 12].includes(n.voice))
        .every((n) => n.at + n.length <= inner[2].length + 0.002)
    );
    assert.ok(last.every((b) => b.notes.some((n) => n.motifRole === 'bass')));
  }
  const plain = bars(score(8, {harmony: 0, rule: () => ({writing: 'phase', cadential: 'resolve'})}), 8);
  assert.ok(plain.every((b) => !b.notes.some((n) => n.motifRole === 'cadence')));
});

test('performed feedback, pure Drone and new movement bookmarks replay from written history', async () => {
  const s = score(12);
  assert.equal(s.cue().motif, undefined);
  s.nextPair();
  assert.equal(s.cue().motif.relation, 'first');
  const drone = s.nextPair({atmosphere: 4, density: 4});
  assert.ok(drone.every((b) => b.notes.length && b.notes.every((n) => n.voice === 14 && !n.motifRole)));
  assert.deepEqual(s.cue().motif, {stage: 'space', relation: 'silent', closure: 'open', occupancy: 'sparse'});
  s.nextPair({skip: true, atmosphere: 1});
  assert.equal(s.cue().motif, undefined);
  const music = s.nextPair();
  const take = await readAddress(await addressOf(s.take()));
  assert.ok(take.origin);
  assert.deepEqual(replay(take), music);
  assert.deepEqual(midiFile(createPerformance(music).bars), midiFile(replay(take)));
});

test('the original subject returns across real sections, with a distinct earlier harmonic cadence', () => {
  const writing = bars(score(12), 50);
  assert.equal(writing[48].section, 'A');
  assert.equal(writing[48].motif.stage, 'return');
  assert.deepEqual(pitches(head(writing[48])), pitches(head(writing[0])));
  assert.ok(
    writing.slice(6, 48).some((b) => b.section === 'B' && b.notes.some((n) => n.motifRole === 'subject'))
  );
  assert.ok(
    writing
      .slice(7, 48)
      .some(
        (b) =>
          b.harmony.function === 'Plagal arrival' ||
          b.harmony.function === 'Deceptive arrival' ||
          b.harmony.function === 'Half cadence'
      )
  );
});

test('phase and nocturne have the majority of default bars while the two poles keep different ensembles', () => {
  const counts = (options) => {
    const families = new Map();
    for (let seed = 1; seed <= 28; seed++) {
      const s = score(seed, options);
      for (const b of bars(s, 2)) families.set(b.writing, (families.get(b.writing) ?? 0) + 1);
    }
    return families;
  };
  const home = counts({}),
    chamber = counts({blend: 0, density: 1}),
    club = counts({blend: 4, density: 4});
  const anchor = home.get('phase') + home.get('nocturne');
  assert.ok(anchor > 28 && anchor < 51);
  assert.equal(home.size, 6);
  assert.ok(chamber.get('nocturne') > 2 * chamber.get('phase'));
  assert.ok(club.get('phase') > 2 * club.get('nocturne'));
});

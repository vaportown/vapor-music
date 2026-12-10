// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {addressOf, createBar, createPerformance, createScore, fallbackPlan, inspectPhrase, midiFile,
  readAddress, readPerformance, replay, Score} from '../score.mjs';
import {motifTechniques, cadenceDirections} from '../runtime/musicbox/writing-words.mjs';
import {rehearsalContext, rehearsePhrase} from '../runtime/musicbox/phrase-dialogue.mjs';
import {producePhrase} from '../runtime/musicbox/phrase-production.mjs';

test('the signed motif grammar retains every choice, defaults and a reopened movement origin', async () => {
  const composer = createScore({seed: 12, edition: 17});
  for (const technique of motifTechniques) for (const cadential of cadenceDirections)
    composer.nextPair({plan: {...fallbackPlan(39, 17), technique, cadential}});
  const take = composer.take(), path = await addressOf(take);
  const restored = await readAddress(path);
  assert.deepEqual(restored.entries.map(e => [e.plan.technique, e.plan.cadential]),
    take.entries.map(e => [e.plan.technique, e.plan.cadential]));
  assert.deepEqual(midiFile(replay(restored)), midiFile(replay(take)));
  const bad = structuredClone(take);
  bad.entries[0].plan.cadential = 'unknown';
  await assert.rejects(addressOf(bad));
  const oldPlan = fallbackPlan(7, 16);
  composer.nextPair({skip: true, plan: oldPlan});
  const bars = composer.nextPair({plan: oldPlan});
  const start = await readAddress(await addressOf(composer.take()));
  assert.equal(start.birthPlan.cadential, 'linger');
  assert.equal(start.birthPlan.technique, 'recall');
  assert.deepEqual(midiFile(replay(start)), midiFile(bars));
});

test('the public inspector measures actual foreground events and respects octave or time separation', () => {
  const subject = {voice: 2, motifIndex: 0, motifRole: 'subject', at: 0, length: .4, pitch: 60, velocity: 62};
  const bar = {beats: 4, qpm: 100, notes: [subject, {...subject, motifIndex: 1, at: .65, pitch: 75},
    {...subject, voice: 4, motifRole: 'answer', at: 2, pitch: 80},
    {voice: 0, at: .01, pitch: 62, length: .4, velocity: 90},
    {voice: 1, at: 2, pitch: 68, length: .7, velocity: 90}]};
  assert.deepEqual(inspectPhrase([bar]), {subjects: 2, answers: 1, masked: 1, leaps: 1});
  bar.notes[3].at = .2;
  assert.equal(inspectPhrase([bar]).masked, 0);
});

test('rehearsal compares fresh performances without changing the original movement, and obeys a missed deadline', () => {
  const score = Score.fromAddress({seed: 8, edition: 17});
  score.pair(); score.pair();
  const cue = score.cue(), context = rehearsalContext(score), before = structuredClone(score.current);
  const primary = fallbackPlan(cue.seed, 17), alternative = fallbackPlan(cue.seed ^ 991, 17);
  assert.ok(context.motif);
  assert.deepEqual(rehearsePhrase(context, cue, primary, alternative, () => false), {plan: primary});
  assert.ok(rehearsePhrase(context, cue, primary, alternative).plan);
  assert.deepEqual(score.current, before);
});

test('a foreground note writes a local gain ride on a nearby held player and leaves a distant player alone', () => {
  const subject = {voice: 2, instrument: 'celestial-harp', pitch: 67, velocity: 63, at: 1, length: .5,
    motifRole: 'subject', motifIndex: 0};
  const held = {voice: 7, instrument: 'felt-piano', pitch: 64, velocity: 70, at: 0, length: 3};
  const bar = createBar({edition: 17, notes:[subject, held, {...held, pitch: 48}], qpm: 80});
  producePhrase(bar, {design: {total:64, rotation:1}});
  const close = bar.notes.find(n => n.pitch === 64), far = bar.notes.find(n => n.pitch === 48);
  assert.ok(close.bedEnvelope.some(([t,gain]) => t >= .95 && t < 1.3 && gain < .8));
  assert.deepEqual(close.bedEnvelope.at(-1)[1], 1);
  assert.ok(close.bedEnvelope.at(-1)[0] < 2);
  assert.equal(far.bedEnvelope, undefined);
  const copy = readPerformance(createPerformance([bar]));
  assert.deepEqual(copy.bars[0].notes.find(n => n.pitch === 64).bedEnvelope, close.bedEnvelope);
  assert.throws(() => createBar({edition: 17, notes: [{...held, bedEnvelope: [[1,.9], [.5,.7]]}]}));
});

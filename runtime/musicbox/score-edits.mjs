// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {Score, fallbackPlan} from './score.mjs';

const comparisons = new WeakMap();
const tick = (beats) => Math.round(beats * 960);
export const pitchName = (p) =>
  ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][p % 12] + (Math.floor(p / 12) - 1);
const gesture = (n) =>
  JSON.stringify([
    n.tone,
    n.technique ?? '',
    n.bend ?? [],
    n.pedalDepth ?? n.pedal ?? 0,
    n.vowels ?? [],
    n.hammer,
    n.strike,
    n.course,
    n.fret,
    n.kitShell,
    n.ringBeats,
    n.syllable,
    n.chop,
    n.guitarMode,
    n.strumDirection
  ]);
const routing = [
  ['pickup', 'pickup'],
  ['room', 'room'],
  ['drive', 'drive'],
  ['taps', 'tape echo'],
  ['filterHz', 'filter'],
  ['baffleHz', 'baffle'],
  ['ringRatio', 'ring mod'],
  ['tremolo', 'tremolo'],
  ['mix', 'level'],
  ['pocket', 'tone EQ'],
  ['grain', 'granular delay']
];
const processing = (n) => JSON.stringify(routing.map(([key]) => n[key]));
const effectChanges = (a, b) =>
  routing
    .filter(([key]) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
    .map(([key, label]) => (key === 'pickup' ? (b.pickup ?? 'body') + ' pickup' : label));
const fingerprint = (n) =>
  JSON.stringify([n.voice, n.pitch, tick(n.at), tick(n.length), n.velocity, gesture(n), processing(n)]);
const beatOffset = (beats) => Number(Math.abs(beats).toFixed(3)) + ' beats';

function changes(a, b) {
  const labels = [];
  if (a.pitch !== b.pitch) labels.push(pitchName(a.pitch) + ' to ' + pitchName(b.pitch));
  if (tick(a.at) !== tick(b.at)) labels.push(beatOffset(b.at - a.at) + (b.at > a.at ? ' later' : ' earlier'));
  if (tick(a.length) !== tick(b.length)) labels.push(b.length > a.length ? 'longer' : 'shorter');
  if (a.velocity !== b.velocity) labels.push(b.velocity > a.velocity ? 'louder' : 'softer');
  if (gesture(a) !== gesture(b)) {
    if (a.technique !== b.technique) labels.push(b.technique ?? 'ordinary attack');
    else if (a.strumDirection !== b.strumDirection) labels.push(b.strumDirection ? b.strumDirection + 'stroke' : 'single pluck');
    else if (a.pedalDepth !== b.pedalDepth || a.pedal !== b.pedal) labels.push('pedal changed');
    else if (a.tone !== b.tone) labels.push('instrument changed');
    else if (a.syllable !== b.syllable) labels.push('syllable ' + b.syllable);
    else if (a.chop !== b.chop) labels.push((b.chop ?? 'single') + ' slice');
    else if (JSON.stringify(a.vowels) !== JSON.stringify(b.vowels)) labels.push('vowel changed');
    else if (a.guitarMode !== b.guitarMode) labels.push(b.guitarMode === 'swell' ? 'volume swell' : 'fuzz changed');
    else if (JSON.stringify(a.bend) !== JSON.stringify(b.bend)) labels.push('bend changed');
    else labels.push('touch changed');
  }
  return labels.join(' · ');
}

// Match exact unisons first, then pair the closest plausible edit within a voice.
// A struck drum changing instruments is a removal and addition on different lanes.
export function compareNotes(before, after) {
  const same = new Map(),
    old = new Set(before),
    unmatched = [];
  for (const n of before) {
    const key = fingerprint(n);
    if (!same.has(key)) same.set(key, []);
    same.get(key).push(n);
  }
  for (const n of after) {
    const original = same.get(fingerprint(n))?.pop();
    if (original) old.delete(original);
    else unmatched.push(n);
  }
  const options = [];
  for (const n of unmatched)
    for (const a of old) {
      if (a.voice !== n.voice || (n.voice === 6 && a.pitch !== n.pitch)) continue;
      const dt = Math.abs(tick(a.at) - tick(n.at)),
        dp = Math.abs(a.pitch - n.pitch);
      if (dt > 240 || (dp && dt > 45)) continue;
      // Prefer the same key near the same attack, then the nearest retuned chord finger.
      options.push({a, n, cost: dt + dp * 9 + (dp ? 80 : 0)});
    }
  options.sort((a, b) => a.cost - b.cost);
  const marks = new Map();
  for (const {a, n} of options) {
    if (!old.has(a) || marks.has(n)) continue;
    old.delete(a);
    const notes = changes(a, n),
      fx = effectChanges(a, n);
    const moved = a.pitch !== n.pitch || tick(a.at) !== tick(n.at) || tick(a.length) !== tick(n.length);
    marks.set(n, {
      kind: moved ? 'changed' : notes ? 'performance' : 'effect',
      detail: [notes, fx.join(', ')].filter(Boolean).join(' · ')
    });
  }
  for (const n of unmatched)
    if (!marks.has(n)) marks.set(n, {kind: 'added', detail: 'Added to the seeded phrase'});
  return {marks, removed: [...old]};
}
export const editsFor = (bar) => comparisons.get(bar);

// Use exactly the same incoming composer state for the seeded draft and the
// chosen plan. Never insert display metadata into the sound, MIDI or signed take.
export function performEntry(score, entry) {
  if (!entry?.plan) return entry ? score.playEntry(entry) : score.pair();
  const draft = Object.assign(Object.create(Score.prototype), structuredClone(score));
  const rule = score.variation
    ? fallbackPlan((draft.cue().seed ^ score.variation) >>> 0, draft.edition)
    : null;
  const before = draft.playEntry({...entry, plan: rule});
  const pair = score.playEntry(entry);
  pair.forEach((bar, i) => {
    const changes = compareNotes(before[i].notes, bar.notes);
    if (bar.edition >= 16 && JSON.stringify(bar.environment) !== JSON.stringify(before[i].environment))
      changes.environment = {before: before[i].environment?.kind, after: bar.environment?.kind};
    comparisons.set(bar, changes);
  });
  return pair;
}

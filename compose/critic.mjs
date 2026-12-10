// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Listening for mistakes. The critic reads a performance (the notes as they
// will sound) and measures what a careful arranger would check by ear:
//   clash      two parts grinding a semitone (or a minor ninth) apart on a strong beat
//   offchord   tune notes held on strong beats that are not in the chord
//   mud        too many notes crowded below the bass clef's middle
//   leaps      a tune that jumps more than it sings
//   identity   whether the tune comes back to its ideas (too little is aimless, too much is a loop)
//   contrast   whether sections differ in how full they are, so the piece has an arc
//   lock       whether the bass lands with the kick
// Each is 0 (fine) to 1 (bad). `score` folds them into one number to rank candidates by.

import {parseChord} from '../track/theory.mjs';

const mod = (n, m) => ((n % m) + m) % m;

export function critique(performance, {melodies = null} = {}) {
  const {events, parts, sections} = performance;
  // The composer can say which parts carry tunes; otherwise the catalog role decides.
  const tune = melodies ? new Set(melodies) : null;
  const pitched = events.filter(e => e.lane === undefined && parts[e.part] && !parts[e.part].hidden && parts[e.part].kind !== 'field');
  const role = e => tune ? (tune.has(parts[e.part].id) ? 'melody' : parts[e.part].role === 'melody' ? 'line' : parts[e.part].role) : parts[e.part].role;
  const parsed = new Map();
  const chordOf = (c, key) => { if (!parsed.has(c)) { try { parsed.set(c, parseChord(c.symbol, key)); } catch { parsed.set(c, null); } } return parsed.get(c); };
  const beatOf = e => e.beat ?? 0;
  // Strong beats by the meter: one and three in four, the downbeat in three and two, each dotted quarter in compound time.
  const [beats, unit] = performance.track?.meter ?? [4, 4];
  const compound = unit === 8 && beats % 3 === 0, bar = beats * 4 / unit;
  const strongEvery = compound ? 1.5 : bar === 4 ? 2 : bar;
  const strongAt = (beat, sec) => { const x = (beat - (sec?.startBeat ?? 0)) / strongEvery; return Math.abs(x - Math.round(x)) < 1e-3; };
  const strong = e => strongAt(beatOf(e), sections[e.section]);

  // Clashes: on each strong beat, sustained notes from different parts a semitone apart (mod octave), excluding colour tones of the chord.
  let clashes = 0, checks = 0;
  const byBeat = new Map();
  for (const e of pitched) {
    const sec = sections[e.section], origin = sec?.startBeat ?? 0;
    const start = beatOf(e), held = e.d * (sec?.tempo ?? 120) / 60;
    for (let b = origin + Math.ceil((start - origin) / strongEvery - 1e-6) * strongEvery; b < start + held - .25; b += strongEvery) {
      const at = Math.round(b * 1000) / 1000;
      if (!byBeat.has(at)) byBeat.set(at, []);
      byBeat.get(at).push(e);
    }
  }
  for (const [, list] of byBeat) {
    if (list.length < 2) continue;
    checks++;
    let bad = false;
    for (let i = 0; i < list.length && !bad; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.part === b.part) continue;
      const gap = Math.abs(a.pitch - b.pitch);
      if (gap % 12 === 1) { bad = true; break; }
    }
    if (bad) clashes++;
  }
  const clash = checks ? Math.min(1, clashes / checks * 4) : 0;

  // Off-chord tune notes on strong beats.
  let off = 0, tuneStrong = 0;
  for (const e of pitched) {
    if (role(e) !== 'melody' || !strong(e) || e.d < .2) continue;
    const sec = sections[e.section];
    const span = sec?.chords?.find(c => e.t >= c.start - .03 && e.t < c.end - .03) ?? sec?.chords?.[0];
    const chord = span && chordOf(span, sec.key);
    if (!chord) continue;
    tuneStrong++;
    const rel = mod(e.pitch - chord.root, 12);
    if (!Object.values(chord.tones).some(s => mod(s, 12) === rel)) off++;
  }
  const offchord = tuneStrong ? Math.min(1, off / tuneStrong * 2.5) : 0;

  // Mud: non-bass notes below MIDI 48 sounding together.
  let low = 0, lowChecks = 0;
  for (const [, list] of byBeat) {
    lowChecks++;
    const under = list.filter(e => e.pitch < 48 && role(e) !== 'bass').length;
    if (under >= 3) low++;
  }
  const mud = lowChecks ? Math.min(1, low / lowChecks * 3) : 0;

  // Leaps and identity of each melody part.
  let leapy = 0, leapParts = 0, identityScore = 0, identityParts = 0;
  const melodyParts = new Set(pitched.filter(e => role(e) === 'melody').map(e => e.part));
  for (const index of melodyParts) {
    const notes = pitched.filter(e => e.part === index).sort((a, b) => a.t - b.t);
    if (notes.length < 8) continue;
    let big = 0;
    for (let i = 1; i < notes.length; i++) if (Math.abs(notes[i].pitch - notes[i - 1].pitch) > 7) big++;
    leapy += Math.min(1, Math.max(0, big / notes.length - .08) * 5); leapParts++;
    // Interval-rhythm 4-grams: how many recur.
    const grams = new Map();
    for (let i = 3; i < notes.length; i++) {
      const key = [i - 2, i - 1, i].map(k => (notes[k].pitch - notes[k - 1].pitch) + ':' + Math.round((notes[k].beat - notes[k - 1].beat) * 4)).join('|');
      grams.set(key, (grams.get(key) ?? 0) + 1);
    }
    const repeated = [...grams.values()].filter(n => n > 1).reduce((a, n) => a + n, 0) / Math.max(1, notes.length - 3);
    identityScore += repeated < .25 ? (.25 - repeated) * 4 : repeated > .85 ? (repeated - .85) * 6 : 0; identityParts++;
  }
  const leaps = leapParts ? leapy / leapParts : 0;
  const identity = identityParts ? Math.min(1, identityScore / identityParts) : 0;

  // Contrast: spread of note density across sections.
  const density = sections.map(sec => {
    const n = events.filter(e => e.section === sec.index && !parts[e.part]?.hidden).length;
    return n / Math.max(1, sec.end - sec.start);
  });
  const mean = density.reduce((a, b) => a + b, 0) / Math.max(1, density.length);
  const spread = mean ? Math.sqrt(density.reduce((a, d) => a + (d - mean) ** 2, 0) / density.length) / mean : 0;
  const contrast = sections.length > 2 ? Math.max(0, Math.min(1, (.28 - spread) * 4)) : 0;

  // Lock: bass onsets that coincide with kicks, in sections that have both.
  let together = 0, bassHits = 0;
  const kicks = new Set(events.filter(e => e.lane === 'k').map(e => Math.round(e.beat * 4)));
  if (kicks.size) for (const e of pitched) if (role(e) === 'bass') { bassHits++; if (kicks.has(Math.round(beatOf(e) * 4))) together++; }
  const lock = bassHits > 16 && kicks.size > 16 ? Math.max(0, Math.min(1, (.3 - together / bassHits) * 3)) : 0;

  const measures = {clash, offchord, mud, leaps, identity, contrast, lock};
  const weights = {clash: 3, offchord: 2.5, mud: 1.5, leaps: 1, identity: 1.2, contrast: 1, lock: .6};
  const score = Object.entries(measures).reduce((a, [k, v]) => a + weights[k] * v, 0);
  return {score: Number(score.toFixed(3)), ...Object.fromEntries(Object.entries(measures).map(([k, v]) => [k, Number(v.toFixed(3))]))};
}

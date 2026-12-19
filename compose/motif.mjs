// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseChord, mod} from '../track/theory.mjs';
import {barText, clamp, joinBars} from './write.mjs';
import {common} from './meter.mjs';

// Writing tunes from motifs. A tune is a short idea, its rhythm and its shape,
// stated, answered, developed and brought home:
//   period     a b a c    (question, answer, the question again, a cadence)
//   sentence   a a′ b c   (idea, idea moved to the next chord, fragments that drive on, cadence)
// A restatement keeps the rhythm and the intervals but starts on the note that
// fits its own chord, which is how a tune moves through harmony and stays
// itself. Strong beats and long notes land on chord tones, colour tones first
// where the style likes colour. Notes that would grind against the chord on a
// strong beat are moved. The phrase rises to one high point and falls to rest.
// The same motif can then be developed for other sections: inverted for a
// bridge, stretched for a breakdown, cut into fragments for a build.
//
// Lines are written in degrees of the key (the `K` frame): 0 is the tonic,
// 7 an octave up in a seven-note scale, and a chromatic note carries `s` or `b`.

const semis = (key, i) => 12 * Math.floor(i / key.steps.length) + key.steps[mod(i, key.steps.length)];
const pcOf = (key, i) => mod(key.tonic + semis(key, i), 12);

/** Parse the bars of a section into [{at: step, chord}] per bar on a grid of steps (16 in four). */
export function chordGrid(bars, key, grid = 16) {
  // `-` holds the chord before it, across bar lines too, as the performer reads it.
  let previous = null;
  return bars.map(bar => {
    const symbols = bar.split('.');
    return symbols.map((symbol, i) => {
      let chord = null;
      if (symbol === '-' || symbol === '') chord = previous;
      else try { chord = parseChord(symbol, key); } catch { /* unknown chords leave the line free */ }
      previous = chord ?? previous;
      return {at: Math.round(grid * i / symbols.length), chord};
    });
  });
}
const chordAt = (grid, bar, step) => { const list = grid[bar % grid.length]; let found = list[0]; for (const c of list) if (c.at <= step) found = c; return found?.chord; };

// How much a note is worth on a strong beat over a chord: by its role in the chord.
function worthOf(key, chord, i, colourful) {
  if (!chord) return 1;
  const pc = pcOf(key, i), rel = mod(pc - chord.root, 12);
  // A chord tone with another chord tone a semitone away (the ninth against a minor third, the sharp
  // eleventh against the fifth, the thirteenth against a flat seventh) grinds against the voicing under it.
  const crowded = Object.values(chord.tones).some(s => Math.abs(mod(s - rel + 6, 12) - 6) === 1);
  for (const [degree, s] of Object.entries(chord.tones)) {
    if (mod(s, 12) !== rel) continue;
    const d = Number(degree);
    const worth = d === 3 || d === 7 ? 3 : d === 9 || d === 11 || d === 13 ? 1.6 + colourful * 1.6 : d === 1 ? 2.2 : d === 5 ? 1.8 : 1.5;
    return crowded ? worth * .2 : worth;
  }
  // Not in the chord: a note a semitone above a chord tone grinds on a strong beat.
  const grinds = Object.values(chord.tones).some(s => mod(rel - s, 12) === 1);
  return grinds ? -3 : 0;
}

// A diatonic note that clashes with a chromatic chord tone is raised or lowered to match it.
function alterFor(key, chord, i) {
  if (!chord) return 0;
  const pc = pcOf(key, i), inScale = p => key.steps.some(s => mod(key.tonic + s, 12) === p);
  const tones = Object.values(chord.tones).map(s => mod(chord.root + s, 12));
  if (tones.includes(pc)) return 0;
  if (tones.includes(mod(pc + 1, 12)) && !inScale(mod(pc + 1, 12))) return 1;
  if (tones.includes(mod(pc - 1, 12)) && !inScale(mod(pc - 1, 12))) return -1;
  return 0;
}

// Rhythm vocabularies: how likely a note starts on each kind of step, and how notes are held.
const feels = {
  hook: {density: .42, sync: .45, legato: .7, breath: true, unitBars: 2},
  sparse: {density: .16, sync: .3, legato: .95, breath: true, unitBars: 2},
  line: {density: .78, sync: .2, legato: .85, breath: false, unitBars: 1},
  long: {density: .1, sync: .15, legato: 1, breath: true, unitBars: 2},
  chop: {density: .3, sync: .7, legato: .3, breath: true, unitBars: 1, short: true},
  riff: {density: .55, sync: .5, legato: .55, breath: false, unitBars: 1},
  // The concert tunes: a galant phrase on the beat, a romantic song that holds, a chant that walks.
  galant: {density: .42, sync: .04, legato: .9, breath: true, unitBars: 2},
  cantabile: {density: .26, sync: .06, legato: 1, breath: true, unitBars: 2},
  chant: {density: .24, sync: 0, legato: 1, breath: true, unitBars: 2}
};
// Metrical weight of each sixteenth: beats, then eighths, then sixteenths.
function motifRhythm(feel, r, bars, density, meter = common) {
  const out = [], G = meter.grid;
  for (let bar = 0; bar < bars; bar++) {
    const last = bar === bars - 1;
    for (let step = 0; step < G; step++) {
      let p = meter.weight(step) * density * 1.6;
      if (step % 2 === 1) p += feel.sync * .18 * density * 2;
      else if (step % meter.pulse !== 0) p += feel.sync * .3 * density * 2;
      // Leave breath at the end of the unit.
      if (feel.breath && last && step >= G * .625) p *= .25;
      if (bar === 0 && step === 0) p = feel.sync > .5 ? .45 : .85;
      if (r() < p) out.push({at: bar * G + step});
    }
  }
  if (!out.length) out.push({at: 0});
  if (out.length > 1 && feel.breath && out.length > bars * 7) out.length = bars * 7;
  // Lengths: held to the next onset, shortened by the articulation.
  for (let i = 0; i < out.length; i++) {
    const gap = (out[i + 1]?.at ?? bars * G) - out[i].at;
    out[i].len = Math.max(1, Math.round(gap * (feel.legato + (r() - .5) * .2)));
    if (feel.breath && i === out.length - 1) out[i].len = Math.min(gap, Math.max(2, Math.round(gap * .6)));
  }
  return out;
}

function motifShape(r, count, leapiness) {
  const intervals = [];
  let direction = r() < .55 ? 1 : -1, leapt = 0;
  for (let i = 1; i < count; i++) {
    let step;
    if (leapt) { step = -Math.sign(leapt) * (r() < .7 ? 1 : 2); leapt = 0; }
    else if (r() < leapiness) { step = direction * (2 + Math.floor(r() * 3)); leapt = step; }
    else step = r() < .12 ? 0 : direction * (r() < .7 ? 1 : 2);
    if (r() < .22) direction = -direction;
    intervals.push(step);
  }
  return intervals;
}

/** A motif to build tunes from. */
export function makeMotif({kind = 'hook', r, density = 1, leapiness = .25, bars: unitBars, meter = common} = {}) {
  const feel = feels[kind] ?? feels.hook;
  const bars = unitBars ?? feel.unitBars;
  const rhythm = motifRhythm(feel, r, bars, feel.density * density, meter);
  return {kind, bars, rhythm, shape: motifShape(r, rhythm.length, leapiness), feel, meter};
}

// A contour guides pitch over one statement. A zigzag alternates notes,
// while the other shapes follow elapsed beats, including rests.
function direction(contour, position, index) {
  switch (contour) {
    case 'rise': return 2 * position - 1;
    case 'fall': return 1 - 2 * position;
    case 'arch': return 1 - 4 * Math.abs(position - .5);
    case 'wave': return Math.sin(2 * Math.PI * position);
    case 'zigzag': return index % 2 ? .6 : -.6;
    default: return 0;
  }
}

/**
 * Write a melody over a section.
 *   motif      from makeMotif; the same motif across sections keeps the piece about one idea
 *   key        a parsed key
 *   chords     bar strings of the section
 *   form       period | sentence | free
 *   develop    state | invert | stretch | fragment | climax | answer
 *   low, high  range in key degrees from the tonic (0 = tonic)
 *   contour    optional pitch curve for this statement, including any answer
 *   colourful  0–1, how much strong beats prefer ninths and elevenths over plain chord tones
 *   against    another line's notes [{bar, at, len, i}] to answer (fill its gaps) instead of doubling it
 * Returns {text, notes}.
 */
export function writeMelody({motif, key, chords, r, form = 'period', develop = 'state', low = -2, high = 9, colourful = .4, against = null, center = null, glide = 0, accent = .15, contour = null}) {
  const meter = motif.meter ?? common, G = meter.grid, half = G / 2;
  const grid = chordGrid(chords, key, G);
  const bars = chords.length;
  const L = key.steps.length;
  const unit = motif.bars;
  const units = Math.max(1, Math.round(bars / unit));
  const home = center ?? Math.round((low + high) / 2);
  function fit(n, chord, strong, land) {
    // Keep inside the range by turning back.
    if (n > high) n = high - (n - high);
    if (n < low) n = low + (low - n);
    if (strong) {
      let best = -Infinity, choice = n;
      for (let c = n - 2; c <= n + 2; c++) {
        if (c < low || c > high) continue;
        let score = worthOf(key, chord, c, colourful) - Math.abs(c - n) * .9;
        if (land && [0, 2, 4].includes(mod(c, L))) score += 2.5;
        if (land && mod(c, L) === 0) score += 1.2;
        score += r() * .3;
        if (score > best) { best = score; choice = c; }
      }
      n = choice;
    } else if (worthOf(key, chord, n, colourful) < -1) n += r() < .5 ? 1 : -1;   // a passing note that grinds steps aside
    return n;
  }
  // The plan of units: which statement each unit is.
  const plan = [];
  for (let u = 0; u < units; u++) {
    const place = u % 4, last = u === units - 1;
    if (last && units > 1) plan.push('cadence');
    else if (form === 'sentence') plan.push(['state', 'sequence', 'fragment', 'cadence'][place]);
    else if (form === 'free') plan.push(u % 2 ? 'vary' : 'state');
    else plan.push(['state', 'answer', 'state', 'cadence'][place]);
  }
  // Occupied steps of the line being answered, by absolute step.
  const busy = new Set();
  if (against) for (const n of against) for (let s = 0; s < n.len + 2; s++) busy.add(n.bar * G + n.at + s - 1);

  let rhythm = motif.rhythm, shape = motif.shape;
  if (develop === 'invert') shape = shape.map(s => -s);
  if (develop === 'stretch') rhythm = rhythm.filter(n => n.at < unit * half).map(n => ({at: n.at * 2, len: n.len * 2}));
  if (develop === 'fragment') {
    const cut = Math.max(2, Math.ceil(rhythm.length / 2));
    const piece = rhythm.slice(0, cut), span = Math.max(4, Math.ceil((piece.at(-1).at + piece.at(-1).len) / 4) * 4);
    rhythm = []; for (let at = 0; at < unit * G; at += span) for (const n of piece) if (at + n.at < unit * G) rhythm.push({at: at + n.at, len: n.len});
    shape = []; for (let i = 1; i < rhythm.length; i++) shape.push(motif.shape[(i - 1) % Math.max(1, cut - 1)] ?? 1);
  }

  const notes = [];
  const peakUnit = Math.max(0, Math.round(units * .6) - (units > 2 ? 1 : 0));
  let previous = null;
  for (let u = 0; u < units; u++) {
    const role = plan[u];
    let unitRhythm = rhythm, unitShape = shape;
    if (role === 'answer' || role === 'vary') {
      // Same opening, new continuation: keep the first half of the rhythm, re-roll the rest and the shape.
      const half = Math.ceil(unitRhythm.length / 2);
      const tail = motifRhythm(motif.feel, r, unit, motif.feel.density, meter).filter(n => n.at >= (unitRhythm[half - 1]?.at ?? 0) + 2);
      unitRhythm = [...unitRhythm.slice(0, half), ...tail];
      unitShape = [...shape.slice(0, half - 1), ...motifShape(r, unitRhythm.length - half + 1, .25)];
    } else if (role === 'fragment') {
      const cut = Math.max(2, Math.ceil(rhythm.length / 2)), piece = rhythm.slice(0, cut);
      const span = meter.pulses === 3 ? meter.pulse : half;
      unitRhythm = []; for (let at = 0; at < unit * G; at += span) for (const n of piece) if (n.at < span && at + n.at < unit * G) unitRhythm.push({at: at + n.at, len: Math.min(n.len, span - n.at)});
      unitShape = []; for (let i = 1; i < unitRhythm.length; i++) unitShape.push(i % cut === 0 ? 1 : shape[(i - 1) % Math.max(1, cut - 1)] ?? 1);
    } else if (role === 'cadence') {
      // Open like the motif, then settle onto a long note on a stable degree.
      const keep = unitRhythm.filter(n => n.at < unit * G - half - (unit > 1 ? half : 0));
      const landing = unit * G - (unit > 1 ? G : half);
      unitRhythm = [...keep.slice(0, Math.max(1, keep.length)), {at: landing, len: unit > 1 ? Math.round(G * .75) : Math.round(G * .375), land: true}];
      unitShape = [...shape.slice(0, unitRhythm.length - 2), -1];
    }
    if (!unitRhythm.length) continue;
    // Where this unit starts: near the previous note, aiming upward toward the peak and down after it.
    const arc = u <= peakUnit ? (u / Math.max(1, peakUnit)) : 1 - (u - peakUnit) / Math.max(1, units - peakUnit);
    const aim = home - 2 + Math.round(arc * 4) + (develop === 'climax' ? 2 : 0);
    let start;
    {
      const bar = u * unit + Math.floor(unitRhythm[0].at / G), chord = chordAt(grid, bar, unitRhythm[0].at % G);
      let best = -Infinity;
      for (let i = low; i <= high; i++) {
        let score = worthOf(key, chord, i, colourful) * 1.2 - Math.abs(i - aim) * .55;
        if (previous !== null) score -= Math.abs(i - previous) > 4 ? 2 : Math.abs(i - previous) * .2;
        if (role === 'state' && u > 0 && notes.length) score += i === notes.find(n => n.unit === 0)?.i ? .8 : 0;   // a restatement likes its first note
        score += r() * .6;
        if (score > best) { best = score; start = i; }
      }
    }
    let n = start;
    unitRhythm.forEach((note, k) => {
      if (k > 0) n += unitShape[k - 1] ?? (r() < .5 ? 1 : -1);
      const absolute = u * unit * G + note.at, bar = Math.floor(absolute / G), step = absolute % G;
      if (bar >= bars) return;
      if (against && busy.has(absolute)) return;
      const chord = chordAt(grid, bar, step);
      const strong = meter.weight(step) >= (meter.compound ? .7 : .8) || note.len >= 4 || note.land;
      n = fit(n, chord, strong, note.land);
      const len = Math.min(note.len, G * bars - absolute);
      notes.push({bar, at: step, len, i: n, alter: alterFor(key, chord, n), unit: u, strong, land: !!note.land});
      previous = n;
    });
  }
  // Shape pitch after all rhythmic answers are written. Changing the
  // register can change the number of chord tones the writer tries.
  if (contour) {
    const span = Math.min(4, (high - low) / 2) * (develop === 'invert' ? -1 : 1);
    const pull = contour === 'static' || contour === 'zigzag' ? .5 : .25;
    let original;
    for (const [index, note] of notes.entries()) {
      const position = Math.min(1, (note.bar * G + note.at) / (bars * G - half));
      const aim = clamp(Math.round(home + span * direction(contour, position, index)), low, high);
      // Start each unit on the curve, then bend the motif's steps toward it.
      const last = notes[index - 1];
      const next = last?.unit === note.unit ? last.i + (note.i - original) : aim;
      const n = next + Math.round((aim - next) * pull);
      original = note.i;
      const chord = chordAt(grid, note.bar, note.at);
      note.i = clamp(fit(n, chord, note.strong, note.land), low, high);
      note.alter = alterFor(key, chord, note.i);
    }
  }
  // Highest note in the phrase gets a small accent; glides on the odd step for synth leads.
  const top = notes.reduce((m, x) => Math.max(m, x.i), -Infinity);
  const perBar = Array.from({length: bars}, () => []);
  let prior = null;
  for (const note of notes) {
    let tok = token(note.i, L, note.alter);
    if (motif.feel.short) tok = 'q' + tok;
    if (note.i === top && note.strong) tok = 'a' + tok;
    else if (accent && note.strong && note.at % meter.pulse !== 0 && r() < accent) tok = 'a' + tok;
    if (glide && prior && Math.abs(note.i - prior.i) <= 2 && r() < glide) tok = 'p' + tok;
    perBar[note.bar].push({at: note.at, len: note.len, tok});
    prior = note;
  }
  const text = perBar.map(list => barText(list, G));
  return {text: 'K' + text.join(','), notes};
}

export function token(i, L, alter = 0) {
  const octave = Math.floor(i / L);
  return (alter > 0 ? 's' : alter < 0 ? 'b' : '') + (octave > 0 ? 'u'.repeat(octave) : 'd'.repeat(-octave)) + (mod(i, L) + 1);
}

// A second reading of the same tune for silk and bamboo. Keep the bow's
// arrivals, allow the flute a turn into one of them, then leave room to breathe.
export function shadowTune(notes, {key, bars, meter}) {
  const {grid} = meter, L = key.steps.length;
  const lines = Array.from({length: Math.max(bars, ...notes.map(n => n.bar + 1))}, () => []);
  for (const note of notes) lines[note.bar].push(note);
  const phrases = lines.map((line, bar) => {
    const out = [];
    for (let half = 0; half < 2; half++) {
      const group = line.filter(n => Math.floor(2 * n.at / grid) === half);
      const anchor = group.find(n => n.land) ?? group.find(n => n.strong) ?? group[0];
      if (!anchor) continue;
      const {at, i, alter} = anchor;
      const end = Math.ceil((half + 1) * grid / 2);
      const rest = half && bar % 2 && end - at > 2 ? 2 : 0;
      if (half && bar % 4 !== 3 && at >= 2 && out.length && out[0].at < at - 2) {
        const turn = i + (bar % 2 ? -1 : 1);
        out.push({at:at - 1, len:1, tok:'g' + token(turn, L)});
      }
      out.push({at, len:end - rest - at, tok:token(i, L, alter)});
    }
    return barText(out, grid);
  });
  return 'K' + joinBars(phrases);
}

/** A second voice a third (or sixth) under a written line: the same rhythm, harmonised in the key. */
export function harmonise(notes, {key, chords, interval = -2, bars, meter = common}) {
  const grid = chordGrid(chords, key, meter.grid), L = key.steps.length;
  const total = Math.max(bars, ...notes.map(n => n.bar + 1));
  const perBar = Array.from({length: total}, () => []);
  for (const note of notes) {
    let i = note.i + interval;
    const chord = chordAt(grid, note.bar % chords.length, note.at);
    if (note.strong && worthOf(key, chord, i, .3) < 1) {
      for (const c of [i - 1, i + 1, i - 2]) if (worthOf(key, chord, c, .3) >= 1.5) { i = c; break; }
    }
    perBar[note.bar].push({at: note.at, len: note.len, tok: token(i, L, alterFor(key, chord, i))});
  }
  return 'K' + joinBars(perBar.map(list => barText(list, meter.grid)));
}

/**
 * Guide tones: one held note per chord, the third or the seventh, each the nearest to the one before,
 * so the line moves by step or not at all while the harmony turns under it.
 */
export function guideTones({key, chords, low = -2, high = 9, meter = common}) {
  const grid = chordGrid(chords, key, meter.grid), L = key.steps.length;
  let previous = Math.round((low + high) / 2);
  const bars = grid.map(slots => {
    const notes = slots.map(({at, chord}, k) => {
      const len = (slots[k + 1]?.at ?? meter.grid) - at;
      if (!chord) return null;
      const wanted = [chord.tones[3], chord.tones[7] ?? chord.tones[6]].filter(n => n !== undefined).map(n => mod(chord.root + n, 12));
      // An open fifth has no third or seventh. Connect the nearest
      // member of that dyad without imposing a major or minor quality.
      if (!wanted.length) {
        wanted.push(chord.root);
        if (chord.tones[5] !== undefined) wanted.push(mod(chord.root + chord.tones[5], 12));
      }
      let best = null;
      for (let i = low; i <= high; i++) {
        for (const alter of [0, -1, 1]) {
          if (!wanted.includes(mod(pcOf(key, i) + alter, 12))) continue;
          const cost = Math.abs(i - previous) + (alter ? .6 : 0);
          if (!best || cost < best.cost) best = {i, alter, cost};
        }
      }
      if (!best) return null;
      previous = best.i;
      return {at, len, tok: token(best.i, L, best.alter)};
    });
    return barText(notes.filter(Boolean), meter.grid);
  });
  return 'K' + joinBars(bars);
}

export {worthOf, alterFor, chordAt};

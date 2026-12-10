// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {barText, joinBars} from './write.mjs';

// Bar lengths. The writers think in sixteenth-note steps; a meter says how
// many steps a bar holds, where its beats fall and how much each step weighs.
//   4/4  16 steps, beats every 4         3/4  12 steps, beats every 4
//   2/4   8 steps, beats every 4         6/8  12 steps, two felt beats of 6
//  12/8  24 steps, four felt beats of 6
// The score says `meter=3.4` and so on; a bar of clip text then divides the
// bar evenly, so a 3/4 bar of sixteenths is twelve steps long.

const cache = new Map();

/** A meter from [beats, unit] (or a `3/4` string): grid size, felt beat, and metrical weights. */
export function meterOf(value) {
  const [beats, unit] = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[/.]/).map(Number) : [4, 4];
  const id = beats + '/' + unit;
  if (cache.has(id)) return cache.get(id);
  const quarters = beats * 4 / unit, grid = Math.round(quarters * 4);
  const compound = unit === 8 && beats % 3 === 0;
  const pulse = compound ? 6 : 4;
  const pulses = grid / pulse;
  const weight = step => {
    const s = ((step % grid) + grid) % grid;
    if (s === 0) return 1;
    if (s % pulse === 0) {
      // In four the third beat is a secondary downbeat; in twelve-eight the third pulse is.
      if (pulses === 4 && s === grid / 2) return .82;
      return .7;
    }
    if (s % 2 === 0) return compound ? .45 : .42;
    return .16;
  };
  const m = {id, beats, unit, quarters, grid, pulse, pulses, compound, common: grid === 16, weight,
    strong: step => weight(step) >= .7, downbeat: step => ((step % grid) + grid) % grid === 0,
    // Where a bar of two chords changes: halfway, or on the third beat of three.
    split: pulses === 3 ? 2 * pulse : grid / 2};
  cache.set(id, m);
  return m;
}

export const common = meterOf([4, 4]);

/**
 * Chords written for four (`I.V` halves) made to fit the meter: in three a split bar
 * changes on the third beat (`I.-.V`), and a bar of four chords keeps its first three.
 */
export function fitChords(chords, meter) {
  if (meter.pulses !== 3) return chords;
  return chords.map(bar => {
    const slots = bar.split('.');
    if (slots.length === 2) return slots[0] + '.-.' + slots[1];
    if (slots.length === 4) return slots.slice(0, 3).join('.');
    return bar;
  });
}

/** Chord slots of a bar as [{at, len, symbol}] on the meter's grid, holding through `-`. */
export function slotsOf(bar, meter) {
  const slots = bar.split('.');
  const out = [];
  slots.forEach((symbol, i) => {
    const at = Math.round(meter.grid * i / slots.length), end = Math.round(meter.grid * (i + 1) / slots.length);
    if ((symbol === '-' || !symbol) && out.length) out.at(-1).len = end - out.at(-1).at;
    else out.push({at, len: end - at, symbol});
  });
  return out;
}

/** A held part for any meter: the chord struck when the harmony changes, held otherwise. */
export function meterPad({chords, meter, kind = 'hold'}) {
  const bars = chords.map(bar => {
    const slots = slotsOf(bar, meter);
    if (slots.length === 1 && kind === 'halves' && meter.pulses % 2 === 0) return barText([{at: 0, len: meter.grid / 2, tok: 'x'}, {at: meter.grid / 2, len: meter.grid / 2, tok: 'x'}], meter.grid);
    if (slots.length === 1) return 'x';
    return barText(slots.map(s => ({at: s.at, len: s.len, tok: 'x'})), meter.grid);
  });
  return joinBars(bars);
}

// Accompaniment figures in other meters, as [step, length, mark] per bar.
const figures = {
  '3/4': {waltz: [[[4, 3, 'o'], [8, 3, 'o']]], sustain: [[[0, 12, 'x']]], push: [[[0, 8, 'x'], [8, 4, 'x']]], pulse: [[[0, 4, 'x'], [4, 4, 'o'], [8, 4, 'o']]]},
  '6/8': {waltz: [[[2, 2, 'o'], [4, 2, 'o'], [8, 2, 'o'], [10, 2, 'o']]], sustain: [[[0, 12, 'x']]], push: [[[0, 6, 'x'], [6, 6, 'x']], [[0, 4, 'x'], [4, 2, 'o'], [6, 6, 'x']]], pulse: [[[0, 2, 'x'], [2, 2, 'o'], [4, 2, 'o'], [6, 2, 'x'], [8, 2, 'o'], [10, 2, 'o']]]},
  '2/4': {waltz: [[[2, 2, 'o'], [6, 2, 'o']]], sustain: [[[0, 8, 'x']]], push: [[[0, 4, 'x'], [4, 4, 'x']]], pulse: [[[0, 2, 'x'], [2, 2, 'o'], [4, 2, 'x'], [6, 2, 'o']]]},
  '12/8': {waltz: [[[2, 2, 'o'], [4, 2, 'o'], [8, 2, 'o'], [10, 2, 'o'], [14, 2, 'o'], [16, 2, 'o'], [20, 2, 'o'], [22, 2, 'o']]], sustain: [[[0, 24, 'x']]], push: [[[0, 6, 'x'], [6, 6, 'x'], [12, 6, 'x'], [18, 6, 'x']]], pulse: [[[0, 2, 'x'], [2, 2, 'o'], [4, 2, 'o'], [6, 2, 'x'], [8, 2, 'o'], [10, 2, 'o'], [12, 2, 'x'], [14, 2, 'o'], [16, 2, 'o'], [18, 2, 'x'], [20, 2, 'o'], [22, 2, 'o']]]}
};
const compKinds = {sustain: 'sustain', pulse: 'pulse', gospel: 'push', push: 'push', stabs: 'push', charleston: 'push', offbeat: 'waltz', skank: 'waltz', bossa: 'push', clav: 'pulse', strum: 'pulse', folk: 'waltz', ballad: 'push', waltz: 'waltz'};

/** Comping in a meter other than four: oom-pah-pah in three, rocking dotted quarters in six. */
export function meterComp({kind, chords, meter, r}) {
  const set = figures[meter.id] ?? figures['3/4'];
  const pool = set[compKinds[kind] ?? 'push'] ?? set.push;
  const shape = pool[Math.floor(r() * pool.length)];
  return joinBars(chords.map(bar => {
    const slots = slotsOf(bar, meter);
    // A chord that arrives inside the bar is struck where it arrives.
    const notes = shape.map(([at, len, tok]) => ({at, len, tok}));
    for (const slot of slots.slice(1)) if (!notes.some(n => n.at === slot.at)) notes.push({at: slot.at, len: slot.len, tok: 'x'});
    return barText(notes, meter.grid);
  }));
}

/** A bass line in a meter other than four, in degrees above the chord root. */
export function meterBass({kind, chords, meter, r, energy = .6}) {
  const bars = chords.length;
  return joinBars(chords.map((bar, b) => {
    const slots = slotsOf(bar, meter), notes = [];
    const changes = b === bars - 1 || chords[(b + 1) % bars].split('.')[0] !== bar.split('.').at(-1);
    for (const [k, slot] of slots.entries()) {
      if (kind === 'pedal' && k === 0) { notes.push({at: 0, len: meter.grid, tok: '1'}); break; }
      if (kind === 'walk' || kind === 'roots') {
        // A note on every felt beat: the root, then chord tones, stepping into the next chord.
        const path = r.pick([['1', '3', '5', '6'], ['1', '5', '3', '2'], ['1', '2', '3', '5'], ['1', 'u1', '5', '3']]);
        for (let at = slot.at, i = 0; at < slot.at + slot.len; at += meter.pulse, i++) {
          const last = at + meter.pulse >= slot.at + slot.len && k === slots.length - 1;
          notes.push({at, len: meter.pulse, tok: kind === 'roots' ? (i && energy > .6 && r() < .3 ? '5' : '1') : last && changes ? r.pick(['5', '2', '3']) : path[i % path.length]});
        }
      } else {
        // Root on the downbeat, the fifth on the next strong pulse when the bar is long enough.
        notes.push({at: slot.at, len: Math.min(slot.len, meter.compound ? meter.pulse : slot.len), tok: '1'});
        if (slot.len >= 2 * meter.pulse && meter.compound) notes.push({at: slot.at + meter.pulse, len: slot.len - meter.pulse, tok: r() < .6 ? '5' : '3'});
      }
    }
    return barText(notes, meter.grid);
  }));
}

/** A light groove for meters other than four: kick on the one, a back-beat or brush on the others. */
export function meterGroove({meter, bars, energy = .6, sparse = false}) {
  const unit = Math.min(4, bars), g = meter.grid;
  const lane = fn => { const cells = Array.from({length: g}, (_, s) => fn(s) || '.').join(''); return /^\.+$/.test(cells) ? '.' : cells; };
  const k = lane(s => s === 0 ? '7' : !sparse && meter.compound && s === g / 2 && meter.pulses === 4 ? '5' : null);
  const s = sparse ? '.' : lane(s => s % meter.pulse === 0 && s !== 0 && (!meter.compound || s % (2 * meter.pulse) === meter.pulse) ? '5' : null);
  const h = lane(st => st % 2 === 0 ? (st % meter.pulse === 0 ? '4' : energy > .6 ? '3' : st % meter.pulse === meter.pulse / 2 ? '2' : null) : null);
  return {base: Array(unit).fill(k).join(','), lanes: {s, h}};
}

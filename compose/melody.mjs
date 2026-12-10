// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mod} from '../track/theory.mjs';

// Writing a line. The rules here are the ordinary ones of tune-writing:
//   · a phrase is a short rhythmic idea, said, said again with a new ending, and answered
//   · strong beats land on notes of the chord, colours (third, seventh, ninth) before root and fifth
//   · between them the line moves by step; a leap is followed by a step back inside it
//   · the phrase rises to one high point and comes down to rest on a long note
//   · a second line avoids doubling the first and prefers thirds and sixths against it
// A line is written as scale steps from the tonic (0 = tonic, 7 = the octave in a seven-note scale).

const cells = {
  hook: {grid: 8, body: ['x-x-x---', 'x--x--x-', '.xx-x---', 'x---x-x-', 'x-xxx---', '..x-x-x-', 'x--xx---', 'x-x---x-', '.x-xx---', 'x---..x-'],
    end: ['x-------', 'x-----..', 'x---x---', 'x--x----'], low: -2, high: 9, start: 4},
  sparse: {grid: 8, body: ['....x---', 'x-------', '..x---x-', '........', 'x---....', '......x-', '.x------', '........'],
    end: ['x-------', '........', '....x---'], low: 1, high: 10, start: 6},
  line: {grid: 8, body: ['xxxxxxxx', 'xxxxx-xx', '.xxxxxxx', 'xxx-xxxx', 'x-xxxxxx', 'xxxxxx--', '..xxxxxx', 'xx.xxxx-'],
    end: ['x---....', 'xxxxx---', 'x-------'], low: -3, high: 10, start: 4},
  long: {grid: 8, body: ['x-------', 'x---x---', 'x-----x-', 'x-------', '--------'], end: ['x-------', 'x-------'], low: -4, high: 6, start: 2},
  chop: {grid: 16, body: ['....q.x-........', '..q...q.x-......', '........q.q.x---', 'q-.q-...........', '................', '................'],
    end: ['................', '....q.x-........'], low: 2, high: 8, start: 4}
};

function randomSource(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    let t = (state = (state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Which scale steps belong to a chord, and how much each is worth on a strong beat.
function chordSteps(key, chord) {
  const worth = new Map();
  const tones = chord.tones;
  for (const [degree, semis] of Object.entries(tones)) {
    const pc = mod(chord.root + semis, 12), index = key.steps.findIndex(step => mod(key.tonic + step, 12) === pc);
    if (index < 0) continue;
    const d = Number(degree);
    worth.set(index, Math.max(worth.get(index) ?? 0, d === 3 || d === 7 ? 3 : d === 9 || d === 13 || d === 11 ? 2.4 : d === 5 ? 1.6 : 1.8));
  }
  if (!worth.size) worth.set(0, 1);
  return worth;
}

/**
 * Write a line over a progression.
 *   kind     hook | sparse | line | long | chop
 *   key      a parsed key
 *   chords   one parsed chord per bar
 *   against  another line's steps, to stay out of its way
 * Returns {text, degrees}: the clip in the key frame, and the steps bar by bar.
 */
export function writeLine({kind = 'hook', key, chords, seed = 1, against = null}) {
  const cell = cells[kind] ?? cells.hook, r = randomSource(seed * 7919 + kind.length * 104729), pick = list => list[Math.floor(r() * list.length)];
  const L = key.steps.length, bars = chords.length, grid = cell.grid;
  // Rhythm: a two-bar idea, restated, then (in eight bars) a departure and a return.
  const idea = [pick(cell.body), pick(cell.body)], answer = [pick(cell.body), pick(cell.end)];
  const rhythm = [];
  for (let bar = 0; bar < bars; bar++) {
    const place = bar % 8, last = bar === bars - 1;
    if (last) rhythm.push(pick(cell.end));
    else if (place < 2) rhythm.push(idea[place]);
    else if (place === 2) rhythm.push(idea[0]);
    else if (place === 3) rhythm.push(bars > 4 ? pick(cell.end) : answer[1]);
    else if (place < 6) rhythm.push(answer[place - 4]);
    else rhythm.push(idea[place - 6]);
  }
  const degrees = rhythm.map(() => Array(grid).fill(null));
  const worth = chords.map(chord => chordSteps(key, chord));
  // The high point sits a little past the middle of the phrase.
  const peakBar = Math.max(0, Math.round(bars * .6) - 1);
  let n = null, direction = r() < .6 ? 1 : -1, leapt = 0;
  const shape = [];                                     // interval pattern of the idea, replayed when it returns
  let replay = null, replayAt = 0;
  for (let bar = 0; bar < bars; bar++) {
    const place = bar % 8;
    if (place === 2 || place === 6) { replay = shape.slice(); replayAt = 0; }
    if (place === 4 || bar === bars - 1) replay = null;
    const text = rhythm[bar];
    for (let step = 0; step < grid; step++) {
      const c = text[step];
      if (c !== 'x' && c !== 'q') continue;
      let length = 1;
      while (step + length < grid && text[step + length] === '-') length++;
      const strong = step % (grid / 2) === 0 || length >= grid * 3 / 8 || n === null;
      const lastNote = bar === bars - 1 && !text.slice(step + 1).includes('x');
      const aim = bar <= peakBar ? cell.start + 3 * (bar + step / grid) / (peakBar + 1) : cell.start + 3 - 4 * (bar - peakBar + step / grid) / Math.max(1, bars - peakBar);
      const other = against?.[bar]?.[Math.floor(step * (against[bar].length / grid))] ?? null;
      let choice;
      if (strong || lastNote) {
        const wanted = replay && replayAt < replay.length && n !== null ? n + replay[replayAt] : null;
        let best = -Infinity;
        for (let cand = cell.low; cand <= cell.high; cand++) {
          const value = worth[bar].get(mod(cand, L));
          if (value === undefined) continue;
          let score = value;
          if (n !== null) {
            const leap = Math.abs(cand - n);
            score -= leap === 0 ? 1.2 : leap <= 2 ? 0 : leap <= 4 ? .8 : leap <= 6 ? 2.6 : 6;
            if (leapt && Math.sign(cand - n) === Math.sign(leapt)) score -= 1.5;       // after a leap, turn back
          }
          score -= Math.abs(cand - aim) * .35;
          if (wanted !== null) score -= Math.abs(cand - wanted) * .9;
          if (other !== null) { const gap = mod(cand - other, L); score += gap === 0 ? -3 : (L === 7 && (gap === 2 || gap === 5)) ? 1.2 : gap === 1 || gap === L - 1 ? -1.5 : 0; }
          if (lastNote) score += [0, 2, 4].includes(mod(cand, L)) ? 1.5 : 0;
          score += r() * .9;
          if (score > best) { best = score; choice = cand; }
        }
        if (choice === undefined) choice = n ?? cell.start;
      } else {
        // Weak beats pass by step, or follow the shape of the idea when it is being restated.
        const delta = replay && replayAt < replay.length ? replay[replayAt] : leapt ? -Math.sign(leapt) : r() < .14 ? 0 : direction;
        choice = n + Math.max(-2, Math.min(2, delta));
        if (choice > cell.high || choice > aim + 4) { choice = n - 1; direction = -1; }
        if (choice < cell.low || choice < aim - 5) { choice = n + 1; direction = 1; }
      }
      if (n !== null) {
        const moved = choice - n;
        if (!replay && place < 2) shape.push(moved);
        leapt = Math.abs(moved) >= 3 ? moved : 0;
        if (moved) direction = Math.sign(moved);
        if (r() < .12) direction = -direction;
      }
      if (replay) replayAt++;
      n = choice;
      for (let k = 0; k < length; k++) degrees[bar][step + k] = n;
    }
  }
  const token = index => { const octave = Math.floor(index / L); return (octave > 0 ? 'u'.repeat(octave) : 'd'.repeat(-octave)) + (mod(index, L) + 1); };
  const text = rhythm.map((cellText, bar) => {
    let out = '';
    for (let step = 0; step < grid; step++) {
      const c = cellText[step];
      out += c === 'x' ? token(degrees[bar][step]) : c === 'q' ? 'q' + token(degrees[bar][step]) : c;
    }
    return out;
  });
  // A bar that is silent throughout is written once as a rest.
  return {text: 'K' + text.map(bar => /^\.+$/.test(bar) ? '.' : bar).join(','), degrees};
}

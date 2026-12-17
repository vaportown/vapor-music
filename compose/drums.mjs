// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {kitIdioms} from '../track/idioms.mjs';
import {laneText, joinBars, euclid, clamp} from './write.mjs';

// Writing drums. A groove starts from a named idiom, which is how a style
// keeps its identity, and is then played like a drummer would: the hats
// breathe, ghost notes come and go, the kick pushes into the turnaround, and
// the end of a phrase gets a fill shaped by the style. Extra percussion
// enters as the energy rises, laid out as Euclidean rhythms so it interlocks
// with the groove instead of doubling it. The result is ordinary lane text.

const levelOf = c => c === '.' || c === '-' ? 0 : c === 'X' ? 9 : c === 'x' ? 7 : c === 'o' ? 2 : c === 'r' || c === 't' ? 7 : c === 'f' ? 8 : Number(c) || 0;
const charOf = level => level <= 0 ? '.' : level >= 9 ? 'X' : String(clamp(Math.round(level), 1, 9));

/** The lanes of an idiom as arrays of bars of step characters. */
function idiomLanes(name) {
  const pattern = kitIdioms[name];
  if (!pattern) return null;
  const out = {};
  for (const [lane, text] of Object.entries(pattern)) out[lane] = text.split(',').map(bar => [...bar]);
  return out;
}

// Fill vocabularies, written on a 16-step grid over the last beats of a bar: [lane, step, level].
const fills = {
  toms: [
    [['s', 12, 6], ['s', 13, 5], ['ht', 14, 7], ['mt', 15, 7]],
    [['s', 8, 5], ['s', 10, 6], ['ht', 12, 7], ['ht', 13, 6], ['mt', 14, 7], ['lt', 15, 8]],
    [['ht', 12, 7], ['ht', 13, 6], ['mt', 14, 7], ['lt', 15, 8]],
    [['s', 12, 7], ['ht', 13, 6], ['s', 14, 7], ['lt', 15, 8]]
  ],
  snare: [
    [['s', 12, 5], ['s', 13, 6], ['s', 14, 7], ['s', 15, 8]],
    [['s', 10, 4], ['s', 12, 6], ['s', 14, 7], ['s', 15, 8]],
    [['s', 13, 4], ['s', 14, 6], ['s', 15, 'f']]
  ],
  clap: [[['c', 12, 6], ['c', 14, 7], ['c', 15, 8]], [['c', 13, 5], ['c', 14, 6], ['c', 15, 8]]],
  trap: [
    [['h', 12, 'r'], ['h', 13, 'r'], ['h', 14, 't'], ['h', 15, 't']],
    [['h', 8, 'r'], ['h', 10, 't'], ['h', 12, 'r'], ['h', 14, 't'], ['h', 15, 't']],
    [['s', 14, 6], ['s', 15, 7], ['h', 12, 't'], ['h', 13, 't']]
  ],
  breaks: [
    [['s', 10, 4], ['s', 11, 6], ['s', 13, 5], ['s', 14, 7], ['k', 15, 6]],
    [['s', 12, 6], ['s', 13, 3], ['s', 14, 7], ['s', 15, 4], ['k', 14, 6]]
  ],
  brush: [[['s', 12, 4], ['s', 14, 5], ['s', 15, 6]], [['s', 13, 3], ['s', 14, 4], ['s', 15, 5]]],
  perc: [[['cgh', 12, 5], ['cgh', 13, 4], ['cgl', 14, 6], ['cgl', 15, 7]], [['bgh', 12, 5], ['bgl', 14, 6], ['bgh', 15, 5]], [['tk', 12, 7], ['tk', 14, 7], ['tk', 15, 9]]],
  // Hand drums only: conga and bongo runs into the next phrase, for styles where a taiko would be wrong.
  conga: [[['cgh', 12, 5], ['cgh', 13, 4], ['cgl', 14, 6], ['cgl', 15, 7]], [['bgh', 12, 5], ['bgl', 14, 6], ['bgh', 15, 5]], [['cgh', 10, 4], ['cgh', 12, 6], ['cgl', 13, 5], ['cgl', 14, 7], ['cgh', 15, 6]]],
  // A frame drum: a roll that swells on the low head.
  bodhran: [[['mt', 12, 5], ['p', 13, 3], ['mt', 14, 6], ['ht', 15, 5]],
    [['p', 10, 4], ['mt', 12, 6], ['p', 13, 4], ['lt', 14, 7], ['ht', 15, 5]]]
};

// Lanes that can be layered over a groove, with how many hits in sixteen they sound best at.
const layers = {
  sh: [[8, 0], [16, 0], [6, 2]], cgh: [[5, 2], [3, 3], [7, 1]], cgl: [[3, 0], [2, 6], [5, 3]], r: [[3, 2], [5, 1], [4, 3]],
  cb: [[4, 2], [3, 1]], tb: [[4, 2], [2, 4]], cl: [[5, 0], [3, 0]], wb: [[3, 1], [5, 2]], bgh: [[5, 1], [7, 3]], sn: [[2, 4]], tr: [[4, 2]]
};

/**
 * Write a groove for a section.
 *   idiom      the base pattern (`house`, `trap`, `swing` …)
 *   dna        the style's drum habits: {ghost, open, push, fill, layers, hats}
 *   bars       bars in the section (the written clip is 4 or 8 bars and repeats)
 *   energy     0–1 for this section
 *   fillEnd    whether the last bar ends with a fill
 * Returns {base: '~idiom', lanes: {lane: text}} with only the lanes that differ from the idiom.
 */
export function writeGroove({idiom, dna, bars, energy, fillEnd = true, r, sparse = false, halfTime = false}) {
  const base = idiomLanes(idiom);
  if (!base) return {base: '~' + idiom, lanes: {}};
  const grid = Object.values(base)[0][0].length;
  const unit = bars >= 8 ? 8 : bars >= 4 ? 4 : bars;
  const lanes = {};
  const straight16 = grid === 16;
  // Start from the idiom's own bars, repeated to the unit length.
  for (const [lane, list] of Object.entries(base)) lanes[lane] = Array.from({length: unit}, (_, i) => [...list[i % list.length]]);
  const has = lane => !!lanes[lane];
  const blank = () => Array(grid).fill('.');
  const ensure = lane => { if (!lanes[lane]) lanes[lane] = Array.from({length: unit}, blank); return lanes[lane]; };
  const touched = new Set();
  const set = (lane, bar, step, c) => { if (step < 0 || step >= grid) return; ensure(lane)[bar][step] = c; touched.add(lane); };

  if (sparse) {
    // A thinned groove for intros and breakdowns: kick only on the one, hats kept soft.
    for (const lane of Object.keys(lanes)) {
      if (lane === 'k') lanes.k = lanes.k.map(bar => bar.map((c, i) => i === 0 ? c : '.'));
      else if (lane === 'h' || lane === 'sh' || lane === 'rd') lanes[lane] = lanes[lane].map(bar => bar.map(c => levelOf(c) ? charOf(Math.min(4, levelOf(c))) : '.'));
      else lanes[lane] = lanes[lane].map(() => blank());
      touched.add(lane);
    }
  }

  if (straight16 && !sparse) {
    const contour = {};
    for (let bar = 0; bar < unit; bar++) {
      const phraseEnd = bar === unit - 1, half = bar === unit / 2 - 1;
      // Hats breathe: one designed velocity contour for the groove, turned a little at phrase ends.
      for (const lane of ['h', 'sh']) {
        if (!has(lane)) continue;
        contour[lane] ??= lanes[lane][0].map((c, i) => {
          const level = levelOf(c);
          if (!level || c === 'r' || c === 't') return c;
          const accent = i % 4 === 0 ? 1 : i % 2 === 0 ? 0 : -1;
          return charOf(clamp(level + accent * .8 + (i % 8 === 6 ? .6 : 0) + (r() - .5) * .8 * (dna.loose ?? 1), 2, 8));
        });
        lanes[lane][bar] = (phraseEnd || half) && r() < .6
          ? contour[lane].map(c => { const level = levelOf(c); return !level || c === 'r' || c === 't' ? c : charOf(clamp(level + (r() - .5) * 1.6, 2, 8)); })
          : [...contour[lane]];
        touched.add(lane);
      }
      if (has('h') && dna.rolls && r() < dna.rolls * (.5 + energy)) {
        const at = r.pick([6, 10, 11, 14, 15]);
        if (levelOf(lanes.h[bar][at]) || at % 2) set('h', bar, at, r.pick(['r', 'r', 't']));
      }
      if ((phraseEnd || half) && dna.open && has('h') && r() < dna.open) {
        set('o', bar, 14, charOf(5 + r() * 2)); set('h', bar, 14, '.');
      }
      // Ghost notes on the snare between the backbeats.
      if (dna.ghost && (has('s'))) {
        for (const step of [3, 6, 7, 9, 10, 15]) if (lanes.s[bar][step] === '.' && lanes.s[bar][step - 1] === '.' && r() < dna.ghost * (.5 + energy * .7)) set('s', bar, step, r.pick(['2', '2', '3', 'o']));
      }
      // The kick pushes into the next bar at the end of a phrase.
      if (dna.push && has('k') && (phraseEnd || half) && r() < dna.push) {
        const at = r.pick([14, 11, 15, 10]);
        if (lanes.k[bar][at] === '.') set('k', bar, at, charOf(5 + r() * 2));
      }
    }
    // Percussion layers enter with energy.
    const pool = (dna.layers ?? []).filter(lane => layers[lane] && !has(lane));
    const count = energy > .85 ? 2 : energy > .6 ? 1 : 0;
    for (let i = 0; i < count && pool.length; i++) {
      const lane = pool.splice(Math.floor(r() * pool.length), 1)[0], [k, rot] = r.pick(layers[lane]);
      const hits = euclid(k, 16, rot);
      const levels = hits.map((hit, step) => hit ? charOf((step % 4 === 0 ? 5 : 3) + r() * 2) : null);
      for (let bar = 0; bar < unit; bar++) for (let step = 0; step < 16; step++) if (levels[step]) set(lane, bar, step, levels[step]);
    }
    // A fill at the end of the phrase.
    if (fillEnd && dna.fill && dna.fill !== 'none') {
      const shape = r.pick(fills[dna.fill] ?? fills.snare);
      const bar = unit - 1;
      const from = Math.min(...shape.map(([, step]) => step));
      // The tipper moves across one head. A fill replaces these strokes.
      const rest = dna.fill === 'bodhran' ? ['lt', 'mt', 'ht', 'p'] : ['h', 'o', 'sh', 'rd'];
      for (const lane of rest) if (has(lane)) for (let s = from; s < 16; s++) set(lane, bar, s, '.');
      if (has('s')) for (let s = from; s < 16; s++) if (levelOf(lanes.s[bar][s]) < 4) set('s', bar, s, '.');
      for (const [lane, step, level] of shape) set(lane, bar, step, typeof level === 'number' ? charOf(level + (r() - .5)) : level);
    }
  }
  if (halfTime && straight16 && has('s')) {
    // Half-time feel: the backbeat moves to beat three.
    for (let bar = 0; bar < unit; bar++) { for (const step of [4, 12]) if (levelOf(lanes.s[bar][step]) >= 5) set('s', bar, step, '.'); set('s', bar, 8, 'X'); }
  }
  if (!sparse && idiom === 'skipbeat') {
    // Drop a skip, slip a left-hand tap into the space, then lead back in.
    for (let bar = 1; bar < unit; bar += 2) {
      if (bar === unit - 1 && fillEnd) {
        set('rd', bar, 7, '.');
        set('s', bar, 5, '3'); set('s', bar, 7, '5');
      } else if (r() < .7) {
        set('rd', bar, 3, '.');
        set('s', bar, 3, '4');
      }
    }
  }
  if (!straight16 && !sparse && fillEnd && dna.fill === 'brush' && has('s') && idiom !== 'skipbeat') {
    const bar = unit - 1, len = lanes.s[bar].length;
    for (let s = Math.floor(len * .75); s < len; s++) set('s', bar, s, charOf(3 + (s - len * .75)));
  }
  if (dna.pocket && straight16 && !sparse) {
    // The snare pushes into two and sits back on four. Swing alone shifts
    // every part together. Drag the offbeat hats alone against the bass.
    for (let b = 0; b < unit; b++) {
      for (const [step, shift] of [[4, 'e11'], [12, 'l16']]) {
        if (has('s') && levelOf(lanes.s[b][step])) set('s', b, step, shift + lanes.s[b][step]);
      }
      if (has('h')) for (const step of [2, 6, 10, 14]) {
        const hit = lanes.h[b][step];
        if (levelOf(hit)) set('h', b, step, (step % 8 === 2 ? 'l18' : 'l12') + hit);
      }
    }
  }
  const out = {};
  for (const lane of touched) {
    const text = joinBars(lanes[lane].map(laneText));
    const original = base[lane] ? joinBars(base[lane].map(bar => laneText(bar.map(c => c === '-' ? '.' : c)))) : null;
    if (text !== original) out[lane] = text;
  }
  return {base: '~' + idiom, lanes: out};
}

/** The kick steps of an idiom's first bar, for bass lines that lock to it. */
export function kickSteps(idiom) {
  const kick = kitIdioms[idiom]?.k;
  if (!kick) return [0, 8];
  const bar = kick.split(',')[0], scale = 16 / bar.length;
  return [...bar].flatMap((c, i) => c !== '.' && c !== '-' ? [Math.round(i * scale)] : []);
}

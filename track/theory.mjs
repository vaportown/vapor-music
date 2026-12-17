// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from './table.mjs';
import {guitarGrips} from './grip.mjs';
// Pitch, scale and chord arithmetic for the open score. Everything here is a
// pure function of its arguments, so a score means the same notes everywhere.

export const mod = (n, m) => ((n % m) + m) % m;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const letters = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const sharpNames = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];
const flatNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const displayFlat = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const displaySharp = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** `C`, `Eb`, `Fs` → pitch class. The URL spells a sharp as `s` because `#` ends a path. */
export function pitchClass(name) {
  const match = /^([A-G])([bs]?)$/.exec(name);
  if (!match) throw new RangeError('Unknown note name: ' + name);
  return mod(letters[match[1]] + (match[2] === 'b' ? -1 : match[2] === 's' ? 1 : 0), 12);
}
export const pitchClassName = (pc, flat = true) => (flat ? flatNames : sharpNames)[mod(pc, 12)];
export const displayPitchClass = (pc, flat = true) => (flat ? displayFlat : displaySharp)[mod(pc, 12)];
/** MIDI 60 → `C4`. */
export const noteName = (midi, flat = true) => pitchClassName(midi, flat) + (Math.floor(midi / 12) - 1);
export const displayNote = (midi, flat = true) => displayPitchClass(midi, flat) + (Math.floor(midi / 12) - 1);
export const frequency = midi => 440 * 2 ** ((midi - 69) / 12);

// Seven-note scales keep the digits meaningful: 3 is always some kind of third.
// Shorter and longer scales index their own steps and continue into the next octave.
export const scales = table({
  maj: [0, 2, 4, 5, 7, 9, 11],
  dor: [0, 2, 3, 5, 7, 9, 10],
  phr: [0, 1, 3, 5, 7, 8, 10],
  lyd: [0, 2, 4, 6, 7, 9, 11],
  mix: [0, 2, 4, 5, 7, 9, 10],
  min: [0, 2, 3, 5, 7, 8, 10],
  loc: [0, 1, 3, 5, 6, 8, 10],
  hm: [0, 2, 3, 5, 7, 8, 11],
  mm: [0, 2, 3, 5, 7, 9, 11],
  hmaj: [0, 2, 4, 5, 7, 8, 11],
  phd: [0, 1, 4, 5, 7, 8, 10],
  dh: [0, 1, 4, 5, 7, 8, 11],
  lydd: [0, 2, 4, 6, 7, 9, 10],
  alt: [0, 1, 3, 4, 6, 8, 10],
  pent: [0, 2, 4, 7, 9],
  mpent: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  whole: [0, 2, 4, 6, 8, 10],
  oct: [0, 2, 3, 5, 6, 8, 9, 11],
  hira: [0, 2, 3, 7, 8],
  insen: [0, 1, 5, 7, 10],
  yo: [0, 2, 5, 7, 9],
  ryukyu: [0, 4, 5, 7, 11],
  pelog: [0, 1, 3, 7, 8],
  chrom: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
});
const scaleAliases = table({major: 'maj', ionian: 'maj', minor: 'min', aeolian: 'min', aeo: 'min', dorian: 'dor',
  phrygian: 'phr', lydian: 'lyd', mixolydian: 'mix', locrian: 'loc', harmonic: 'hm', melodic: 'mm'});
export const scaleLabels = table({maj: 'major', dor: 'Dorian', phr: 'Phrygian', lyd: 'Lydian', mix: 'Mixolydian',
  min: 'minor', loc: 'Locrian', hm: 'harmonic minor', mm: 'melodic minor', hmaj: 'harmonic major',
  phd: 'Phrygian dominant', dh: 'double harmonic', lydd: 'Lydian dominant', alt: 'altered', pent: 'major pentatonic',
  mpent: 'minor pentatonic', blues: 'blues', whole: 'whole tone', oct: 'octatonic', hira: 'Hirajōshi', insen: 'Insen',
  yo: 'Yo', ryukyu: 'Ryūkyū', pelog: 'Pelog', chrom: 'chromatic'});

/** `Dm`, `Fs`, `Bb.lyd`, `C.0-2-3-7-8` → {tonic, scale, steps}. */
export function parseKey(text) {
  const match = /^([A-G][bs]?)(m)?(?:\.([a-z0-9-]+))?$/.exec(text);
  if (!match) throw new RangeError('Unknown key: ' + text);
  let scale = match[3] ?? (match[2] ? 'min' : 'maj');
  scale = scaleAliases[scale] ?? scale;
  let steps = scales[scale];
  if (!steps && /^\d+(-\d+)+$/.test(scale)) {
    steps = [...new Set(scale.split('-').map(Number))].sort((a, b) => a - b);
    if (steps[0] !== 0 || steps.at(-1) > 11) throw new RangeError('A custom scale lists semitones from 0 to 11');
  }
  if (!steps) throw new RangeError('Unknown scale: ' + scale);
  return {tonic: pitchClass(match[1]), scale, steps: [...steps]};
}
export function formatKey(key) {
  const tonic = pitchClassName(key.tonic, !['maj', 'lyd'].includes(key.scale) || [1, 3, 5, 8, 10].includes(key.tonic));
  if (key.scale === 'maj') return tonic;
  if (key.scale === 'min') return tonic + 'm';
  return tonic + '.' + key.scale;
}
export function keyLabel(key) {
  return displayPitchClass(key.tonic) + ' ' + (scaleLabels[key.scale] ?? key.scale);
}

/** Scale degree (1-based, may exceed the scale length or go below 1) → semitones from the tonic. */
export function degreeSemitones(steps, degree) {
  const index = degree - 1, size = steps.length;
  return steps[mod(index, size)] + 12 * Math.floor(index / size);
}

// ---------------------------------------------------------------------------
// Chords

const numerals = {i: 0, ii: 2, iii: 4, iv: 5, v: 7, vi: 9, vii: 11};

/**
 * Parse a chord symbol. Absolute roots (`Dm9`, `Fsmaj7s11`, `Bb13`) and Roman
 * numerals against the major scale of the tonic (`ii7`, `V7b9`, `bVII`, `IVmaj7`)
 * share the quality grammar. `_E` or `_3` after the quality puts that note or
 * chord degree in the bass.
 */
export function parseChord(symbol, key = {tonic: 0, steps: scales.maj}) {
  // `s` after a root letter is a sharp unless it begins `sus` (Dsus2 is D, Dssus2 is D sharp).
  const match = /^(?:([A-G](?:b|s(?!us))?)|([bs]?)(VII|III|II|IV|VI|I|V|vii|iii|ii|iv|vi|i|v))([^_]*)(?:_(.+))?$/.exec(String(symbol).replace(/#/g, 's'));
  if (!match) throw new RangeError('Unknown chord: ' + symbol);
  let root, quality = match[4] ?? '';
  if (match[1]) root = pitchClass(match[1]);
  else {
    const numeral = match[3], lower = numeral === numeral.toLowerCase();
    root = mod(key.tonic + numerals[numeral.toLowerCase()] + (match[2] === 'b' ? -1 : match[2] === 's' ? 1 : 0), 12);
    if (lower && !/^(m(?!aj)|dim|o|h|sus|5)/.test(quality)) quality = 'm' + quality;
  }
  const tones = chordTones(quality, symbol);
  let bass = root;
  if (match[5]) {
    if (/^[A-G][bs]?$/.test(match[5])) bass = pitchClass(match[5]);
    else if (/^(3|5|7|9)$/.test(match[5]) && tones[match[5]] !== undefined) bass = mod(root + tones[match[5]], 12);
    else if (/^[2-7]$/.test(match[5])) bass = mod(root + chordScale(root, tones, key)[match[5] - 1], 12);   // any step of the chord's scale
    else throw new RangeError('Unknown bass note in chord: ' + symbol);
  }
  return {symbol, root, bass, quality, tones, scale: chordScale(root, tones, key), spelled: match[1] ?? null};
}

// tones maps chord degrees to semitones above the root: {1, 3, 5, 7, 9, 11, 13}.
function chordTones(quality, symbol) {
  const tones = {1: 0, 3: 4, 5: 7};
  let rest = quality;
  const take = pattern => {
    const match = pattern.exec(rest);
    if (!match) return null;
    rest = rest.slice(match[0].length);
    return match;
  };
  // `maj` before a number names the seventh (Cmaj7, Cmaj9). On its own it is the plain major triad, and
  // gives an alteration somewhere to sit: Cmajs11, since Cs11 would be a C sharp chord. Δ alone is a major seventh.
  let majorSeventh = false, match;
  if ((match = take(/^(maj|M|ma|Δ)(?=\d|$|[bs]\d|sus|add)/))) majorSeventh = match[1] === 'Δ' || /^\d/.test(rest);
  else if (take(/^(m7b5|h7|h)/)) { tones[3] = 3; tones[5] = 6; tones[7] = 10; }
  else if (take(/^(dim7|o7)/)) { tones[3] = 3; tones[5] = 6; tones[7] = 9; }
  else if (take(/^(dim|o)/)) { tones[3] = 3; tones[5] = 6; }
  else if (take(/^aug/)) tones[5] = 8;
  else if (take(/^(min|m)(?!aj)/)) {
    tones[3] = 3;
    if (take(/^(maj|M)(?=\d)/)) majorSeventh = true;
  }
  else if (take(/^\+/)) tones[5] = 8;
  if ((match = take(/^(69|6|7|9|11|13|5)/))) {
    const n = match[1];
    if (n === '5') delete tones[3];
    else if (n === '6') tones[13] = 9;
    else if (n === '69') { tones[13] = 9; tones[9] = 14; }
    else {
      tones[7] ??= majorSeventh ? 11 : 10;
      if (n !== '7') tones[9] = 14;
      if (n === '11') { tones[11] = 17; }
      if (n === '13') tones[13] = 21;
    }
  } else if (majorSeventh) tones[7] = 11;
  while (rest) {
    if ((match = take(/^sus(2|4)?/))) { delete tones[3]; tones[match[1] === '2' ? 9 : 11] = match[1] === '2' ? 14 : 17; }
    else if ((match = take(/^add(9|11|13|6|2|4)/))) {
      const n = {2: 9, 4: 11, 6: 13}[match[1]] ?? Number(match[1]);
      tones[n] = {9: 14, 11: 17, 13: 21}[n];
    }
    else if ((match = take(/^([bs])(5|9|11|13)/))) {
      const n = Number(match[2]), natural = {5: 7, 9: 14, 11: 17, 13: 21}[n];
      // A second alteration of the ninth (7b9s9) keeps both colours.
      if (n === 9 && tones[9] !== undefined && tones[9] !== 14) tones[10] = natural + (match[1] === 'b' ? -1 : 1);
      else tones[n] = natural + (match[1] === 'b' ? -1 : 1);
    }
    else if (take(/^alt/)) { tones[7] ??= 10; tones[5] = 8; tones[9] = 13; tones[10] = 15; }
    else if (take(/^no3/)) delete tones[3];
    else if (take(/^no5/)) delete tones[5];
    else throw new RangeError('Unknown chord quality in ' + symbol);
  }
  return tones;
}

// The seven-note scale a line can use over this chord. Stated chord tones win;
// the remaining steps come from the key when it offers one, so Dm7 in C reads
// Dorian, Em7 Phrygian and Fmaj7 Lydian without being told.
function chordScale(root, tones, key) {
  const inKey = semis => key.steps.some(step => mod(key.tonic + step - root, 12) === mod(semis, 12));
  const choose = (stated, candidates) => stated !== undefined ? mod(stated, 12)
    : candidates.find(inKey) ?? candidates[0];
  const third = choose(tones[3], tones[11] !== undefined && tones[3] === undefined ? [mod(tones[11], 12)] : [4, 3]);
  const minor = third === 3;
  const seventh = choose(tones[7], minor ? [10, 11] : [11, 10]);
  const dominant = !minor && seventh === 10;
  const scale = [
    0,
    choose(tones[9], dominant || !minor ? [2, 1] : [2, 1]),
    third,
    choose(tones[11], minor ? [5, 6] : [5, 6]),
    choose(tones[5], [7, 6, 8]),
    choose(tones[13], minor ? [9, 8] : [9, 8]),
    seventh
  ];
  // Keep the steps ascending when an altered tone collides with its neighbour.
  for (let i = 1; i < 7; i++) if (scale[i] <= scale[i - 1]) scale[i] = Math.min(11, scale[i - 1] + 1);
  return scale;
}

/** Chord-frame degree → semitones above the chord root. Degrees past 7 continue upward. */
export const chordDegreeSemitones = (chord, degree) => degreeSemitones(chord.scale, degree);

export function displayChord(chord, flat = true) {
  const quality = chord.quality.replace(/^maj|^M(?=\d)/, 'maj').replace(/m7b5|h7|h/, 'ø7').replace(/dim|o(?=7|$)/, '°')
    .replace(/aug/, '+').replace(/b(?=\d)/g, '♭').replace(/(?<![a-z])s(?=\d)/g, '♯');
  // The root keeps the spelling it was written with; the bass is spelled from the root (E7/G♯, not E7/A♭).
  const root = chord.spelled ? chord.spelled[0] + (chord.spelled[1] === 'b' ? '♭' : chord.spelled[1] === 's' ? '♯' : '') : displayPitchClass(chord.root, flat);
  let bass = '';
  if (chord.bass !== chord.root) {
    const interval = mod(chord.bass - chord.root, 12), steps = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][interval];
    const letter = 'CDEFGAB'[('CDEFGAB'.indexOf(root[0]) + steps) % 7], off = mod(chord.bass - letters[letter] + 6, 12) - 6;
    bass = '/' + (Math.abs(off) <= 1 ? letter + ['♭', '', '♯'][off + 1] : displayPitchClass(chord.bass, flat));
  }
  return root + quality + bass;
}

/** Whether a key reads more naturally with flats (F, Bb, D minor…) than sharps (G, D, E minor…). */
export function prefersFlats(key) {
  const offset = {maj: 0, dor: 2, phr: 4, lyd: 5, mix: 7, min: 9, loc: 11, hm: 9, mm: 9, mpent: 9, blues: 9, phd: 4}[key.scale] ?? 0;
  return ![7, 2, 9, 4, 11, 6].includes(mod(key.tonic - offset, 12));
}

// ---------------------------------------------------------------------------
// Voicing

const voicingStyles = ['close', 'open', 'shell', 'rootless', 'quartal', 'power', 'triad', 'full', 'cluster', 'guitar'];
export {voicingStyles};

// The pitch classes a hand plays, most important first, for a given style.
function voicingClasses(chord, style, count) {
  const t = chord.tones, pc = n => mod(chord.root + n, 12);
  const third = t[3] ?? t[11] ?? t[9], fifth = t[5], seventh = t[7] ?? t[13];
  // The highest extension is the one the symbol was written for: the 13 of a 13 chord, the 9 of a 9.
  const colours = [t[13] !== seventh ? t[13] : undefined, t[11] !== third ? t[11] : undefined, t[9], t[10]]
    .filter(n => n !== undefined);
  let order;
  switch (style) {
    case 'power': order = [0, fifth ?? 7]; break;
    case 'triad': order = [third, 0, fifth].filter(n => n !== undefined); break;
    case 'shell': order = [third, seventh ?? fifth, 0, ...colours].filter(n => n !== undefined); break;
    case 'rootless': {
      // The root is left to the bass; it returns only when the chord has too few other notes to stand.
      order = [third, seventh, ...colours, fifth].filter(n => n !== undefined);
      if (order.length < Math.max(3, count)) order.push(0);
      break;
    }
    case 'quartal': {
      // Stack fourths from the chord scale starting on the third or the root.
      const scale = chord.scale, start = t[3] !== undefined ? 2 : 0;
      order = Array.from({length: Math.max(3, count)}, (_, i) => scale[mod(start + 3 * i, 7)]);
      break;
    }
    case 'cluster': order = [third, t[9] ?? chord.scale[1], seventh ?? fifth, 0, fifth].filter(n => n !== undefined); break;
    // Third and seventh name the chord, then its highest colour, then the root; the fifth is the first to go.
    default: order = [third, seventh, colours[0], 0, ...colours.slice(1), fifth].filter(n => n !== undefined);
  }
  const classes = [];
  for (const n of order) {
    const value = pc(n);
    if (!classes.includes(value)) classes.push(value);
    if (classes.length === count) break;
  }
  return classes;
}

/**
 * Voice a chord near a previous hand. Each new hand takes the placement that
 * moves the least, keeps the top line smooth and stays out of the mud.
 */
export function voiceChord(chord, {style = 'close', count = 4, center = 60, previous = null, low = 36, high = 96, avoid = null} = {}) {
  if (style === 'guitar') {
    const strings = clamp(Math.round(count) || 1, 1, 6);
    const upper = chord.bass === chord.root && (strings === 3 || (strings === 2 && chord.tones[7] !== undefined));
    const classes = voicingClasses(chord, upper ? 'rootless' : 'close', upper ? 4 : 5);
    // Keep a written alteration of the fifth ahead of a second colour.
    const fifth = chord.tones[5];
    if (classes.length === 5 && fifth !== undefined && fifth !== 7) {
      const pc = mod(chord.root + fifth, 12);
      if (!classes.includes(pc)) classes[4] = pc;
    }
    const held = avoid?.length ? [...new Set(avoid)] : null;
    // A sparse chord may run out of playable strings. Keep the sounding
    // notes on the fretboard even when the request asks for more.
    for (let n = strings; n; n--) {
      let best, bestCost = Infinity;
      for (const {hand, cost} of guitarGrips(classes, chord.root, chord.bass, n)) {
        if (cost >= bestCost) break;
        if (hand[0] < low || hand.at(-1) > high) continue;
        // Guide tones move by small steps. Let a strum move as a unit
        // to keep its bass and top string in the requested register.
        const distance = Math.abs((hand[0] + hand.at(-1)) / 2 - center);
        const move = voicingCost(hand, previous, center, 5 * n);
        let score = cost + (n > 3 ? .3 * move + distance : move + .2 * distance);
        score += .15 * Math.max(0, distance - 5) ** 2;
        if (held && score < bestCost) score += clashCost(hand, held);
        if (score < bestCost) { bestCost = score; best = hand; }
      }
      if (best) return best.slice();
    }
    return [40 + mod(chord.bass - 40, 12)];
  }
  const classes = voicingClasses(chord, style, style === 'power' ? 2 : count);
  if (style === 'power') {
    const root = nearest(chord.root, center - 7);
    return [root, root + mod((chord.tones[5] ?? 7), 12), root + 12].slice(0, Math.max(2, Math.min(3, count)));
  }
  if (style === 'full') {
    // Root at the bottom, then the chord stacked upward: a strummed or two-handed shape.
    const root = nearest(chord.bass, center - 12);
    const upper = voicingClasses(chord, 'close', Math.max(3, count - 1));
    const hand = [root];
    let floor = root + 4;
    for (const pc of orderAbove(upper, mod(chord.root + (chord.tones[5] ?? 7), 12))) {
      const pitch = floor + mod(pc - floor, 12);
      hand.push(pitch);
      floor = pitch + 2;
    }
    return hand.slice(0, count);
  }
  const span = style === 'open' ? 19 : style === 'quartal' ? 17 : style === 'cluster' ? 9 : 12;
  let best = null, bestCost = Infinity;
  for (let rotation = 0; rotation < classes.length; rotation++) {
    for (let base = center - 14; base <= center + 2; base++) {
      if (mod(base, 12) !== classes[rotation]) continue;
      const hand = stack(classes, rotation, base, style);
      if (hand[0] < low || hand.at(-1) > high) continue;
      const cost = voicingCost(hand, previous, center, span) + (avoid ? clashCost(hand, avoid) : 0);
      if (cost < bestCost) { bestCost = cost; best = hand; }
    }
  }
  return best ?? stack(classes, 0, nearest(classes[0], center - 6), style);
}

const nearest = (pc, target) => target + mod(pc - target + 6, 12) - 6;
function orderAbove(classes, first) {
  const index = classes.indexOf(first);
  return index < 0 ? classes : [...classes.slice(index), ...classes.slice(0, index)];
}
function stack(classes, rotation, base, style) {
  // The closest position: every other class sits within the octave above the lowest.
  const hand = [base, ...classes.filter((_, i) => i !== rotation)
    .map(pc => base + (mod(pc - base, 12) || 12)).sort((a, b) => a - b)];
  // Open position lifts the second voice from the bottom by an octave.
  if (style === 'open' && hand.length >= 3) {
    hand[1] += 12;
    hand.sort((a, b) => a - b);
  }
  // Fourths stay stacked in the order they were chosen.
  if (style === 'quartal') {
    const stacked = [base];
    for (let i = 1; i < classes.length; i++) {
      const pc = classes[(rotation + i) % classes.length];
      stacked.push(stacked.at(-1) + (mod(pc - stacked.at(-1), 12) || 12));
    }
    return stacked;
  }
  return hand;
}
// Another part already holds these pitches in the same chord: a minor second or minor ninth against
// one of them grinds, so a voicing that avoids it is preferred. Doubling a pitch costs nothing.
function clashCost(hand, avoid) {
  let cost = 0;
  for (const pitch of hand) for (const other of avoid) {
    // Pitches both hands share are doublings, not clashes.
    if (avoid.includes(pitch) || hand.includes(other)) continue;
    const gap = Math.abs(pitch - other);
    if (gap % 12 === 1 && gap < 26) cost += gap === 1 ? 12 : 9;
  }
  return cost;
}
function voicingCost(hand, previous, center, span) {
  let cost = 0;
  const middle = (hand[0] + hand.at(-1)) / 2;
  cost += Math.abs(middle - center) * .55;
  cost += Math.max(0, hand.at(-1) - hand[0] - span) * 1.5;
  // Seconds and thirds low in the hand blur; so does a minor ninth against the top.
  for (let i = 1; i < hand.length; i++) {
    const gap = hand[i] - hand[i - 1];
    if (hand[i - 1] < 52 && gap < 5) cost += (5 - gap) * (52 - hand[i - 1]) * .22;
    if (gap === 1) cost += 6;
  }
  // A minor ninth anywhere in the hand grinds; against the top voice most of all.
  for (let i = 0; i < hand.length - 1; i++) for (let j = i + 1; j < hand.length; j++) if (hand[j] - hand[i] === 13) cost += j === hand.length - 1 ? 5 : 3;
  if (previous?.length) {
    const size = Math.min(hand.length, previous.length);
    for (let i = 0; i < size; i++) {
      const from = previous[Math.round(i * (previous.length - 1) / Math.max(1, size - 1))];
      const to = hand[Math.round(i * (hand.length - 1) / Math.max(1, size - 1))];
      cost += Math.abs(to - from) * (i === size - 1 ? 1.4 : 1);
    }
  }
  return cost;
}

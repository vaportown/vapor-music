// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseChord, mod} from '../track/theory.mjs';
import {periodHarmony, periodHarmonies} from './classical.mjs';

// Writing harmony. A section's chords come from one of a few ways of thinking
// about harmony, chosen by the style:
//   loop        a four-chord cycle, as in house, trap, lo-fi and most pop
//   functional  phrases that leave home, gather, and cadence (folk, chamber, city pop)
//   jazz        chains of ii–V motion with substitutions
//   modal       a vamp on one or two chords that keeps the mode's colour (techno, dub, minimal)
//   mediant     slow cinematic motion by thirds and borrowed chords
// and then decorated with the moves that make harmony feel written rather than
// picked: a secondary dominant before an arrival, a borrowed iv before home, a
// tritone substitute, a passing diminished chord, a pedal under moving chords,
// a split last bar that turns back to the top. Everything is written as Roman
// numerals, so a scene can change key and keep its harmony.

const numeralRe = /^([bs]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*?)(?:_(.+))?$/;
const numeralSemis = {i: 0, ii: 2, iii: 4, iv: 5, v: 7, vi: 9, vii: 11};
const upper = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function readNumeral(symbol) {
  const m = numeralRe.exec(symbol);
  if (!m) return null;
  const lower = m[2] === m[2].toLowerCase();
  return {acc: m[1], numeral: m[2].toUpperCase(), minor: lower, quality: m[3], bass: m[4] ?? null,
    semis: mod(numeralSemis[m[2].toLowerCase()] + (m[1] === 'b' ? -1 : m[1] === 's' ? 1 : 0), 12)};
}
export const writeNumeral = ({acc = '', numeral, minor, quality = '', bass = null}) => acc + (minor ? numeral.toLowerCase() : numeral) + quality + (bass ? '_' + bass : '');

// The numeral spelled for each semitone above the tonic, preferring flats as most modal writing does.
const spell = ['I', 'bII', 'II', 'bIII', 'III', 'IV', 'sIV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
const chordOn = (semis, kind) => {
  const name = spell[mod(semis, 12)], acc = name.length > 1 && /^[bs]/.test(name) ? name[0] : '', numeral = acc ? name.slice(1) : name;
  const minor = kind === 'm' || kind === 'm7' || kind === 'dim' || kind === 'm7b5';
  const quality = {M: '', m: '', '7': '7', M7: 'maj7', m7: '7', dim: 'dim', m7b5: 'm7b5', sus: 'sus'}[kind] ?? '';
  return writeNumeral({acc, numeral, minor, quality});
};

// The diatonic chords of each mode family, as [semitones, kind, function]. Function: T tonic, t tonic substitute, S predominant, D dominant.
const diatonic = {
  maj: [[0, 'M', 'T'], [2, 'm', 'S'], [4, 'm', 't'], [5, 'M', 'S'], [7, 'M', 'D'], [9, 'm', 't'], [11, 'dim', 'D']],
  lyd: [[0, 'M', 'T'], [2, 'M', 'S'], [4, 'm', 't'], [7, 'M', 'D'], [9, 'm', 't'], [11, 'm', 'S']],
  mix: [[0, 'M', 'T'], [2, 'm', 'S'], [5, 'M', 'S'], [7, 'm', 'D'], [10, 'M', 'D'], [9, 'm', 't']],
  min: [[0, 'm', 'T'], [3, 'M', 't'], [5, 'm', 'S'], [8, 'M', 'S'], [10, 'M', 'D'], [7, 'm', 'D'], [2, 'm7b5', 'S']],
  dor: [[0, 'm', 'T'], [2, 'm', 'S'], [3, 'M', 't'], [5, 'M', 'S'], [7, 'm', 'D'], [10, 'M', 'D']],
  phr: [[0, 'm', 'T'], [1, 'M', 'D'], [3, 'M', 't'], [5, 'm', 'S'], [8, 'M', 'S'], [10, 'm', 'D']],
  hm: [[0, 'm', 'T'], [3, 'M', 't'], [5, 'm', 'S'], [8, 'M', 'S'], [7, 'M', 'D'], [2, 'm7b5', 'S'], [11, 'dim', 'D']]
};
const familyOf = scale => diatonic[scale] ? scale : ['mm', 'blues', 'mpent', 'loc'].includes(scale) ? 'min' : ['pelog', 'hira', 'insen', 'yo', 'ryukyu', 'pent', 'hmaj'].includes(scale) ? null : 'maj';

// Moves between functions: how strongly each pulls to each.
const pulls = {
  T: {S: .42, t: .26, D: .2, T: .06},
  t: {S: .5, D: .2, t: .16, T: .1},
  S: {D: .46, T: .18, S: .16, t: .14},
  D: {T: .58, t: .26, S: .12}
};

function weighted(r, entries) {
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let x = r() * total;
  for (const [value, weight] of entries) if ((x -= weight) <= 0) return value;
  return entries.at(-1)[0];
}

/**
 * Add colour to a bare chord: sevenths, ninths and beyond, as much as `ext` (0–3) allows.
 * With the key's scale, only extensions the key holds are added, so bVII in minor takes a
 * dominant seventh and IV in Lydian may take a sharp eleventh. A chord that is already
 * chromatic (a secondary dominant) keeps its dominant colours.
 */
export function colour(symbol, ext, r, steps = null) {
  const n = readNumeral(symbol);
  if (!n || n.quality && !/^(7|maj7|m7|)$/.test(n.quality)) return symbol;
  const pick = list => list[Math.min(list.length - 1, Math.floor(r() * list.length))];
  const inKey = semis => !steps || steps.includes(mod(n.semis + semis, 12));
  const dominant = n.quality === '7' && !n.minor || (!n.minor && n.numeral === 'V' && !n.acc && !inKey(11));
  if (ext <= 0) return writeNumeral({...n, quality: dominant && n.quality === '7' ? '7' : ''});
  let options;
  if (n.minor) {
    const seventh = inKey(10), ninth = inKey(2), eleventh = inKey(5);
    options = ext === 1 ? ['', seventh ? '7' : ''] : ext === 2 ? [seventh ? '7' : '', seventh && ninth ? '9' : '7', seventh && eleventh ? '11' : '7'] : [seventh && ninth ? '9' : '7', seventh && eleventh ? '11' : '9', '7'];
    if (!seventh) options = options.map(q => q && !inKey(10) ? (inKey(2) ? 'add9' : '') : q);
  } else if (dominant) {
    const tension = ext >= 3;
    options = ext === 1 ? ['7'] : ext === 2 ? ['7', '9', '13', '9sus'] : tension ? ['13', '9', '7b9', '13sus', '7s9'] : ['9', '13'];
    // Keep a chromatic dominant's ninth and thirteenth in the key when it can.
    if (steps) options = options.filter(q => !/9|13/.test(q) || q === '7b9' || q === '7s9' || (q.includes('13') ? inKey(9) : inKey(2))).concat('7');
  } else {
    const maj7 = inKey(11), dom7 = inKey(10), ninth = inKey(2), sixth = inKey(9), sharp11 = inKey(6);
    if (maj7) options = ext === 1 ? ['', 'maj7', ninth ? 'add9' : ''] : ext === 2 ? ['maj7', ninth ? 'maj9' : 'maj7', sixth ? '6' : 'maj7', ninth ? 'add9' : ''] : [ninth ? 'maj9' : 'maj7', sixth && ninth ? '69' : 'maj7', sharp11 ? 'maj7s11' : 'maj9'];
    else if (dom7) options = ext === 1 ? ['', ninth ? 'add9' : ''] : ext === 2 ? ['7', ninth ? '9' : '7', ninth ? 'add9' : '', sixth ? '6' : ''] : [ninth ? '9' : '7', ninth && sixth ? '13' : '7', ninth ? '9sus' : '7sus'];
    else options = ['', ninth ? 'add9' : 'sus2'];
  }
  const quality = pick(options.length ? options : ['']);
  return writeNumeral({...n, quality: quality.replace(/^m(?=\d|$)/, '')});
}

// A pool of loops beyond the style's own, by mode family. Written bare; colour comes later.
const extraLoops = {
  maj: ['I,V,vi,IV', 'vi,IV,I,V', 'I,vi,IV,V', 'IV,I,V,vi', 'I,iii,vi,IV', 'IV,V,iii,vi', 'I,IV,vi,V', 'vi,V,IV,V', 'I,V,IV,IV', 'IV,iv,I,I', 'I,bVII,IV,I', 'ii,V,I,vi', 'I,III7,vi,IV', 'IV,V,vi,vi', 'I,vi,ii,V'],
  min: ['i,bVI,bIII,bVII', 'i,bVII,bVI,bVII', 'i,iv,bVII,bIII', 'i,bVI,iv,V', 'bVI,bVII,i,i', 'i,v,bVI,bIII', 'i,bIII,bVII,iv', 'iv,i,bVII,bVI', 'i,i,bVI,V', 'i,bVI,bVII,i', 'bVI,bIII,bVII,i', 'i,iv,bVI,V'],
  dor: ['i,IV,i,IV', 'i,ii,bIII,IV', 'i,bVII,IV,i', 'i,IV,bVII,i', 'ii,i,ii,i', 'i,bIII,IV,IV'],
  mix: ['I,bVII,IV,I', 'I,v,IV,I', 'I,bVII,v,IV', 'IV,bVII,I,I'],
  lyd: ['I,II,I,II', 'I,II,vii,I', 'I,II,iii,II'],
  phr: ['i,bII,i,bII', 'i,bII,bIII,bII', 'i,bVII,bVI,bII'],
  hm: ['i,iv,V,i', 'i,bVI,V,V', 'i,iv,bVI,V']
};

/** Make one of a style's loops its own: rotate it, swap a chord for a relative, borrow, split a bar. */
function mutateLoop(loop, family, r, complexity) {
  let bars = loop.split(',');
  const roll = () => r() < .35 + .4 * complexity;
  // Rotation: start the cycle somewhere else.
  if (bars.length === 4 && r() < .3) { const k = 1 + Math.floor(r() * 3); bars = [...bars.slice(k), ...bars.slice(0, k)]; }
  // Relative substitution: a chord a third away sharing two notes.
  if (roll()) {
    const i = Math.floor(r() * bars.length), n = readNumeral(bars[i].split('.')[0]);
    if (n && !n.acc) {
      const swaps = family === 'maj' || family === 'lyd' || family === 'mix'
        ? {I: 'vi', IV: 'ii', V: 'iii', VI: 'IV', II: 'IV', III: 'V'} : {I: 'bIII', IV: 'bVI', V: 'bVII', III: 'I', VI: 'IV'};
      const to = swaps[n.numeral];
      if (to && i > 0) bars[i] = to;
    }
  }
  // Borrow: in major, IV becomes iv in the bar before home; in minor, v becomes V.
  if (r() < .25 + .3 * complexity) {
    const last = bars.length - 1;
    if ((family === 'maj' || family === 'mix') && /^IV/.test(bars[last])) bars[last] = 'IV.iv';
    else if ((family === 'min' || family === 'dor') && /^(v|bVII)/.test(bars[last])) bars[last] = bars[last].split('.')[0] + '.V7';
  }
  return bars.join(',');
}

// Dominant of a target chord, as a numeral against the key: V7/ii is VI7, V7/IV is I7, V7/V is II7, V7/vi is III7.
function secondaryOf(target) {
  const n = readNumeral(target);
  if (!n) return null;
  return chordOn(n.semis + 7, '7');
}
function tritoneOf(target) {
  const n = readNumeral(target);
  if (!n) return null;
  return chordOn(n.semis + 1, '7');
}

/**
 * Write the chords for a section, one string per bar (two chords in a bar are joined with `.`).
 *   scale       the key's scale name (maj, min, dor…)
 *   lang        {kind, ext, loops, away, colourful} from the style's harmonic language
 *   role        intro | verse | chorus | bridge | break | drop | outro
 *   bars        4, 8, 16
 *   from        a progression to vary instead of writing a new one
 *   mood        the intent's mood axes
 */
export function writeHarmony({scale, steps = null, lang, role = 'verse', bars = 8, r, mood = {}, from = null}) {
  const family = familyOf(scale);
  const complexity = Math.max(0, Math.min(1, .5 + .5 * (mood.complexity ?? 0)));
  const tension = Math.max(0, Math.min(1, .5 + .5 * (mood.tension ?? 0)));
  const ext = Math.max(0, Math.min(3, Math.round(lang.ext + (mood.complexity ?? 0) * 1.2 + (mood.warmth ?? 0) * .3)));
  // The concert periods think in their own phrases and cadences.
  if (family && periodHarmonies.has(lang.kind)) return periodHarmony({kind: lang.kind, family, role, bars, r});
  if (!family) return Array.from({length: bars}, (_, i) => lang.loops?.[0]?.split(',')[i % (lang.loops?.[0]?.split(',').length || 1)] ?? 'isus2');
  let kind = lang.kind;
  if (role === 'bridge' && kind === 'modal') kind = r() < .5 ? 'loop' : 'modal';
  let unit;
  if (from) unit = varyProgression(from, family, r, complexity);
  else if (kind === 'jazz') unit = jazzPhrase(family, r, complexity, bars);
  else if (kind === 'functional') unit = functionalPhrase(family, r, complexity, bars, role);
  else if (kind === 'modal') unit = modalVamp(family, lang, r, complexity, role);
  else if (kind === 'mediant') unit = mediantPhrase(family, r, complexity, role);
  else unit = loopPhrase(family, lang, r, complexity, role);
  // Fill to length: repeat the unit; a second half may answer the first with a new cadence.
  const out = [];
  while (out.length < bars) out.push(...unit);
  out.length = bars;
  if (bars >= 8 && unit.length <= bars / 2 && kind !== 'modal') {
    // The answer: the last bar of the phrase turns back home or toward the next section.
    const turn = cadenceBar(family, role, r, complexity);
    if (turn && r() < .6 + .3 * complexity) out[bars - 1] = turn;
  }
  // Decorate: secondary dominants, tritone substitutes, passing chords, pedals.
  decorate(out, family, r, complexity, tension, kind, role);
  // Each chord takes its colour once, so a loop sounds the same each time round; the last bar may differ.
  const coloured = new Map();
  const tint = chord => { if (!coloured.has(chord)) coloured.set(chord, colour(chord, kind === 'jazz' ? Math.max(2, ext) : ext, r, steps)); return coloured.get(chord); };
  return out.map(bar => bar.split('.').map(tint).join('.'));
}

function loopPhrase(family, lang, r, complexity, role) {
  const major = family === 'maj' || family === 'lyd' || family === 'mix';
  // A loop is in the key's family when its home chord is: an uppercase I for major modes, lowercase i for minor ones.
  const fits = loop => { const first = loop.split(',').map(bar => readNumeral(bar.split('.')[0])); return first.some(n => n && n.semis === 0 && !n.acc) ? first.some(n => n && n.semis === 0 && !n.acc && n.minor !== major) : first.every(n => !n || (major ? !n.minor || n.numeral !== 'I' : true)) && !(major && first.some(n => n && n.acc === 'b' && ['III', 'VI'].includes(n.numeral))); };
  const own = ((role === 'bridge' || role === 'break' ? lang.away : lang.loops) ?? []).filter(fits);
  const extra = extraLoops[family] ?? extraLoops.maj;
  // Mostly the style's own vocabulary; sometimes a common loop of the mode, made the style's by colour.
  const moving = own.filter(loop => new Set(loop.split(',')).size > 1);
  const pool = moving.length && r() > .12 ? moving : own;
  // A style with few loops in this mode borrows the mode's common loops more often, so takes differ.
  const ownShare = pool.length >= 3 ? .72 : pool.length === 2 ? .55 : .4;
  const base = pool.length && r() < ownShare ? pool[Math.floor(r() * pool.length)] : extra[Math.floor(r() * extra.length)];
  const stripped = base.split(',').map(bar => bar.split('.').map(strip).join('.')).join(',');
  let bars = mutateLoop(stripped, family, r, complexity).split(',');
  // Chorus: often starts away from the tonic for lift.
  if (role === 'chorus' && bars.length === 4 && /^(I|i)$/.test(bars[0]) && r() < .45) { const k = 1 + Math.floor(r() * 3); bars = [...bars.slice(k), ...bars.slice(0, k)]; }
  return bars;
}

function functionalPhrase(family, r, complexity, bars, role) {
  const chords = diatonic[family];
  const byFunction = fn => chords.filter(c => c[2] === fn);
  const length = bars >= 8 ? 8 : 4;
  const out = [];
  let fn = role === 'chorus' && r() < .5 ? 'S' : 'T';
  for (let i = 0; i < length; i++) {
    const last = i === length - 1, half = i === length / 2 - 1;
    if (i === 0 && role !== 'chorus') fn = 'T';
    else if (last) fn = role === 'bridge' ? 'D' : r() < .78 ? 'T' : 't';
    else if (i === length - 2) fn = r() < .82 ? 'D' : 'S';
    else if (half) fn = r() < .55 ? 'D' : 'S';
    else if (i > 0) fn = weighted(r, Object.entries(pulls[fn]));
    const options = byFunction(fn).filter(c => c[1] !== 'dim' || complexity > .6);
    const [semis, kind] = options[Math.floor(r() * options.length)] ?? chords[0];
    let chord = chordOn(semis, kind);
    if (fn === 'D' && family !== 'mix' && semis === 7 && (family === 'min' || family === 'dor')) chord = 'V';   // the raised leading tone at a cadence
    // Avoid a chord repeating unless it is the tonic held across a bar line.
    if (out.length && strip(out.at(-1)) === chord && fn !== 'T') {
      const others = options.filter(c => chordOn(c[0], c[1]) !== chord);
      if (others.length) { const [s2, k2] = others[Math.floor(r() * others.length)]; chord = chordOn(s2, k2); }
    }
    out.push(chord);
  }
  // Harmonic rhythm: the bar before a cadence often moves twice as fast.
  if (r() < .35 + .4 * complexity) {
    const i = length - 2, n = readNumeral(out[i]);
    if (n && n.numeral === 'V') out[i] = (family === 'maj' || family === 'lyd' || family === 'mix' ? 'ii' : 'iim7b5') + '.' + out[i];
    else if (n && (n.numeral === 'IV' || n.numeral === 'II')) out[i] = out[i] + '.V';
  }
  return out;
}

function jazzPhrase(family, r, complexity, bars) {
  const major = family !== 'min' && family !== 'dor' && family !== 'phr' && family !== 'hm';
  const forms = major
    ? [['Imaj7', 'vi7', 'ii7', 'V7'], ['Imaj7', 'VI7', 'ii7', 'V7'], ['iii7', 'VI7', 'ii7', 'V7'], ['Imaj7', 'I7', 'IVmaj7', 'ivm6'], ['ii7', 'V7', 'Imaj7', 'Imaj7'], ['Imaj7', 'sIdim7', 'ii7', 'sIIdim7'],
      ['IVmaj7', 'bVII7', 'Imaj7', 'VI7'], ['ii7', 'V7', 'iii7', 'VI7'], ['Imaj7', 'bIIIdim7', 'ii7', 'V7']]
    : [['im7', 'iim7b5.V7', 'im7', 'iim7b5.V7'], ['im7', 'ivm7', 'bVII7', 'bIIImaj7'], ['bVImaj7', 'iim7b5.V7', 'im7', 'im7'], ['im7', 'im7', 'iv7', 'bVII7'], ['im9', 'bVImaj7', 'iim7b5', 'V7b9']];
  const first = forms[Math.floor(r() * forms.length)], second = forms[Math.floor(r() * forms.length)];
  const out = bars >= 8 ? [...first, ...second] : [...first];
  // End the phrase with a turnaround: ii–V back to the top.
  if (bars >= 8) out[out.length - 1] = major ? (r() < .5 ? 'ii7.V7' : 'iii7.VI7') : 'iim7b5.V7';
  return out;
}

function modalVamp(family, lang, r, complexity, role) {
  const own = lang.loops ?? [];
  const short = own.filter(loop => new Set(loop.split(',')).size <= 2);
  if (short.length && r() < .6) {
    const base = short[Math.floor(r() * short.length)].split(',');
    return base.length >= 4 ? base : [...base, ...base, ...base, ...base].slice(0, 4);
  }
  const home = family === 'maj' || family === 'lyd' || family === 'mix' ? 'I' : 'i';
  const colour = {dor: ['IV', 'ii'], phr: ['bII'], lyd: ['II'], mix: ['bVII', 'v'], min: ['bVI', 'iv', 'bVII'], maj: ['IV', 'ii'], hm: ['bVI', 'V']}[family] ?? ['IV'];
  const other = colour[Math.floor(r() * colour.length)];
  const shapes = [[home, home, home, home], [home, home, other, other], [home, other, home, other], [home, home, home, other]];
  const shape = role === 'break' || role === 'bridge' ? [other, other, home, home] : shapes[Math.floor(r() * shapes.length)];
  return shape;
}

function mediantPhrase(family, r, complexity, role) {
  const major = family === 'maj' || family === 'lyd' || family === 'mix';
  const pools = major
    ? [['I', 'bVI', 'IV', 'I'], ['I', 'III', 'vi', 'IV'], ['I', 'bVI', 'bVII', 'I'], ['I', 'vi', 'bVI', 'V'], ['IV', 'I', 'bVI', 'bVII'], ['I', 'bIII', 'IV', 'I']]
    : [['i', 'bVI', 'bIII', 'bVII'], ['i', 'bVI', 'iv', 'V'], ['i', 'III', 'iv', 'i'], ['i', 'bII', 'i', 'V'], ['i', 'v', 'bVI', 'iv'], ['i', 'bIII', 'bVI', 'V'], ['i', 'IV', 'bVI', 'bVII']];
  const shape = pools[Math.floor(r() * pools.length)];
  return role === 'break' ? [shape[0], shape[0], shape[1], shape[1]] : shape;
}

function cadenceBar(family, role, r, complexity) {
  const major = family === 'maj' || family === 'lyd' || family === 'mix';
  if (role === 'bridge') return major ? (r() < .5 ? 'V' : 'IV.V') : (r() < .5 ? 'V' : 'bVI.bVII');
  const options = major ? ['V', 'IV.V', 'ii.V', 'IV.iv', 'bVI.bVII'] : ['V', 'iv.V', 'bVI.bVII', 'bVII', 'iim7b5.V'];
  return options[Math.floor(r() * Math.min(options.length, 2 + Math.round(complexity * 3)))];
}

function strip(symbol) {
  const n = readNumeral(symbol);
  if (!n) return symbol;
  // Keep qualities that define the chord (diminished, half-diminished, dominant on a non-V degree, sus).
  const keep = /^(dim7?|m7b5|sus2?|7(?!.)|5)$/.test(n.quality) && !(n.quality === '7' && n.numeral === 'V' && !n.acc) ? n.quality : '';
  return writeNumeral({...n, quality: keep, bass: null});
}

function decorate(bars, family, r, complexity, tension, kind, role) {
  const major = family === 'maj' || family === 'lyd' || family === 'mix';
  const chance = .12 + .38 * complexity;
  for (let i = 1; i < bars.length; i++) {
    if (bars[i - 1].includes('.') || bars[i].includes('.')) continue;
    const target = readNumeral(bars[i]), before = readNumeral(bars[i - 1]);
    if (!target || !before || target.semis === before.semis) continue;
    // Secondary dominant on the second half of the bar before a minor or subdominant arrival.
    const strongTarget = major ? (!target.acc && ['II', 'III', 'IV', 'V', 'VI'].includes(target.numeral) && (target.minor || ['IV', 'V'].includes(target.numeral))) : ['IV', 'V'].includes(target.numeral) && !target.acc || (target.acc === 'b' && ['VI', 'III'].includes(target.numeral));
    if (kind !== 'modal' && r() < chance * .55 && strongTarget) {
      const sec = secondaryOf(bars[i]);
      if (sec) { bars[i - 1] = bars[i - 1] + '.' + sec; continue; }
    }
    // Tritone substitute for a dominant resolving home, in jazz-leaning languages.
    if ((kind === 'jazz' || complexity > .7) && before.numeral === 'V' && !before.acc && target.numeral === 'I' && r() < .4) {
      bars[i - 1] = tritoneOf(bars[i]);
      continue;
    }
    // A passing diminished chord between I and ii (I – #Idim7 – ii) in major.
    if (major && complexity > .55 && before.numeral === 'I' && target.numeral === 'II' && target.minor && r() < .4) {
      bars[i - 1] = bars[i - 1] + '.sIdim7';
    }
  }
  // A pedal: the tonic held in the bass under the first chords of an intro or a build.
  if ((role === 'intro' || role === 'build') && r() < .35 + .3 * tension) {
    for (let i = 0; i < Math.min(bars.length, 4); i++) {
      if (bars[i].includes('.')) continue;
      const slash = pedalBass(bars[i], family);
      if (slash) bars[i] = slash;
    }
  }
}

// The tonic in the bass under a chord, written as one of the chord's own degrees so a key change carries it.
function pedalBass(symbol, family) {
  const n = readNumeral(symbol);
  if (!n || n.semis === 0) return null;
  const steps = {maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10]}[family === 'maj' || family === 'lyd' || family === 'mix' ? 'maj' : 'min'];
  for (const degree of ['3', '5', '7', '2', '4', '6']) {
    try {
      const chord = parseChord(writeNumeral({...n, bass: degree}), {tonic: 0, steps});
      if (chord.bass === 0) return writeNumeral({...n, bass: degree});
    } catch { /* not a degree this chord has */ }
  }
  return null;
}

/** Vary a progression for a later section: keep its outline, change one or two chords and the last bar. */
export function varyProgression(bars, family, r, complexity) {
  const out = bars.slice();
  const n = out.length;
  const changes = 1 + (r() < complexity ? 1 : 0);
  for (let c = 0; c < changes; c++) {
    const i = Math.floor(r() * n);
    const chord = readNumeral(out[i].split('.')[0]);
    if (!chord || i === 0) continue;
    const swaps = family === 'maj' || family === 'mix' || family === 'lyd'
      ? {I: 'vi', VI: 'IV', IV: 'ii', II: 'IV', V: 'iii', III: 'I'} : {I: 'bIII', III: 'bVI', VI: 'iv', IV: 'bVI', VII: 'v', V: 'bVII'};
    const to = swaps[chord.numeral];
    if (to) out[i] = to;
  }
  return out;
}

/** Pitch classes a chord holds, against a key, for writers that need to know. */
export function chordPitches(symbol, key) {
  try { const chord = parseChord(symbol, key); return {root: chord.root, bass: chord.bass, pcs: Object.values(chord.tones).map(s => mod(chord.root + s, 12)), tones: chord.tones, chord}; }
  catch { return null; }
}

export {familyOf, diatonic, chordOn, upper};

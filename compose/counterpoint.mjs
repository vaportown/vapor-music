import {parseChord, mod} from '../track/theory.mjs';
import {instrument} from '../track/catalog.mjs';
import {readNumeral, writeNumeral, chordOn} from './harmony.mjs';
import {barText, joinBars} from './write.mjs';
import {token} from './motif.mjs';
import {slotsOf} from './meter.mjs';

// Counterpoint. Lines here are written as real pitches (MIDI numbers) on the
// section's step grid, so the writer can hear every interval between voices:
// it keeps strong beats consonant and on the chord, lets passing and
// neighbour notes move by step on weak ones, steers clear of parallel fifths
// and octaves, keeps voices from crossing, resolves the leading tone, and
// prefers contrary motion against the voice it answers. A line is found by a
// small beam search over the notes of a rhythm. Only at the end is each line
// turned back into key degrees (`K` clip text) for the part that plays it,
// so a scene that changes key carries the counterpoint with it.

const DISSONANT = new Set([1, 2, 6, 10, 11]);
const nearest = (pc, target) => target + mod(pc - target + 6, 12) - 6;

// ---- pitch and degree helpers

/** The MIDI pitch a part's `K1` sounds at in a key: what the performer computes, from the catalogue and the part's words. */
export function baseOf(inst, key) {
  const [name, ...words] = inst.split('.');
  const entry = instrument(name);
  let center = entry?.center ?? 60;
  for (const word of words) {
    const reg = /^reg(\d+)$/.exec(word), oct = /^oct(-?\d)$/.exec(word);
    if (reg) center = Number(reg[1]);
    if (oct) center += 12 * Number(oct[1]);
  }
  return nearest(key.tonic, center - 4);
}

/** A pitch as a degree token above a base in a key: `5`, `u3`, `sd4`. */
export function pitchToken(pitch, base, key) {
  const steps = key.steps, L = steps.length, rel = pitch - base;
  let octave = Math.floor(rel / 12), pc = mod(rel, 12), alter = 0;
  let k = steps.indexOf(pc);
  if (k < 0) {
    if (steps.includes(pc - 1)) { k = steps.indexOf(pc - 1); alter = 1; }
    else if (pc + 1 === 12) { k = 0; octave += 1; alter = -1; }
    else if (steps.includes(pc + 1)) { k = steps.indexOf(pc + 1); alter = -1; }
    else { k = steps.findIndex(s => s > pc) - 1; alter = pc - steps[k]; }
  }
  return token(octave * L + k, L, alter > 0 ? 1 : alter < 0 ? -1 : 0);
}

/** A line [{at, len, pitch}] as `K` clip text for a part, bar by bar; notes that cross a bar line are held over it. */
export function lineText(line, {base, key, bars, grid}) {
  const perBar = Array.from({length: bars}, () => []);
  for (const note of line) {
    if (note.at >= bars * grid) continue;
    let at = note.at, left = Math.min(note.len, bars * grid - note.at), first = true;
    const tok = (note.accent ? 'a' : '') + pitchToken(note.pitch, base, key);
    while (left > 0) {
      const bar = Math.floor(at / grid), step = at % grid, len = Math.min(left, grid - step);
      perBar[bar].push({at: step, len, tok: first ? tok : '-'});
      first = false; at += len; left -= len;
    }
  }
  const text = perBar.map(list => barText(list, grid));
  return text.every(bar => bar === '.') ? '.' : 'K' + joinBars(text);
}

const scalePcs = key => key.steps.map(s => mod(key.tonic + s, 12));

/** Move a pitch along the key's scale by `n` steps, keeping any chromatic alteration it has. */
export function stepScale(pitch, n, key) {
  const steps = key.steps, L = steps.length, rel = pitch - key.tonic;
  const octave = Math.floor(rel / 12), pc = mod(rel, 12);
  let k = steps.length - 1;
  while (k > 0 && steps[k] > pc) k--;
  const alter = pc - steps[k];
  const i = octave * L + k + n;
  return key.tonic + 12 * Math.floor(i / L) + steps[mod(i, L)] + alter;
}

// ---- chords on the grid

/** Chord facts for every step of a section: root, bass and pitch classes. */
export function chordMap(chords, key, meter, bars) {
  const grid = meter.grid, out = new Array(bars * grid);
  const cache = new Map();
  let last = null;
  for (let bar = 0; bar < bars; bar++) {
    for (const slot of slotsOf(chords[bar % chords.length], meter)) {
      let chord = cache.get(slot.symbol);
      if (!cache.has(slot.symbol)) {
        try {
          const c = parseChord(slot.symbol, key);
          chord = {symbol: slot.symbol, root: c.root, bass: c.bass, pcs: new Set(Object.values(c.tones).map(t => mod(c.root + t, 12))),
            triad: new Set([c.tones[1], c.tones[3], c.tones[5]].filter(t => t !== undefined).map(t => mod(c.root + t, 12))), third: c.tones[3] !== undefined ? mod(c.root + c.tones[3], 12) : null};
        } catch { chord = null; }
        cache.set(slot.symbol, chord);
      }
      chord ??= last;
      last = chord;
      for (let s = 0; s < slot.len; s++) out[bar * grid + slot.at + s] = chord;
    }
  }
  return out;
}

// ---- rhythms

const cellBank = {
  simple: {slow: [[8], [4, 4], [6, 2], [4]], mid: [[4], [2, 2], [3, 1], [2, 2]], busy: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2]]},
  compound: {slow: [[6], [12], [4, 2]], mid: [[4, 2], [2, 2, 2], [6], [3, 1, 2]], busy: [[2, 2, 2], [2, 1, 1, 2], [1, 1, 1, 1, 2], [1, 1, 2, 2]]}
};

/**
 * A rhythm [{at, len}] for `bars` bars. `activity` 0–1 leans from long notes to running ones.
 * `against` (a line) makes it complementary: it moves where the other holds, and holds where it runs.
 * The last bar ends on a long note when `cadence` is set.
 */
export function rhythmFor({meter, bars, r, activity = .5, against = null, from = 0, cadence = true, finest = 1}) {
  const bank = meter.compound ? cellBank.compound : cellBank.simple, P = meter.pulse, out = [];
  const total = bars * meter.grid;
  const busyAt = against ? beatCounts(against, P, from + total) : null;
  for (let at = from; at < from + total;) {
    const inLast = at >= from + total - meter.grid;
    if (cadence && inLast && (at - from) % meter.grid >= meter.grid / 2 - (meter.pulses === 3 ? P : 0)) {
      out.push({at, len: from + total - at}); break;
    }
    let a = activity;
    // Against another line: move where it holds and hold where it runs, within this voice's own pace.
    if (busyAt) { const n = busyAt[Math.floor(at / P)] ?? 0; a = Math.min(activity + .3, (n >= 3 ? .1 : n === 2 ? .45 : .85) * Math.min(1, activity * 2)); }
    const pool = a < .3 ? bank.slow : a < .65 ? (r() < a ? bank.busy : bank.mid) : (r() < .75 ? bank.busy : bank.mid);
    let cell = pool[Math.floor(r() * pool.length)];
    // A vocal style never runs faster than its finest note: shorter values are merged into pairs.
    if (finest > 1 && cell.some(len => len < finest)) cell = cell.length > 2 ? [finest, finest] : [cell.reduce((x, y) => x + y, 0)];
    const span = cell.reduce((x, y) => x + y, 0);
    // Long cells start on a strong beat and never cross the bar line; any cell stays inside its bar.
    if (span > P && ((at % meter.grid) % (2 * P) !== 0 || at + span > from + total)) cell = [P];
    if ((at % meter.grid) + cell.reduce((x, y) => x + y, 0) > meter.grid) cell = [meter.grid - (at % meter.grid)];
    for (const len of cell) { if (at < from + total) out.push({at, len: Math.min(len, from + total - at)}); at += len; }
  }
  return out;
}
function beatCounts(line, P, total) {
  const counts = new Array(Math.ceil(total / P)).fill(0);
  for (const n of line) if (n.at < total) counts[Math.floor(n.at / P)]++;
  // A held note counts as no motion in the beats it spans.
  return counts;
}

/** Sounding pitch at every step, and onsets, of a line. */
const sounds = new WeakMap();
function soundOf(line, total) {
  const known = sounds.get(line);
  if (known && known.sound.length === total) return known;
  const sound = new Int16Array(total), onset = new Int16Array(total);
  for (const n of line) {
    if (n.at >= total) continue;
    onset[n.at] = n.pitch;
    for (let s = n.at; s < Math.min(total, n.at + n.len); s++) sound[s] = n.pitch;
  }
  sounds.set(line, {sound, onset});
  return {sound, onset};
}

// ---- the line writer

const leapCost = [1.1, 0, 0, .5, .6, 1.2, 7, 1.4, 3.2, 3.4, 9, 9, 2.6];
const bassLeapCost = [1, 0, 0, .5, .5, .6, 7, .6, 3, 3.5, 9, 9, 1.6];

// A table of (pitch, previous pitch) pairs seen at the current note, reused across calls: a stamp marks the live entries.
const pairStamp = new Int32Array(128 * 128), pairSlot = new Int32Array(128 * 128);
let pairEpoch = 0;

/**
 * Write a line over a rhythm against the voices already written.
 *   notes     [{at, len}] the rhythm
 *   chordAt   chordMap() of the section
 *   others    [{line, above, outer, lead}] voices already written; `above` says the other sounds higher
 *   low, high range in MIDI
 *   first     a pitch to begin on (or near), last: 'tonic' | 'chord' | null
 *   bass      writing the lowest voice: roots on strong beats, leaps of fourths and fifths are idiomatic
 * Returns [{at, len, pitch}].
 */
export function writeLine({notes, chordAt, key, meter, others = [], low, high, first = null, last = null, bass = false, outer = false, r, width = 5, fixed = null, contrary = 1}) {
  if (!notes.length) return [];
  const total = chordAt.length, grid = meter.grid;
  const scale = new Set(scalePcs(key)), tonic = key.tonic, lt = mod(tonic - 1, 12);
  const voices = others.filter(o => o.line?.length).map(o => Object.assign({}, o, soundOf(o.line, total)));
  const mid = (low + high) / 2, half = (high - low) / 2;
  const costs = bass ? bassLeapCost : leapCost;
  const allowedCache = new Map();
  const allowed = chord => {
    if (!chord) return scale;
    if (allowedCache.has(chord)) return allowedCache.get(chord);
    const set = new Set(chord.pcs);
    for (const pc of scale) {
      const chromaticNeighbour = (chord.pcs.has(mod(pc + 1, 12)) && !scale.has(mod(pc + 1, 12))) || (chord.pcs.has(mod(pc - 1, 12)) && !scale.has(mod(pc - 1, 12)));
      if (!chromaticNeighbour) set.add(pc);
    }
    allowedCache.set(chord, set);
    return set;
  };
  let beam = [{cost: 0, pitch: null, parent: null, nct: false, at: -1}];
  const N = notes.length;
  for (let k = 0; k < N; k++) {
    const n = notes[k], at = Math.min(n.at, total - 1), chord = chordAt[at];
    const strong = meter.weight(at % grid) >= .7 || n.len >= 2 * meter.pulse;
    const pool = allowed(chord), candidates = [];
    if (fixed?.[k] !== undefined && fixed[k] !== null) candidates.push(fixed[k]);
    else for (let p = low; p <= high; p++) if (pool.has(p % 12)) candidates.push(p);
    // What the other voices do at this note: their pitch now, and their strong onsets while it is held.
    const now = voices.map(o => o.sound[at]);
    const held = [];
    if (n.len > 2) for (const o of voices) for (let s = at + 1; s < Math.min(total, at + n.len); s++) if (o.onset[s] && meter.weight(s % grid) >= .7) held.push(o.onset[s], chordAt[s]);
    // Costs that depend only on the candidate (chord, range, the other voices now, held notes, the cadence) are
    // reckoned once per note; only leaps and parallel motion depend on where the line came from.
    const base = new Float64Array(candidates.length), cts = new Array(candidates.length);
    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i], pc = p % 12, ct = chord ? chord.pcs.has(pc) : true;
      cts[i] = ct;
      let c = 0;
      if (!ct) c += strong ? 7 : .5;
      if (bass && strong && chord && pc !== chord.bass) c += chord.third === pc && !n.cadence ? 1.6 : 4;
      if (k === 0 && first !== null) c += Math.abs(p - first) * 2.5;
      const out = Math.abs(p - mid) - half * .45;
      if (out > 0) c += out * .3;
      for (let v = 0; v < voices.length; v++) {
        const o = voices[v], q = now[v];
        if (!q) continue;
        if (o.above ? p > q : p < q) c += 6;
        if (p === q) c += 3;
        const iv = Math.abs(p - q) % 12;
        // Two notes of a seventh chord may rub (the seventh against the root); anything else that grinds is a fault.
        const chordal = ct && chord && chord.pcs.has(q % 12);
        const diss = DISSONANT.has(iv) ? !chordal || iv === 1 : iv === 5 && (bass || o.bass) && !chordal;
        if (diss) c += strong ? 8 : ct ? 2.5 : 1.4;
      }
      // A held note against other voices' strong onsets.
      for (let h = 0; h < held.length; h += 2) {
        const q2 = held[h], ch = held[h + 1], iv = Math.abs(p - q2) % 12;
        if (DISSONANT.has(iv) && !(iv !== 1 && ch && ch.pcs.has(pc) && ch.pcs.has(q2 % 12))) c += 3;
      }
      if (k === N - 1 && last) {
        if (last === 'tonic') c += pc === tonic ? 0 : chord && chord.root === pc ? 2 : 6;
        else if (chord && !chord.triad.has(pc)) c += 4;
      }
      base[i] = c;
    }
    // A candidate already far costlier than the best one cannot win: no leap or motion bonus closes that gap.
    let floor = Infinity;
    for (let i = 0; i < base.length; i++) if (base[i] < floor) floor = base[i];
    const ceiling = floor + 16;
    // The best of each (pitch, previous pitch) pair, kept as candidates are scored.
    const epoch = ++pairEpoch, unique = [];
    const before = new Array(voices.length);
    for (const state of beam) {
      const lastP = state.pitch, prevP = state.parent?.pitch ?? null;
      // Where each other voice was at this line's previous note, for the motion between the two.
      let moving = false;
      for (let v = 0; v < voices.length; v++) {
        const q = now[v], q0 = state.at >= 0 ? voices[v].sound[state.at] : 0;
        before[v] = q && q0 && q0 !== q ? q0 : 0;
        if (before[v]) moving = true;
      }
      const pd = prevP !== null && lastP !== null ? lastP - prevP : 0, apd = Math.abs(pd);
      const leading = lastP !== null && lastP % 12 === lt && chord && chord.root === tonic;
      for (let i = 0; i < candidates.length; i++) {
        const p = candidates[i], ct = cts[i];
        if (base[i] > ceiling) continue;
        // Leaps beyond an octave are never taken (they cost more than any line can repay).
        if (lastP !== null && Math.abs(p - lastP) > 12 && candidates.length > 1) continue;
        let c = state.cost + base[i];
        if (lastP !== null) {
          const d = p - lastP, ad = Math.abs(d);
          c += ad > 12 ? 20 : costs[ad];
          if (ad > 4 && n.len < meter.pulse) c += 1.5;
          if (ad === 0 && n.len < meter.pulse && !bass) c += 1.4;
          if (!ct && ad > 2) c += 4;
          if (state.nct && ad > 2) c += 4;
          if (state.nct && ad === 0) c += 2;
          if (prevP !== null) {
            if (apd >= 5 && Math.sign(pd) === Math.sign(d)) c += 2.5;
            else if (apd >= 5 && ad <= 2) c -= .5;
            if (apd >= 3 && ad >= 3 && Math.sign(pd) === Math.sign(d)) c += 1.5;
            // A line that only rocks between two notes goes nowhere.
            if (p === prevP && ad > 0 && !bass) c += apd >= 3 ? 1.2 : .6;
          }
          // The leading tone rises to the tonic over a tonic chord.
          if (leading) c += d === 1 ? -.8 : outer ? 3 : 1.2;
          // Parallel fifths and octaves, and contrary motion against the lead.
          if (moving && ad) for (let v = 0; v < voices.length; v++) {
            const q0 = before[v];
            if (!q0) continue;
            const o = voices[v], q = now[v];
            if (Math.sign(d) === Math.sign(q - q0)) {
              const i0 = Math.abs(lastP - q0) % 12, i1 = Math.abs(p - q) % 12;
              if ((i1 === 0 || i1 === 7) && i0 === i1) c += 14;
              else if ((i1 === 0 || i1 === 7) && outer && o.outer && ad > 2) c += 2;
              else if (o.lead) c += .6 * contrary;
            } else if (o.lead) c -= .3 * contrary;
          }
        }
        c += r() * .3;
        const id = p * 128 + (lastP ?? 0);
        if (pairStamp[id] !== epoch) { pairStamp[id] = epoch; pairSlot[id] = unique.length; unique.push({cost: c, pitch: p, parent: state, nct: !ct, at}); }
        else { const o = unique[pairSlot[id]]; if (c < o.cost) { o.cost = c; o.parent = state; o.nct = !ct; } }
      }
    }
    // Should pruning ever leave nothing, every state keeps its cheapest candidate so the line goes on.
    if (!unique.length) for (const state of beam) {
      let best = 0;
      for (let i = 1; i < candidates.length; i++) if (base[i] < base[best]) best = i;
      unique.push({cost: state.cost + base[best] + 20, pitch: candidates[best], parent: state, nct: !cts[best], at});
    }
    // The cheapest pairs make the beam.
    beam = [];
    for (const s of unique) {
      if (beam.length === width && s.cost >= beam[width - 1].cost) continue;
      let j = beam.length < width ? beam.length : width - 1;
      while (j > 0 && beam[j - 1].cost > s.cost) { if (j < width) beam[j] = beam[j - 1]; j--; }
      beam[j] = s;
    }
  }
  const pitches = [];
  for (let s = beam[0]; s && s.pitch !== null; s = s.parent) pitches.push(s.pitch);
  pitches.reverse();
  return notes.map((n, i) => ({at: n.at, len: n.len, pitch: pitches[i]}));
}

/**
 * Copy a line into another place: shifted in time, moved by `semis` (exact) or `steps` (along the scale),
 * mirrored or stretched, then fitted: strong notes that would clash with the chord or another voice step aside.
 */
export function fitCopy(source, {shift = 0, semis = 0, steps = 0, invert = false, scale = 1, chordAt, key, meter, others = [], low, high, strict = false, end = Infinity}) {
  if (!source.length) return [];
  const total = Math.min(chordAt.length, end), axis = source[0].pitch, grid = meter.grid;
  const voices = others.filter(o => o.line?.length).map(o => ({...o, ...soundOf(o.line, chordAt.length)}));
  const t0 = source[0].at;
  const out = [];
  for (const n of source) {
    const at = shift + t0 + Math.round((n.at - t0) * scale), len = Math.max(1, Math.round(n.len * scale));
    if (at >= total || at < 0) continue;
    let p = invert ? stepScale(axis, -scaleDistance(axis, n.pitch, key), key) : n.pitch;
    p = steps ? stepScale(p, steps, key) : p + semis;
    out.push({at, len: Math.min(len, total - at), pitch: p});
  }
  // Keep the copy inside the range by octaves.
  const avg = out.reduce((a, n) => a + n.pitch, 0) / Math.max(1, out.length);
  const octaves = Math.round(((low + high) / 2 - avg) / 12);
  for (const n of out) n.pitch += 12 * octaves;
  if (strict) return out;
  const scaleSet = new Set(scalePcs(key));
  for (let i = 0; i < out.length; i++) {
    const n = out[i], chord = chordAt[Math.min(n.at, chordAt.length - 1)];
    const strong = meter.weight(n.at % grid) >= .7 || n.len >= 2 * meter.pulse;
    const bad = p => {
      let c = 0;
      const pc = mod(p, 12);
      if (chord && strong && !chord.pcs.has(pc)) c += 4;
      if (chord && !scaleSet.has(pc) && !chord.pcs.has(pc)) c += 3;
      for (const o of voices) {
        const q = o.sound[n.at];
        if (!q) continue;
        const iv = Math.abs(p - q) % 12;
        if (DISSONANT.has(iv) && !(chord && chord.pcs.has(pc) && chord.pcs.has(q % 12) && iv !== 1)) c += strong ? 4 : 1;
        if (o.above ? p > q : p < q) c += 2;
        if (p === q) c += 1;
        const prev = out[i - 1];
        if (prev && o.sound[prev.at] && prev.pitch !== p) {
          const q0 = o.sound[prev.at], i0 = Math.abs(prev.pitch - q0) % 12, i1 = Math.abs(p - q) % 12;
          if (q0 !== q && Math.sign(p - prev.pitch) === Math.sign(q - q0) && (i1 === 0 || i1 === 7) && i0 === i1) c += 5;
        }
      }
      if (p < low - 2 || p > high + 2) c += 3;
      return c;
    };
    const here = bad(n.pitch);
    if (here < 1) continue;
    let best = n.pitch, score = here;
    for (const k of [1, -1, 2, -2]) {
      const p = stepScale(n.pitch, k, key), c = bad(p) + Math.abs(k) * .6;
      if (c < score) { score = c; best = p; }
    }
    n.pitch = best;
  }
  return out;
}
function scaleDistance(a, b, key) {
  // Steps along the scale from a to b.
  let n = 0, p = a;
  if (b >= a) { while (p < b && n < 40) { p = stepScale(p, 1, key); n++; } return p > b ? n - 1 + 0 : n; }
  while (p > b && n < 40) { p = stepScale(p, -1, key); n++; }
  return -n;
}

/** Faults between two lines, for choosing between ways of writing: strong dissonances and parallel perfects. */
export function faults(a, b, meter, total) {
  const sa = soundOf(a, total), sb = soundOf(b, total);
  let bad = 0, prev = null;
  for (let s = 0; s < total; s++) {
    if (!sa.onset[s] && !sb.onset[s]) continue;
    const p = sa.sound[s], q = sb.sound[s];
    if (!p || !q) { prev = null; continue; }
    const iv = Math.abs(p - q) % 12;
    if (DISSONANT.has(iv) && meter.weight(s % meter.grid) >= .7) bad++;
    if (prev && prev[0] !== p && prev[1] !== q && Math.sign(p - prev[0]) === Math.sign(q - prev[1]) && (iv === 0 || iv === 7) && Math.abs(prev[0] - prev[1]) % 12 === iv) bad += 2;
    prev = [p, q];
  }
  return bad;
}

/** Hold a note over a strong-beat chord change and resolve it down by step: 4–3, 7–6 and 9–8 suspensions. */
export function suspend(line, {chordAt, meter, bassLine = null, others = []}) {
  const total = chordAt.length;
  const bassSound = bassLine ? soundOf(bassLine, total).sound : null;
  const busy = others.map(o => soundOf(o, total).sound);
  const out = line.map(n => ({...n}));
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i];
    if (a.at + a.len !== b.at || b.len < 2 || meter.weight(b.at % meter.grid) < .7) continue;
    const drop = a.pitch - b.pitch;
    if (drop !== 1 && drop !== 2) continue;
    const before = chordAt[a.at], chord = chordAt[b.at];
    if (!chord || chord === before || chord.pcs.has(mod(a.pitch, 12))) continue;
    if (bassSound) { const q = bassSound[b.at]; if (!q || ![5, 10, 11, 2, 1].includes(mod(a.pitch - q, 12))) continue; }
    // The note of resolution should not already be sounding in another upper voice.
    if (busy.some(s => s[b.at] && mod(s[b.at], 12) === mod(b.pitch, 12))) continue;
    const hold = Math.max(1, Math.floor(b.len / 2));
    a.len += hold; b.at += hold; b.len -= hold;
  }
  return out;
}

// ---- harmony for contrapuntal sections

/** Move a numeral up a fifth: the subject's chords become the answer's. */
export function dominantOf(symbol) {
  return symbol.split('.').map(s => {
    if (s === '-') return s;
    const n = readNumeral(s);
    if (!n) return s;
    return chordOn(n.semis + 7, n.minor ? 'm' : 'M') + (n.quality === '7' ? '7' : '');
  }).join('.');
}

/** A sequence by falling fifths for an episode, ending with a cadence; two chords a bar. */
export function sequenceChords(bars, minor, meter, r) {
  const circle = minor ? ['i', 'iv', 'bVII', 'bIII', 'bVI', 'iim7b5', 'V', 'i'] : ['I', 'IV', 'viidim', 'iii', 'vi', 'ii', 'V', 'I'];
  const start = r() < .5 ? 3 : 4;
  const pairs = [];
  const want = Math.max(0, bars - 1) * 2;
  for (let i = 0; i < want; i++) pairs.push(circle[(start + i) % (circle.length - 1)]);
  const out = [];
  for (let i = 0; i < pairs.length; i += 2) out.push(pairs[i] + '.' + pairs[i + 1]);
  out.push(minor ? 'V.i' : 'V.I');
  return out.map(bar => meter.pulses === 3 ? bar.replace('.', '.-.') : bar);
}

/** The classic grounds: a bass line and its chords, bar by bar, for a passacaglia or a chaconne. */
export const grounds = {
  lament: {minor: true, bass: [0, -1, -2, -3], chords: ['i', 'v_3', 'iv_3', 'V']},
  chromatic: {minor: true, bass: [0, -.5, -1, -1.5, -2, -3], chords: ['i', 'V_3', 'v_3', 'IV_3', 'iv_3', 'V']},
  pachelbel: {minor: false, bass: [0, -3, -2, -5, -4, -7, -4, -3], chords: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V']},
  folia: {minor: true, bass: [0, -3, 0, -1, -5, -1, 0, -3], chords: ['i', 'V', 'i', 'bVII', 'bIII', 'bVII', 'i', 'V']},
  descent: {minor: false, bass: [0, -1, -2, -3], chords: ['I', 'V_3', 'vi', 'V']}
};

/** Chords for a chorale: a chord on every beat, phrases of two bars ending in a cadence held on a fermata. */
export function choraleChords({bars, minor, meter, r}) {
  const T = minor ? 'i' : 'I', D = 'V', S = minor ? 'iv' : 'IV', s2 = minor ? 'iv' : 'ii', tsub = minor ? 'bVI' : 'vi', t3 = minor ? 'bIII' : 'iii';
  const beatsPerBar = meter.compound ? meter.pulses : meter.beats;
  const moves = {[T]: [S, s2, tsub, D, T + '_3', 'V_3'], [T + '_3']: [S, s2, D], [S]: [D, T, s2, 'V_5'], [s2]: [D, 'V7', T + '_5'], [tsub]: [s2, S, t3], [t3]: [tsub, S], [D]: [T, tsub, 'V7'], 'V7': [T, tsub], 'V_3': [T], 'V_5': [T, T + '_3'], [T + '_5']: [D]};
  const out = [];
  for (let bar = 0; bar < bars; bar++) {
    const phraseEnd = bar % 2 === 1, last = bar === bars - 1;
    const slots = [];
    let chord = bar === 0 ? T : out.at(-1).split('.').filter(s => s !== '-').at(-1);
    for (let b = 0; b < beatsPerBar; b++) {
      if (phraseEnd && b >= beatsPerBar - 2) {
        // The cadence: dominant, then home (or a half cadence on the dominant in mid-chorale).
        const half = !last && bar % 4 === 1 && r() < .55;
        if (b === beatsPerBar - 2) slots.push(half ? (r() < .5 ? s2 : T + '_5') : r() < .5 ? 'V7' : D);
        else slots.push(half ? D : T);
        continue;
      }
      if (b === 0 && bar === 0) { slots.push(T); continue; }
      const options = moves[chord] ?? [T];
      chord = options[Math.floor(r() * options.length)];
      if (phraseEnd && b === beatsPerBar - 3) chord = r() < .5 ? s2 : S;
      slots.push(chord);
    }
    // A cadence holds: the last beat of a phrase rings through the bar's end.
    out.push(slots.join('.'));
  }
  return out;
}

// ---- four-part chorale

const RANGES = {S: [60, 79], A: [55, 72], T: [48, 67], B: [38, 60]};

/** Four voices through a chord on each slot, found by dynamic programming over voicings. */
export function realiseChorale({chords, key, meter, bars, r, ranges = RANGES, soprano = null}) {
  const grid = meter.grid, lt = mod(key.tonic - 1, 12);
  // One slot per chord change.
  const slots = [];
  for (let bar = 0; bar < bars; bar++) for (const s of slotsOf(chords[bar % chords.length], meter)) {
    let c;
    try { c = parseChord(s.symbol, key); } catch { c = parseChord(key.steps.includes(3) && !key.steps.includes(4) ? 'i' : 'I', key); }
    const tones = Object.entries(c.tones).filter(([d]) => ['1', '3', '5', '7'].includes(d)).map(([d, t]) => ({d, pc: mod(c.root + t, 12)}));
    slots.push({at: bar * grid + s.at, len: s.len, chord: c, tones});
  }
  // Progressions repeat their chords, so each chord's voicings are found once (unless a soprano is given).
  const voicingCache = new Map();
  const voicings = slots.map((slot, slotIndex) => {
    const cacheKey = soprano ? null : slot.chord.symbol + '|' + slot.chord.bass;
    if (cacheKey && voicingCache.has(cacheKey)) return voicingCache.get(cacheKey);
    const pcs = slot.tones.map(t => t.pc), root = slot.chord.root, third = slot.tones.find(t => t.d === '3')?.pc, seventh = slot.tones.find(t => t.d === '7')?.pc;
    const within = ([lo, hi]) => { const out = []; for (let p = lo; p <= hi; p++) if (pcs.includes(mod(p, 12))) out.push(p); return out; };
    const bassPcs = [slot.chord.bass];
    const list = [];
    for (const b of within(ranges.B)) {
      if (!bassPcs.includes(mod(b, 12))) continue;
      for (const t of within(ranges.T)) { if (t <= b || t - b > 19) continue;
        for (const a of within(ranges.A)) { if (a <= t || a - t > 12) continue;
          for (const s of within(ranges.S)) { if (s <= a || s - a > 12) continue;
            const set = [b, t, a, s].map(p => mod(p, 12));
            if (third !== undefined && !set.includes(third)) continue;
            if (!set.includes(root)) continue;
            if (seventh !== undefined && !set.includes(seventh)) continue;
            let cost = 0;
            const count = pc => set.filter(x => x === pc).length;
            if (third !== undefined && count(third) > 1) cost += 2;
            if (count(lt) > 1) cost += 6;
            if (seventh !== undefined && count(seventh) > 1) cost += 6;
            if (count(root) < 2 && set.length === 4 && seventh === undefined) cost += .8;
            cost += Math.abs(s - 71) * .08 + Math.abs(b - 48) * .04;
            if (soprano && soprano[slotIndex] !== undefined) cost += Math.abs(s - soprano[slotIndex]) * 3;
            list.push({v: [b, t, a, s], cost});
          }
        }
      }
    }
    list.sort((x, y) => x.cost - y.cost);
    const best = list.slice(0, 18);
    if (cacheKey) voicingCache.set(cacheKey, best);
    return best;
  });
  // Transitions: smooth inner voices, no parallels, leading tone up, soprano sings.
  const move = (x, y, slot, prevSlot, k, facts) => {
    let c = 0;
    const [b0, t0, a0, s0] = x.v, [b1, t1, a1, s1] = y.v;
    c += Math.abs(t1 - t0) * .35 + Math.abs(a1 - a0) * .35 + Math.abs(s1 - s0) * .25 + Math.abs(b1 - b0) * .08;
    if (Math.abs(s1 - s0) > 4) c += 2;
    if (Math.abs(s1 - s0) === 6 || Math.abs(b1 - b0) === 6) c += 5;
    if (Math.abs(t1 - t0) > 4 || Math.abs(a1 - a0) > 4) c += 2;
    if (s1 === s0 && k % 2) c += .4;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const i0 = (x.v[j] - x.v[i]) % 12, i1 = (y.v[j] - y.v[i]) % 12;
      if (i0 === i1 && (i1 === 0 || i1 === 7) && x.v[i] !== y.v[i] && x.v[j] !== y.v[j]) c += 40;
      // Overlap: a voice moving past where its neighbour just was.
      if (j === i + 1 && (y.v[i] > x.v[j] || y.v[j] < x.v[i])) c += 3;
    }
    // Hidden fifths and octaves between the outer voices with a leap in the soprano.
    const io = mod(s1 - b1, 12);
    if ((io === 0 || io === 7) && Math.sign(s1 - s0) === Math.sign(b1 - b0) && s1 !== s0 && Math.abs(s1 - s0) > 2) c += 6;
    // The leading tone resolves up in the outer voices, and does not fall far in the inner ones.
    const {tonicNext, fromAway, seventh} = facts;
    if (fromAway && tonicNext) for (let i = 0; i < 4; i++) if (mod(x.v[i], 12) === lt && y.v[i] !== x.v[i] + 1) c += i === 0 || i === 3 ? 12 : 2.5;
    // A seventh falls by step.
    if (seventh !== undefined) for (let i = 0; i < 4; i++) if (mod(x.v[i], 12) === seventh && !(x.v[i] - y.v[i] === 1 || x.v[i] - y.v[i] === 2 || x.v[i] === y.v[i])) c += 6;
    return c;
  };
  if (!voicings[0].length) voicings[0] = voicings.find(v => v.length) ?? [{v: [48, 55, 60, 64], cost: 0}];
  for (let k = 1; k < voicings.length; k++) if (!voicings[k].length) voicings[k] = voicings[k - 1];
  let layer = voicings[0].map(v => ({cost: v.cost + r() * .2, v: v.v, back: null}));
  for (let k = 1; k < slots.length; k++) {
    const facts = {tonicNext: slots[k].chord.root === key.tonic, fromAway: slots[k - 1].chord.root !== key.tonic, seventh: slots[k - 1].tones.find(t => t.d === '7')?.pc};
    // Transitions never cost less than nothing, so a predecessor already dearer than the best path so far cannot win.
    const from = layer.slice().sort((a, b) => a.cost - b.cost);
    layer = voicings[k].map(y => {
      let best = null;
      for (const x of from) {
        if (best && x.cost >= best.cost) break;
        const c = x.cost + move(x, y, slots[k], slots[k - 1], k, facts);
        if (!best || c < best.cost) best = {cost: c, back: x};
      }
      return {cost: best.cost + y.cost + (k === slots.length - 1 && mod(y.v[3], 12) !== key.tonic ? 4 : 0) + r() * .2, v: y.v, back: best.back};
    });
  }
  let end = layer.reduce((a, b) => b.cost < a.cost ? b : a);
  const chosen = [];
  for (let s = end; s; s = s.back) chosen.push(s.v);
  chosen.reverse();
  // Four lines, a repeated pitch tied over into one note.
  const lines = [[], [], [], []];
  chosen.forEach((v, k) => {
    for (let i = 0; i < 4; i++) {
      const prev = lines[i].at(-1);
      if (prev && prev.pitch === v[i] && prev.at + prev.len === slots[k].at && !meter.downbeat(slots[k].at)) prev.len += slots[k].len;
      else lines[i].push({at: slots[k].at, len: slots[k].len, pitch: v[i]});
    }
  });
  return {bass: lines[0], tenor: lines[1], alto: lines[2], soprano: lines[3]};
}

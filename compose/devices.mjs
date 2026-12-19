// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mod} from '../track/theory.mjs';
import {instrument} from '../track/catalog.mjs';
import {readClip, splitBars} from '../track/clips.mjs';
import {joinBars} from './write.mjs';
import {writeArp} from './parts.mjs';
import {voiceRange} from './register.mjs';
import {meterPad} from './meter.mjs';
import {baseOf, lineText, chordMap, rhythmFor, writeLine, fitCopy, faults, suspend, stepScale, dominantOf, sequenceChords, grounds, choraleChords, choraleRanges, realiseChorale} from './counterpoint.mjs';

// Devices: what a section does with its voices, beyond who plays. A section
// may carry `devices` (see plan-schema.mjs). The contrapuntal ones decide the
// section's lines together: a fugue's exposition, a canon, imitation and
// stretto, a chorale in four parts, a ground under changing upper voices.
// The arrangement ones reshape what the band already wrote: stop-time, a
// solo break, a swell, a drone. Plan the section before the band writes (a
// device may need its own harmony), then let it write the parts it owns.

const baseRole = role => role.replace(/\d$/, '');
const VOICE_ROLES = new Set(['lead', 'counter', 'voice']);
const CONTRAPUNTAL = new Set(['imitation', 'canon', 'fugue-exposition', 'stretto', 'inversion', 'augmentation', 'diminution', 'contrary-motion',
  'countersubject', 'chorale', 'suspensions', 'hocket', 'call-response', 'unison', 'octave-doubling']);
const BASS_DEVICES = new Set(['ground-bass', 'pedal-point', 'walking-bass']);

// Ranges for n voices, top to bottom, when the section is written as counterpoint.
const layouts = {
  1: [[58, 82]], 2: [[60, 81], [38, 60]], 3: [[62, 81], [52, 72], [38, 59]], 4: [[62, 81], [55, 74], [48, 67], [38, 58]],
  5: [[64, 84], [57, 77], [52, 72], [45, 65], [36, 55]], 6: [[64, 84], [59, 79], [55, 74], [50, 69], [45, 64], [36, 55]]
};

const entryOf = seat => instrument(seat.inst.split('.')[0]);
const pitchedSeat = seat => { const e = entryOf(seat); return e && e.kind === 'pitched'; };

/**
 * Plan a section's devices before the band writes it.
 * Returns null when nothing here needs planning, or {chords, owns, write}.
 */
export function planSection({section, p, band, key, chords, meter, active, r, period = null}) {
  const devices = new Set(section.devices ?? []);
  // A plan's texture can ask for counterpoint or a chorale in any style.
  const texture = p.planned?.texture;
  if (texture === 'chorale' && !devices.size && section.roles.has('bass')) devices.add('chorale');
  if (texture === 'contrapuntal' && !period) period = {bass: .4, voice: .45};
  const bars = section.bars;
  const voices = band.filter(s => active(s) && VOICE_ROLES.has(baseRole(s.role)) && pitchedSeat(s));
  const bassSeat = band.find(s => active(s) && baseRole(s.role) === 'bass' && pitchedSeat(s) && entryOf(s).id !== 'drone');
  const hasVoices = voices.some(s => baseRole(s.role) === 'voice');
  const contrapuntal = [...devices].some(d => CONTRAPUNTAL.has(d));
  const bassDevice = [...devices].find(d => BASS_DEVICES.has(d)) ?? null;
  const variation = section.planRole === 'variation' && period;
  if (!contrapuntal && !hasVoices && !bassDevice && !variation && !(period && (voices.length > 1 || bassSeat))) return null;

  const minor = key.steps.includes(3) && !key.steps.includes(4);
  let mode = devices.has('chorale') ? 'chorale' : devices.has('fugue-exposition') ? 'fugue' : devices.has('canon') ? 'canon'
    : [...devices].some(d => CONTRAPUNTAL.has(d)) ? 'imitate' : 'free';
  // Order the voices from the top down; the bass seat, if written here, is the lowest.
  const register = seat => baseOf(seat.inst, key) + (seat.role === 'lead' ? .5 : 0);
  const upper = [...voices].sort((a, b) => register(b) - register(a));
  const leadSeat = upper.find(s => baseRole(s.role) === 'lead') ?? null;
  const ownBass = !!bassSeat && (mode === 'fugue' || mode === 'chorale' || mode === 'canon' || !!bassDevice || !!period);
  const all = ownBass ? [...upper, bassSeat] : upper;
  if (mode === 'fugue' && all.length < 2) mode = 'imitate';
  if ((mode === 'canon' || mode === 'imitate') && all.length < 2) mode = 'free';
  const ranges = new Map();
  const layout = layouts[Math.min(6, Math.max(1, all.length))];
  all.forEach((seat, i) => {
    // The bass sings in the bass, however few voices are above it.
    let [lo, hi] = ownBass && seat === bassSeat ? (all.length >= 5 ? [36, 55] : [38, 59]) : layout[i] ?? layout.at(-1);
    if (!ownBass && i === all.length - 1 && all.length > 1) [lo, hi] = [Math.max(lo, 50), Math.max(hi, 70)];
    ranges.set(seat.id, voiceRange([lo,hi], entryOf(seat).id));
  });
  const ownsLead = !!leadSeat && (mode === 'fugue' || mode === 'canon' || mode === 'chorale' || variation || devices.has('stretto') || devices.has('hocket') || devices.has('call-response'));

  // Harmony that the device needs.
  let newChords = null, fugue = null, ground = null;
  if (mode === 'chorale') newChords = choraleChords({bars, minor, meter, r: r.fork(3)});
  else if (mode === 'fugue') {
    fugue = fuguePlan({bars, voices: all.length, meter, minor, r: r.fork(5), tempo: p.tempo});
    newChords = fugue.chords;
  } else if (mode === 'canon') {
    // A canon turns over a short ground: two bars, two chords a bar, so every entry fits the harmony it meets.
    const cycles = minor ? [['i.bVII', 'bVI.V'], ['i.iv', 'V.i'], ['i.v', 'iv.V'], ['i.bVI', 'iv.V']] : [['I.V', 'vi.iii'], ['I.IV', 'V.I'], ['I.vi', 'IV.V'], ['I.iii', 'IV.V']];
    const cycle = cycles[Math.floor(r.fork(9)() * cycles.length)];
    newChords = Array.from({length: bars}, (_, i) => cycle[i % 2]);
  }
  if (bassDevice === 'ground-bass' && mode !== 'fugue' && mode !== 'chorale') {
    const pool = Object.entries(grounds).filter(([, g]) => g.minor === minor);
    const [name, g] = pool[Math.floor(r.fork(7)() * pool.length)] ?? Object.entries(grounds)[0];
    ground = {name, ...g};
    newChords = Array.from({length: bars}, (_, i) => g.chords[i % g.chords.length]);
  }
  if (newChords && meter.pulses === 3) newChords = newChords.map(bar => bar.split('.').length === 2 ? bar.replace('.', '.-.') : bar);

  const owns = new Set(all.filter(s => s !== leadSeat || ownsLead).map(s => s.id));
  // In a fugue the voices are the whole texture; keyboards and pads wait.
  const quiet = new Set();
  if (mode === 'fugue') for (const s of band) if (active(s) && ['comp', 'arp', 'pad'].includes(baseRole(s.role))) quiet.add(s.id);
  const block = new Set();
  if (mode === 'chorale') for (const s of band) if (active(s) && ['comp', 'pad'].includes(baseRole(s.role)) && pitchedSeat(s)) block.add(s.id);
  for (const id of [...quiet, ...block]) owns.add(id);

  const write = ({leadNotes = null} = {}) => {
    const out = new Map();
    const harmony = newChords ?? chords;
    const chordAt = chordMap(harmony, key, meter, bars);
    const total = bars * meter.grid;
    const range = seat => ranges.get(seat.id);
    const lines = new Map();   // seat id -> line
    const others = (seat, list = [...lines.keys()]) => list.filter(id => id !== seat.id).map(id => {
      const s = all.find(x => x.id === id);
      return {line: lines.get(id), above: all.indexOf(s) < all.indexOf(seat), outer: id === all[0].id || (ownBass && id === bassSeat.id), lead: id === leadSeat?.id, bass: ownBass && id === bassSeat?.id};
    });
    const isOuter = seat => seat === all[0] || seat === all.at(-1);
    const ends = harmonyEndsHome(harmony, key);
    const rr = r.fork(11);
    // The tune as pitches, from what the composer wrote for the lead.
    let lead = null;
    if (leadSeat && leadNotes?.length) {
      const base = baseOf(leadSeat.inst, key), L = key.steps.length;
      lead = leadNotes.filter(n => n.bar < bars).map(n => ({at: n.bar * meter.grid + n.at, len: n.len,
        pitch: base + 12 * Math.floor(n.i / L) + key.steps[mod(n.i, L)] + (n.alter ?? 0)})).sort((a, b) => a.at - b.at);
      const [lo, hi] = range(leadSeat);
      const avg = lead.reduce((a, n) => a + n.pitch, 0) / Math.max(1, lead.length);
      if (avg > hi + 2 || avg < lo - 2) { const k = Math.round(((lo + hi) / 2 - avg) / 12); for (const n of lead) n.pitch += 12 * k; }
    }
    const pace = period?.voice ?? .45, finest = period?.finest ?? 1;
    const free = (seat, {activity = pace, against = null, from = 0, first = null, cadence = true, contrary = 1} = {}) => {
      const [lo, hi] = range(seat), isBass = ownBass && seat === bassSeat;
      const notes = rhythmFor({meter, bars: bars - Math.floor(from / meter.grid), r: rr, activity: Math.min(activity, pace + .1), against, from, cadence, finest}).filter(n => n.at >= from && n.at < total);
      return writeLine({notes, chordAt, key, meter, others: others(seat), low: lo, high: hi, bass: isBass, outer: isOuter(seat), r: rr, last: ends ? 'tonic' : 'chord', first, contrary,
        // Inner voices search a narrower beam: the outer voices carry the counterpoint the ear follows.
        width: isOuter(seat) || isBass ? 5 : 3});
    };
    const bassLine = () => {
      if (!ownBass || lines.has(bassSeat.id)) return;
      const [lo, hi] = range(bassSeat);
      if (ground) {
        const tonic = lo + mod(key.tonic - lo, 12) + (lo + mod(key.tonic - lo, 12) < lo + 5 ? 12 : 0);
        const line = [];
        for (let bar = 0; bar < bars; bar++) {
          const d = ground.bass[bar % ground.bass.length];
          let pitch = stepScale(tonic, Math.ceil(d), key) - (d % 1 ? 1 : 0);
          while (pitch > hi) pitch -= 12;
          while (pitch < lo) pitch += 12;
          if (meter.pulses === 3) { line.push({at: bar * meter.grid, len: 2 * meter.pulse, pitch}, {at: bar * meter.grid + 2 * meter.pulse, len: meter.pulse, pitch}); }
          else line.push({at: bar * meter.grid, len: meter.grid, pitch});
        }
        lines.set(bassSeat.id, line);
        return;
      }
      if (bassDevice === 'pedal-point' || section.pedal) {
        const dominant = ['build', 'pre'].includes(section.type) || section.planRole === 'development';
        const pc = mod(key.tonic + (dominant ? 7 : 0), 12);
        let pitch = lo + mod(pc - lo, 12); if (pitch < lo + 3) pitch += 12;
        lines.set(bassSeat.id, Array.from({length: bars}, (_, bar) => ({at: bar * meter.grid, len: meter.grid, pitch})));
        return;
      }
      const walking = bassDevice === 'walking-bass';
      const activity = walking ? .5 : period?.bass ?? .35;
      const notes = walking ? Array.from({length: total / meter.pulse}, (_, i) => ({at: i * meter.pulse, len: meter.pulse}))
        : rhythmFor({meter, bars, r: rr, activity, against: activity >= .4 && lines.size ? [...lines.values()][0] : null, finest});
      if (walking) notes.at(-1).len = meter.pulse;
      const tonicLow = lo + mod(key.tonic - lo, 12);
      lines.set(bassSeat.id, writeLine({notes, chordAt, key, meter, others: others(bassSeat), low: lo, high: hi, bass: true, outer: true, r: rr, first: tonicLow, last: ends ? 'tonic' : 'chord'}));
    };

    if (mode === 'chorale') {
      const parts = all.length;
      // Fit the whole harmony at once. Raising an alto by an octave
      // after writing the voices can put it above the soprano.
      const seats = parts >= 4 ? 'SATB' : parts === 3 ? 'SAB' : parts === 2 ? 'SB' : 'S';
      const ranges = {...choraleRanges};
      for (const [index, name] of [...seats].entries())
        ranges[name] = voiceRange(ranges[name], entryOf(all[index]).id);
      const satb = realiseChorale({chords: harmony, key, meter, bars, r: rr, ranges});
      const order = parts >= 4 ? [satb.soprano, satb.alto, satb.tenor, satb.bass] : parts === 3 ? [satb.soprano, satb.alto, satb.bass] : parts === 2 ? [satb.soprano, satb.bass] : [satb.soprano];
      all.forEach((seat, i) => lines.set(seat.id, order[i] ?? satb.alto));
      if (devices.has('suspensions') && parts >= 3) {
        const inner = all.slice(1, -1);
        for (const seat of inner) lines.set(seat.id, suspend(lines.get(seat.id), {chordAt, meter, bassLine: lines.get(all.at(-1).id), others: all.filter(s => s !== seat && s !== all.at(-1)).map(s => lines.get(s.id))}));
      }
      for (const id of block) out.set(id, parts >= 4 ? '.' : meterPad({chords: harmony, meter}));
    } else if (mode === 'fugue') {
      writeFugue({fugue, all, lines, chordAt, key, meter, bars, range, others, free, r: rr, ends, ownBass, bassSeat});
      for (const id of quiet) out.set(id, '.');
    } else if (mode === 'canon') {
      // The bass is a ground: its first two bars, played again and again.
      if (ownBass) {
        bassLine();
        const ground = lines.get(bassSeat.id).filter(n => n.at < 2 * meter.grid).map(n => ({...n, len: Math.min(n.len, 2 * meter.grid - n.at)}));
        const tonicEnd = ground.at(-1);
        const repeated = [];
        for (let at = 0; at < total; at += 2 * meter.grid) repeated.push(...ground.map(n => ({...n, at: n.at + at})).filter(n => n.at < total));
        if (tonicEnd) lines.set(bassSeat.id, repeated);
      }
      const singers = upper.length >= 2 ? upper.slice(0, 3) : [...upper, bassSeat].filter(Boolean).slice(0, 2);
      const P = harmony.length > 1 && harmony[1] !== harmony[0] && harmony[2] === harmony[0] ? 2 : periodOf(harmony);
      const D = P * meter.grid;
      const rhythm = lead ?? rhythmFor({meter, bars, r: rr, activity: .5});
      const leader = [];
      const [lo, hi] = range(singers[0]);
      for (let seg = 0; seg * D < total; seg++) {
        const notes = rhythm.filter(n => n.at >= seg * D && n.at < (seg + 1) * D).map(n => ({at: n.at, len: Math.min(n.len, (seg + 1) * D - n.at)}));
        if (!notes.length) continue;
        // The followers in this stretch are the leader's earlier stretches, a period and two periods behind.
        const ghosts = singers.slice(1).map((s, k) => ({line: leader.filter(n => n.at >= (seg - k - 1) * D && n.at < (seg - k) * D).map(n => ({...n, at: n.at + (k + 1) * D, pitch: n.pitch + followerShift(singers[0], s, k)})), above: false, outer: false}));
        const bass = ownBass && lines.has(bassSeat.id) ? [{line: lines.get(bassSeat.id), above: false, outer: true, bass: true}] : [];
        const firstP = leader.at(-1)?.pitch ?? (lead?.[0]?.pitch ?? null);
        const lastSeg = (seg + 1) * D >= total;
        leader.push(...writeLine({notes, chordAt, key, meter, others: [...ghosts, ...bass], low: lo, high: hi, outer: true, r: rr, first: firstP, last: lastSeg && ends ? 'tonic' : null}));
      }
      lines.set(singers[0].id, leader);
      singers.slice(1).forEach((s, k) => {
        const shift = followerShift(singers[0], s, k);
        const copy = leader.map(n => ({...n, at: n.at + (k + 1) * D, pitch: n.pitch + shift})).filter(n => n.at < total).map(n => ({...n, len: Math.min(n.len, total - n.at)}));
        lines.set(s.id, copy);
      });
      for (const seat of upper) if (!lines.has(seat.id)) lines.set(seat.id, free(seat));
    } else {
      // The tune is the lead's; every other voice answers it.
      if (lead && leadSeat) lines.set(leadSeat.id, variation ? ornament(lead, {chordAt, key, meter, n: section.variationIndex ?? 1, r: rr}) : lead);
      else if (leadSeat && owns.has(leadSeat.id)) lines.set(leadSeat.id, free(leadSeat, {activity: .55}));
      const tune = leadSeat ? lines.get(leadSeat.id) ?? null : null;
      const rest = all.filter(s => s !== leadSeat && !(ownBass && s === bassSeat));
      const subjectLen = Math.min(total, (bars >= 8 ? 2 : 1) * meter.grid);
      const subject = lines.get(leadSeat?.id)?.filter(n => n.at < subjectLen) ?? null;
      let followers = 0;
      if (subject?.length && (devices.has('imitation') || devices.has('stretto') || devices.has('inversion') && rest.length)) {
        const D = devices.has('stretto') ? (meter.pulses === 3 ? meter.grid : meter.grid / 2) : meter.grid;
        const who = devices.has('stretto') ? [...rest, ...(ownBass ? [bassSeat] : [])] : rest.length ? rest.slice(0, 1) : ownBass ? [bassSeat] : [];
        who.forEach((seat, k) => {
          const [lo, hi] = range(seat);
          const opts = [{steps: 0}, {steps: -4}, {steps: 3}].map(o => fitCopy(subject, {...o, shift: D * (k + 1), invert: devices.has('inversion'), chordAt, key, meter, others: others(seat), low: lo, high: hi}));
          const ref = lines.get(leadSeat.id);
          const copy = opts.reduce((best, c) => faults(c, ref, meter, total) < faults(best, ref, meter, total) ? c : best);
          const tail = copy.length ? copy.at(-1).at + copy.at(-1).len : D * (k + 1);
          lines.set(seat.id, copy);
          if (tail < total - meter.pulse) lines.set(seat.id, [...copy, ...free(seat, {from: Math.ceil(tail / meter.pulse) * meter.pulse, first: copy.at(-1)?.pitch, against: ref})]);
          followers++;
        });
      }
      const next = rest.find(s => !lines.has(s.id));
      if (next && subject?.length && devices.has('augmentation')) {
        const target = ownBass && !lines.has(bassSeat.id) ? bassSeat : next;
        const [lo, hi] = range(target);
        const copy = fitCopy(subject, {scale: 2, shift: meter.grid, chordAt, key, meter, others: others(target), low: lo, high: hi});
        lines.set(target.id, [...copy, ...(copy.length && copy.at(-1).at + copy.at(-1).len < total - meter.grid ? free(target, {from: copy.at(-1).at + copy.at(-1).len, first: copy.at(-1).pitch}) : [])]);
      }
      const next2 = rest.find(s => !lines.has(s.id));
      if (next2 && subject?.length && devices.has('diminution')) {
        const [lo, hi] = range(next2);
        const half = fitCopy(subject, {scale: .5, chordAt, key, meter, others: others(next2), low: lo, high: hi});
        const span = Math.max(meter.pulse, Math.ceil(subjectLen / 2 / meter.pulse) * meter.pulse);
        const copies = [];
        for (let at = meter.grid, k = 0; at + span <= total - meter.grid; at += span, k++) copies.push(...fitCopy(half, {shift: at, steps: k ? -(k % 3) : 0, chordAt, key, meter, others: others(next2), low: lo, high: hi}));
        lines.set(next2.id, [...copies, ...free(next2, {from: copies.length ? copies.at(-1).at + copies.at(-1).len : 0})]);
      }
      const partner = rest.find(s => !lines.has(s.id));
      if (partner && tune && devices.has('hocket')) {
        const mine = [], theirs = [];
        lines.get(leadSeat.id).forEach((n, i) => (Math.floor(i / 2) % 2 ? theirs : mine).push(n));
        lines.set(leadSeat.id, mine);
        lines.set(partner.id, fitOctave(theirs, range(partner)));
      } else if (partner && tune && devices.has('call-response')) {
        const unit = 2 * meter.grid, call = [], answer = [];
        for (const n of lines.get(leadSeat.id)) if (n.at % unit < meter.grid) call.push(n);
        for (let at = 0; at < total; at += unit) {
          const phrase = call.filter(n => n.at >= at && n.at < at + meter.grid);
          const [lo, hi] = range(partner);
          answer.push(...fitCopy(phrase, {shift: meter.grid, steps: (at / unit) % 2 ? 2 : -2, chordAt, key, meter, low: lo, high: hi, others: []}));
        }
        lines.set(leadSeat.id, call);
        lines.set(partner.id, answer.filter(n => n.at < total));
      } else if (partner && tune && (devices.has('unison') || devices.has('octave-doubling'))) {
        const shift = devices.has('octave-doubling') ? -12 : 0;
        lines.set(partner.id, fitOctave(lines.get(leadSeat.id).map(n => ({...n, pitch: n.pitch + shift})), range(partner), shift === 0));
      } else if (partner && tune && devices.has('inversion') && !followers) {
        const [lo, hi] = range(partner);
        lines.set(partner.id, fitCopy(lines.get(leadSeat.id), {invert: true, chordAt, key, meter, others: others(partner), low: lo, high: hi}));
      }
      // The bass, then each remaining voice in counterpoint against all that is written.
      bassLine();
      for (const seat of rest) {
        if (lines.has(seat.id)) continue;
        const contrary = devices.has('contrary-motion') ? 4 : 1;
        const activity = devices.has('countersubject') ? .5 : baseRole(seat.role) === 'voice' ? .4 : .3;
        lines.set(seat.id, free(seat, {against: lines.get(leadSeat?.id) ?? null, activity, contrary}));
      }
      if (devices.has('suspensions')) for (const seat of rest) {
        if (!lines.has(seat.id)) continue;
        lines.set(seat.id, suspend(lines.get(seat.id), {chordAt, meter, bassLine: ownBass ? lines.get(bassSeat.id) : null, others: rest.filter(s => s !== seat).map(s => lines.get(s.id)).filter(Boolean)}));
      }
    }
    if (ownBass) bassLine();
    for (const seat of all) {
      if (!owns.has(seat.id)) continue;
      const line = lines.get(seat.id);
      out.set(seat.id, line?.length ? lineText(line, {base: baseOf(seat.inst, key), key, bars, grid: meter.grid}) : '.');
    }
    return out;
  };
  return {chords: newChords, owns, write, mode};
}

function periodOf(chords) {
  for (const P of [1, 2, 4]) if (chords.every((c, i) => c === chords[i % P])) return P;
  return Math.min(2, chords.length);
}
// A follower sounds an octave under the leader, or in unison when it is a voice of the same height.
function followerShift(leader, follower, k) {
  const a = baseOf(leader.inst, {tonic: 0}), b = baseOf(follower.inst, {tonic: 0});
  return a - b >= 9 ? -12 : b - a >= 9 ? 12 : k ? -12 : 0;
}
function fitOctave(line, [lo, hi], exact = false) {
  if (!line.length) return line;
  const avg = line.reduce((a, n) => a + n.pitch, 0) / line.length;
  let k = 0;
  if (!exact || avg > hi + 3 || avg < lo - 3) k = Math.round(((lo + hi) / 2 - avg) / 12);
  return line.map(n => ({...n, pitch: n.pitch + 12 * k}));
}
function harmonyEndsHome(chords, key) {
  const last = chords.at(-1).split('.').filter(s => s !== '-').at(-1) ?? '';
  return /^(I|i)(?![IVv])/.test(last);
}

/** Decorate a tune for a variation: long notes break into turns, passing notes and repeated figures. */
function ornament(line, {chordAt, key, meter, n = 1, r}) {
  const out = [];
  for (let i = 0; i < line.length; i++) {
    const note = line[i], next = line[i + 1];
    if (note.len < 4 || note.len % 2) { out.push(note); continue; }
    const unit = n % 2 ? 2 : 1, count = note.len / unit;
    if (count > 8 || count < 2) { out.push(note); continue; }
    const target = next?.pitch ?? note.pitch, up = target >= note.pitch;
    for (let k = 0; k < count; k++) {
      let pitch = note.pitch;
      if (k === count - 1 && count > 2) pitch = stepScale(target, up ? -1 : 1, key);
      else if (k % 2 === 1) pitch = stepScale(note.pitch, (n + k) % 4 < 2 ? 1 : -1, key);
      out.push({at: note.at + k * unit, len: unit, pitch});
    }
  }
  return out;
}

/** The plan of a fugue's exposition: subject length, entries, and the harmony under them. */
function fuguePlan({bars, voices, meter, minor, r, tempo}) {
  const n = Math.min(voices, 4);
  let L = bars >= n * 2 + 1 && meter.grid <= 16 && tempo < 112 ? 2 : 1;
  if (n * L > bars) L = 1;
  const entries = Math.min(n, Math.floor(bars / L));
  const T = minor ? 'i' : 'I', S = minor ? 'iv' : 'IV';
  const subject = L === 1 ? [T + '.' + S] : [T + '.V', T + '.' + S];
  const answer = subject.map(dominantOf);
  const chords = [];
  for (let e = 0; e < entries; e++) chords.push(...(e % 2 ? answer : subject));
  const rest = bars - chords.length;
  if (rest > 0) chords.push(...sequenceChords(rest, minor, meter, r));
  return {L, entries, chords: meter.pulses === 3 ? chords.map(b => b.split('.').length === 2 ? b.replace('.', '.-.') : b) : chords, order: n >= 3 ? [1, 0, 2, 3].slice(0, n) : [1, 0]};
}

function writeFugue({fugue, all, lines, chordAt, key, meter, bars, range, others, free, r, ends, ownBass, bassSeat}) {
  const G = meter.grid, span = fugue.L * G, total = bars * G;
  const voiceAt = i => all[Math.min(i, all.length - 1)];
  const order = fugue.order.filter(i => i < all.length);
  const first = voiceAt(order[0]);
  const [lo, hi] = range(first);
  // The subject: a rhythmic head, then running notes, on the tonic or the dominant.
  const head = rhythmFor({meter, bars: 1, r, activity: .25, cadence: false}).filter(n => n.at < G / 2);
  const tail = rhythmFor({meter, bars: fugue.L, r, activity: .85, cadence: false}).filter(n => n.at >= (head.at(-1)?.at ?? 0) + (head.at(-1)?.len ?? 0));
  let rhythm = [...head, ...tail].filter(n => n.at < span);
  rhythm.at(-1).len = Math.min(rhythm.at(-1).len, span - rhythm.at(-1).at);
  const startPc = r() < .7 ? key.tonic : mod(key.tonic + 7, 12);
  const start = lo + mod(startPc - lo, 12) + (lo + mod(startPc - lo, 12) < (lo + hi) / 2 - 5 ? 12 : 0);
  const subject = writeLine({notes: rhythm, chordAt, key, meter, low: lo, high: hi, first: start, last: 'chord', outer: true, r, width: 9});
  // Real answer a fifth up; a subject that opens on the dominant is answered from the tonic (a tonal answer).
  const answerOf = line => line.map((n, i) => ({...n, pitch: n.pitch + (i === 0 && mod(n.pitch - key.tonic, 12) === 7 ? 5 : 7)}));
  const placed = [];
  order.slice(0, fugue.entries).forEach((index, e) => {
    const seat = voiceAt(index);
    const at = e * span;
    const material = (e % 2 ? answerOf(subject) : subject).map(n => ({...n, at: n.at + at}));
    const [vlo, vhi] = range(seat);
    const avg = material.reduce((a, n) => a + n.pitch, 0) / material.length;
    const k = Math.round(((vlo + vhi) / 2 - avg) / 12);
    const entry = material.map(n => ({...n, pitch: n.pitch + 12 * k}));
    placed.push({seat, at, entry});
  });
  let countersubject = null;
  for (const [e, {seat, at, entry}] of placed.entries()) {
    lines.set(seat.id, [...(lines.get(seat.id) ?? []), ...entry]);
    // Each voice that has stated the theme goes on against the new entry: the first with the countersubject.
    for (const [f, prior] of placed.slice(0, e).entries()) {
      const p = prior.seat, [plo, phi] = range(p);
      const sofar = lines.get(p.id);
      let added;
      if (f === e - 1) {
        if (!countersubject) {
          const rhythmCS = rhythmFor({meter, bars: fugue.L, r, against: entry.map(n => ({...n, at: n.at - at})), cadence: false}).map(n => ({...n, at: n.at + at}));
          added = writeLine({notes: rhythmCS, chordAt, key, meter, others: others(p, [seat.id, ...placed.slice(0, e).map(x => x.seat.id).filter(id => id !== p.id)]), low: plo, high: phi, first: sofar.at(-1)?.pitch, r, outer: p === all[0] || p === all.at(-1)});
          countersubject = {line: added, at, answer: e % 2 === 1};
        } else {
          // The countersubject again, moved with the theme it accompanies; refitted where it would clash.
          const semis = (e % 2 === 1) === countersubject.answer ? 0 : (countersubject.answer ? -7 : 7);
          added = fitCopy(countersubject.line, {shift: at - countersubject.at, semis, chordAt, key, meter, others: others(p, [seat.id]), low: plo, high: phi});
        }
      } else {
        const notes = rhythmFor({meter, bars: fugue.L, r, activity: .35, cadence: false}).map(n => ({...n, at: n.at + at}));
        added = writeLine({notes, chordAt, key, meter, others: others(p, [seat.id, ...placed.slice(0, e).map(x => x.seat.id).filter(id => id !== p.id && lines.get(id)?.some(n => n.at >= at))]), low: plo, high: phi, first: sofar.at(-1)?.pitch, r, outer: p === all[0] || p === all.at(-1)});
      }
      lines.set(p.id, [...sofar, ...added]);
    }
  }
  // After the exposition: an episode on the head of the subject, then the cadence.
  const done = fugue.entries * span;
  if (done < total) {
    const headNotes = subject.filter(n => n.at < G / 2);
    const top = all[0], [tlo, thi] = range(top);
    const topLine = lines.get(top.id) ?? [];
    const episode = [];
    for (let at = done, k = 0; at < total - G; at += G / 2, k++) episode.push(...fitCopy(headNotes, {shift: at, steps: -k, chordAt, key, meter, others: [], low: tlo, high: thi}));
    const fill = rhythmFor({meter, bars: Math.max(1, Math.round((total - (episode.at(-1) ? episode.at(-1).at + episode.at(-1).len : done)) / G)), r, activity: .3, from: 0});
    const from = episode.length ? episode.at(-1).at + episode.at(-1).len : done;
    const cad = writeLine({notes: fill.map(n => ({...n, at: n.at + from})).filter(n => n.at < total), chordAt, key, meter, low: tlo, high: thi, first: (episode.at(-1) ?? topLine.at(-1))?.pitch, last: ends ? 'tonic' : 'chord', r, outer: true});
    lines.set(top.id, [...topLine, ...episode, ...cad]);
    for (const seat of all.slice(1)) {
      const sofar = lines.get(seat.id) ?? [];
      const isBass = ownBass && seat === bassSeat;
      const [slo, shi] = range(seat);
      const notes = rhythmFor({meter, bars: (total - done) / G, r, activity: isBass ? .4 : .45, against: lines.get(top.id).filter(n => n.at >= done).map(n => ({...n, at: n.at - done}))}).map(n => ({...n, at: n.at + done}));
      lines.set(seat.id, [...sofar, ...writeLine({notes, chordAt, key, meter, others: others(seat, all.slice(0, all.indexOf(seat)).map(s => s.id)), low: slo, high: shi, bass: isBass, outer: isBass, first: sofar.at(-1)?.pitch, last: ends ? 'tonic' : 'chord', r})]);
    }
  }
}

// ---- arrangement devices on written clip text

const stepsOf = bar => bar.match(/[agqpsbudn]*[0-9xXoDUk]|[-.]/g) ?? ['.'];
const expand = (text, bars) => {
  if (!text || text === '.') return null;
  const frame = /^[KRV]/.test(text) ? text[0] : '';
  const list = splitBars(frame ? text.slice(1) : text);
  return {frame, bars: Array.from({length: bars}, (_, i) => list[i % list.length])};
};

// Replace the first bars with rests. Keep the rest of the pattern
// aligned with the harmony, including repeats inside the clip.
export function delayEntry(fields, id, bars, wait) {
  const clip = expand(fields.get(id), bars);
  if (!clip) return;
  clip.bars.fill('.', 0, wait);
  fields.set(id, clip.frame + joinBars(clip.bars));
}

// Delay one supporting part only when a pitched downbeat stays in place.
export function layerOpening(fields, band, bars) {
  if (bars < 4) return;
  const wait = bars >= 8 ? 2 : 1;
  const parts = [];
  for (const seat of band) {
    if (!['comp', 'arp', 'pad'].includes(seat.role) || !pitchedSeat(seat)) continue;
    const text = fields.get(seat.id);
    if (!text || text.startsWith('~')) continue;
    const clip = readClip(text);
    if (clip.bars[0].some(step => step.notes)) parts.push({seat, bars: clip.bars});
  }
  // Later players voice their chords around earlier ones. Delaying the
  // last part keeps the downbeat player's voicing intact.
  const support = parts.pop();
  if (!support || support.seat.role === 'comp' || !parts.some(p => p.bars[0][0].notes)) return;
  // A tie over the bar line needs its original attack.
  const entry = support.bars[wait % support.bars.length];
  if (entry[0].hold || !entry.some(step => step.notes)) return;
  delayEntry(fields, support.seat.id, bars, wait);
}

/**
 * Apply arrangement devices to a section's fields after the band has written it.
 *   fields   the scene's fields (part → clip), changed in place
 *   previous the scene before, for a drop
 */
export function arrange({section, fields, band, meter, active, key, previous = null, r}) {
  const devices = new Set(section.devices ?? []);
  if (!devices.size) return;
  const bars = section.bars;
  const lead = band.find(s => baseRole(s.role) === 'lead' && active(s));
  const isKit = seat => entryOf(seat)?.kind === 'kit';
  const pitchedParts = band.filter(s => active(s) && pitchedSeat(s) && fields.get(s.id) && fields.get(s.id) !== '.');
  if (devices.has('stop-time')) {
    for (const seat of band) {
      if (!active(seat) || seat === lead) continue;
      if (isKit(seat)) {
        fields.set(seat.id, 'X' + '.'.repeat(meter.grid - 1));
        for (const k of [...fields.keys()]) if (k.startsWith(seat.id + '.')) fields.set(k, '.');
        continue;
      }
      const clip = expand(fields.get(seat.id), bars);
      if (!clip) continue;
      fields.set(seat.id, clip.frame + joinBars(clip.bars.map(bar => {
        const steps = stepsOf(bar), n = steps.length === 1 ? meter.grid : steps.length;
        const cells = steps.length === 1 ? [steps[0], ...Array(n - 1).fill('-')] : steps;
        const keep = Math.max(1, Math.round(n / meter.pulses));
        const out = cells.map((c, i) => i < keep ? c : '.');
        return out[0] === '-' ? '.'.repeat(n) : out.join('');
      })));
    }
  }
  if (devices.has('solo-break') && lead) {
    const cut = Math.max(1, Math.min(2, Math.floor(bars / 2)));
    for (const seat of band) {
      if (!active(seat) || seat === lead) continue;
      if (isKit(seat)) continue;
      const clip = expand(fields.get(seat.id), bars);
      if (!clip) continue;
      fields.set(seat.id, clip.frame + joinBars(clip.bars.map((bar, i) => i >= bars - cut ? '.' : bar)));
    }
    for (const seat of band) if (isKit(seat) && active(seat) && fields.get(seat.id) && bars > 2) { /* the kit keeps time under the break */ }
  }
  if (devices.has('swell')) {
    const seat = band.find(s => active(s) && ['pad', 'comp'].includes(baseRole(s.role)) && fields.get(s.id) && fields.get(s.id) !== '.') ?? pitchedParts.find(s => s !== lead);
    if (seat) fields.set(seat.id + '.vol', '-14~0');
  }
  if (devices.has('riser') && (!fields.get('into') || fields.get('into') === 'none')) fields.set('into', 'rise');
  if (devices.has('drop') && previous && (!previous.get('into') || previous.get('into') === 'none')) previous.set('into', 'build');
  if (devices.has('ostinato')) {
    const seat = band.find(s => active(s) && baseRole(s.role) === 'arp' && pitchedSeat(s)) ?? band.find(s => active(s) && baseRole(s.role) === 'comp' && pitchedSeat(s));
    const chords = fields.get('chords')?.split(',');
    if (seat && chords) fields.set(seat.id, writeArp({kind: meter.compound ? 'three' : 'broken', chords, r: r.fork(3), energy: 1, rate: 8, meter}));
  }
  if (devices.has('drone')) {
    const seat = band.find(s => active(s) && baseRole(s.role) === 'bass' && pitchedSeat(s)) ?? band.find(s => active(s) && baseRole(s.role) === 'pad' && pitchedSeat(s));
    if (seat) {
      const base = baseOf(seat.inst, key);
      let pitch = base + mod(key.tonic - base, 12);
      if (baseRole(seat.role) === 'bass') while (pitch > 50) pitch -= 12;
      fields.set(seat.id, lineText([{at: 0, len: meter.grid, pitch}], {base, key, bars: 1, grid: meter.grid}));
    }
  }
}

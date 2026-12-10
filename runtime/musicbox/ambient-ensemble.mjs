// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, mod, pick, randomFor, timbres} from './forms.mjs';
import {pipeLow, pipeHigh} from './panpipes.mjs';

const major = [0, 2, 4, 7, 9], minor = [0, 3, 5, 7, 10];
const sine = timbres.findIndex(t => t.id === 'sine-pluck');
const pipes = {voice: 12, tone: 31, range: [pipeLow, pipeHigh], centre: 76};
const felt = {voice: 7, tone: 18, range: [53, 83], centre: 69};
const tines = {voice: 8, tone: 19, range: [55, 84], centre: 70};
const pluck = {voice: 4, tone: sine, range: [64, 98], centre: 74};
const ensembles = [[pipes, felt, pluck], [felt, pipes, pluck], [tines, pipes, pluck],
  [pipes, tines, pluck], [felt, pluck, pipes], [pluck, felt, pipes]];
// Five-note subjects in scale degrees. The two-bar return keeps the head and
// changes the ending. A second player uses the last two intervals to answer.
const subjects = [[0, 1, 2, 1, 0], [2, 3, 4, 3, 2], [3, 2, 1, 2, 0],
  [0, 2, 3, 2, 1], [2, 1, 0, 1, 2], [1, 2, 1, 3, 2]];
const rhythms = [[.06,.62,.09,.67], [.16,.54,.10,.74], [.04,.72,.15,.60], [.22,.70,.07,.64]];
const padTargets = [[49, 62, 76], [52, 60, 80], [48, 66, 82], [51, 64, 74]];
const exchanges = [[1,1,0], [1,1,1], [1,0,1], [0,1,1], [1,1,1], [1,1,0], [1,0,0], [0,1,1]];
const padRanges = [[44, 60], [56, 72], [69, 85]];
const pitchClass = p => mod(p, 12);
const middle = (pc, target) => pc + 12 * Math.round((target - pc) / 12);

function ensemble(m, seed) {
  if (m.ambientEnsemble) return m.ambientEnsemble;
  const r = randomFor(seed, m.index, 'ambient ensemble');
  return m.ambientEnsemble = {chairs: Math.floor(r()*ensembles.length), subject: Math.floor(r()*subjects.length),
    rhythm: Math.floor(r()*rhythms.length), shift: pick([0, 1, 2], r), span: pick([2, 3, 4], r),
    shoreSeed: Math.floor(randomFor(seed, 'shore', m.index)() * 4294967296)};
}

function padCandidateCost(p, i, reference, anchors, active, chord, field, bass) {
  const pc = pitchClass(p), distance = Math.abs(p - reference);
  let cost = .46 * Math.abs(p - anchors[i]) - .34 * field[pc];
  if (active) cost += .70 * distance + Math.max(0, distance - 5) * .6 - (distance === 0 ? 2.3 : 0);
  if (i === 0) {
    if (pc === pitchClass(chord[0])) cost -= 2.3;
    if (p - bass < 5) cost += (5 - (p - bass)) * 1.1;
  }
  if (i === 2 && chord.slice(3).some(n => pitchClass(n) === pc)) cost -= 1.15;
  return cost;
}

// Each player retains a common tone while it is sounding. A player coming
// back after a rest can choose another inversion. The three registers keep
// their distance, including from a bass that is holding a note beneath them.
export function voicePad(bar, m, seed, classes, chord, field) {
  const d = ensemble(m, seed), step = Math.floor(bar.position / d.span);
  const anchors = padTargets[(Math.floor(step / 2) + d.shift) % padTargets.length];
  const previous = m.padVoicing?.position === bar.position - 1 ? m.padVoicing.notes : [];
  const bass = bar.notes.filter(n => (n.voice === 3 || n.voice === 13) && n.length > .35 * bar.beats)
    .reduce((highest, n) => Math.max(highest, n.pitch), -Infinity);
  const options = padRanges.map(([lo, hi], i) => {
    const notes = [];
    for (let p = lo; p <= hi; p++) if (classes.includes(pitchClass(p))) {
      const cost = padCandidateCost(p, i, previous[i] ?? anchors[i], anchors, previous[i] != null, chord, field, bass);
      notes.push({p, cost});
    }
    return notes;
  });
  // This open octave fits all three registers even if a pivot supplies only
  // one pitch class. A complete sonority can improve it with separate tones.
  const root = 45 + mod(chord[0] - 45, 12);
  let best = [root, root + 12, root + 24], least = Infinity;
  for (const low of options[0]) for (const mid of options[1]) for (const top of options[2]) {
    const lower = mid.p - low.p, upper = top.p - mid.p;
    if (lower < 6 || upper < 5 || lower > 21 || upper > 21) continue;
    const notes = [low.p, mid.p, top.p];
    const members = new Set(notes.map(pitchClass)).size;
    const cost = low.cost + mid.cost + top.cost + (3 - members) * 9 +
      Math.max(0, lower - 15) * .25 + Math.max(0, upper - 15) * .25;
    if (cost < least) { least = cost; best = notes; }
  }
  const mask = [...exchanges[(step + d.shift) % exchanges.length]];
  if (bar.density < 2 && mask[0] && mask[1] && step % 3 === 1) mask[2] = 0;
  if (bar.bridge) { mask[0] = 1; mask[1] = 1; mask[2] = 0; }
  const notes = best.map((p, i) => mask[i] ? p : null);
  m.padVoicing = {position: bar.position, notes};
  return notes;
}

function motif(bar, m, seed, plan, d) {
  const phrase = Math.floor(bar.position / 8);
  if (m.ambientMotif?.phrase === phrase) return m.ambientMotif;
  const r = randomFor(seed, m.index, phrase, 'call and response');
  const reading = plan.a === 'fall' ? 2 : plan.a === 'turn' ? 4 : plan.a === 'skip' ? 1 : 0;
  const subject = subjects[(d.subject + Math.floor(phrase / 2) + reading) % subjects.length];
  return m.ambientMotif = {phrase, subject, trio: (d.chairs + Math.floor(phrase / 3)) % ensembles.length, reply: plan.answer,
    rubato: (r() - .5) * .11, breath: plan.figure === 'wait' ? .045 : 0, lift: r() < .5 ? 1 : -1};
}

function scalePitch(root, degrees, degree, instrument, register) {
  const [lo, hi] = instrument.range;
  const base = middle(root, register - 4);
  const target = base + degrees[mod(degree, 5)] + 12 * Math.floor(degree / 5);
  let nearest, distance = Infinity;
  for (let p = lo; p <= hi; p++) if (degrees.includes(mod(p - root, 12)) && Math.abs(p - target) < distance) {
    nearest = p; distance = Math.abs(p - target);
  }
  return nearest;
}

// As the answering player enters, the fifth rises by a step into IV over
// the same bass. On the reprise and final answer the conductor chooses
// which upper tone will hang through the otherwise empty last measure.
export function ambientChord(bar, m, pitches, color) {
  if (bar.bridge) return pitches;
  const at = bar.position % 8, lower = pitches[0], root = pitchClass(lower);
  const sixth = m.key.minor && m.harmony.language !== 'Modal jazz' ? 8 : 9;
  const answering = at === 2 || at === 3;
  const upper = pitches[1] + (answering ? sixth - 7 : 0);
  const third = m.key.minor ? 3 : 4;
  const simple = bar.harmonyLevel < 2;
  const shades = {home: third, garden: simple ? 0 : sixth, river: simple ? third : 5, moon: simple ? 7 : 2};
  const interval = answering ? 5 : at === 4 || at >= 6 ? shades[color] ?? third : third;
  const floor = Math.max(upper + 4, 63), colour = floor + mod(root + interval - floor, 12);
  const present = bar.density >= 2 ? at !== 0 && at !== 5 : at === 2 || at === 6;
  return [lower, upper, present ? colour : null];
}

// The lead leaves room inside its return for an answer. At higher densities
// a third colour lifts the end of that exchange. The final measure is quiet.
export function ambientMelody(bar, m, seed, plan, pitches) {
  const d = ensemble(m, seed);
  bar.shoreSeed = d.shoreSeed;
  if (bar.bridge) return [];
  const {subject: s, trio, rubato, breath, lift, reply} = motif(bar, m, seed, plan, d);
  const [lead, answer, accent] = ensembles[trio];
  const local = bar.position % 8, density = bar.density, degrees = m.key.minor ? minor : major;
  const root = pitchClass(pitches[0]), notes = [];
  const [first, second, turn, fall] = rhythms[(d.rhythm + Math.floor(bar.position / 16)) % rhythms.length];
  const opening = first + breath, pickup = second + rubato, cadence = fall + rubato;
  function play(part, role, degree, at, length, velocity, high = false) {
    const register = part.centre + (high ? (part === pluck ? 16 : 10) : role === 'answer' && part !== pipes ? -3 : 0);
    const pitch = scalePitch(root, degrees, degree, part, register);
    const time = Math.round(at * bar.beats * 960) / 960;
    const n = {voice: part.voice, tone: part.tone, pitch, at: time,
      length: Math.min(bar.beats - time, length * bar.beats),
      ambientColour: true, ambientRole: role, velocity, mix: role === 'melody' ? .96 : role === 'answer' ? .83 : .70,
      room: role === 'melody' ? .23 : .32, drive: 0, taps: []};
    if (part === pipes) { n.technique = at < .3 ? 'tongue' : 'breath'; n.pipe = pitch - pipeLow; }
    else if (part === felt) Object.assign(n, {technique: 'rolled', hammer: 'felt', pedal: false, pedalDepth: 0, ringBeats: 0});
    else n.technique = part === pluck ? 'pluck' : 'keys';
    if (part === pluck && pitch >= 89) {
      n.upperPluck = true;
      n.velocity = Math.min(51, n.velocity);
      n.mix *= .84;
    }
    notes.push(n);
    bar.palette[n.voice] = n.tone;
  }
  if (local === 0 || local === 4) {
    play(lead, 'melody', s[0], opening, pickup - opening - .085, 67);
    play(lead, 'melody', s[1], pickup, .93 - pickup, 61);
    if (local === 4 && density >= 3) play(answer, 'answer', s[4], .36 + rubato, .28, 53);
  } else if (local === 1 || local === 5) {
    const returning = local === 5;
    play(lead, 'melody', returning ? s[3] : s[2], turn, density || returning ? cadence - turn - .075 : .73, returning ? 66 : 70);
    if (density || returning) play(lead, 'melody', returning ? s[4] : s[3], cadence, .96 - cadence, returning ? 60 : 63);
    if (returning && density === 4) play(accent, 'ornament', s[1], .36 - rubato, .18, 48, true);
  } else if (local === 2 || local === 6) {
    if (density === 0 && local === 2) return notes;
    const end = local === 2 ? s[4] : 0;
    const echo = reply === 'echo' ? s[0] : s[3];
    const first = echo !== end ? echo : s.findLast(degree => degree !== end);
    play(answer, 'answer', first, .14 - rubato, .42, 59);
    if (density >= 2 || local === 6) play(answer, 'answer', end, .66 + rubato, .29, 54);
    if (density >= 3 && local === 2) play(accent, 'ornament', clamp(s[2] + lift, 0, 4), .47, .21, 48, true);
  } else if (local === 3 && density) {
    if (reply !== 'rest' || density === 4) play(answer, 'answer', s[0], .09 + rubato, .58, 54);
    if (density >= 2) play(accent, 'ornament', s[2], .70 - rubato, .24, 46, true);
  }
  return notes;
}

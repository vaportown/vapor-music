// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, colors, keyName, mod, pick, randomFor, timbres} from './forms.mjs';
import {formAt} from './ground.mjs';
import {harmonicAt} from './harmonic-writing.mjs';
import {ambientChord, ambientMelody, voicePad} from './ambient-ensemble.mjs';

const drone = timbres.findIndex(t => t.id === 'analog-drone');
const sinePluck = timbres.findIndex(t => t.id === 'sine-pluck');
const roles = ['pedal', 'fifth', 'colour'];
const inOctave = (pc, floor) => floor + mod(pc - floor, 12);
const pitchClass = p => mod(p, 12);

function design(m, seed) {
  if (m.droneDesign) return m.droneDesign;
  const r = randomFor(seed, m.index, 'held voices');
  return m.droneDesign = {
    bassFloor: 33 + Math.floor(6 * r()), bedFloor: 53 + Math.floor(4 * r()),
    span: pick([12, 16, 20, 24], r), shift: pick([5, 7], r),
    spacing: pick([7, 19, 19], r), shade: pick([5, 6, 8], r), wave: r() * 2 * Math.PI,
    lightPeriod: pick([9, 11, 12, 14], r), lightPhase: Math.floor(7 * r())
  };
}

// Prefer a pitch shared by the whole four-bar progression over one that
// would have to move at the next downbeat. The actual chord still has final
// say, including a written suspension and the pivot into another key.
function bedField(bar, m) {
  const start = bar.position - bar.position % 4, level = bar.harmonyLevel;
  let field = m.droneField;
  if (!field || field.start !== start || field.level !== level || field.writing !== bar.writing) {
    const weights = Array(12).fill(0), reading = {...m, keyboardLast: []};
    for (let i = start; i < Math.min(start + 4, m.design.total); i++) {
      const chord = harmonicAt(reading, formAt(m, i), level, bar.writing);
      for (const pc of chord.tones) weights[pc] += 1;
      for (const p of chord.chord.slice(0, 3)) weights[pitchClass(p)] += .3;
    }
    field = m.droneField = {start, level, ...(bar.writing ? {writing: bar.writing} : {}), weights};
  }
  return field.weights;
}
function bedPitches(bar, d, classes, weights) {
  const home = bar.key.pc, dominant = pitchClass(home + 7);
  const rank = (pc, target) => weights[pc] + (pc === target ? 2.4 : 0) +
    (pc === home ? 1.05 : pc === dominant ? .7 : 0);
  const choose = (options, target) => options.reduce((a, b) => rank(a, target) >= rank(b, target) ? a : b);
  const root = choose(classes, home), pedal = inOctave(root, d.bedFloor);
  const fifth = choose(classes.filter(pc => pc !== root), pitchClass(root + 7));
  const third = classes.filter(pc => pc !== root && pc !== fifth);
  const upper = inOctave(fifth, pedal + 4);
  const colour = third.length ? inOctave(choose(third, home), Math.max(upper + 3, pedal + 10)) : null;
  return [pedal, upper, colour > 82 ? null : colour];
}

function openPitches(bar, m, d, at, shade, foreground) {
  const block = Math.floor(at / d.span) % 4;
  const pc = pitchClass(m.key.pc + (bar.harmonyLevel && block === 2 ? d.shift : 0));
  const pedal = inOctave(pc, foreground ? d.bassFloor : d.bassFloor + 8);
  const fifth = pedal + (!foreground && pedal >= 48 ? 7 : d.spacing);
  const third = m.key.minor ? 3 : 4;
  const intervals = bar.harmonyLevel < 2 ? [third, 7] :
    [third, 2, m.harmony.language === 'Modal jazz' ? 10 : m.key.minor ? 8 : 9, 5];
  const offset = intervals[shade % intervals.length];
  return [pedal, fifth, offset === 7 ? null : inOctave(pc + offset, Math.max(61, fifth + 3))];
}

// A single colour appears after a few bars of air. First look for a note
// the ensemble actually wrote, including its high synth reply. A very thin
// original arrangement can instead send one rounded pluck into the gap.
function ambientAnswer(bar, seed, pitches) {
  if (bar.bridge) return [];
  const r = randomFor(seed, bar.movement, Math.floor(bar.position / 8), 'distant answer');
  const first = 1 + Math.floor(4 * r()), second = 5 + Math.floor(3 * r());
  const measure = bar.position % 8;
  if (measure !== first && (measure !== second || r() >= .19 * bar.density)) return [];
  const target = (.19 + .56 * r()) * bar.beats;
  const classes = pitches.filter(p => p !== null).map(pitchClass);
  const candidates = bar.notes.filter(n => !n.bend && !n.guitarMode && n.pitch >= 60 &&
    classes.includes(pitchClass(n.pitch)) && (n.upperPluck || [2, 4, 5, 7, 8, 9, 10, 12].includes(n.voice)));
  const cost = n => Math.abs(target - n.at) - (n.upperPluck ? bar.beats : 0);
  const source = candidates.length ? candidates.reduce((a, b) => cost(a) <= cost(b) ? a : b) : null;
  const n = source ? {...source} : {voice: 5, tone: sinePluck, pitch: inOctave(pick(classes, r), 72),
    at: target, length: .36 * bar.qpm / 60, velocity: 49, mix: .8, technique: 'pluck'};
  n.at = Math.round(960 * clamp(n.at, .14 * bar.beats, .83 * bar.beats)) / 960;
  n.length = Math.min(n.length, bar.beats - n.at);
  n.velocity = clamp(Math.round(n.velocity * .77), 37, 51);
  n.mix = (n.mix ?? 1) * .79;
  Object.assign(n, {drive: 0, room: .28, taps: [], ambientColour: true});
  if (n.voice === 7) Object.assign(n, {pedal: false, pedalDepth: 0, ringBeats: 0});
  bar.palette[n.voice] = n.tone;
  return [n];
}

export function arrangeAtmosphere(bar, m, seed, sonority, chord, next, plan) {
  const level = bar.atmosphere;
  bar.palette[14] = drone;
  if (!level) return;
  const d = design(m, seed), at = bar.position, block = Math.floor(at / d.shade);
  if (m.droneShade?.block !== block) {
    const r = randomFor(seed, m.index, block, 'pedal colour');
    m.droneShade = {block, index: Math.floor(r() * 4) + Math.max(0, colors.indexOf(plan.color)), breath: r()};
  }
  // The lightest bed belongs to a passage. Its natural exit leaves several
  // whole measures for the rhythm players before the held tone returns.
  if (level === 1 && (at + d.lightPhase) % d.lightPeriod >= Math.ceil(d.lightPeriod * .56)) return;
  const shade = m.droneShade, exposed = level >= 3;
  let pitches;
  if (exposed) {
    pitches = openPitches(bar, m, d, at, shade.index, level === 4);
    if (bar.bridge && next) {
      // Let the upper voice anticipate the new field. Its fundamental can
      // then enter separately; both continue across the movement downbeat.
      const arrival = openPitches(bar, next, design(next, seed), 0, 0, level === 4);
      if (bar.bridge === 2) pitches = [arrival[0], arrival[1], null];
      else pitches = [pitches[0], arrival[1] > pitches[0] + 2 ? arrival[1] : pitches[1], null];
    }
    if (bar.edition >= 13 && level === 3) pitches = ambientChord(bar, m, pitches, plan.color);
    const name = level === 4 ? 'Drone' : 'Ambient';
    bar.notes = level === 4 ? [] : bar.edition >= 13 ? ambientMelody(bar, m, seed, plan, pitches) : ambientAnswer(bar, seed, pitches);
    bar.pedals = [];
    bar.rhythm = {name: 'Sustained tones', style: 'sustain', swing: .5, quiet: true, restraint: true, layered: false, accents: []};
    delete bar.groove;
    delete bar.club;
    delete bar.breakStage;
    delete bar.build;
    bar.layer = bar.process = name;
    bar.arrangement = level === 4 ? 'Open drone' : bar.edition >= 13 ? 'Ambient ensemble' : 'Drone and distant replies';
  } else {
    const classes = sonority?.tones ?? [...new Set(chord.slice(0, 3).map(pitchClass))];
    const field = bedField(bar, m);
    pitches = bar.edition >= 13 && level === 2 ? voicePad(bar, m, seed, classes, chord, field) : bedPitches(bar, d, classes, field);
  }
  const local = at % d.shade;
  if (level === 1 && (shade.breath > .28 || local < 2 || bar.bridge)) pitches[1] = null;
  if (!(bar.edition >= 13 && (level === 2 || level === 3)) && (level === 1 || bar.bridge || at < 2 || local < 1 + block % 2 ||
    shade.breath > (level === 2 ? .34 : .45 + bar.density * .095))) pitches[2] = null;
  const swell = Math.sin(d.wave + at * Math.PI / d.span);
  const velocity = [0, 44, 51, 60, 67][level], mix = [0, .64, .76, .86, .92][level];
  for (const [i, pitch] of pitches.entries()) {
    if (pitch === null) continue;
    bar.notes.push({voice: 14, tone: drone, droneRole: roles[i], pitch, at: 0, length: bar.beats,
      velocity: Math.round(velocity + 3.5 * swell - [0, 3, 7][i]), mix, room: [0, .09, .13, .34, .44][level], drive: 0});
  }
  if (exposed) {
    const names = pitches.filter(p => p !== null).map(p => keyName({pc: pitchClass(p), minor: bar.key.minor}).split(' ')[0]);
    bar.chord = names.join(' · ');
    bar.harmony = {...bar.harmony, bass: pitchClass(pitches[0]), color: bar.chord,
      function: bar.bridge ? 'Common-tone handoff' : bar.edition >= 13 && level === 3 && [2, 3].includes(at % 8) ?
        'Subdominant over pedal' : 'Pedal point'};
    bar.color = bar.chord;
  }
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

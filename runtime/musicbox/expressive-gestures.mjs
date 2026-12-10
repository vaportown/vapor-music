// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, mod, randomFor, timbres} from './forms.mjs';
import {tunings} from './tuning.mjs';

const acoustic = timbres.findIndex(p => p.id === 'acoustic-strum');
const electric = timbres.findIndex(p => p.id === 'electric-strum');
const ribbon = timbres.findIndex(p => p.id === 'glide-synth');
const triad = pitches => [...new Set(pitches.slice(0, 3).map(p => mod(p, 12)))];
const overlaps = (n, at, end) => n.at < end && n.at + n.length > at;
const cadences = new Set(['Preparation', '4–3 suspension', 'Cadential arrival']);

// The pick has to travel across adjacent strings. A four-string inversion
// must fit under one left hand, even in DADGAD or an open tuning.
export function chordGrip(tuning, chord, previous = 3, high = false) {
  const opens = (tunings[tuning] ?? tunings.dadgad).strings;
  const classes = triad(chord);
  let best, least = Infinity;
  if (classes.length < 2) return [];
  for (let first = 0; first <= 3; first++) for (let position = 1; position <= 9; position++) {
    const options = opens.map(open => [0, position, position + 1, position + 2, position + 3]
      .filter(fret => classes.includes((open + fret) % 12)));
    const shape = [];
    function finger(course) {
      if (shape.length >= 3) {
        const top = shape.at(-1).pitch, bottom = shape[0].pitch;
        const members = new Set(shape.map(n => n.pitch % 12));
        const fingers = shape.filter(n => n.fret > 0).length;
        const cost = 14 * (classes.length - members.size) + .40 * Math.abs(top - (high ? 70 : 65))
          + .30 * Math.abs(bottom - (high ? 54 : 48)) + .44 * Math.abs(position - previous)
          + .65 * fingers - 1.6 * shape.length + (shape[0].pitch % 12 === classes[0] ? -1.6 : 0);
        if (cost < least) { least = cost; best = shape.slice(); }
      }
      if (course >= 6 || shape.length === 4) return;
      for (const fret of options[course]) {
        const pitch = opens[course] + fret;
        if (shape.length && pitch < shape.at(-1).pitch + 2) continue;
        shape.push({course, fret, pitch});
        finger(course + 1);
        shape.pop();
      }
    }
    finger(first);
  }
  return best ?? [];
}

function strum(bar, m, sonority, design, beatInCell) {
  const ambient = bar.atmosphere === 3, phase = bar.writing === 'phase';
  const hands = bar.notes.filter(n => n.arpHand);
  if (phase && new Set(hands.map(n => n.voice)).size >= 2) return;
  const possible = design.left ? [2,4,8] : [4,2,8];
  let voice = possible.find(v => !bar.notes.some(n => n.voice === v));
  if (voice === undefined && !ambient && !phase)
    voice = possible.slice(0, 2).find(v => !bar.notes.some(n => n.voice === v && (n.arpHand || n.ambientRole || n.upperPluck)));
  if (voice === undefined) return;
  const grip = chordGrip(bar.tuning, sonority.chord, m.strumFret ?? 3, design.electric);
  if (grip.length < 3) return;
  const tone = design.electric ? electric : acoustic;
  const brisk = bar.writing === 'breakbeat';
  const airy = ambient || bar.writing === 'chorale';
  const strokes = brisk ? [[.12, .17, false, false], [.48, .11, true, true], [.75, .16, false, false]]
    : airy ? [[beatInCell === 2 ? .22 : .04, .56, false, false], [.71, .22, true, false]]
    : [[.04, .42, false, false], [.59, .16, true, beatInCell === 2]];
  const notes = [];
  for (const [fraction, hold, up, mute] of strokes) {
    if (up && (bar.density === 0 || airy && beatInCell === 2)) continue;
    const onset = fraction * bar.beats;
    // Preserve foreground entrances; a brush can sit between them or lower in register.
    if (bar.notes.some(n => n.ambientRole === 'melody' && Math.abs(n.at - onset) < .15)) continue;
    const strings = up ? grip.slice(-3).reverse() : grip;
    const spacing = Math.min((up ? .014 : airy ? .026 : .018) * bar.qpm / 60, bar.beats * .038);
    const end = Math.min(bar.beats - .015, onset + hold * bar.beats);
    for (const [i, note] of strings.entries()) {
      const at = onset + i * spacing;
      const strong = (up ? 55 : 64) - i * (up ? 2 : 3) - (ambient ? 5 : 0);
      const pickup = !design.electric ? 'body' : up ? 'pair' : 'neck';
      notes.push({...note, at, length: Math.min(end - at, mute ? .14 * bar.qpm / 60 : Infinity),
        voice, tone, velocity: strong + (note.fret === 0 ? 2 : 0), pickup,
        technique: mute ? 'mute' : 'strum', strumDirection: up ? 'up' : 'down',
        room: ambient ? .26 : .15, drive: 0, mix: ambient ? .73 : design.electric ? .68 : .87,
        taps: design.electric && !mute ? [[.75, ambient ? .13 : .073, -.32], [1.5, .043, .29]] : []});
    }
  }
  if (!notes.length) return;
  m.strumFret = grip.find(n => n.fret > 0)?.fret ?? 1;
  bar.notes = bar.notes.filter(n => n.voice !== voice).concat(notes);
  bar.palette[voice] = tone;
}

const figures = [
  [[0,0],[.25,1],[.42,2],[.7,1]], [[.06,1],[.35,0],[.5,1],[.73,2]],
  [[0,2],[.29,1],[.53,0],[.75,1]]
];
function glideLine(bar, m, sonority, design, beatInCell) {
  if (bar.writing === 'dialogue' || bar.notes.some(n => n.voice === 1 && (n.ambientRole || n.counterpointRole))) return;
  const ambient = bar.atmosphere === 3;
  const foreground = bar.notes.filter(n => (n.voice === 0 || n.voice === 12 || n.ambientRole) && n.voice !== 1);
  const classes = triad(sonority.chord);
  if (classes.length < 3) return;
  const lower = design.register + (beatInCell === 3 ? 2 : 0);
  const pitches = [];
  for (let p = lower; pitches.length < 3 && p < 79; p++) if (classes.includes(p % 12)) pitches.push(p);
  if (pitches.length !== 3) return;
  const pattern = figures[design.figure], notes = [];
  let prior = m.ribbonLast?.bar === bar.number - 1 ? m.ribbonLast : undefined;
  for (const [i, [fraction, index]] of pattern.entries()) {
    const at = fraction * bar.beats, next = (pattern[i+1]?.[0] ?? .98) * bar.beats;
    const length = (next - at) * (i === 3 ? .72 : ambient ? .94 : .90), pitch = pitches[index];
    if (foreground.some(n => overlaps(n, at, at + length) && (ambient || Math.abs(n.pitch - pitch) < 7))) {
      prior = undefined;
      continue;
    }
    const slideFrom = prior && Math.abs(prior.pitch - pitch) <= 7 && prior.pitch !== pitch;
    const cents = slideFrom ? (prior.pitch - pitch) * 100 : 0;
    const reach = clamp((ambient ? .145 : .104) / (length * 60 / bar.qpm), .15, .52);
    const note = {voice: 1, tone: ribbon, pitch, at, length, velocity: (ambient ? 59 : 69) - (i % 2 ? 5 : 0),
      monoSynth: true, technique: cents ? 'portamento' : 'legato', room: ambient ? .27 : .17, drive: 0,
      mix: ambient ? .73 : .69, taps: [[.75, ambient ? .12 : .07, -.31], [1.5, .035, .31]]};
    if (cents) note.bend = [[0, cents], [reach * .32, cents * .55], [reach * .69, cents * .17], [reach, 0]];
    notes.push(note);
    prior = note;
  }
  if (notes.length < 3 || !notes.some(n => n.bend)) return;
  bar.notes = bar.notes.filter(n => n.voice !== 1).concat(notes);
  bar.palette[1] = ribbon;
  m.ribbonLast = {bar: bar.number, pitch: notes.at(-1).pitch};
}

export function writeExpressiveGestures(bar, m, seed, sonority) {
  if (!(bar.edition >= 16) || !sonority?.chord || bar.bridge || bar.atmosphere === 4 ||
    ['counterpoint', 'drone'].includes(bar.writing) || cadences.has(bar.harmony?.function)) return;
  const section = Math.floor(bar.position / 8), cell = bar.position % 4;
  const r = randomFor(seed, bar.movement, section, bar.writing, 'guitar and ribbon');
  const design = {electric: r() < (bar.writing === 'breakbeat' ? .75 : .43), left: r() < .5,
    register: 55 + Math.floor(r() * 7), figure: Math.floor(r() * figures.length)};
  const chance = r(), offset = r() < .5 ? 0 : 1, beatInCell = mod(cell - offset, 4);
  const ambient = bar.atmosphere === 3, phase = bar.writing === 'phase';
  // Space belongs to the arrangement. Some complete phrases get neither
  // instrument, some let one answer alone, and a few intertwine both.
  if (chance > (ambient ? .88 : phase ? .62 : .80)) return;
  const brushed = chance < .64;
  const sliding = chance > .22;
  const before = bar.notes;
  if (brushed && (beatInCell === 0 || beatInCell === 2)) strum(bar, m, sonority, design, beatInCell);
  if (sliding && (beatInCell === 1 || beatInCell === 3 || ambient && chance > .41 && beatInCell === 0))
    glideLine(bar, m, sonority, design, beatInCell);
  if (bar.notes !== before) bar.notes.sort((a,b) => a.at - b.at || a.voice - b.voice || a.pitch - b.pitch);
}

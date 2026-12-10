// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor, timbres} from './forms.mjs';

const pulse = timbres.findIndex(p => p.id === 'pulse-pluck');
const sine = timbres.findIndex(p => p.id === 'sine-pluck');
// The melody stays acoustic more often than the interlocking hands and the
// punctuating mallet. Increasing the pulse gives more of these jobs to synths.
const chairs = [[0, .13, .62], [1, .18, .53], [2, .18, .74], [4, .30, .65], [5, .41, .56]];
const calls = [
  [.69, null, .43, null], [null, .55, null, .76],
  [.40, null, null, .63], [null, null, .68, null]
];
const centres = [96, 92, 97, 102, 98, 93];
const protectedCadence = new Set(['Preparation', '4–3 suspension', 'Cadential arrival']);

function players(bar, movement, seed) {
  const phrase = Math.floor(bar.position / 4);
  if (movement.pluckSection?.phrase === phrase) return movement.pluckSection;
  const random = randomFor(seed, movement.index, phrase, 'synth pluck desks');
  const swap = random() < .32, seats = [];
  for (const [voice, floor, slope] of chairs) {
    const active = random() < floor + slope * bar.pulseBlend;
    const rounded = voice === 2 ? swap : voice === 4 ? !swap : random() < .53;
    if (active) seats[voice] = rounded ? sine : pulse;
  }
  const shape = Math.floor(random() * calls.length);
  const rotation = Math.floor(randomFor(seed, movement.index, 'treble register')() * centres.length);
  return movement.pluckSection = {phrase, seats, shape, centre: centres[(phrase + rotation) % centres.length]};
}

function colour(n, tone) {
  // A pulse oscillator does not inherit a vibrating course, a bead on a
  // prepared string, or the ring modulator attached to a struck bar.
  for (const key of ['course', 'fret', 'stoppedPitch', 'pickup', 'strike', 'treatment',
    'baffleHz', 'filterHz', 'ringRatio', 'tremolo']) delete n[key];
  n.tone = tone;
  n.technique = 'pluck';
  n.velocity = clamp(n.velocity - 2, 39, 79);
  n.mix = (n.mix ?? 1) * (n.voice === 0 ? .89 : .83);
  n.room = .16;
  n.drive = .006;
  n.taps = [];
}

// Score a single high reply by moving an existing inner attack into another
// octave. Its pitch class belongs to the current sonority, and its original
// rhythmic place remains part of the two interlocking hands or mallet line.
function upperReply(bar, movement, section, sonority) {
  const measure = bar.position % 4, slot = calls[section.shape][measure];
  if (slot === null || bar.bridge || protectedCadence.has(bar.harmony?.function) || !sonority ||
    bar.density === 0 && (section.phrase % 2 || measure > 1)) return;
  const last = movement.upperPluck;
  const near = last && bar.position - last.position <= 6;
  const centre = near && section.centre < 100 ? (last.pitch + 2 * section.centre) / 3 : section.centre;
  const winds = bar.notes.filter(n => n.voice === 12);
  let chosen, cost = Infinity;
  for (const n of bar.notes) {
    if (![2, 4, 5].includes(n.voice) || (n.tone !== pulse && n.tone !== sine) ||
      n.at < bar.beats * .08 || !sonority.tones.includes(n.pitch % 12)) continue;
    const gate = Math.min(n.length, .32 * bar.qpm / 60);
    if (winds.some(w => w.at < n.at + gate + .1 && w.at + w.length > n.at - .1)) continue;
    const phase = n.at / bar.beats;
    if (Math.abs(phase - slot) > .29) continue;
    const pitch = n.pitch + 12 * Math.round((centre - n.pitch) / 12);
    if (pitch < 89 || pitch > 105) continue;
    const distance = 9 * Math.abs(phase - slot) + .10 * Math.abs(pitch - centre) +
      (near ? .075 * Math.abs(pitch - last.pitch) : 0) + (n.voice === 2 ? .45 : 0);
    if (distance < cost) { chosen = {n, pitch, gate}; cost = distance; }
  }
  if (!chosen) return;
  const {n, pitch, gate} = chosen;
  n.pitch = pitch;
  n.upperPluck = true;
  n.length = gate;
  n.velocity = clamp(Math.round(48 + .34 * (n.velocity - 58) - .25 * (pitch - 94)), 39, 54);
  n.mix *= .87;
  n.room = .21;
  movement.upperPluck = {position: bar.position, pitch};
}

export function arrangePlucks(bar, movement, seed, sonority) {
  const section = players(bar, movement, seed);
  for (const [voice] of chairs) {
    const tone = section.seats[voice], source = timbres[bar.palette[voice]];
    if (tone === undefined || !source || source.id && !(voice === 5 && source.id === 'glass-pluck')) continue;
    bar.palette[voice] = tone;
    for (const n of bar.notes) if (n.voice === voice) colour(n, tone);
  }
  if (bar.edition < 14) upperReply(bar, movement, section, sonority);
}

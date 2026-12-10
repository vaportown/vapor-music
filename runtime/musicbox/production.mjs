// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Performance instructions in quarter notes and cents. Both renderers consume
// these exact gestures, including the tempo and position of each tape head.
import {isBowed, bowRelease} from './bowed.mjs';
import {strummed} from './strummed-strings.mjs';
import {choirRelease} from './choir.mjs';
import {clamp, stringFamilies, timbres} from './forms.mjs';
export const roomSeconds = 2.25;
export const groupNames = [
  'Plucks',
  'Piano',
  'Tines',
  'Mallets',
  'Drums',
  'Bass',
  'Bows',
  'Choir',
  'Pipes',
  'Sub'
];
const studioGroups = ['Plucks/lead', 'Keys/chords', 'Electric', 'Mallets/FX', 'Drums', 'Bass', 'Bows/pads', 'Voices', 'Pipes', 'Sub'];
const instrumentalGroups = studioGroups.with(7, null);
const droneGroups = studioGroups.with(7, 'Drones');
export const groupsFor = (bar) => bar.edition >= 12 ? droneGroups : bar.edition >= 9 ? instrumentalGroups : bar.edition >= 7 ? studioGroups : groupNames;
export const groupColors = [
  '#f2ae6f',
  '#b5d3ff',
  '#c2a0ff',
  '#59d9cc',
  '#ff8193',
  '#bddf78',
  '#f3afda',
  '#b3f6dc',
  '#ebc190',
  '#86c9bd'
];
export const drumRow = (p) => ({36: 0, 37: 1, 38: 2, 39: 2, 70: 3, 42: 3, 46: 3, 49: 4, 51: 4})[p] ?? 4;
export const groupOf = (n) => {
  const patch = timbres[n.tone];
  if (patch.group !== undefined) return patch.group;
  const f = patch.family;
  if (n.voice === 13) return 9;
  if (n.voice === 12) return 8;
  if (n.voice === 3) return 5;
  if (isBowed(f)) return 6;
  if (f === 'choir' || f === 'vocalTract') return 7;
  return f === 'piano' ? 1 : f === 'rhodes' ? 2 : f === 'kit' ? 4 : stringFamilies.has(f) ? 0 : 3;
};
const levels = [0.39, 0.23, 0.31, 0.44, 0.3, 0.28, 0.47, 0.35, 0.34, 0.137, 0.122, 0.19, 0.145, 0.24, 0.53];
const drumLevels = {36: 1, 39: 0.72, 70: 0.48, 38: 0.72, 37: 0.57, 42: 0.41, 46: 0.45, 49: 0.5, 51: 0.48};
export const releaseFloor = 0.0001;
export const peakFor = (n) =>
  (n.mix ?? 1) *
  levels[n.voice] *
  (n.voice === 3 && timbres[n.tone].variant === 'pick' ? 1.28 : 1) *
  (n.velocity / 100) ** 1.5 *
  (n.voice === 6 ? (drumLevels[n.pitch] ?? 0.5) : 1);

// Roll the tone back on the wound string before the cabinet, drive and room.
// Tracking the fret leaves the first few harmonics audible higher up the neck.
export function finishBassTone(bar) {
  for (const n of bar.notes) {
    const patch = timbres[n.tone];
    if (n.voice !== 3 || patch.family !== 'bass') continue;
    // Felt already damps the winding itself. Keep the player's soft onset
    // and pickup colour, including the paired coils, on the ordinary settings.
    if (patch.variant === 'damp') {
      n.drive = Math.min(n.drive ?? .025, .16);
      continue;
    }
    const picked = patch.variant === 'pick';
    if (picked && n.pickup === 'bridge')
      n.pickup = bar.articulation.pickup === 'pair' ? 'pair' : 'neck';
    const fundamental = 440 * 2 ** ((n.pitch - 69) / 12);
    const harmonics = picked ? 5.3 : 8.8;
    const touch = n.technique === 'mute' ? .82 : 1;
    n.bassToneHz = Math.round(clamp(fundamental * harmonics * touch, 275, picked ? 760 : 1180));
    n.drive = Math.min(n.drive ?? .025, picked ? .035 : .06);
  }
}
export const usesPedal = (bar, index) =>
  ['Afterglow', 'Bridge', 'Overlap'].includes(bar.layer) || index % 4 < 2;
export const chokeTime = 0.014;
export function chokeGroup(n) {
  if (n.course !== undefined && strummed(timbres[n.tone]?.family)) return 'strum/' + n.voice + '/' + n.course;
  if (n.course !== undefined && timbres[n.tone]?.family === 'shoegazeGuitar')
    return 'guitar/' + n.voice + '/' + n.course;
  if (n.monoSynth) return 'mono-synth/' + n.voice;
  if (n.voice === 13) return 'sub';
  if (n.voice === 12) return 'pipes';
  if (n.voice === 3) return 'bass';
  if (n.course !== undefined) return n.course;
  if (n.voice === 7 || n.voice === 8) return 'key/' + n.voice + '/' + n.pitch;
  if (n.voice === 6 && (n.pitch === 42 || n.pitch === 46)) return 'hats';
  return null;
}
export function bendAt(curve, phase) {
  if (!curve?.length) return 0;
  for (let i = 1; i < curve.length; i++) {
    const [t, c] = curve[i],
      [previous, from] = curve[i - 1];
    if (phase <= t) return from + ((c - from) * Math.max(0, phase - previous)) / (t - previous);
  }
  return curve.at(-1)[1];
}
export function portamentoVoice(n, patch = timbres[n.tone]) {
  if (patch?.id === 'glide-synth') return n.voice === 1 && n.pitch >= 52 && n.pitch <= 79;
  return n.pitch <= 65 && (n.voice === 3 && patch?.id === 'rubber-bass' ||
    n.voice === 1 && (patch?.id === 'pulse-lead' || patch?.id === 'sync-lead'));
}
const rooms = {
  dry: [0.14, 0.08, 0.025],
  room: [0.37, 0.19, 0.045],
  echo: [0.35, 0.46, 0.09],
  drive: [0.24, 0.22, 0.32],
  bloom: [0.58, 0.38, 0.065],
  flutter: [0.29, 0.43, 0.19]
};
export function dress(bar, index, rotation = 0) {
  const a = bar.articulation,
    profile = rooms[a.space] ?? rooms.room;
  const pitchOrnaments = (bar.edition ?? 1) < 10;
  for (const [i, n] of bar.notes.entries()) {
    const f = timbres[n.tone].family,
      g = groupOf(n),
      key = n.pitch + i + index + rotation;
    const string = g === 0,
      drum = g === 4,
      sparse = bar.layer === 'Afterglow' || bar.layer === 'Bridge';
    if (g === 5)
      n.pickup = timbres[n.tone].variant === 'pick' ? 'bridge' : a.pickup === 'pair' ? 'pair' : 'neck';
    else if (string)
      n.pickup = ['wire', 'harp', 'bass'].includes(f) ? a.pickup : a.pickup === 'bridge' ? 'piezo' : 'body';
    else if (g === 2) n.pickup = a.pickup === 'bridge' ? 'close' : 'offset';
    if (g === 3 || drum) n.strike = key % 4 === 0 || (bar.layer === 'Lift' && key % 2) ? 'edge' : 'center';
    const bend =
      pitchOrnaments && string &&
      n.technique !== 'chime' &&
      (n.technique === 'bend' ||
        n.technique === 'slide' ||
        (n.voice === 4 && key % 8 === 0) ||
        (sparse && n.voice === 0 && key % 3 === 0));
    if (bend)
      n.bend =
        n.technique === 'slide'
          ? [
              [0, -150],
              [0.47, 0],
              [1, 0]
            ]
          : key % 2
            ? [
                [0, -64],
                [0.32, 0],
                [1, 0]
              ]
            : [
                [0, 0],
                [0.42, 62],
                [0.84, 0],
                [1, 0]
              ];
    if (pitchOrnaments && drum && n.pitch !== 36 && (a.space === 'flutter' || sparse) && key % 4 === 0)
      n.bend = [
        [0, 0],
        [0.63, -83],
        [1, -120]
      ];
    const weight =
      n.voice === 3
        ? 0.14
        : drum
          ? ({36: 0.08, 37: 0.98, 38: 0.75, 42: 0.38, 46: 0.7, 49: 0.81, 51: 0.86}[n.pitch] ?? 0.5)
          : n.voice === 2
            ? 0.56
            : g === 2
              ? 0.95
              : 0.82;
    n.room = clamp((profile[0] + (sparse ? 0.16 : 0)) * weight, 0, 0.85);
    n.drive = profile[2] * (drum ? 0.65 : g === 2 ? 1.08 : 0.8);
    const echo = (profile[1] + (sparse ? 0.2 : 0)) * weight;
    n.taps = [];
    if (echo > 0.075 && (sparse || key % 3 !== 0)) {
      const beat = a.space === 'flutter' ? 0.375 : 0.75;
      const flutter = a.space === 'flutter' ? 0.0024 : 0.00065;
      n.taps.push([beat, echo * 0.67, -0.46, flutter], [beat + 0.5, echo * 0.34, 0.56, flutter]);
      if (echo > 0.34) n.taps.push([beat * 2 + 0.5, echo * 0.18, -0.24, flutter]);
    }
    if (g >= 6) {
      n.room = (g === 7 ? 0.24 : 0.14) + profile[0] * 0.47;
      n.drive = 0.012;
      n.taps = [];
    }
    if (g === 1) n.pedal = usesPedal(bar, index);
  }
}
export function releaseFor(n) {
  if (n.technique === 'mute' && strummed(timbres[n.tone]?.family)) return .042;
  const patchRelease = timbres[n.tone]?.release;
  if (n.voice !== 6 && patchRelease !== undefined) return patchRelease;
  const group = groupOf(n);
  if (n.baffleHz) return group === 4 ? 0.105 : 0.16;
  if (group === 9) return 0.17;
  if (group === 8) return 0.16;
  if (group === 6) return bowRelease;
  if (group === 7) return choirRelease;
  if (group === 5)
    return n.technique === 'mute'
      ? 0.055
      : ({ring: 0.43, damp: 0.08, pick: 0.16}[timbres[n.tone].variant] ?? 0.19);
  if (group === 4)
    return {36: 0.37, 37: 0.12, 38: 0.26, 42: 0.07, 46: 0.38, 49: 1.25, 51: 0.85}[n.pitch] ?? 0.18;
  if (group === 3 && timbres[n.tone].family === 'crotales') return 1.36;
  if (group === 3 && timbres[n.tone].family === 'slit') return 0.23;
  if (group === 1) {
    if (n.pedalDepth !== undefined) return 0.12 + 0.055 * Math.max(0, (67 - n.pitch) / 24);
    return n.pedal ? 0.93 : 0.13;
  }
  if (group === 2) return 0.44;
  if (group === 0) return n.technique === 'mute' ? 0.045 : n.fret === 0 ? 0.42 : 0.25;
  return 0.54;
}

// Shared by Web Audio automation and the keys below the roll.
export function bowEnvelope(n, length) {
  const attack = Math.min(length * 0.19, n.voice === 11 ? 0.14 : n.technique === 'flautando' ? 0.1 : 0.065);
  return [
    [0, 0.025],
    [attack, n.technique === 'crescendo' ? 0.47 : 0.82],
    [Math.max(attack, length * (n.technique === 'crescendo' ? 0.68 : 0.39)), 1],
    [length, 0.84]
  ];
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';
// Group is the existing UI instrument group. Keep each edition's programs
// together so historical numeric timbre IDs stay fixed in forms.mjs.
function studioPatch([id, name, role, group, program, release]) {
  return {id, name, role, group, program, release, variant: id,
    family: role === 'voice' ? 'syllable' : 'studioSynth'};
}

export const studioPatches = [
  ['sine-sub', 'Sine sub', 'bass', 9, 38, 0.08],
  ['rubber-bass', 'Rubber bass', 'bass', 5, 39, 0.09],
  ['pulse-lead', 'Pulse lead', 'lead', 0, 80, 0.11],
  ['sync-lead', 'Sync lead', 'lead', 0, 81, 0.12],
  ['fm-keys', 'FM keys', 'keys', 2, 5, 0.24],
  ['drawbar-keys', 'Drawbar organ', 'keys', 1, 16, 0.075],
  ['glass-pluck', 'Glass pluck', 'pluck', 3, 10, 0.24],
  ['pwm-strings', 'PWM strings', 'pad', 6, 49, 0.34],
  ['air-pad', 'Air pad', 'pad', 6, 89, 0.39],
  ['grain-cloud', 'Grain cloud', 'texture', 3, 99, 0.29],
  ['solo-voice', 'Solo voice', 'voice', 7, 53, 0.12],
  ['vocal-chop', 'Vocal chops', 'voice', 7, 54, 0.045],
  ['poly-brass', 'Poly brass', 'chords', 1, 62, 0.16]
].map(studioPatch);

export const electronicPlucks = [
  ['pulse-pluck', 'Pulse pluck', 'pluck', 0, 80, 0.095],
  ['sine-pluck', 'Sine pluck', 'pluck', 0, 102, 0.145]
].map(studioPatch);

export const balladPatches = [
  ['celestial-harp', 'Celestial harp', 'pluck', 0, 46, .28],
  ['muted-synth-bass', 'Muted synth bass', 'bass', 5, 38, .095]
].map(studioPatch);

export const retroPatches = [
  ['contour-bass', 'Contour bass', 'bass', 5, 38, .082],
  ['chorus-poly', 'Chorus poly', 'chords', 1, 90, .205],
  ['fm-bell-keys', 'Bell electric piano', 'keys', 2, 5, .185]
].map(values => ({...studioPatch(values), since: 18})).concat({id: 'circuit-kit', name: 'Circuit kit',
  family: 'kit', role: 'drums', group: 4, program: 24, variant: 'circuit-kit', since: 18});

export const syllableVowels = Object.freeze({
  ah: 'ah', oh: 'oh', ma: 'ah', na: 'ah', la: 'ah', da: 'ah', ta: 'ah',
  ka: 'ah', sa: 'ah', sha: 'ah', ya: 'ah', wa: 'ah', hey: 'eh', doo: 'oo'
});
// [fraction of the gate, source playback rate, offset into the generated vowel in seconds]
const chopShapes = {
  single: [[0, 1, 0]],
  double: [[0, 1, 0], [0.5, 1, 0.045]],
  triplet: [[0, 1, 0], [1 / 3, 2, 0.048], [2 / 3, 1, 0.025]],
  backspin: [[0, 1, 0], [0.5, 2, 0.046], [0.75, -1, 0.064]]
};
export const chopModes = Object.keys(chopShapes);
export const vocalGate = (seconds) => Math.max(0.018, Math.round(seconds * 1000) / 1000);
export function chopSlices(mode, gate) {
  const plan = chopModes.includes(mode) ? chopShapes[mode] : chopShapes.double;
  return plan.map(([fraction, speed, offset], i) => {
    const start = fraction * gate, next = plan[i + 1];
    const boundary = next ? next[0] * gate : gate;
    const gap = next ? Math.min(0.019, (boundary - start) * 0.13) : 0;
    return {start, end: boundary - gap, speed, offset};
  });
}

const vowels = ['oo', 'oh', 'ah', 'eh', 'ee'];
const classicDurations = [0.24, 0.48, 0.85, 1.5, 2.5, 4, 6, 9];

export const ribbonCents = cents => Math.min(1200, Math.max(-1200, cents));

// At a long key hold the attack plays once. Keep an integral number of
// fundamental cycles in the body loop and match its detuned layer at the seam.
export function ribbonLoopFrames(frequency) {
  const start = Math.round(.78 * rate);
  const cycles = Math.max(1, Math.round(.76 * frequency));
  return [start, start + Math.round(cycles * rate / frequency)];
}

export function studioZone(patch, note, seconds) {
  const singing = patch.family === 'syllable';
  const root = singing ? note.pitch : Math.round(note.pitch / 3) * 3;
  const firm = note.velocity >= 78;
  let variant = patch.id, gate, loop;
  if (singing) {
    const syllable = Object.hasOwn(syllableVowels, note.syllable) ? note.syllable : 'ah';
    const from = vowels.includes(note.vowels?.[0]) ? note.vowels[0] : syllableVowels[syllable];
    const to = vowels.includes(note.vowels?.[1]) ? note.vowels[1] : syllable === 'hey' ? 'ee' : from;
    const chop = patch.id === 'solo-voice' ? 'single' : chopModes.includes(note.chop) ? note.chop : 'double';
    variant = [patch.id, syllable, from, to, chop].join('/');
    gate = vocalGate(seconds);
  } else {
    // Key-off is scheduled at its exact score time. A shared buffer needs
    // enough material for the highest transposition in this note's zone.
    const carry = patch.id === 'muted-synth-bass' && note.bassTie ? 1 : 0;
    const ribbon = patch.id === 'glide-synth';
    const bend = ribbon && note.bend ? note.bend.reduce((highest, point) =>
      Math.max(highest, ribbonCents(point[1]) / 100), 0) : 0;
    const needed = (seconds + patch.release + 0.025) * 2 ** ((note.pitch + bend - root) / 12) + carry;
    // An anticipated bass note can be tied by a later measure. Its source
    // always has a seamless body so the next segment can resume this exact
    // attack's waveform, even across tempo or velocity-layer changes.
    if (patch.id === 'contour-bass' || (ribbon || patch.id === 'chorus-poly') && needed > 2.5) {
      variant = patch.id + '-loop';
      gate = 1.75;
      loop = ribbonLoopFrames(440 * 2 ** ((root - 69) / 12)).map(frame => frame / rate);
    } else if (patch.id === 'fm-bell-keys') {
      // The struck digital tine has no sustained DC source. After nine
      // seconds it is below its decay floor even if the key stays down.
      gate = classicDurations.find(duration => duration >= needed) ?? 9;
    } else gate = classicDurations.find(duration => duration >= needed) ?? Math.ceil(needed);
  }
  return {family: patch.family, root, firm, gate, variant, ...(loop && {loop}), key: [patch.family, root, firm, gate, variant].join('/')};
}

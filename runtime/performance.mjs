// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {currentEdition} from './edition.mjs';
import {validBend, checkEnvironment, checkGrain, checkPhraseAutomation} from './texture-gestures.mjs';
import {barQuarters, keyName, timbres} from './musicbox/forms.mjs';
import {parts} from './musicbox/seats.mjs';

// Editions 1–6 predate named patches. Publish permanent names for their slots.
const historical = [
  'celesta', 'pocket-flute', 'silk-pulse', 'glass-bells', 'soft-triangle', 'gut-lute',
  'reed-organ', 'velvet-bass', 'wire-harp', 'air-choir', 'bowed-silk', 'drum-kit',
  'rosewood-bars', 'bronze-keys', 'steel-bars', 'nylon-guitar', 'steel-guitar', 'wound-bass',
  'felt-piano', 'electric-tines', 'bamboo-tubes', 'porcelain-bowls', 'aluminium-bars',
  'cello', 'viola', 'chamber-choir', 'long-ring-bass', 'picked-bass', 'felt-muted-bass',
  'slit-drum', 'crotales', 'stopped-bamboo-pipes', 'contrabass-string', 'vocal-tract-choir'
];
export const instruments = Object.freeze(timbres.map((t, tone) => Object.freeze({
  tone, id: t.id ?? historical[tone], name: t.name, family: t.family, program: t.program
})));
export const voices = Object.freeze(parts.map(({name, pan, channel}, voice) =>
  Object.freeze({voice, name, pan, channel})));
const byId = new Map(instruments.map(p => [p.id, p]));

export const toneAvailable = (tone, edition) => (timbres[tone]?.since ?? 1) <= edition;

export function instrument(id) {
  const found = Number.isInteger(id) ? instruments[id] : byId.get(id);
  if (!found) throw new RangeError('Unknown instrument: ' + id);
  return found;
}
function integer(value, low, high, field) {
  if (!Number.isInteger(value) || value < low || value > high)
    throw new RangeError(field + ' must be an integer between ' + low + ' and ' + high);
}

export function definePatch({id, name, range, controls = {}, midi, render}) {
  if (typeof id !== 'string' || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id) || byId.has(id))
    throw new RangeError('Choose a distinct, stable patch id such as soft-bell');
  if (typeof name !== 'string' || !name.trim() || typeof render !== 'function')
    throw new TypeError('A patch needs a name and a PCM renderer');
  if (!Array.isArray(range) || range.length !== 2) throw new RangeError('Provide [lowest, highest] MIDI pitches');
  integer(range[0], 0, 127, 'lowest pitch');
  integer(range[1], range[0], 127, 'highest pitch');
  const fallback = instrument(midi?.instrument);
  if (fallback.program === undefined || fallback.family === 'kit' || fallback.family === 'analogDrone')
    throw new RangeError('Use a pitched, sampled MIDI fallback for a custom patch');
  const program = midi.program ?? fallback.program;
  integer(program, 0, 127, 'MIDI program');
  const parameters = Object.create(null);
  for (const key of Object.keys(controls).sort()) {
    const {min, max, default: initial} = controls[key];
    if (!key || ![min,max,initial].every(Number.isFinite) || min > initial || initial > max)
      throw new RangeError('Invalid control bounds or default for ' + key);
    parameters[key] = Object.freeze({min, max, default: initial});
  }
  return Object.freeze({id, name, range: Object.freeze([...range]), controls: Object.freeze(parameters),
    midi: Object.freeze({instrument: fallback.id, program}), render});
}

export function patchControls(descriptor, pitch, supplied = {}) {
  if (pitch < descriptor.range[0] || pitch > descriptor.range[1])
    throw new RangeError('Pitch is outside the range of ' + descriptor.id);
  const settings = Object.create(null);
  for (const key of Object.keys(supplied)) {
    if (!Object.hasOwn(descriptor.controls, key)) throw new RangeError('Unknown patch control: ' + key);
  }
  for (const [key, spec] of Object.entries(descriptor.controls)) {
    const value = supplied[key] ?? spec.default;
    if (!Number.isFinite(value) || value < spec.min || value > spec.max)
      throw new RangeError('Invalid patch control: ' + key);
    settings[key] = value;
  }
  return settings;
}

export function createBar({qpm = 96, meter = [4, 4], key = {pc: 0, minor: false}, notes,
  palette = [], edition = currentEdition, number = 0, movement = 1, title = 'Handwritten', ...fields}) {
  integer(edition, 1, currentEdition, 'edition');
  integer(meter[0], 1, 32, 'meter numerator');
  if (![1, 2, 4, 8, 16, 32].includes(meter[1])) throw new RangeError('Invalid meter denominator');
  if (!Number.isFinite(qpm) || qpm < 4 || qpm > 1000) throw new RangeError('qpm must be 4–1000');
  integer(key.pc, 0, 11, 'key.pc');
  if (!Array.isArray(notes) || !Array.isArray(palette) || palette.length > voices.length)
    throw new TypeError('Provide notes and a palette of at most ' + voices.length + ' voices');
  const beats = barQuarters(meter);
  checkEnvironment(fields.environment, edition, beats);
  const chair = Array.from(palette, id => id == null ? null : instrument(id).tone);
  if (chair.some(tone => tone != null && !toneAvailable(tone, edition))) throw new RangeError('Instrument requires a later musical edition');
  const performed = notes.map(({instrument: id, tone, ...n}) => {
    if (!validBend(n.bend, edition)) throw new RangeError('Invalid pitch bend curve');
    checkGrain(n.grain, edition);
    checkPhraseAutomation(n, edition);
    integer(n.voice, 0, voices.length - 1, 'voice');
    integer(n.pitch, 0, 127, 'pitch');
    integer(n.velocity, 1, 127, 'velocity');
    if (!Number.isFinite(n.at) || !Number.isFinite(n.length) || n.at < 0 ||
        n.length <= 0 || n.at + n.length > beats + 1e-8) throw new RangeError('Note exceeds its measure');
    const descriptor = id && typeof id === 'object' ? id : undefined;
    const selected = instrument(descriptor ? descriptor.midi.instrument : (id ?? tone ?? chair[n.voice]));
    if (!toneAvailable(selected.tone, edition)) throw new RangeError('Instrument requires a later musical edition');
    if (descriptor) {
      n.patch = descriptor.id;
      n.midiProgram = descriptor.midi.program;
      n.controls = {...patchControls(descriptor, n.pitch, n.controls)};
    }
    if (chair[n.voice] != null && chair[n.voice] !== selected.tone)
      throw new RangeError('Each voice has one instrument per bar');
    if ((n.voice === 6) !== (selected.family === 'kit')) throw new RangeError('Voice 6 is the drum kit');
    if ((n.voice === 14) !== (selected.family === 'analogDrone') ||
        (n.voice === 14 && (edition < 12 || n.patch || !['pedal','fifth','colour'].includes(n.droneRole))))
      throw new RangeError('Voice 14 requires an analog-drone role in edition 12 or later');
    if (n.mix !== undefined && (!Number.isFinite(n.mix) || n.mix < 0 || n.mix > 1))
      throw new RangeError('mix must be between zero and one');
    chair[n.voice] = selected.tone;
    return {...n, tone: selected.tone};
  }).filter(n => n.mix !== 0);
  return {...fields, edition, number, position: fields.position ?? number, movement, title,
    dance: fields.dance ?? 'Score', qpm, meter: [...meter], beats, key: {...key}, keyLabel: keyName(key),
    palette: Array.from(chair, id => id ?? null), notes: performed.sort((a,b) => a.at - b.at || a.voice - b.voice)};
}

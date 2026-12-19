// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The plan a model writes and the composer realises. It is the whole interface between a language model
// and the engine: the model decides what the piece is and how it unfolds; the engine writes every note.
// Every field is checked and clamped by `normalizePlan`, so a poor plan still makes music.

import {styleNames} from './styles.mjs';
import {instruments} from '../track/catalog.mjs';

/** Styles a plan may blend. New styles join here when the engine learns them. */
export const planStyles = styleNames;

/** Instruments by name, from the catalogue. */
export const planInstruments = instruments.map(entry => entry.id);

export const endings = ['none', 'fill', 'rise', 'fade', 'crash', 'build', 'ritardando', 'brake', 'cut', 'chop', 'chop6', 'chop8'];

export const planRoles = ['lead', 'counter', 'comp', 'pad', 'arp', 'bass', 'drums', 'perc', 'texture', 'voice2', 'voice3', 'voice4'];

/** What a section does in the piece. Pop roles, then the roles of classical forms. */
export const sectionRoles = ['intro', 'verse', 'pre', 'chorus', 'drop', 'build', 'break', 'bridge', 'solo', 'outro',
  'theme', 'variation', 'exposition', 'episode', 'development', 'recapitulation', 'trio', 'interlude', 'coda'];

/** Where a section's harmony goes. */
export const harmonyMoves = ['home', 'verse', 'away', 'pre', 'turnaround', 'pedal', 'relative', 'dominant', 'subdominant', 'up-step', 'chromatic', 'modal-drift'];

/** What the tune does in a section. */
export const leadMoves = ['state', 'answer', 'vary', 'invert', 'fragment', 'climax', 'stretch', 'solo', 'rest'];
export const contours = ['arch', 'rise', 'fall', 'wave', 'static', 'zigzag'];
export const openings = ['layered', 'together'];
export const moodAxes = ['energy', 'valence', 'space', 'density', 'complexity', 'warmth'];

/** Textural and contrapuntal devices the engine knows. */
export const devices = [
  // counterpoint
  'imitation', 'canon', 'fugue-exposition', 'stretto', 'inversion', 'augmentation', 'diminution', 'contrary-motion',
  'countersubject', 'ground-bass', 'pedal-point', 'chorale', 'suspensions', 'walking-bass', 'alberti', 'hocket',
  // arrangement
  'call-response', 'unison', 'octave-doubling', 'ostinato', 'drone', 'stop-time', 'riser', 'drop', 'swell', 'solo-break'
];

export const textures = ['groove', 'melody-accompaniment', 'contrapuntal', 'chorale', 'ostinato', 'drone', 'wash'];
export const meters = ['4/4', '3/4', '6/8', '2/4', '12/8'];
export const modes = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic-minor', 'pentatonic', 'blues', 'pelog', 'hirajoshi'];
export const tonics = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const unit = {type: 'number', minimum: -1, maximum: 1};

/** JSON Schema for one plan. Kept small: every token is one a small model has to write. */
export const planSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'styles', 'mood', 'tempo', 'tonic', 'mode', 'meter', 'texture', 'band', 'sections'],
  properties: {
    title: {type: 'string', maxLength: 40},
    styles: {type: 'array', minItems: 1, maxItems: 3, items: {type: 'object', additionalProperties: false, required: ['style', 'weight'],
      properties: {style: {enum: planStyles}, weight: {type: 'number', minimum: 0, maximum: 1}}}},
    mood: {type: 'object', additionalProperties: false, required: moodAxes,
      properties: Object.fromEntries([...moodAxes, 'tension'].map(name => [name, unit]))},
    tempo: {type: 'integer', minimum: 40, maximum: 200},
    tonic: {enum: tonics},
    mode: {enum: modes},
    meter: {enum: meters},
    swing: {type: 'boolean'},
    opening: {enum: openings},
    contrast: {type: 'number', minimum: 0, maximum: 1},
    texture: {enum: textures},
    band: {type: 'array', minItems: 1, maxItems: 8, items: {type: 'object', additionalProperties: false, required: ['role', 'instrument'],
      properties: {role: {enum: planRoles}, instrument: {enum: planInstruments}}}},
    motif: {type: 'object', additionalProperties: false, properties: {
      contour: {enum: contours},
      rhythm: {enum: ['long', 'even', 'dotted', 'syncopated', 'running', 'lilting']},
      range: {enum: ['narrow', 'medium', 'wide']}}},
    sections: {type: 'array', minItems: 1, maxItems: 14, items: {type: 'object', additionalProperties: false, required: ['role', 'bars', 'energy', 'play'],
      properties: {
        name: {type: 'string', maxLength: 16},
        role: {enum: sectionRoles},
        bars: {type: 'integer', minimum: 2, maximum: 32},
        energy: {type: 'number', minimum: 0, maximum: 1},
        play: {type: 'array', minItems: 1, maxItems: 8, uniqueItems: true, items: {enum: planRoles}},
        harmony: {enum: harmonyMoves},
        lead: {enum: leadMoves},
        devices: {type: 'array', maxItems: 4, uniqueItems: true, items: {enum: devices}},
        drums: {enum: ['full', 'half', 'sparse', 'none']},
        into: {enum: endings}
      }}}
  }
};

/** A plan for the next part of a playing piece (Extend mode): the sections to add, and why. */
export const continueSchema = {
  type: 'object', additionalProperties: false, required: ['sections'],
  properties: {why: {type: 'string', maxLength: 120}, sections: planSchema.properties.sections}
};

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {expressivePatches} from './strummed-strings.mjs';
import {electronicPlucks, studioPatches, balladPatches, retroPatches} from './studio-patches.mjs';
import {shoegazeGuitar} from './guitar-pickup.mjs';
// Durations in the rhythm table are fractions of a bar, in twelfths.
// A negative span is a rest. Positive spans determine attacks and breathing room.
export const rhythms = {
  walk: [3, 3, 3, 3],
  cradle: [4, 2, 4, 2],
  sigh: [6, 3, 3],
  steps: [3, 1.5, 1.5, 3, 3],
  lift: [-2, 2, 2, 4, 2],
  lace: [2, 2, 2, 3, 1.5, 1.5],
  drift: [6, 4, 2],
  skip: [4.5, 1.5, 3, 3],
  turn: [3, 1.5, 1.5, 1.5, 1.5, 3],
  breath: [4, 2, -2, 4],
  three: [4, 4, 4],
  minuet: [4, 2, 2, 4],
  veil: [-3, 3, 3, 3],
  line: [6, 6],
  six: [2, 2, 2, 2, 2, 2],
  dotted: [3, 1, 2, 3, 1, 2],
  linger: [8, 2, 2]
};
export const dances = [
  {
    name: 'Siciliana',
    meter: [6, 8],
    bpm: 58,
    rhythms: ['dotted', 'cradle', 'six', 'lift'],
    bass: 'rock',
    forms: ['AABA', 'ABACA'],
    color: 'water'
  },
  {
    name: 'Minuet',
    meter: [3, 4],
    bpm: 92,
    rhythms: ['minuet', 'three', 'breath', 'linger'],
    bass: 'dance',
    forms: ['AABA', 'ABBA'],
    color: 'garden'
  },
  {
    name: 'Invention',
    meter: [4, 4],
    bpm: 82,
    rhythms: ['steps', 'turn', 'veil', 'walk'],
    bass: 'walk',
    forms: ['ABCA', 'ABAAC'],
    color: 'clock'
  },
  {
    name: 'Chaconne',
    meter: [3, 4],
    bpm: 82,
    rhythms: ['three', 'minuet', 'linger', 'lace'],
    bass: 'ground',
    forms: ['AABA', 'ABACA'],
    color: 'night'
  },
  {
    name: 'Bourrée',
    meter: [2, 4],
    bpm: 86,
    rhythms: ['veil', 'walk', 'sigh', 'steps'],
    bass: 'dance',
    forms: ['AABBA', 'ABBA'],
    color: 'hill'
  },
  {
    name: 'Air',
    meter: [4, 4],
    bpm: 67,
    rhythms: ['sigh', 'drift', 'line', 'skip'],
    bass: 'sustain',
    forms: ['ABCA', 'AABA'],
    color: 'cloud'
  },
  {
    name: 'Gigue',
    meter: [6, 8],
    bpm: 66,
    rhythms: ['six', 'cradle', 'dotted', 'breath'],
    bass: 'rock',
    forms: ['ABBA', 'AABCA'],
    color: 'river'
  },
  {
    name: 'Allemande',
    meter: [4, 4],
    bpm: 76,
    rhythms: ['steps', 'skip', 'turn', 'sigh'],
    bass: 'walk',
    forms: ['ABBA', 'ABACA'],
    color: 'wood'
  }
];
// Stable IDs preserve the original MIDI program assignments for saved scores.
export const stringFamilies = new Set(['nylon', 'wire', 'lute', 'harp', 'gut', 'bass']);
export const timbres = [
  {name: 'Celesta', program: 8, family: 'tine'},
  {name: 'Pocket flute', program: 73, family: 'nylon'},
  {name: 'Silk pulse', program: 80, family: 'wire'},
  {name: 'Glass bells', program: 10, family: 'glass'},
  {name: 'Soft triangle', program: 79, family: 'gut'},
  {name: 'Gut lute', program: 24, family: 'lute'},
  {name: 'Reed organ', program: 20, family: 'wire'},
  {name: 'Velvet bass', program: 38, family: 'bass'},
  {name: 'Wire harp', program: 46, family: 'harp'},
  {name: 'Air choir', program: 52, family: 'tine'},
  {name: 'Bowed silk', program: 89, family: 'wood'},
  {name: 'Drum kit', family: 'kit'},
  {name: 'Rosewood bars', program: 12, family: 'wood'},
  {name: 'Bronze keys', program: 11, family: 'bronze'},
  {name: 'Steel bars', program: 10, family: 'steel'},
  {name: 'Nylon guitar', program: 24, family: 'nylon'},
  {name: 'Steel guitar', program: 25, family: 'wire'},
  {name: 'Wound bass', program: 32, family: 'bass'},
  {name: 'Felt piano', program: 0, family: 'piano'},
  {name: 'Electric tines', program: 4, family: 'rhodes'},
  {name: 'Bamboo tubes', program: 13, family: 'bamboo'},
  {name: 'Porcelain bowls', program: 10, family: 'ceramic'},
  {name: 'Aluminium bars', program: 11, family: 'aluminium'},
  {name: 'Cello', program: 42, family: 'cello'},
  {name: 'Viola', program: 41, family: 'viola'},
  {name: 'Chamber choir', program: 52, family: 'choir'},
  {name: 'Long-ring bass', program: 33, family: 'bass', variant: 'ring'},
  {name: 'Picked bass', program: 34, family: 'bass', variant: 'pick'},
  {name: 'Felt-muted bass', program: 32, family: 'bass', variant: 'damp'},
  {name: 'Slit drum', program: 117, family: 'slit'},
  {name: 'Crotales', program: 10, family: 'crotales'},
  {name: 'Stopped bamboo pipes', program: 75, family: 'panpipe'},
  {name: 'Contrabass string', program: 33, family: 'contrabass'},
  {name: 'Chamber choir', program: 52, family: 'vocalTract'},
  ...studioPatches,
  shoegazeGuitar,
  ...electronicPlucks,
  {id: 'analog-drone', name: 'Analog drone', family: 'analogDrone', role: 'pad', group: 7, program: 89, release: .62},
  ...balladPatches,
  ...expressivePatches,
  ...retroPatches
];
// Melody, reply, anchor, bass, offset player, mallet and acoustic kit.
export const palettes = [
  [15, 5, 5, 17, 8, 12, 11],
  [5, 13, 15, 17, 16, 14, 11],
  [16, 15, 5, 17, 8, 13, 11],
  [8, 12, 16, 17, 15, 20, 11],
  [15, 8, 15, 17, 5, 21, 11],
  [5, 15, 8, 17, 16, 12, 11],
  [16, 5, 15, 17, 8, 22, 11],
  [8, 16, 5, 17, 15, 3, 11]
].map((p) => [...p, 18, 19, 23, 24, 25]);
export const touches = ['pluck', 'mute', 'chime', 'snap', 'edge', 'bend', 'slide'];
const pickedTouches = touches.slice(0, 5);
export const touchesFor = edition => edition >= 10 ? pickedTouches : touches;
export const spaces = ['dry', 'room', 'echo', 'drive', 'bloom', 'flutter'];
export const bassDirections = ['hold', 'repeat', 'walk', 'drive', 'bounce'];
export const bowDirections = ['breathe', 'swell', 'sing'];
export const bassColors = ['ring', 'pick', 'damp'];
export const vowelDirections = ['round', 'open', 'warm', 'clear', 'bright'];
export const timingWords = ['straight', 'gentle', 'loose'];
export const rhythmWords = ['step', 'skip', 'circle', 'float'];
export const pickups = ['neck', 'bridge', 'pair'];
export const steps = ['rise', 'fall', 'stay', 'skip', 'turn'];
export const figures = ['sing', 'dance', 'wait', 'run'];
export const answers = ['echo', 'weave', 'rest', 'hold'];
export const colors = ['home', 'garden', 'river', 'moon'];
export const moods = ['Still', 'Wandering', 'Bright'];
export const mod = (n, m) => ((n % m) + m) % m;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const pick = (xs, random) => xs[Math.floor(random() * xs.length)];
export function randomFor(seed, ...coordinates) {
  let state = seed >>> 0;
  for (const coordinate of coordinates) {
    for (const c of String(coordinate)) state = Math.imul(state ^ c.charCodeAt(0), 16777619) >>> 0;
    state = Math.imul(state ^ 255, 16777619) >>> 0;
  }
  return () => {
    let t = (state = (state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function weighted(xs, weight, random) {
  const weights = xs.map(weight);
  let threshold = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < xs.length; i++) if ((threshold -= weights[i]) < 0) return xs[i];
  return xs.at(-1);
}
const majorNames = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const minorNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
export const keyName = (key) =>
  (key.minor ? minorNames : majorNames)[key.pc] + (key.minor ? ' minor' : ' major');
export const sameKey = (a, b) => a.pc === b.pc && a.minor === b.minor;
export const barQuarters = (meter) => (meter[0] * 4) / meter[1];
export const pulseQuarters = (meter) => (meter[1] === 8 ? 1.5 : 1);

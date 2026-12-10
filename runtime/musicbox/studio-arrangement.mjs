// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor, timbres} from './forms.mjs';
import {syllableVowels} from './studio-patches.mjs';

const program = new Map(timbres.map((tone, i) => [tone.id, i]));
const phrases = [
  ['hey', 'ya', 'ta', 'na'], ['doo', 'wa', 'da', 'oh'],
  ['sha', 'la', 'ka', 'ah'], ['ma', 'na', 'sa', 'ya']
];

// A four-bar sung refrain or a longer solo answer. The first two bars give
// the same syllables and intervals back to the listener. The third leaves a
// breath, and the last changes the tail. An occasional one-word pickup leads
// into the turnaround. The five texture settings alter the actual rhythm.
export function textureSinger(bar, seed, density, sonority) {
  const phrase = Math.floor(bar.position / 4), measure = bar.position % 4;
  const group = Math.floor(phrase / 4);
  const order = randomFor(seed, bar.movement, group, 'singer entries');
  const soloSlot = Math.floor(order() * 4);
  const slot = phrase % 4, chamber = bar.pulseBlend < .30;
  const solo = slot === soloSlot || (chamber && slot === (soloSlot + 2) % 4);
  const tone = program.get(solo ? 'solo-voice' : 'vocal-chop');
  const rand = randomFor(seed, bar.movement, phrase, 'singer refrain');
  const words = phrases[Math.floor(rand() * phrases.length)];
  const variation = Math.floor(rand() * 3);
  const beat = bar.beats / 4;
  const rhythm = solo ? [
    [[.65, 1.35, 0], [2.6, .9, 1]], [[.65, 1.65, 0], [2.6, 1.1, 2]], [], [[1.1, 1.0, 2], [2.55, 1.25, 3]]
  ] : [
    [[.9, .58, 0], [1.85, .64, 1], [3.20, .56, 1]],
    [[.9, .58, 0], [1.85, .64, 1], [3.20, .56, 2]],
    variation === 0 ? [[3.35, .5, 2]] : [],
    [[.9, .58, 0], [1.85, .64, 1], [2.85, .44, 2], [3.42, .47, 3]]
  ];
  const written = rhythm[measure];
  const attacks = bar.bridge || bar.breakStage === 'Suspend' && measure !== 3 ? [] : written.filter((_, i) => {
    if (density === 0) return measure % 2 === 1 && i === written.length - 1;
    if (density === 1) return measure !== 2 && (i === 0 || measure === 3 && i === written.length - 1);
    return density >= 3 || i < 2 || measure === 3 || i === 2 && measure === 1;
  });
  const anchors = bar.notes.filter(n => n.voice === 0 || n.voice === 1);
  const chord = sonority?.chord ?? bar.notes.filter(n => n.voice === 7).map(n => n.pitch);
  const root = chord[0] ?? anchors[0]?.pitch ?? 60 + bar.key.pc;
  // A recurring scale-degree cell survives changes of chord and meter. Avoid
  // doubling a passing melody note which happens to coincide with the hook.
  const steps = [[0, 1, 0, 2], [1, 0, 2, 0], [2, 1, 0, 1]][variation];
  const notes = attacks.map(([on, duration, word]) => {
    const at = on * beat, anchor = anchors.findLast(n => n.at <= at) ?? anchors[0];
    const base = solo ? anchor?.pitch ?? root : chord[steps[word]] ?? root;
    const pitch = base + 12 * Math.round(((solo ? 65 : 69) - base) / 12);
    const syllable = words[word], vowel = syllableVowels[syllable];
    return {
      voice: 11, tone, at, length: duration * beat, pitch,
      velocity: clamp((anchor?.velocity ?? 67) + (solo ? 1 : 10) - (word === 1 ? 3 : 0), solo ? 59 : 68, solo ? 81 : 87),
      syllable, vowels: [vowel, syllable === 'hey' ? 'ee' : syllable === 'wa' ? 'oh' : vowel],
      ...(solo ? {} : {chop: ['double', 'triplet', 'backspin'][(word + variation) % 3]}),
      technique: solo ? 'sing' : 'slice', room: solo ? .21 : .14,
      drive: solo ? .018 : .042, taps: [], mix: solo ? 1 : 1.12
    };
  });
  return {tone, notes};
}

function vocalLine(bar, tone, seed, block) {
  // The singer answers pitches actually played in this bar. Octave placement
  // keeps the vocal in one register as the piano and arpeggios move around it.
  const melody = bar.notes.filter(n => n.voice === 0 || n.voice === 1);
  const harmony = bar.notes.filter(n => n.voice === 7 || n.voice === 2);
  const source = melody.length ? melody : harmony.length ? harmony : bar.notes.filter(n => n.voice === 3);
  if (!source.length) return [];
  const rand = randomFor(seed, bar.movement, block, 'vocal hook');
  const words = phrases[Math.floor(rand() * phrases.length)];
  const chopped = timbres[tone].id === 'vocal-chop';
  const variant = Math.floor(rand() * 3);
  const beat = bar.beats / 4;
  const measure = bar.position % 4;
  if (measure === 2 || (bar.breakStage === 'Suspend' && measure !== 3) ||
      (bar.breakStage === 'Settle' && measure === 1)) return [];
  // Leave the first half of the question open. The answer repeats a recognisable
  // syllable with a different splice on the last quarter of the phrase.
  const rhythm = chopped ? [
    [[1.5, .46], [2.75, .75]], [[.5, .68], [2, .42], [3.25, .64]], [],
    [[1, .8], [2.5, .42], [3.25, .6]]
  ] : [
    [[1, 1.25], [2.75, .85]], [[.5, 2.5]], [], [[.75, .85], [2.25, 1.45]]
  ];
  return rhythm[measure].map(([on, duration], i) => {
    const at = on * beat;
    const anchor = source.findLast(n => n.at <= at) ?? source[0];
    const pitch = anchor.pitch + 12 * Math.round(((chopped ? 69 : 64) - anchor.pitch) / 12);
    // Sing the first two words as a pickup, the third on the answering bar
    // and the fourth after the rest. Retriggers can echo a word inside a bar.
    const word = measure === 1 ? 2 + i % 2 : measure + i;
    const syllable = words[word % words.length];
    const vowel = syllableVowels[syllable];
    return {
      voice: 11, tone, at, length: Math.min(duration * beat, bar.beats - at),
      pitch, velocity: clamp(anchor.velocity - (chopped ? 3 : 6), 48, 82),
      syllable, vowels: [vowel, syllable === 'hey' ? 'ee' : syllable === 'wa' ? 'oh' : vowel],
      ...(chopped ? {chop: i === 0 && measure === 0 ? 'single' :
        ['double', 'triplet', 'backspin'][(measure + i + variant) % 3]} : {}),
      technique: chopped ? 'slice' : 'sing', room: chopped ? .15 : .22,
      drive: chopped ? .042 : .018, taps: [], mix: chopped ? .96 : .9
    };
  });
}

// Each eight-bar passage has a fixed orchestration. The slots are musical jobs
// on the existing MIDI channels, so patches replace players instead of doubling
// an already full arrangement. Both interlocking string players keep their seats.
export function arrangeStudioBar(bar, movement, seed) {
  const block = Math.floor(bar.position / 8);
  const rand = randomFor(seed, movement.index, block, 'studio colours');
  const depth = bar.pulseBlend ?? .5;
  const next = new Map();
  function seat(voice, threshold, names) {
    const choice = rand();
    if (depth >= threshold) next.set(voice, program.get(names[Math.floor(choice * names.length)]));
  }
  seat(13, .38, ['sine-sub']);
  seat(3, .44 + rand() * .30, ['rubber-bass']);
  seat(1, .32 + rand() * .23, ['pulse-lead', 'sync-lead']);
  seat(8, .18 + rand() * .2, ['fm-keys', 'drawbar-keys']);
  seat(7, .38 + rand() * .34, ['poly-brass', 'drawbar-keys']);
  seat(5, .30 + rand() * .26, ['glass-pluck', 'glass-pluck', 'grain-cloud']);
  seat(10, .33 + rand() * .25, ['pwm-strings', 'air-pad']);
  if (next.has(7) && next.get(7) === next.get(8)) next.set(7, program.get('poly-brass'));
  if ((bar.edition ?? 7) < 8 && (depth >= .32 || rand() < .20)) {
    // The middle ground alternates solo lines and hooks. At either musical
    // extreme the long singer or short chops can sustain an entire section.
    const startsChopped = randomFor(seed, movement.index, 'vocal entrance')() < .5;
    const chopped = depth > .78 || (depth >= .35 && (block % 2 === 0) === startsChopped);
    const tone = program.get(chopped ? 'vocal-chop' : 'solo-voice');
    next.set(11, tone);
    const sung = vocalLine(bar, tone, seed, block);
    bar.notes = bar.notes.filter(n => n.voice !== 11).concat(sung);
  }
  bar.palette = bar.palette.map((tone, voice) => next.get(voice) ?? tone);
  if (next.has(7)) bar.pedals = [[0, 0]];
  for (const n of bar.notes) {
    if (n.voice === 11 || !next.has(n.voice)) continue;
    n.tone = next.get(n.voice);
    // Pickup type, sympathetic ringing and frets belong to the original
    // instrument. The synth has its own gates and receives the written FX.
    for (const key of ['pickup', 'pedal', 'pedalDepth', 'ringBeats', 'hammer', 'course', 'fret', 'strike'])
      delete n[key];
    n.technique = timbres[n.tone].role;
  }
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

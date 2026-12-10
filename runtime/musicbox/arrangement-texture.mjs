// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor, timbres} from './forms.mjs';
import {textureSinger} from './studio-arrangement.mjs';
import {fingerFigure, tunings} from './tuning.mjs';
import {portamentoVoice} from './production.mjs';

// Read left to right within each quartet. When the bass, kit and first
// player have spoken, supporting players enter in this order. Each row
// replaces a different part of the ensemble for a complete four-bar phrase.
const ensembles = [
  [0, 7, 9, 2, 8, 1, 5, 10, 4],         // lead and piano
  [2, 4, 7, 1, 9, 0, 8, 10, 5],         // two interlocking plucked hands
  [7, 0, 9, 8, 4, 1, 5, 2, 10],         // chordal opening
  ['guitar', 0, 9, 7, 2, 5, 8, 4, 1],   // electric swell and answering solo
  [8, 9, 1, 2, 7, 10, 5, 0, 4],         // electric keys and cello
  [5, 10, 0, 8, 7, 4, 9, 1, 2]          // mallet and inner strings
];
const arcs = [
  [[-1, 0, 1, 1, 0, -1], [-1, -1, 0, 1, 1, 0]],
  [[-1, -1, 0, 1, 1, 1, 0, -1], [-1, -1, 0, 0, 1, 1, 0, -1]]
];
const cadence = new Set(['Preparation', '4–3 suspension', 'Cadential arrival']);
const guitar = timbres.findIndex(p => p.id === 'shoegaze-guitar');
const guitarBacking = [0, 'guitar', 9, 7, 2, 5, 8, 4, 1];
const register = (pitch, centre) => pitch + 12 * Math.round((centre - pitch) / 12);
const endOf = n => n.at + n.length + (n.ringBeats ?? 0);

function selected(notes, count) {
  if (count >= notes.length) return notes;
  if (count < 1) return [];
  if (count === 1) return notes.slice(0, 1);
  return Array.from({length: count}, (_, i) => notes[Math.round(i * (notes.length - 1) / (count - 1))]);
}

function phraseOrder(seed, movement) {
  const order = [...ensembles];
  const random = randomFor(seed, movement, 'ensemble changes');
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

function kitLine(notes, density, bar, breath, arc) {
  const scale = bar.beats / 4;
  const cap = Math.max(1, Math.round(([2.7, 4.5, 7.5, 11, 16][density] + arc * 1.8 - Number(breath)) * scale));
  if (cap >= notes.length) return notes;
  const priority = n => {
    const slot = n.at / scale;
    if (n.pitch === 36 && slot < .25) return 120;
    if ([38, 39].includes(n.pitch)) return 94 + 4 * (Math.abs(slot - 1) < .1 || Math.abs(slot - 3) < .1);
    if (n.pitch === 36) return 87;
    if ([37, 49, 51].includes(n.pitch) && n.velocity >= 47) return 66;
    return 10 + n.velocity * .52 + (Math.round(slot * 2) % 4 === bar.position % 4 ? 4 : 0);
  };
  return [...notes].sort((a, b) => priority(b) - priority(a)).slice(0, cap);
}

function atmosphericGuitar(bar, classes, density, measure) {
  // Leave whole bars for the echoes. On alternate returns to this four-bar
  // phrase, the denser ensemble can add one answering swell on its third bar.
  if (measure !== 0 && !(measure === 2 && density >= 3 && !bar.breakStage && Math.floor(bar.position / 24) % 2))
    return null;
  const root = register(classes[0], 52);
  const upper = register((measure ? classes[1] : classes[2]) ?? classes[1] ?? classes[0], root + 6);
  const grip = fingerFigure([root, upper].map(pitch => ({at: 0, pitch})), bar.tuning);
  const beat = bar.beats / 4, at = (measure ? .65 : .42) * beat;
  const hold = (measure ? 2.10 : 2.67) * beat;
  return {voice: 10, notes: grip.picks.sort((a, b) => a.course - b.course).map((p, i) => {
    const spread = i * .032 * beat;
    return {...p, voice: 10, tone: guitar, at: at + spread, length: hold - spread,
      velocity: 62 - 4 * i, pickup: 'neck', guitarMode: 'swell', technique: 'strum',
      room: .34, drive: 0, taps: [[.75, .34, -.48, 0], [1.25, .20, .45, 0]], mix: .82};
  })};
}

function guitarLine(bar, sonority, density, measure) {
  if (guitar < 0 || !Object.hasOwn(tunings, bar.tuning)) return null;
  const beat = bar.beats / 4, swell = measure < 2, voice = swell ? 10 : 1;
  const keys = bar.notes.filter(n => n.voice === 7).map(n => n.pitch);
  const chord = sonority?.chord ?? (keys.length ? keys : [60 + bar.key.pc, 67 + bar.key.pc]);
  const classes = [...new Set(chord.map(p => p % 12))];
  if (bar.edition >= 10) return atmosphericGuitar(bar, classes, density, measure);
  const root = register(classes[0], 56);
  const fifth = register(classes[2] ?? classes[1] ?? classes[0], root + 7);
  const colour = register(classes[3] ?? classes[1] ?? classes[0], fifth + 4);
  // A single grip rings over the swell. Fit the entire grip together before
  // spreading the pick across it in physical course order.
  if (swell) {
    const desired = [root, fifth, colour].slice(0, density < 2 ? 2 : 3);
    const grip = fingerFigure(desired.map(pitch => ({at: 0, pitch})), bar.tuning);
    const at = (measure ? .25 : 0) * beat, hold = (measure ? 2.7 : 3.65) * beat;
    const picks = grip.picks.sort((a, b) => a.course - b.course);
    return {voice, notes: picks.map((p, i) => {
      const spread = i * .038 * beat;
      return {...p, voice, tone: guitar, at: at + spread, length: hold - spread,
        velocity: 72 - i * 3, pickup: 'neck', guitarMode: 'swell', technique: 'strum',
        room: .22, drive: .08, taps: [], mix: .94};
    })};
  }
  // The answering guitarist takes the reply seat. A short stopped pickup
  // sets up a held, bent note. The last bar answers it in the upper position.
  const lead = measure === 2
    ? [[0, .43, fifth, 'mute'], [.58, 1.18, colour, 'glide'], [2.65, .86, fifth, 'pluck']]
    : [[.05, .67, colour, 'pluck'], [2.60, 1.07, root + 12, 'glide']];
  const line = density < 2 ? [lead[measure === 2 ? 1 : 0]] : lead;
  const figure = line.map(([at, , pitch]) => ({at: at * beat, pitch}));
  const {picks} = fingerFigure(figure, bar.tuning);
  return {voice, notes: line.map(([at, length, , technique], i) => ({
    ...picks[i], voice, tone: guitar, at: at * beat, length: length * beat,
    velocity: technique === 'mute' ? 62 : 77, pickup: measure === 2 ? 'bridge' : 'pair',
    guitarMode: 'fuzz', technique,
    ...(technique === 'glide' ? {bend: [[0, -82], [.43, 0], [1, 0]]} : {}),
    room: .19, drive: .16, taps: [], mix: .86
  }))};
}

// Let the singer own the middle of each word. The same player can close a
// question just before the word or start another figure after it. Keyboard
// pedal and a ringing guitar chord are managed as single sustained gestures.
function leaveRoom(notes, sung, beat) {
  return notes.flatMap(n => {
    const word = sung.find(s => n.at < s.at + s.length + .07 * beat && n.at + n.length > s.at - .11 * beat);
    if (!word) return [n];
    const room = word.at - .11 * beat - n.at;
    if (room < .22 * beat) return [];
    return [{...n, length: Math.min(n.length, room)}];
  });
}

function highAnswer(bar, density, beat) {
  // Hear a note finish, then echo that actual note up an octave. Long held
  // keys (including pedal) and other upper voices can veto the entire answer.
  const upper = bar.notes.filter(n => n.voice !== 6 && n.pitch >= 60);
  const length = Math.min(.58 * beat, .49), margin = .10 * beat;
  for (const slot of [3.2, 2.75, 2.25, 3.5, 1.65]) {
    const at = slot * beat;
    if (at + length + margin > bar.beats || upper.some(n => n.at < at + length + margin && endOf(n) > at - margin))
      continue;
    const source = bar.notes.filter(n => n.voice !== 6 && n.pitch >= 60 && n.pitch <= 74 && endOf(n) <= at - margin)
      .sort((a, b) => endOf(b) - endOf(a))[0];
    if (!source || at - endOf(source) > 2 * beat) continue;
    const pitch = source.pitch + 12;
    return {voice: 12, tone: bar.palette[12], pitch, at, length, pipe: pitch - 67,
      velocity: clamp(source.velocity - 18, 38, 52), mix: density < 2 ? .90 : .84,
      technique: 'breath', phraseEnd: true, room: .20, drive: .012, taps: []};
  }
}

function connectSynthNotes(bar, movement, sonority) {
  if (bar.bridge || cadence.has(bar.harmony?.function) || bar.position - (movement.portamentoBar ?? -4) < 4)
    return;
  const seconds = 60 / bar.qpm;
  for (const voice of [3, 1]) {
    const line = bar.notes.filter(n => n.voice === voice).sort((a, b) => a.at - b.at);
    for (let i = 1; i < line.length; i++) {
      let from = line[i - 1];
      const to = line[i];
      if (from.tone !== to.tone || !portamentoVoice(to) ||
        from.pitch > 65 || to.length * seconds < .13 ||
        (to.at - from.at) * seconds < .11 || line.some(n => n !== from && n !== to &&
          n.at < to.at + to.length && n.at + n.length > from.at)) continue;
      const gap = (to.at - from.at - from.length) * seconds;
      // An occasional repeated bass figure leaves an empty offbeat for a soft
      // diatonic pickup. Keep the written pulse, the downbeat and the sub intact.
      if (voice === 3 && from.pitch === to.pitch && bar.position % 16 === 7 &&
        !bar.breakStage && bar.density >= 2 && to.at >= .58 * bar.beats && gap >= .18) {
        const neighbor = [to.pitch - 1, to.pitch + 1].find(p => sonority?.scale?.includes(p % 12));
        if (neighbor === undefined) continue;
        const at = to.at - .11 / seconds;
        from = {...to, pitch: neighbor, at, length: to.at - at, velocity: clamp(to.velocity - 16, 38, 56)};
        bar.notes.push(from);
      } else if (gap > .14 || gap < -.14) continue;
      if (Math.abs(from.pitch - to.pitch) !== 1) continue;
      from.length = to.at - from.at;
      // Start at the actual preceding pitch. Reach the new one within 55 ms
      // and hold it for at least three quarters of the written gate.
      const settle = Math.min(.25, .055 / (to.length * seconds));
      to.bend = [[0, 100 * (from.pitch - to.pitch)], [settle, 0], [1, 0]];
      to.technique = 'portamento';
      if (voice === 1) from.monoSynth = to.monoSynth = true;
      movement.portamentoBar = bar.position;
      return;
    }
  }
}

export function arrangeTexture(bar, movement, seed, {density = 2, sonority} = {}) {
  const phrase = Math.floor(bar.position / 4), measure = bar.position % 4, beat = bar.beats / 4;
  const order = phraseOrder(seed, movement.index);
  const ensemble = order[phrase % order.length];
  const hasGuitar = ensemble[0] === 'guitar';
  const atmospheric = hasGuitar && bar.edition >= 10;
  const row = atmospheric ? guitarBacking : ensemble;
  // A 24- or 32-bar span gathers players and subdivisions, peaks and falls
  // back to the opening scale. Another movement or span may gather earlier.
  const shapes = arcs[randomFor(seed, movement.index, 'texture span')() < .5 ? 0 : 1];
  const cycle = shapes[0].length;
  const span = Math.floor(phrase / cycle);
  const shape = shapes[randomFor(seed, movement.index, span, 'texture crest')() < .5 ? 0 : 1];
  const arc = shape[phrase % cycle];
  const protectedKeys = cadence.has(bar.harmony?.function);
  const singer = bar.palette[11] != null ? textureSinger(bar, seed, density, sonority) : undefined;
  if (singer) bar.palette[11] = singer.tone;
  const sung = singer?.notes ?? [];
  const byVoice = Array.from({length: bar.palette.length}, () => []);
  for (const note of bar.notes) byVoice[note.voice].push(note);
  const instrument = hasGuitar && !bar.bridge && !protectedKeys ? guitarLine(bar, sonority, density, measure) : null;
  if (instrument) {
    if (!atmospheric) bar.palette[instrument.voice] = guitar;
    byVoice[instrument.voice] = instrument.notes;
  }
  // In the third bar of some phrases the upper hand rests, leaving a short
  // window for the previous note to return an octave higher. A prepared
  // keyboard cadence keeps its voice leading and can veto the reply entirely.
  const answeringBar = measure === 2 && !bar.bridge && !protectedKeys && phrase % 3 !== 1;
  const space = answeringBar ? [{at: 2.52 * beat, length: .92 * beat}] : [];
  const ranks = [...new Set(row.map(voice => voice === 'guitar' ? instrument?.voice ?? 0 : voice))]
    .filter(voice => byVoice[voice].length && !(voice === 7 && answeringBar));
  const breath = bar.breakStage === 'Suspend' || measure === 2;
  const lift = measure === 3 && !bar.breakStage;
  const seats = Math.max(1, [1, 2, 3, 5, 7][density] + (density ? arc : 0) +
    Number(lift && density > 0) - Number(breath));
  const players = ranks.slice(0, seats);
  if (atmospheric && instrument && players.includes(instrument.voice)) bar.palette[instrument.voice] = guitar;
  if (protectedKeys && !players.includes(7)) players.push(7);
  if (bar.bridge === 2 && byVoice[0].length && !players.includes(0)) players.push(0);
  const out = [...sung];
  for (const [i, voice] of players.entries()) {
    const part = byVoice[voice];
    if (voice === 7 || instrument?.voice === voice && instrument.notes[0].guitarMode === 'swell') {
      // Retain every finger, gate and pedal change when the chord is played.
      out.push(...part);
      continue;
    }
    const budget = i ? [1, 1, 2, 4, 6][density] : [2, 3, 5, 8, 12][density];
    const cap = Math.max(1, budget + arc);
    const upper = [0, 1, 2, 4, 5, 8].includes(voice);
    const accompanying = upper && sung.length ? leaveRoom(part, sung, beat) : part;
    const answering = answeringBar ? leaveRoom(accompanying, space, beat) : accompanying;
    for (const n of selected(answering, cap)) {
      const mix = i && sung.some(s => n.at < s.at + s.length && endOf(n) > s.at) ? .72 : i ? .88 : 1;
      out.push(mix === 1 ? n : {...n, mix: (n.mix ?? 1) * mix});
    }
  }
  // A single low-note player carries a spare phrase. The sub reinforces
  // fuller downbeats and can carry the ground by itself when the bass rests.
  const bass = selected(byVoice[3], [1, 2, 4, 7, 12][density]);
  out.push(...bass);
  if (!bass.length || density >= 3 || density === 2 && !breath && measure % 2 === 0)
    out.push(...selected(byVoice[13], density === 4 ? 3 : 1));
  out.push(...kitLine(byVoice[6], density, bar, breath, density ? arc : 0));
  bar.notes = out;
  if (!out.some(n => n.voice === 7) && bar.pedals?.length) bar.pedals = [[0, 0]];
  if ((answeringBar || measure % 2 === 1) && !bar.bridge) {
    const answer = highAnswer(bar, density, beat);
    if (answer) out.push(answer);
  }
  if (bar.edition >= 10) connectSynthNotes(bar, movement, sonority);
  out.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

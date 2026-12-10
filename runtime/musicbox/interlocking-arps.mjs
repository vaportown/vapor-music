// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, mod, pulseQuarters, randomFor, stringFamilies, timbres} from './forms.mjs';
import {swingAt} from './dance-floor.mjs';
import {fingerFigure} from './tuning.mjs';

const sine = timbres.findIndex(p => p.id === 'sine-pluck');
const pulse = timbres.findIndex(p => p.id === 'pulse-pluck');
const harp = timbres.findIndex(p => p.id === 'celestial-harp');
const cadences = new Set(['Preparation', '4–3 suspension', 'Cadential arrival']);
const cells = [
  {ground: [0, 3, 6], answer: [2, 5, 7], pitches: [0, 2, 1, 0, 1, 2]},
  {ground: [0, 2, 5], answer: [1, 4, 7], pitches: [0, 1, 2, 0, 2, 1]},
  {ground: [0, 3, 5], answer: [2, 4, 7], pitches: [0, 1, 0, 2, 1, 0]},
  {ground: [0, 2, 6], answer: [1, 4, 7], pitches: [0, 2, 1, 2, 0, 1]}
];

function design(m, seed) {
  if (m.arpDesign) return m.arpDesign;
  const r = randomFor(seed, m.index, 'two plucked hands');
  return m.arpDesign = {cell: cells[Math.floor(r() * cells.length)], centre: 58 + Math.floor(5 * r()),
    drift: m.design.drift, swap: r() < .32};
}

// Time is counted independently of the barline, in eighths of a two-pulse
// cell. The answering hand lengthens/shortens its cycle for several measures,
// holds the new position, then finds the original subdivision again.
function displacement(clock, barSize, bar, d) {
  const phase = mod(clock / barSize, 8);
  const meeting = bar.interplay === 'meet';
  const peak = meeting ? d.cell.answer[0] : bar.interplay === 'follow' ? 2.65 : bar.interplay === 'hold' ? 1.18 : 2;
  const direction = bar.interplay === 'meet' ? -1 : bar.interplay === 'turn' ? -d.drift : d.drift;
  const travel = clamp(Math.min((phase - .75) / 2.5, (7.25 - phase) / 2.5), 0, 1);
  return travel * (bar.ballad && !meeting ? .72 : 1) * peak * direction;
}

function handVoicing(classes, centre, previous) {
  // Three adjacent fingers. Changing harmony can keep a common finger in
  // place, and a contrasting section can take the next inversion up or down.
  const options = [];
  for (let p = centre - 12; p <= centre + 12; p++)
    if (classes.includes(mod(p, 12))) options.push(p);
  let chosen, best = Infinity;
  for (let j = 0; j + 2 < options.length; j++) {
    const hand = options.slice(j, j + 3);
    let cost = Math.abs(hand[1] - centre);
    if (previous) for (let i = 0; i < 3; i++)
      cost += .16 * Math.abs(hand[i] - previous[i]) + (hand.includes(previous[i]) ? 0 : .26);
    if (cost < best) { chosen = hand; best = cost; }
  }
  return chosen;
}

function included(hand, step, cycle, bar) {
  const density = bar.density, measure = bar.position % 8;
  const rest = bar.breakStage === 'Suspend';
  if (density === 0 || rest) {
    if (hand === 'ground') return step === 0 && (!rest || cycle % 2 === 0);
    return step === 1 && measure % 2 === 1 && (density > 0 || cycle % 2 === 0);
  }
  if (hand === 'ground') return step === 0 || step === 1 ||
    (density >= 3 && (!bar.ballad || cycle % 2 === 0));
  if (density === 1) return step === 1 && (cycle % 2 === 1 || bar.interplay === 'follow');
  if (step === 2) return density === 4 ? !bar.ballad || cycle % 2 === 1 :
    density === 3 && !bar.ballad && cycle % 2 === 1;
  return step === 0 || density >= 3 || cycle % 2 === 0;
}

function choosePitch(hand, index, held, onset, length) {
  const near = held.filter(n => n.at < onset + length && n.at + n.length + (n.ringBeats ?? 0) > onset);
  for (const i of [index, (index + 1) % 3, (index + 2) % 3]) {
    const pitch = hand[i];
    if (!near.some(n => Math.abs(n.pitch - pitch) <= 1)) return pitch;
  }
}

// Touch one upper colour by step and resolve it in the same phrase. Prefer
// a sixth, seventh or ninth the listener can already hear in another octave.
// The finger may also lean into the written extension over an otherwise bare
// triad; the quieter ground keeps its familiar pitches through the exchange.
function colourAnswer(bar, sonority, hands, held, ringing) {
  if (!(bar.harmonyLevel >= 3) || bar.position % (bar.harmonyLevel === 4 ? 2 : 4) !== 1) return;
  const base = sonority.chord.slice(0, 3).map(p => mod(p, 12));
  const written = sonority.chord[3] === undefined ? undefined : mod(sonority.chord[3], 12);
  const colours = (sonority.tones ?? []).filter(p => !base.includes(p));
  if (written !== undefined && !base.includes(written) && !colours.includes(written)) colours.push(written);
  if (!colours.length) return;
  const line = hands.filter(n => n.voice === 4);
  let best, least = Infinity;
  for (let i = 1; i + 1 < line.length; i++) {
    const before = line[i-1], lean = line[i], after = line[i+1];
    for (const step of [-2, 2, -1, 1]) {
      const pitch = before.pitch + step, pc = mod(pitch, 12);
      if (pitch < 62 || pitch > 82 || !colours.includes(pc)) continue;
      const voiced = ringing.some(n => mod(n.pitch, 12) === pc && n.at <= lean.at &&
        n.at + n.length + (n.ringBeats ?? 0) > lean.at);
      if (!voiced && pc !== written) continue;
      const landing = Math.abs(after.pitch - pitch) <= 2 ? after.pitch : before.pitch;
      if (held.some(n => Math.abs(n.pitch - pitch) <= 1 && n.at < lean.at + lean.length &&
        n.at + n.length + (n.ringBeats ?? 0) > lean.at)) continue;
      if (held.some(n => Math.abs(n.pitch - landing) <= 1 && n.at < after.at + after.length &&
        n.at + n.length + (n.ringBeats ?? 0) > after.at)) continue;
      const cost = (voiced ? 0 : 4) + Math.abs(landing - after.pitch) * .22 +
        Math.abs(lean.pitch - pitch) * .08 + (after.at - before.at) * .22;
      if (cost < least) {best = {lean, after, pitch, landing}; least = cost;}
    }
  }
  if (best) {
    best.lean.pitch = best.pitch;
    best.lean.arpColour = true;
    best.after.pitch = best.landing;
  }
}

export function writeInterlockingArps(bar, m, seed, sonority) {
  if (!(bar.edition >= 15)) return;
  if (bar.atmosphere >= 3) {
    m.arpLower = m.arpUpper = undefined;
    return;
  }
  bar.notes = bar.notes.filter(n => n.voice !== 2 && n.voice !== 4);
  if (!sonority || bar.bridge || cadences.has(bar.harmony?.function)) return;
  const measure = bar.position % 8, density = bar.density;
  if (measure % 4 === 3 && (density === 0 || bar.breakStage === 'Suspend')) return;

  const d = design(m, seed), unit = pulseQuarters(bar.meter), grid = unit / 4;
  const size = Math.round(bar.beats / grid), start = bar.position * size;
  const phraseEnd = (measure === 7 ? .64 : measure % 4 === 3 ? .84 : 1) * bar.beats;
  const classes = [...new Set(sonority.chord.slice(0, 3).map(p => mod(p, 12)))];
  const section = Math.floor(bar.position / bar.sectionBars), lift = section % 2 ? 2 : 0;
  const lower = handVoicing(classes, d.centre + lift, m.arpLower);
  const upper = handVoicing(classes, d.centre + (bar.ballad ? 12 : 11) + lift, m.arpUpper);
  m.arpLower = lower;
  m.arpUpper = upper;
  const chamber = bar.pulseBlend < .36 && stringFamilies.has(timbres[m.palette[2]]?.family);
  const groundTone = bar.ballad ? sine : chamber ? m.palette[2] : d.swap ? sine : pulse;
  const answerTone = bar.ballad ? harp : d.swap || chamber ? pulse : sine;
  bar.palette[2] = groundTone;
  bar.palette[4] = answerTone;
  const ringing = bar.notes.filter(n => [7, 8, 9, 10, 14].includes(n.voice));
  const held = bar.notes.filter(n => n.length + (n.ringBeats ?? 0) >= .48 * unit &&
    ([0, 1, 12].includes(n.voice) || [7, 8, 9, 10, 14].includes(n.voice) && n.pitch >= 68));
  for (const n of m.keyboardTail ?? []) if (n.velocity >= 18) {
    const tail = {pitch: n.pitch, at: 0, length: n.tailSeconds * bar.qpm / 60};
    ringing.push(tail);
    if (n.pitch >= 60) held.push(tail);
  }
  const hands = [];
  for (const hand of ['ground', 'answer']) {
    const answer = hand === 'answer', tone = answer ? answerTone : groundTone;
    const meeting = answer && bar.interplay === 'meet';
    const shape = meeting ? d.cell.ground.map(t => t + d.cell.answer[0]) : d.cell[hand];
    // Include neighbouring clock cycles. An answering stroke displaced over
    // a barline belongs to exactly one bar, including in triple metre.
    for (let cycle = Math.floor((start - 8) / 8); cycle * 8 < start + size + 4; cycle++) {
      if (cycle < 0) continue;
      for (const [step, slot] of shape.entries()) {
        if (!included(hand, step, cycle, bar)) continue;
        const nominal = cycle * 8 + slot;
        const offset = answer ? displacement(nominal, size, bar, d) : 0;
        const clock = nominal + offset;
        const straight = (clock - start) * grid;
        if (straight < 0 || straight >= phraseEnd) continue;
        const at = swingAt(straight, bar.rhythm);
        // Two players can meet briefly on the intentional reunion, with a
        // different chord member. Else keep a little air between their picks.
        const reunion = meeting && Math.abs(offset + d.cell.answer[0]) < .12;
        const together = answer && hands.find(n => n.voice === 2 && Math.abs(n.at - at) < .10 * unit);
        if (together && !reunion && step !== 0) continue;
        const gate = together ? .23 : bar.ballad && answer ? .54 : answer ? .30 : .36;
        const end = Math.min(phraseEnd, straight + gate * unit);
        const length = swingAt(end, bar.rhythm) - at;
        if (length * 60 / bar.qpm < .047) continue;
        const cellStep = mod(cycle, 2) * 3 + step;
        let index = d.cell.pitches[cellStep];
        if (answer) index = bar.interplay === 'turn' ? 2 - index :
          bar.interplay === 'follow' ? index : (index + 1) % 3;
        const pitch = choosePitch(answer ? upper : lower, index, together ? held.concat(together) : held, at, length);
        if (pitch === undefined) continue;
        const accent = step === 0 ? 5 : step === 2 ? -3 : 0;
        const swell = [0, 0, 2, 1, 3, 4, 1, -3][measure];
        const velocity = (bar.ballad ? (answer ? 55 : 60) : (answer ? 59 : 66)) + accent + swell +
          density - 2 - (together && !reunion ? 4 : 0);
        hands.push({voice: answer ? 4 : 2, tone, pitch, at, length, velocity,
          arpHand: hand, arpStep: cellStep, technique: 'pluck',
          mix: answer ? .78 : .88, room: bar.ballad ? .23 : .14, drive: 0, taps: []});
      }
    }
  }
  colourAnswer(bar, sonority, hands, held, ringing);
  if (chamber && !bar.ballad) {
    const acoustic = hands.filter(n => n.voice === 2);
    const {picks} = fingerFigure(acoustic, bar.tuning);
    for (const [i, n] of acoustic.entries()) Object.assign(n, picks[i], {pickup: 'body'});
  }
  bar.notes.push(...hands);
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

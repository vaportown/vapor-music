// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {blockSeconds, zoneBlock} from './mix-levels.mjs';

// Estimate the part of a generated zone that projects through other players.
// These two Butterworth sections measure the 800–4000 Hz presence region.
export function presencePower(samples, rate) {
  const size = Math.round(rate * blockSeconds), blocks = new Float32Array(Math.ceil(samples.length / size));
  function section(hz, high) {
    const w = 2 * Math.PI * hz / rate, c = Math.cos(w), a = 1 + Math.sin(w) / Math.SQRT2;
    const b0 = (high ? 1 + c : 1 - c) / (2 * a), b1 = (high ? -2 : 2) * b0;
    const a1 = -2 * c / a, a2 = (2 - a) / a;
    let one = 0, two = 0;
    return sample => {
      const value = b0 * sample + one;
      one = b1 * sample - a1 * value + two;
      two = b0 * sample - a2 * value;
      return value;
    };
  }
  const lowCut = section(800, true), highCut = section(Math.min(4000, rate * .44), false);
  for (let block = 0; block < blocks.length; block++) {
    const first = block * size, end = Math.min(samples.length, first + size);
    let power = 0;
    for (let i = first; i < end; i++) power += highCut(lowCut(samples[i])) ** 2;
    blocks[block] = power / size;
  }
  return blocks;
}

const unit = x => Math.max(0, Math.min(1, x));
const decibels = (power, reference = 1) => 10 * Math.log10((power + 1e-12) / (reference + 1e-12));

// The chamber levels and register make a dark flautando stroke very different
// from a viola projecting at the bridge. Judge either against the actual bed.
// Slots can change instrument mid-score, so select the sounding patch itself.
export function sustainedTone(ctx, n, patch, gate) {
  if (gate <= .24 || n.pitch < 44 || n.upperPluck || n.technique === 'portamento') return;
  let weight;
  if (patch.family === 'cello' || patch.family === 'viola') {
    const register = unit((n.pitch - 55) / 15);
    weight = n.technique === 'flautando' ? .43 + .57 * register :
      n.technique === 'ponticello' ? 1 : .66 + .34 * register;
  }
  else if (patch.family === 'panpipe') weight = n.ambientRole ? .43 : .83;
  else if (patch.role === 'lead' || patch.id === 'drawbar-keys' || patch.id === 'poly-brass') weight = 1;
  else if (patch.id === 'fm-keys' && gate > .52) weight = .68;
  else return;
  const gain = ctx.createGain(), shelf = ctx.createBiquadFilter();
  shelf.type = 'highshelf';
  shelf.frequency.value = Math.max(770, Math.min(1500, 1.7 * 440 * 2 ** ((n.pitch - 69) / 12)));
  shelf.gain.value = 0;
  gain.gain.value = 1;
  shelf.connect(gain);
  return {shelf, gain, weight: weight * unit((gate - .24) / .27), targets: []};
}

export function clearToneTargets(tone, at) {
  tone.gain.gain.cancelScheduledValues(at);
  tone.shelf.gain.cancelScheduledValues(at);
  const previous = tone.targets.findLast(target => target.time < at);
  tone.targets = previous ? [previous] : [];
}

// A short attack retains the original stroke. A continuing, audible hold can
// yield through the middle of the note. In an exposed rest only the absolute
// level contributes. A quiet solo therefore keeps its full natural release.
export function shapeSustain(tone, time, age, own, edge, rest, restEdge, native) {
  const body = unit((age - .055) / .23) * tone.weight;
  if (!body) return;
  const aboveBed = native?.full ? unit((decibels(own, native.full) + 9) / 9) : 1;
  const ensemble = unit((Math.sqrt(rest) - .0035) / .009) * aboveBed;
  // A dark native pad is part of the backing. Its presence alone should
  // never classify an exposed Ambient flute as a crowded lead.
  rest += native?.full ?? 0;
  restEdge += native?.edge ?? 0;
  const audible = unit((decibels(own) + 49) / 17);
  const audibleEdge = unit((decibels(edge) + 61) / 18);
  const crowding = unit((decibels(own, rest + .005 ** 2) + 4.5) / 12);
  const brightness = unit((decibels(edge, restEdge + .0015 ** 2) + 6) / 12);
  const loud = unit((decibels(own) + 26) / 16);
  const penetrating = unit((decibels(edge) + 40) / 16);
  const bodyDb = body * Math.max(9.5 * audible * crowding * ensemble, 8 * audibleEdge * brightness * ensemble, 7 * loud);
  const shelfDb = body * Math.max(14 * audibleEdge * brightness * ensemble, 9 * penetrating);
  const previous = tone.targets.at(-1);
  if (previous && Math.abs(previous.bodyDb - bodyDb) < .14 && Math.abs(previous.shelfDb - shelfDb) < .22) return;
  tone.gain.gain.setTargetAtTime(10 ** (-bodyDb / 20), time, !previous || bodyDb > previous.bodyDb ? .058 : .23);
  tone.shelf.gain.setTargetAtTime(-shelfDb, time, !previous || shelfDb > previous.shelfDb ? .072 : .26);
  tone.targets.push({time, bodyDb, shelfDb});
}

export function shapeHeldVoices(notes, holds, levels, at, time, native) {
  const patches = new Map();
  let total = 0, band = 0;
  for (const n of notes) {
    if (!n.currentPower) continue;
    const i = zoneBlock(n, time - n.start);
    const full = n.currentPower * levels[n.seat] ** 2;
    const edge = full * (n.presence?.[i] ?? 0) / Math.max(1e-12, n.power[i] ?? 0);
    const patch = patches.get(n.patch) ?? {full: 0, edge: 0, held: false};
    patch.full += full;
    patch.edge += edge;
    patch.held ||= !!n.hold && time > n.start + .12 && time < n.keyOff;
    patches.set(n.patch, patch);
    total += full;
    band += edge;
  }
  // Two projecting held patches can mask the same quiet accompaniment. Count
  // them separately from that accompaniment so they cannot exempt each other.
  let accompaniment = 0, accompanimentBand = 0, foregrounds = 0;
  for (const patch of patches.values()) {
    if (patch.held) foregrounds++;
    else { accompaniment += patch.full; accompanimentBand += patch.edge; }
  }
  for (const n of holds) {
    if (!n.currentPower || time <= n.start || time > n.keyOff) continue;
    const own = patches.get(n.patch);
    let rest = Math.max(0, total - own.full), restEdge = Math.max(0, band - own.edge);
    if (foregrounds >= 2 && accompaniment > .009 ** 2) {
      rest = Math.min(rest, 2 * accompaniment);
      restEdge = Math.min(restEdge, 2 * accompanimentBand);
    }
    shapeSustain(n.hold, at, time - n.start, own.full, own.edge, rest, restEdge, native);
  }
}

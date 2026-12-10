// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, pick, randomFor} from './forms.mjs';

// Choose a contiguous stretch of the existing form. An atmospheric movement
// keeps its suspended opening. A pulse-led piece can grow a floor immediately.
export function studioFor(seed, m) {
  const r = randomFor(seed, 'studio edition two', m.index);
  const makePocket = r() < 0.45;
  const sound = Math.floor(r() * 6);
  const material = pick([m.palette[5], 29, 30, m.palette[5]], r);
  const style = pick(['Pressure dub', 'Broken relay', 'Machine shuffle'], r);
  const gaps = [];
  let left = 0;
  for (const b of [...m.design.breaks, {start: m.design.total - 4, end: m.design.total, build: 0}]) {
    if (b.start - left >= 20) gaps.push([left, b.start]);
    left = b.end;
  }
  const span = gaps.length ? pick(gaps, r) : [0, 0];
  const bars = Math.min(span[1] - span[0], pick([28, 32, 36, 40], r));
  const start = span[0] + 4 * Math.floor((Math.max(0, span[1] - span[0] - bars) / 4 + 1) * r());
  return {
    sound,
    material,
    style,
    active: makePocket && bars >= 20,
    start,
    bars,
    swing: 0.52 + 0.09 * r(),
    pulse: 104 + Math.floor(12 * r()),
    turn: Math.floor(r() * 7)
  };
}
export function pocketAt(s, at, bridge) {
  if (!s?.active || bridge || at < s.start || at >= s.start + s.bars) return;
  const i = at - s.start,
    remaining = s.bars - i;
  const ramp = s.bars >= 28 ? 6 : 4;
  const depth = Math.min(1, (i + 1) / ramp, remaining / ramp);
  return {
    style: s.style,
    phase: i < ramp ? 'Arrival' : remaining <= ramp ? 'Release' : 'Pocket',
    depth,
    age: i,
    swing: s.swing,
    turn: s.turn
  };
}

// A swung subdivision sits against an unwavering kick. One syncopated higher
// voice crosses the barline on a five- or seven-step clock. The underlying
// ostinato, harmony and upper subject continue through both ramps.
export function pocketKit(bar, pocket) {
  if (!pocket) return;
  const {beats, meter} = bar;
  const {style, depth, age, swing, turn} = pocket;
  const unit = meter[1] === 8 ? 1.5 : 1;
  const pulses = Math.round(beats / unit);
  const old = bar.notes.filter((n) => n.voice === 6);
  bar.notes = bar.notes.filter((n) => n.voice !== 6);
  const strokes = new Map();
  function hit(pitch, at, length, velocity) {
    at = Math.round(at * 960) / 960;
    if (velocity < 24 || at >= beats || at < 0) return;
    const key = pitch + '/' + at;
    if ((strokes.get(key)?.velocity ?? 0) >= velocity) return;
    strokes.set(key, {
      voice: 6,
      tone: 11,
      pitch,
      at,
      length: Math.min(beats - at, length),
      velocity: Math.round(velocity)
    });
  }
  for (const n of old) hit(n.pitch, n.at, n.length, n.velocity * (1 - depth));
  for (let i = 0; i < pulses; i++) {
    const tick = age * pulses + i,
      at = i * unit,
      weight = depth;
    const clap = tick % 4 === 1 || tick % 4 === 3;
    if (style !== 'Broken relay' || tick % 4 === 0 || tick % 4 === 3)
      hit(36, at, unit * 0.32, (tick % 4 === 0 ? 91 : 80) * weight);
    if (style === 'Broken relay' && tick % 4 === 2) hit(36, at + unit * 0.74, unit * 0.22, 76 * weight);
    if (clap)
      hit(
        style === 'Pressure dub' && tick % 4 === 1 ? 37 : 39,
        at + unit * 0.018,
        unit * 0.24,
        (style === 'Pressure dub' ? 65 : 77) * weight
      );
    const off = at + unit * (style === 'Machine shuffle' ? swing : 0.5);
    hit(tick % 4 === 3 ? 46 : 42, off, unit * (tick % 4 === 3 ? 0.39 : 0.12), (tick % 2 ? 59 : 69) * weight);
    for (let j = 0; j < 4; j++) {
      const cell = (tick * 4 + j + turn) % (style === 'Broken relay' ? 5 : 7);
      if (cell === 0 || (style === 'Machine shuffle' && cell === 3))
        hit(
          70,
          at + unit * (Math.floor(j / 2) * 0.5 + (j % 2) * swing * 0.5),
          unit * 0.1,
          (cell ? 46 : 62) * weight
        );
    }
  }
  bar.notes.push(...strokes.values());
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

export const treatments = [
  'Close mic',
  'Low-pass gate',
  'Ring modulator',
  'Pulse tremolo',
  'Prepared string',
  'Felt baffle'
];
export function finishStudio(bar, s, plan) {
  const chapter = Math.floor(bar.position / 8);
  // Give each eight-bar passage one production idea. Keep its focus narrow
  // enough that the room still has a recognizable untreated reference.
  const mode = (s.sound + chapter + (chapter % 3 === 2 && plan.color === 'moon' ? 1 : 0)) % 6;
  bar.production = treatments[mode];
  for (const n of bar.notes) {
    const group = n.voice;
    const match =
      mode === 0
        ? [0, 2, 4, 5, 6, 8].includes(group)
        : mode === 1
          ? [3, 5, 8].includes(group)
          : mode === 2
            ? [5, 8].includes(group) && n.at > 0
            : mode === 3
              ? [8, 9, 10, 11].includes(group) && n.length >= 0.32
              : mode === 4
                ? (group === 2 || group === 4) && n.technique === 'pluck'
                : group === 5 || (group === 6 && n.pitch !== 36);
    if (!match) continue;
    n.treatment = treatments[mode];
    n.room = Math.min(n.room ?? 0, mode === 0 || mode === 5 ? 0.045 : 0.15);
    n.taps = [];
    n.drive = Math.min(n.drive ?? 0, 0.035);
    if (n.technique !== 'bend' && n.technique !== 'slide') delete n.bend;
    if (mode === 4) n.technique = 'prepared';
    if (mode === 5) n.baffleHz = group === 6 ? 2750 : 1750;
    if (mode === 1)
      n.filterHz = Math.round(clamp(600 + 21 * n.velocity + 350 * (bar.groove?.depth ?? 0), 800, 3600));
    if (mode === 2) n.ringRatio = s.turn % 2 ? 1.5 : 2.5;
    if (mode === 3) n.tremolo = s.turn % 2 ? 2 : 3;
  }
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, noiseSource, tau} from '../dsp.mjs';

// Struck bars, bells, tines and bowls: a handful of decaying partials whose
// ratios, strengths and ring times are the material. A harder strike feeds
// the upper partials; a soft one leaves mostly the fundamental.
export const defaults = Object.freeze({
  modes: [[1, 1, 1.2], [2.76, .4, .6], [5.4, .2, .3]],
  hard: .5, velHard: .6, velAmp: .7, pitchDecay: .45, damp: .08, thump: 0, attack: 0, tremolo: 0, tremRate: 5, beat: 0
});

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const hard = clamp(p.hard + p.velHard * (note.vel - .7), .05, 1.5);
  // Higher notes ring for less time, as shorter bars do.
  const shorten = 2 ** (-p.pitchDecay * (note.pitch - 60) / 12);
  const longest = Math.max(...p.modes.map(mode => mode[2])) * shorten;
  const held = note.ring ? Infinity : note.dur;
  const total = Math.min(longest * 5.5, note.ring ? longest * 5.5 : note.dur + p.damp * 6 + .05);
  const count = Math.max(64, Math.ceil(total * rate));
  const out = new Float32Array(count);
  const velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const norm = 1 / Math.max(1, p.modes.reduce((sum, mode) => sum + mode[1], 0) * .7);
  const add = (hz, gain, decay) => {
    if (hz > rate * .45 || hz < 16) return;
    const w = tau * hz / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = r * r;
    let y1 = gain * Math.sin(w), y2 = 0;
    const end = Math.min(count, Math.ceil(decay * 7 * rate));
    for (let i = 0; i < end; i++) {
      out[i] += y1;
      const y = a * y1 - b * y2;
      y2 = y1; y1 = y;
    }
  };
  p.modes.forEach(([ratio, gain, decay], index) => {
    const tilt = index === 0 ? 1 : hard ** (Math.log2(Math.max(1, ratio)) * .9);
    add(note.hz * ratio, gain * tilt * norm, decay * shorten);
    // A second bar tuned a few hertz away gives the slow shimmer of paired bronze or a bowl.
    if (p.beat && index < 3) add(note.hz * ratio + p.beat * (1 + index * .6), gain * tilt * norm * .6, decay * shorten * .9);
  });
  if (p.thump) {
    const noise = noiseSource(note.seed), length = Math.min(count, Math.round(.012 * rate));
    let low = 0;
    for (let i = 0; i < length; i++) {
      low += .2 * (noise() - low);
      out[i] += low * p.thump * hard * (1 - i / length) ** 2;
    }
  }
  // Envelope: optional soft attack (bowls), key-off damping, tremolo (vibraphone motor).
  const attack = Math.round(p.attack * rate), off = Number.isFinite(held) ? Math.round(held * rate) : count;
  const dampRate = Math.exp(-1 / (Math.max(.004, p.damp) * rate));
  let level = velGain, tremPhase = 0;
  for (let i = 0; i < count; i++) {
    if (i >= off) level *= dampRate;
    let gain = level;
    if (i < attack) gain *= i / attack;
    if (p.tremolo) { gain *= 1 - p.tremolo * (.5 + .5 * Math.sin(tremPhase)); tremPhase += tau * p.tremRate / rate; }
    out[i] *= gain;
  }
  return out;
}

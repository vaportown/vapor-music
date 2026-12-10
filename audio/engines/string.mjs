// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section} from '../dsp.mjs';

// A plucked string: a burst of noise circulating in a tuned delay that loses
// its highs each pass. Pick position, hardness, ring time and what the string
// is mounted on (a hollow body, a pickup, an overdriven amplifier) make it a
// nylon guitar, a harp, a koto, a bass or a wall of shoegaze.
export const defaults = Object.freeze({
  decay: 4, bright: .55, pick: .18, hard: .6, velHard: .5, velAmp: .7, damp: .06, pitchDecay: .5,
  body: null, pickup: 0, tone: 0, drive: 0, buzz: 0, double: 0, doubleCents: 0, thump: .2, level: 1
});

function pluck(p, hz, note, rate, seed) {
  const shorten = 2 ** (-p.pitchDecay * (note.pitch - 55) / 12);
  const t60 = p.decay * shorten;
  const ring = note.ring ? t60 * 1.15 : Math.min(t60 * 1.15, note.dur + p.damp * 7 + .04);
  const count = Math.max(64, Math.ceil(ring * rate));
  const out = new Float32Array(count);
  const period = rate / hz;
  const blend = .5 * (1 - clamp(p.bright + .25 * (note.vel - .7), 0, 1));   // weight of the older sample
  const exact = period - blend - .5, whole = Math.floor(exact), fraction = exact - whole;
  if (whole < 2) return out;
  const allpass = (1 - fraction) / (1 + fraction);
  const line = new Float32Array(whole + 1);
  const noise = noiseSource(seed);
  // Excitation: noise softened by the fingertip, with a notch where the string is plucked. A soft
  // finger excites only the first few harmonics; a plectrum or a quill reaches thirty and more.
  const hard = clamp(p.hard + p.velHard * (note.vel - .7), .05, 1);
  const corner = clamp(hz * (2.5 + 30 * hard * hard), 350, Math.min(11000, rate * .4));
  const shape = [section(biquad('lowpass', corner, rate, .6)), section(biquad('lowpass', corner * 1.6, rate, .6))];
  const burst = new Float32Array(whole);
  // A plucked string's harmonics fall away from the fundamental; a hard plectrum flattens that slope.
  const tilt = 1 - Math.exp(-6.2832 * hz * 1.4 / rate), flat = hard * .55;
  let body = 0;
  for (let i = 0; i < whole * 3; i++) {
    const x = shape[1].run(shape[0].run(noise()));
    body += tilt * (x - body);
    if (i >= whole * 2) burst[i - whole * 2] = x * flat + body * (1 - flat) * 3;
  }
  const notch = Math.max(1, Math.round(whole * clamp(p.pick, .03, .5)));
  for (let i = 0; i < whole; i++) line[i] = burst[i] - burst[(i + notch) % whole] * .9;
  let mean = 0;
  for (let i = 0; i < whole; i++) mean += line[i];
  mean /= whole;
  let peak = 1e-9;
  for (let i = 0; i < whole; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  for (let i = 0; i < whole; i++) line[i] /= peak;
  const loopGain = 10 ** (-3 * period / (t60 * rate));
  const dampGain = 10 ** (-3 * period / (Math.max(.02, p.damp) * rate));
  const off = note.ring ? count : Math.round(note.dur * rate);
  const buzz = p.buzz;
  let index = 0, previous = 0, apIn = 0, apOut = 0;
  for (let i = 0; i < count; i++) {
    const current = line[index];
    let y = (1 - blend) * current + blend * previous;
    previous = current;
    const tuned = allpass * y + apIn - allpass * apOut;
    apIn = y; apOut = tuned;
    y = tuned * (i < off ? loopGain : dampGain);
    // A flat bridge clips the string softly on every pass, feeding the upper partials.
    if (buzz) y = y - buzz * y * y * y * .6;
    line[index] = y;
    out[i] = current;
    if (++index >= whole) index = 0;
  }
  return out;
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  let out = pluck(p, note.hz, note, rate, note.seed);
  if (p.double) {
    const second = pluck(p, note.hz * 2 ** ((p.double === 2 ? 12 : 0) / 12 + p.doubleCents / 1200), note, rate, note.seed + 7);
    const merged = new Float32Array(Math.max(out.length, second.length));
    merged.set(out);
    const late = Math.round(.006 * rate);
    for (let i = 0; i + late < merged.length && i < second.length; i++) merged[i + late] += second[i] * (p.double === 2 ? .55 : .8);
    out = merged;
  }
  // A pickup hears the string at one point: a comb across its harmonics.
  if (p.pickup) {
    const delay = Math.max(1, Math.round(rate / note.hz * p.pickup));
    for (let i = out.length - 1; i >= delay; i--) out[i] -= out[i - delay] * .7;
  }
  if (p.thump) {
    const noise = noiseSource(note.seed + 3), length = Math.min(out.length, Math.round(.02 * rate));
    let low = 0, lower = 0;
    for (let i = 0; i < length; i++) { low += .08 * (noise() - low); lower += .08 * (low - lower); out[i] += lower * p.thump * 5 * note.vel * (1 - i / length) ** 2; }
  }
  if (p.body) for (const [hz, gainDb, q] of p.body) section(biquad('peak', hz, rate, q, gainDb)).block(out);
  if (p.drive) {
    const gain = 1 + p.drive * 28, norm = Math.tanh(gain * .5);
    section(biquad('highpass', 110, rate, .7)).block(out);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * gain) / norm * .55;
    section(biquad('lowpass', 4200, rate, .8)).block(out);
    section(biquad('peak', 1700, rate, 1, 3)).block(out);
  }
  if (p.tone) section(biquad('lowpass', p.tone, rate, .7)).block(out);
  const velGain = (1 - p.velAmp + p.velAmp * note.vel) * p.level;
  const attack = Math.round(.0015 * rate);
  for (let i = 0; i < out.length; i++) out[i] *= velGain * (i < attack ? i / attack : 1);
  return out;
}

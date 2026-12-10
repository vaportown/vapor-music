// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Circuit-inspired layers rendered into the same attack zone as the acoustic
// skin or plate. One played drum still has one MIDI note and one audio source.
import {rate} from './modal.mjs';
import {randomFor} from './forms.mjs';

const tau = 2 * Math.PI;
const decay = (seconds) => Math.exp(-1 / (seconds * rate));

function kick(out, acoustic, broken, firm) {
  const bottom = broken ? 53 : 47;
  const bodyDecay = decay(broken ? 0.104 : 0.158);
  const sweepDecay = decay(broken ? 0.023 : 0.033);
  const clickDecay = decay(0.0036);
  let phase = 0,
    level = 1,
    sweep = firm ? 114 : 72,
    click = 1;
  for (let i = 0; i < out.length; i++) {
    phase += (tau / rate) * (bottom + sweep);
    const cone = Math.sin(phase) + 0.16 * Math.sin(2 * phase);
    const edge = Math.sin(((i * tau) / rate) * (broken ? 1590 : 1060)) * click;
    const sample = Math.tanh(1.58 * cone * level + (firm ? 0.32 : 0.17) * edge);
    out[i] = acoustic * out[i] + 0.88 * sample;
    sweep *= sweepDecay;
    level *= bodyDecay;
    click *= clickDecay;
  }
}

function snare(out, acoustic, broken, firm, edge) {
  // Two coupled tone oscillators supply the drum head. A filtered noise
  // envelope supplies the wires. Peak detection with a 4:1 ratio thickens
  // the body; part of the initial transient bypasses that compression.
  const random = randomFor(38, 'snare circuit', broken, firm, edge);
  const toneDecay = decay(broken ? 0.039 : 0.05);
  const wireDecay = decay(firm ? (broken ? 0.063 : 0.081) : 0.041);
  const pitchDecay = decay(0.016),
    transientDecay = decay(0.008);
  const attack = 1 - decay(0.0013),
    release = 1 - decay(0.052);
  let wire = 1,
    tone = 1,
    snap = 1,
    above = 0,
    below = 0,
    peak = 0,
    phase = 0,
    sweep = 57;
  for (let i = 0; i < out.length; i++) {
    const white = random() * 2 - 1;
    below += 0.202 * (white - below);
    above += 0.78 * (white - below - above);
    phase += (tau / rate) * ((broken ? 190 : 173) + sweep);
    const skin = (0.68 * Math.sin(phase) + 0.28 * Math.sin(phase * 1.79)) * tone;
    const wires = above * (firm ? 1.16 : 0.77) * wire;
    const sample = skin + wires;
    const input = Math.abs(sample);
    peak += (input - peak) * (input > peak ? attack : release);
    const gain = peak > 0.29 ? (0.29 / peak) ** 0.75 : 1;
    out[i] = acoustic * out[i] + 0.85 * Math.tanh(sample * gain * 1.64 + above * snap * 0.2);
    wire *= wireDecay;
    tone *= toneDecay;
    sweep *= pitchDecay;
    snap *= transientDecay;
  }
}

const tableSize = 1024;
let squareTable;
function metal(out, acoustic, pitch, broken, firm, edge) {
  // A band-limited pulse bank feeds the two metallic bands. Open and closed
  // hats share the same oscillator colours and differ in damping. The ride
  // adds a stable bell while the crash opens up the longer noise wash.
  squareTable ??= Float32Array.from({length: tableSize}, (_, i) => {
    const p = (tau * i) / tableSize;
    return Math.sin(p) + Math.sin(3 * p) / 3 + Math.sin(5 * p) / 5 + Math.sin(7 * p) / 7;
  });
  const closed = pitch === 42,
    ride = pitch === 51,
    crash = pitch === 49;
  const tuning = (broken ? 1.062 : 1) * (edge ? 1.012 : 1);
  const increments = [334, 417, 563, 707, 833, 967].map((f) => (f * tuning * tableSize) / rate);
  const phases = [0, 79, 281, 433, 623, 897];
  const random = randomFor(pitch, 'cymbal metal', broken, edge);
  const mainDecay = decay(closed ? 0.023 : ride ? 0.23 : crash ? 0.31 : 0.079);
  const washDecay = decay(closed ? 0.016 : ride ? 0.12 : crash ? 0.3 : 0.078);
  const hitDecay = decay(closed ? 0.009 : ride ? 0.13 : 0.031);
  let envelope = 1,
    wash = 1,
    hit = 1,
    lowMetal = 0,
    lowNoise = 0;
  for (let i = 0; i < out.length; i++) {
    let left = 0,
      right = 0;
    for (let j = 0; j < phases.length; j++) {
      const tone = squareTable[Math.floor(phases[j])];
      if (j < 3) left += tone;
      else right += tone;
      phases[j] += increments[j];
      if (phases[j] >= tableSize) phases[j] -= tableSize;
    }
    const alloy = (left * right + 0.28 * (left + right)) / 3;
    lowMetal += (ride ? 0.32 : 0.45) * (alloy - lowMetal);
    const noise = random() * 2 - 1;
    lowNoise += 0.53 * (noise - lowNoise);
    const bell = ride ? 0.32 * Math.sin((tau * 2190 * i) / rate) * hit : 0;
    const disc = (alloy - lowMetal) * envelope + (noise - lowNoise) * wash * (crash ? 0.69 : 0.29) + bell;
    out[i] = acoustic * out[i] + Math.tanh((firm ? 1.24 : 0.96) * disc) * 0.87;
    envelope *= mainDecay;
    wash *= washDecay;
    hit *= hitDecay;
  }
}

export function layerMachine(out, pitch, firm, edge, broken) {
  let peak = 0.01;
  for (const sample of out) peak = Math.max(peak, Math.abs(sample));
  const acoustic = (pitch === 36 ? 0.24 : pitch === 38 ? 0.31 : 0.39) / peak;
  if (pitch === 36) kick(out, acoustic, broken, firm);
  else if (pitch === 38) snare(out, acoustic, broken, firm, edge);
  else metal(out, acoustic, pitch, broken, firm, edge);
  return out;
}

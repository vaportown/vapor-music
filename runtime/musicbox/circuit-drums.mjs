// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';

const tau = 2 * Math.PI;
const decay = seconds => Math.exp(-1 / (seconds * rate));
const pole = hz => 1 - Math.exp(-tau * hz / rate);
const tomFrequencies = {41: 89, 43: 103, 45: 122, 47: 145, 48: 164, 50: 190};

function noise(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 2147483648 - 1;
  };
}

// A swept sine resonator supplies the low body. The impulse has its own
// short decay, so a lighter strike can have definition without a hard spike.
function bassDrum(firm, edge) {
  const out = new Float32Array(Math.ceil(rate * .72));
  const settle = decay(firm ? .024 : .020), body = decay(firm ? .125 : .139);
  const top = decay(.006), floor = firm ? 51.5 : 50.5;
  let phase = 0, drop = 1, amp = 1, click = 1;
  for (let i = 0; i < out.length; i++) {
    phase += tau / rate * (floor + (firm ? 95 : 68) * drop);
    const tone = Math.sin(phase) + (.042 + .095 * drop) * Math.sin(2 * phase);
    out[i] = amp * tone + click * Math.sin(phase * (edge ? 7.2 : 5.8)) * (firm ? .19 : .11);
    drop *= settle; amp *= body; click *= top;
  }
  return out;
}

// Two transistor-oscillator modes under a short, shaped band of noise. A
// clap instead gates the same kind of noise with a staggered bank of pulses.
function noiseDrum(pitch, firm, edge) {
  const clap = pitch === 39, rim = pitch === 37, shaker = pitch === 70;
  const out = new Float32Array(Math.ceil(rate * (rim ? .17 : shaker ? .22 : clap ? .44 : .47)));
  const random = noise(0x586b0695 ^ (pitch << 12) ^ (firm ? 0xbed : 0) ^ (edge ? 0x51 : 0));
  const lowCut = pole(shaker ? 3200 : clap ? 720 : 570), highCut = pole(shaker ? 8100 : clap ? 3200 : firm ? 5000 : 4200);
  const noiseDecay = decay(shaker ? .029 : clap ? .066 : edge ? .073 : .064);
  const ringDecay = decay(rim ? .027 : .060), pitchDecay = decay(.023), snapDecay = decay(.010);
  const taps = [.0105, .0215, .034].map(seconds => Math.round(rate * seconds));
  let low = 0, high = 0, amp = 1, ring = 1, drop = 1, burst = 1, phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, w = random();
    low += lowCut * (w - low); high += highCut * (w - high);
    const band = high - low, trigger = i === taps[0] || i === taps[1] || i === taps[2];
    if (clap && trigger) burst = i === taps[2] ? .74 : .9;
    phase += tau / rate * ((rim ? 592 : 176) + (firm ? 55 : 36) * drop);
    if (rim) out[i] = ring * (.59 * Math.sin(phase) + .36 * Math.sin(phase * 2.63)) + .17 * burst * band;
    else if (shaker) out[i] = band * amp * (1 - Math.exp(-t / .0046)) * (1 + .25 * Math.sin(tau * 42 * t));
    else if (clap) out[i] = band * (.8 * burst + (t >= .034 ? .44 * amp : .07 * amp));
    else out[i] = .40 * ring * (Math.sin(phase) + .38 * Math.sin(1.58 * phase)) +
      (1 - Math.exp(-t / .0018)) * (firm ? 1.45 : 1.08) * amp * band;
    amp *= noiseDecay; ring *= ringDecay; drop *= pitchDecay; burst *= snapDecay;
  }
  return out;
}

// Cross-modulated, inharmonically tuned pulse oscillators give the two hats
// shared metal. Ride adds a resonant ping; crash lets a longer noise wash spill.
const pulseTable = Float32Array.from({length: 2048}, (_, i) => {
  const t = tau * i / 2048;
  return Math.sin(t) + Math.sin(3*t)/3 + Math.sin(5*t)/5;
});
function metal(pitch, firm, edge) {
  const closed = pitch === 42 || pitch === 44, ride = pitch === 51 || pitch === 59, crash = pitch === 49 || pitch === 57;
  const seconds = closed ? .16 : ride ? 1.13 : crash ? 1.42 : .46;
  const out = new Float32Array(Math.ceil(rate * seconds));
  const tuning = (edge ? 1.024 : 1) * (firm ? 1.012 : .994);
  const increments = [301, 439, 573, 787, 929, 1163].map(f => f * tuning * 2048 / rate);
  const phases = [41, 283, 1421, 893, 111, 1580], random = noise(pitch * 170161 + (edge ? 33 : 19));
  const lower = pole(ride ? 1600 : 2850), upper = pole(firm ? 7900 : 6800);
  const damp = decay(closed ? .023 : crash ? .28 : ride ? .21 : .092), shimmer = decay(crash ? .36 : ride ? .16 : closed ? .017 : .066);
  const pingDecay = decay(ride ? .17 : .008);
  let low = 0, high = 0, wash = 1, amp = 1, ping = 1;
  for (let i = 0; i < out.length; i++) {
    let a = 0, b = 0;
    for (let j = 0; j < phases.length; j++) {
      const sample = pulseTable[phases[j] | 0];
      if (j < 3) a += sample; else b += sample;
      phases[j] += increments[j]; if (phases[j] >= 2048) phases[j] -= 2048;
    }
    const mix = amp * (a * b * .27 + .07 * (a + b)) + random() * wash * (crash ? .88 : .27);
    low += lower * (mix - low); high += upper * (mix - high);
    out[i] = high - low + (ride ? .23 * Math.sin(tau * (edge ? 1831 : 2097) * i / rate) * ping : 0);
    amp *= damp; wash *= shimmer; ping *= pingDecay;
  }
  return out;
}

function tom(f, firm) {
  const out = new Float32Array(Math.ceil(.62 * rate));
  let phase = 0, body = 1, drop = 1, stick = 1;
  const ampDecay = decay(.102 + 2.4 / f), sweepDecay = decay(.044), attackDecay = decay(.013);
  for (let i = 0; i < out.length; i++) {
    phase += tau / rate * f * (1 + (firm ? .69 : .48) * drop);
    out[i] = body * (Math.sin(phase) + .16 * Math.sin(1.59 * phase)) + .11 * stick * Math.sin(3.47 * phase);
    body *= ampDecay; drop *= sweepDecay; stick *= attackDecay;
  }
  return out;
}

export function circuitDrum(pitch, firm, edge) {
  if (pitch === 35 || pitch === 36) return bassDrum(firm, edge);
  if ([42, 44, 46, 49, 51, 57, 59].includes(pitch)) return metal(pitch, firm, edge);
  if (tomFrequencies[pitch]) return tom(tomFrequencies[pitch], firm);
  return noiseDrum([37, 38, 39, 70].includes(pitch) ? pitch : pitch === 40 ? 38 : 70, firm, edge);
}

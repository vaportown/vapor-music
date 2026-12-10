// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {randomFor} from './forms.mjs';
import {strikeDrum} from './percussion.mjs';
import {circuitDrum} from './circuit-drums.mjs';

import {rate} from './modal.mjs';
import {bowedString, isBowed} from './bowed.mjs';
import {panpipe, vocalTract} from './breath.mjs';
import {choir} from './choir.mjs';
import {piano, electricTine} from './keyboards.mjs';
import {studioOscillator} from './studio-oscillators.mjs';
import {syllableVoice} from './syllables.mjs';
import {strummed, strummedString} from './strummed-strings.mjs';
import {magneticGuitarPickup} from './guitar-pickup.mjs';
export {rate as sampleRate};
export const frequency = (pitch) => 440 * 2 ** ((pitch - 69) / 12);
const materials = {
  // A hollow tongue and its cavity couple two low modes. Tuned bronze
  // discs have paired, slowly beating modes and a much longer high decay.
  slit: [
    [1, 1, 0.48],
    [1.21, 0.28, 0.22],
    [2.63, 0.33, 0.14],
    [4.91, 0.15, 0.063]
  ],
  crotales: [
    [1, 0.86, 2.9],
    [1.004, 0.44, 2.55],
    [2.72, 0.41, 1.58],
    [4.62, 0.3, 1.12],
    [4.639, 0.17, 0.92],
    [7.81, 0.13, 0.62]
  ],
  bamboo: [
    [1, 1, 0.38],
    [2.89, 0.28, 0.22],
    [5.73, 0.19, 0.1],
    [8.74, 0.08, 0.055]
  ],
  ceramic: [
    [1, 1, 1.18],
    [1.49, 0.36, 0.77],
    [2.58, 0.25, 0.61],
    [4.12, 0.18, 0.32],
    [6.72, 0.07, 0.17]
  ],
  aluminium: [
    [1, 1, 1.84],
    [2.75, 0.42, 0.99],
    [5.16, 0.25, 0.58],
    [8.12, 0.17, 0.29],
    [11.73, 0.09, 0.14]
  ],
  tine: [
    [1, 1, 1.14],
    [2.73, 0.28, 0.47],
    [5.08, 0.13, 0.23],
    [8.91, 0.055, 0.13]
  ],
  glass: [
    [1, 0.9, 1.35],
    [2.01, 0.18, 0.81],
    [3.96, 0.23, 0.43],
    [6.13, 0.085, 0.24]
  ],
  wood: [
    [1, 1, 0.47],
    [3.95, 0.38, 0.18],
    [9.3, 0.12, 0.078],
    [15.4, 0.045, 0.035]
  ],
  bronze: [
    [1, 1, 1.42],
    [2.36, 0.35, 0.91],
    [3.78, 0.24, 0.63],
    [5.18, 0.13, 0.38],
    [7.93, 0.1, 0.21],
    [10.7, 0.045, 0.12]
  ],
  steel: [
    [1, 1, 0.95],
    [2.77, 0.42, 0.54],
    [5.41, 0.19, 0.3],
    [8.94, 0.15, 0.19],
    [12.31, 0.075, 0.12]
  ]
};
function struck(f, modes, firm, edge) {
  const out = new Float32Array(Math.ceil(rate * modes[0][2] * 1.42));
  for (const [ratio, level, decay] of modes) {
    if (f * ratio > rate * 0.45) continue;
    const w = (2 * Math.PI * f * ratio) / rate,
      loss = Math.exp(-5.3 / (rate * decay));
    const a = 2 * Math.cos(w) * loss,
      b = loss * loss;
    const contact = 1 / (1 + ((f * ratio) / (firm ? 4950 : 1630)) ** 2);
    let last = 0,
      x = Math.sin(w) * level * contact * (edge ? 0.65 + 0.55 * Math.abs(Math.sin(ratio * 1.07)) : 1);
    for (let i = 0; i < out.length; i++) {
      out[i] += x;
      const y = a * x - b * last;
      last = x;
      x = y;
    }
  }
  return out;
}
// Position of the pick, energy lost per second, loop-filter weight, polarization split (cents).
const strings = {
  lute: [0.27, 4.2, 0.34, 1.3],
  harp: [0.19, 2.9, 0.18, 2.2],
  nylon: [0.31, 3.8, 0.37, 1.2],
  wire: [0.17, 3.05, 0.17, 2.7],
  gut: [0.32, 4.4, 0.39, 0.9],
  bass: [0.24, 2.55, 0.32, 0.65]
};
const wound = {
  ring: [0.29, 0.61, 0.27, 0.43],
  pick: [0.145, 2.45, 0.17, 1.05],
  damp: [0.32, 7.9, 0.61, 0.36]
};
function stringWave(out, f, material, firm, open, touch, level, seed, pickup, bassColor, guitarFret) {
  const [position, decay, damping] = material;
  const mute = touch === 'mute',
    harmonic = touch === 'chime',
    snap = touch === 'snap';
  const prepared = touch === 'prepared';
  let bead = 0,
    speed = 0;
  const lp = mute ? 0.47 : damping,
    period = rate / f - lp,
    whole = Math.floor(period),
    frac = period - whole;
  const size = whole + 2,
    ring = new Float64Array(size),
    rand = randomFor(seed, touch);
  const pick = touch === 'edge' ? 0.065 : position * (firm ? 0.81 : 1);
  const bass = material === strings.bass || !!wound[bassColor];
  const magnetic = ['neck', 'bridge', 'pair'].includes(pickup);
  const tap = Math.max(1, Math.round(size * (pickup === 'neck' ? 0.23 : 0.085)));
  const aperture = Math.max(1, Math.round(size * 0.032));
  const electric = guitarFret === undefined ? null : magneticGuitarPickup(ring, guitarFret, pickup);
  let lastFlux = 0,
    coil = 0,
    lastBridge = 0;
  const lift = (x) => (x < pick ? x / pick : (1 - x) / (1 - pick)) * 2 - 1;
  // A touch at the midpoint cancels odd modes, leaving the octave as the
  // sounding fundamental. The circulating string still has its original length.
  for (let i = 0; i < size; i++) {
    const pos = i / size;
    ring[i] = harmonic
      ? 0.5 * (lift(pos) + lift((pos + 0.5) % 1))
      : lift(pos) +
        (rand() - 0.5) * (bassColor === 'pick' ? 0.073 : bassColor === 'damp' ? 0.014 : firm ? 0.1 : 0.035);
  }
  const loss = Math.exp((-decay * (open ? 0.76 : 1) * (mute ? 4.3 : 1)) / f);
  let last = ring[0],
    cursor = 0,
    contactLast = 0;
  // A fret impact also radiates through the neck and the metal fret. These
  // short, fixed-frequency modes distinguish a snap from a harder normal pick.
  let fret = 0,
    fretPrev = 0,
    neck = 0,
    neckPrev = 0,
    dc = 0;
  const fretA = 2 * 0.99 * Math.cos((2 * Math.PI * 3191) / rate),
    neckA = 2 * 0.984 * Math.cos((2 * Math.PI * 1481) / rate);
  for (let i = 0; i < out.length; i++) {
    const near = (cursor + 2) % size,
      far = near ? near - 1 : size - 1;
    const y = ring[near] + frac * (ring[far] - ring[near]);
    // A pulled-and-released string can hit a fret. The one-sided collision
    // scatters a brief high-frequency impulse and removes energy from the loop.
    const contact = snap ? Math.max(0, y - 0.53) : 0;
    ring[cursor] = ((1 - lp) * y + lp * last) * loss - 0.4 * contact;
    let radiation = y;
    if (prepared) {
      // A loose bead on the course has inertia and a small clearance.
      // Impacts exchange energy with the string and radiate a short buzz.
      const gap = y - bead;
      const force = Math.sign(gap) * Math.max(0, Math.abs(gap) - 0.27) * 0.12;
      speed = 0.965 * speed - 0.045 * bead + force;
      bead += speed;
      ring[cursor] -= force * 0.35;
      radiation = 0.75 * y + 3.1 * speed;
    }
    if (snap) {
      const force = contact - contactLast;
      const ringFret = fretA * fret - 0.99 ** 2 * fretPrev + force * 4.7;
      const ringNeck = neckA * neck - 0.984 ** 2 * neckPrev + force * 2.1;
      fretPrev = fret;
      fret = ringFret;
      neckPrev = neck;
      neck = ringNeck;
      dc += 0.003 * (y - dc);
      radiation = y - dc + ringFret + ringNeck;
    }
    if (electric) radiation = electric(near);
    else if (magnetic) {
      // A standing wave is the difference of the two travelling components
      // at the pickup. Coil spacing introduces real harmonic cancellations.
      const read = (offset) => ring[(near + offset) % size] - ring[(near - offset + size) % size];
      let motion = read(tap);
      if (pickup === 'pair') motion = 0.57 * (motion + read(tap + aperture * 2));
      const flux = motion / (1 + 0.11 * motion * motion);
      if (bass && i === 0) lastFlux = flux;
      const voltage = (flux - lastFlux) * size * 0.12;
      lastFlux = flux;
      coil += (pickup === 'neck' ? 0.27 : 0.46) * (voltage - coil);
      radiation = bass
        ? 0.75 * radiation + (bassColor === 'pick' ? 0.35 : bassColor === 'damp' ? 0.13 : 0.24) * coil
        : 0.4 * radiation + 0.9 * coil;
    } else if (pickup === 'piezo') {
      const pressure = (radiation - lastBridge) * size * 0.18;
      lastBridge = radiation;
      radiation = 0.52 * radiation + 0.65 * pressure;
    }
    out[i] += level * radiation;
    last = y;
    contactLast = contact;
    if (++cursor === size) cursor = 0;
  }
}
function plucked(pitch, family, firm, open, touch, pickup, variant) {
  const material = (family === 'bass' && wound[variant]) || strings[family],
    f = frequency(pitch - (touch === 'chime' ? 12 : 0));
  const out = new Float32Array(
    Math.ceil(
      rate *
        (touch === 'mute'
          ? 0.48
          : family === 'bass'
            ? variant === 'ring'
              ? 5.8
              : variant === 'damp'
                ? 1.1
                : 2.8
            : open
              ? 2.0
              : 1.52)
    )
  );
  stringWave(out, f, material, firm, open, touch, 1, pitch, pickup, variant);
  if (touch !== 'mute')
    stringWave(
      out,
      f * 2 ** (material[3] / 1200),
      material,
      firm,
      open,
      touch,
      0.22,
      pitch + 17,
      pickup,
      variant
    );
  return out;
}
function electricGuitar(pitch, firm, open, touch, pickup, gate, variant) {
  const [course = 3, fret = 0] = variant ? variant.split('/').map(Number) : [];
  const f = frequency(pitch), out = new Float32Array(Math.ceil(gate * rate));
  // The bridge-to-pick distance stays in centimetres as the left hand
  // changes fret. Wound lower courses shed more treble at each round trip.
  const material = [Math.min(.78, .153 * 2 ** (fret / 12)), 1.02 + course * .075, .18 - course * .02];
  const seed = pitch * 23 + course;
  stringWave(out, f, material, firm, open, touch, 1, seed, pickup, undefined, fret);
  return out;
}
export function resonator(
  family,
  pitch,
  firm = false,
  open = false,
  touch = 'pluck',
  pickup = 'body',
  strike = 'center',
  gate = 1.2,
  variant = ''
) {
  const f = frequency(pitch),
    edge = strike === 'edge';
  const samples = strummed(family) ? strummedString(stringWave, family, pitch, firm, open, touch, pickup, gate, variant)
    : family === 'shoegazeGuitar' ? electricGuitar(pitch, firm, open, touch, pickup, gate, variant)
    : family === 'studioSynth' ? studioOscillator(f, variant || 'pulse-lead', gate, firm)
    : family === 'syllable' ? syllableVoice(f, variant, gate, firm)
    : family === 'vocalTract'
      ? vocalTract(f, variant, gate, firm)
      : family === 'panpipe'
        ? panpipe(f, gate, firm, touch)
        : family === 'contrabass'
          ? plucked(pitch, 'bass', false, false, 'pluck', 'neck', 'ring')
          : isBowed(family)
            ? bowedString(f, family, firm, touch, gate)
            : family === 'choir'
              ? choir(f, variant, gate, firm)
              : family === 'kit'
                ? (variant === 'circuit-kit' ? circuitDrum(pitch, firm, edge) : strikeDrum(pitch, firm, edge, variant))
                : family === 'piano'
                  ? piano(f, firm, variant)
                  : family === 'rhodes'
                    ? electricTine(f, firm, pickup)
                    : strings[family]
                      ? plucked(pitch, family, firm, open, touch, pickup, variant)
                      : struck(f, materials[family], firm, edge);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const scale = 1 / Math.max(0.015, peak);
  for (let i = 0; i < samples.length; i++)
    samples[i] *= scale * Math.min(1, (i + 1) / 20, (samples.length - i) / 80);
  return samples;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {tabla, tablaDecay} from './tabla.mjs';
import {biquad, clamp, noiseSource, section, sine, tau} from '../dsp.mjs';

// Struck bars, bells, tines and bowls: a handful of decaying partials whose
// ratios, strengths and ring times are the material. A harder strike feeds
// the upper partials; a soft one leaves mostly the fundamental.
export const defaults = Object.freeze({
  modes: [[1, 1, 1.2], [2.76, .4, .6], [5.4, .2, .3]],
  hard: .5, velHard: .6, velAmp: .7, pressure: .45, pitchDecay: .45, damp: .08, thump: 0, attack: 0, tremolo: 0, tremRate: 5, beat: 0
});

// A finite mallet contact excites a mode by the Fourier amplitude of
// the force pulse at that frequency. Approximate the pulse by a raised
// cosine. Take the limit at one cycle across its width to avoid 0/0.
function strike(hz, contact) {
  const x = hz * contact;
  if (Math.abs(1 - x) < 1e-5) return .5;
  return Math.abs(Math.sin(Math.PI * x) / (Math.PI * x * (1 - x * x)));
}

// Couple the fundamental of a marimba bar to the mode of the
// stopped tube beneath it. Work with two rotating pairs in energy
// coordinates. Each exchange preserves their combined squared length,
// and the losses can only decrease it. The air starts at rest.
function tube(out, rate, hz, gain, decay, strength) {
  if (hz < 16 || hz >= .45 * rate) return;
  const air = clamp(.12 * (172 / hz) ** 1.18, .016, .39);
  const top = clamp((hz - 329) / 483, 0, 1);
  const angle = (.321 - .147 * top) / (rate * air);
  const s = Math.sin(angle), c = Math.cos(angle);
  const w = tau * hz / rate, u = w * .997;
  const rb = Math.exp(-1 / (rate * decay)), ra = Math.exp(-1 / (rate * air));
  const cb = rb * Math.cos(w), sb = rb * Math.sin(w);
  const ca = ra * Math.cos(u), sa = ra * Math.sin(u);
  const direct = (.088 + .79 * top) * gain;
  const vent = 3.82 * (1 - .58 * top) * gain * strength;
  let x = 1, y = 0, a = 0, b = 0;
  for (let i = 0; i < out.length; i++) {
    const f = x * c - a * s, g = y * c - b * s;
    const h = a * c + x * s, j = b * c + y * s;
    x = f * cb - g * sb; y = g * cb + f * sb;
    a = h * ca - j * sa; b = j * ca + h * sa;
    out[i] += direct * y + vent * b;
  }
}

function envelope(p, note, rate) {
  // Higher notes ring for less time, as shorter bars do.
  const key = p.tube ? clamp(note.pitch, 36, 96) : note.pitch;
  const shorten = 2 ** (-p.pitchDecay * (key - 60) / 12);
  const longest = (p.skin ? tablaDecay(note) : Math.max(...p.modes.map(mode => mode[2]))) * shorten;
  // Even an unmeasured bronze stroke is eventually damped by hand.
  // Limit the ringing time independently of the written rhythmic value.
  const hand = p.handDamp ? clamp(p.handDamp * shorten, 1.4, 2.6) : Infinity;
  const held = note.ring ? hand : note.dur;
  const total = Math.min(longest * 5.5, held + p.damp * 6 + .05);
  return {shorten, held, count: Math.max(64, Math.ceil(total * rate))};
}

export const maxFrames = (patch, note, rate) => envelope({...defaults, ...patch}, note, rate).count;

// A vibraphone's tube reinforces the fundamental as its mouth opens.
// The first two overtones move the other way (Tuttle and Burroughs,
// Proc. IOA 1997). Cache the higher modes and the tip. Reconstruct the
// tuned bar and its driven air column from their age at any seek.
export function vibraphone(patch, note, rate) {
  const p = {...defaults, ...patch};
  const {hz, vel} = note;
  const {shorten, held, count} = envelope(p, note, rate);
  const {contact, norm, velGain} = mallet(p, vel, hz);
  const amp = hz >= 16 && hz < .45 * rate ? norm * velGain * (contact ? strike(hz, contact) : 1) : 0;
  const off = Math.round(held * rate), attack = Math.round(p.attack * rate);
  const step = tau * hz / rate, twice = 2 * Math.cos(step);
  const bar = -1 / (p.modes[0][2] * shorten * rate), damp = -1 / (Math.max(.004, p.damp) * rate);
  const free = Math.exp(bar), stopped = Math.exp(bar + damp);
  // At matched tuning the tube envelope follows the bar with a
  // one-pole lag. Short tubes fill faster. The lowest bars take about
  // 90 ms to reach 1 dB below peak in the Iowa F3 sustain recording.
  const lag = clamp(.053 * (175 / hz) ** 1.57, .0025, .068);
  const load = -1 / (lag * rate), fill = Math.exp(load);
  const vent = .8 - .47 * clamp((hz - 175) / 735, 0, 1);
  const motor = tau * Math.max(0, p.tremRate) / rate, depth = clamp(p.tremolo, 0, .55);
  const spin = 2 * Math.cos(motor);
  const tip = 1 / (.009 * rate), fade = 1 / (.008 * rate);
  return (voice, L, R, from, n, position, gl, gr) => {
    const src = voice.pcm.L;
    let at = voice.at;
    const end = Math.min(n, from + count - at);
    // Bar phase follows this strike. Both rows of fins follow one
    // clock, even while the player rests or playback skips ahead.
    let a = Math.sin(at * step), b = Math.sin((at + 1) * step);
    let prev = -depth * Math.sin((position + from - 1) * motor);
    let open = -depth * Math.sin((position + from) * motor);
    let gain = amp * Math.exp(bar * at + damp * Math.max(0, at - off + 1));
    let air = load * at < -30 ? 0 : Math.exp(load * at);
    for (let i = from; i < end; i++, at++) {
      const root = b * gain * (1 - vent + vent * (1 - air) * (1 + 1.28 * open));
      const edge = at < src.length ? src[at] * (1 - open * Math.min(1, at * tip)) : 0;
      const x = (edge + (at < attack ? root * at / attack : root)) * Math.min(1, (count - 1 - at) * fade);
      if (L) { L[i] += x * gl; R[i] += x * gr; }
      else src[at] = x;
      const next = twice * b - a, fin = spin * open - prev;
      a = b; b = next; prev = open; open = fin;
      gain *= at + 1 < off ? free : stopped;
      air *= fill;
    }
    voice.at = at;
    return at >= count;
  };
}

function mallet(p, vel, hz) {
  const hard = clamp(p.hard + p.velHard * (vel - .7), .05, 1.5);
  const velGain = 1 - p.velAmp + p.velAmp * vel;
  const contact = p.contact ? .001 * p.contact / (.47 + hard) : 0;
  if (p.rotor) {
    const low = clamp((265 - hz) / 90, 0, 1), high = clamp((hz - 265) / 350, 0, 1);
    const fourth = .61 + .16 * low - .39 * high;
    const touch = Math.min(hard / .63, 1.16);
    // Share the energy of a hard bass strike with the mode near 10f.
    const bass = clamp((350 - hz) / 145, 0, 1);
    const norm = .79 / Math.sqrt(1 + 1.56 * bass * touch ** 4);
    return {hard, velGain, norm, contact, low, high, fourth, touch};
  }
  const norm = 1 / Math.max(1, p.modes.reduce((sum, mode) => sum + mode[1], 0) * .7);
  return {hard, velGain, norm, contact};
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const hit = mallet(p, note.vel, note.hz);
  const {hard, velGain, norm, contact} = hit;
  const {shorten, held, count: total} = envelope(p, note, rate);
  // Only the higher modes occupy the note cache. A ringing root can
  // outlast them by several seconds.
  const count = p.rotor && note.direct ? Math.min(total, Math.ceil(7 * hit.fourth * shorten * rate)) : total;
  const out = new Float32Array(count);
  if (p.rotor && (note.hz < 16 || note.hz >= .45 * rate)) return out;
  const add = (hz, gain, decay, rise = 0) => {
    if (hz > rate * .45 || hz < 16) return;
    if (contact) gain *= strike(hz, contact);
    if (gain < .0001) return;
    const w = tau * hz / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = r * r;
    let y1 = gain * Math.sin(w), y2 = 0;
    const end = Math.min(count, Math.ceil(decay * 7 * rate));
    let i = 0;
    if (rise || p.gong) {
      // The player's wrist bends the bass pitch. A deeply struck gong
      // starts slightly sharp. Glide into tune, then let the modes ring.
      const lift = Math.min(end, Math.round(rate * .145));
      const depth = rise || -.005 * note.vel * note.vel;
      let phase = 0;
      for (; i < lift; i++) {
        const u = i / lift;
        phase += hz / rate * (1 - depth * (1 - u * u * (3 - 2 * u)));
        y2 = gain * sine(phase);
        out[i] += y2;
        gain *= r;
      }
      y1 = gain * sine(phase + hz / rate);
    }
    for (; i < end; i++) {
      out[i] += y1;
      const y = a * y1 - b * y2;
      y2 = y1; y1 = y;
    }
  };
  const bar = p.pair && noiseSource(Math.imul(104729, note.pitch + 1));
  const excite = ([ratio, gain, decay], index, offset) => {
    const tilt = index === 0 ? 1 : hard ** (Math.log2(Math.max(1, ratio)) * (contact ? .24 : .9));
    const scale = bar && index ? 1 + .029 * bar() : 1;
    add((note.hz + offset) * ratio * scale, gain * tilt * norm, decay * shorten);
    // A second bar tuned a few hertz away gives the slow shimmer of paired bronze or a bowl.
    if (p.beat && !p.pair && index < 3) add(note.hz * ratio + p.beat * (1 + index * .6), gain * tilt * norm * .6, decay * shorten * .9);
  };
  if (p.skin) tabla(out, note, rate, add, p.pressure, hard, shorten);
  else if (p.rotor) {
    const hz = note.hz, rand = noiseSource(note.seed + 317);
    const {low, high, fourth, touch} = hit;
    // A central strike favours the symmetric bending mode near 10f.
    // Moving the mallet away from the centre excites the mode at 4f.
    // A soft head spreads across more of a short bar. The upper modes
    // recede faster with velocity there than on the wide bass bars.
    const edge = Math.min(1, touch) ** (1.7 - 1.25 * low);
    const reach = 1 / (1 + (hz / 675) ** 4);
    add(4 * hz, norm * touch * edge * reach * (.18 + .027 * low - .059 * high) * (1 + .48 * rand()), fourth * shorten);
    add((10 - 1.65 * high) * hz, norm * touch ** 2 * edge ** 1.45 * (1.32 + .53 * low) * (1 - .86 * high) * (1 + .13 * rand()) / (1 + (hz / 475) ** 2),
      (.061 + .046 * low - .026 * high) * shorten);
    add((13.48 + 1.87 * low) * hz, norm * touch ** 2.1 * edge * (.087 + .34 * low), .047 * shorten);
  } else if (p.tube) {
    const hz = note.hz;
    const impact = noiseSource(note.seed + 317);
    const bottom = clamp((232 - hz) / 42, 0, 1);
    const high = clamp((hz - 505) / 476, 0, 1);
    const edge = clamp((hz - 148) / 181, 0, 1);
    const coupling = p.resonance === undefined ? 1 : 2 * p.resonance;
    const energy = norm * strike(hz, Math.min(contact, .71 / hz));
    tube(out, rate, hz, energy, p.modes[0][2] * shorten, coupling);
    // Shaping the underside brings the next two bending modes to
    // 4 and 10 times the root on long bars. In the treble, removing
    // less wood leaves the ratios nearer those of a uniform bar.
    const fourth = (4.008 - .639 * high) * hz;
    const tenth = (10.08 - 2.1 * clamp((hz - 255) / 212, 0, 1) - 1.3 * high) * hz;
    const attack = norm * hard ** 1.18;
    add(fourth, attack * (.25 + 1.3 * edge) * (1 + .24 * impact()), (.13 - .049 * edge) * shorten);
    add(tenth, attack * (.59 + 1.91 * bottom) * (1 + .17 * impact()), (.046 + .011 * bottom) * shorten);
    add((17.1 + 2.37 * bottom) * hz, attack * hard * bottom * 1.37, .038 * shorten);
    add(30.1 * hz, 1.02 * attack * hard * bottom, .021 * shorten);
  } else p.modes.forEach((mode, i) => excite(mode, i, 0));
  if (p.gong) {
    // Products of the two axisymmetric modes generate combination
    // tones. Their decay rates add. In particular, twice the root beats
    // against the second mode just below it (Krueger et al., JASA 2010).
    const [[, , a], [ratio, , b]] = p.modes;
    const rateSum = (1 / a + 1 / b) / shorten;
    const drive = norm * hard * note.vel;
    add(note.hz * 2, drive * .82, a * shorten / 2);
    add(note.hz * (ratio - 1), drive * .08, 1 / rateSum);
    add(note.hz * (ratio + 1), drive * .34, 1 / rateSum);
    add(note.hz * 3, drive * hard * note.vel * .36, a * shorten / 3);
  }
  if (p.pair) {
    // Paired bronze bars share a slow fundamental beat (ombak), but
    // the higher modes differ from key to key and across the pair.
    // In the lowest register several modes exceed 15 times the root.
    p.pair.forEach((mode, i) => excite(mode, i, p.beat));
    for (let ratio = 15.3; ratio <= 44 && ratio * note.hz < 5700; ratio += 1.8) {
      excite([ratio, .18 + .065 * bar(), .12 + .06 * bar()], 1, 0);
    }
  }
  if (contact) {
    // Short impact at the mallet tip, outside the ringing modes.
    const noise = noiseSource(note.seed + 79);
    const tip = section(biquad('bandpass', Math.min(rate * .39, 1 / contact), rate, 1));
    const length = Math.min(count, Math.ceil(.009 * rate));
    if (p.rotor) {
      // The head rebounds before the tube fills. A brief, broad knock
      // sits below the tip noise even where the upper bar modes die out.
      const body = section(biquad('bandpass', Math.min(.35 * rate, .28 / contact), rate, .85));
      const amplitude = 1.25 * hard * Math.sqrt(rate / 44100);
      for (let i = 0; i < length; i++) out[i] += amplitude * body.run(noise()) * (1 - i / length);
    }
    for (let i = 0; i < length; i++) out[i] += .23 * hard * tip.run(noise()) * (1 - i / length) ** 2;
  }
  if (p.membrane) {
    // A loose film over the gourd aperture rattles near the peaks of
    // the resonating bar. The rattle stops before the bar falls silent.
    const rand = noiseSource(note.seed + 53);
    const film = section(biquad('bandpass', Math.min(rate * .36, 1800 + note.hz * 1.7), rate, .76));
    for (let i = 0; i < count; i++) {
      const lift = Math.max(0, Math.abs(out[i]) - .16);
      out[i] += p.membrane * film.run(lift * (rand() + .5)) * hard;
    }
  }
  if (p.thump) {
    const noise = noiseSource(note.seed), length = Math.min(count, Math.round(.012 * rate));
    let low = 0;
    for (let i = 0; i < length; i++) {
      low += .2 * (noise() - low);
      out[i] += low * p.thump * hard * (1 - i / length) ** 2;
    }
  }
  // Apply the attack and damper before the vibraphone’s rotating fins.
  const attack = Math.round(p.attack * rate), off = Number.isFinite(held) ? Math.round(held * rate) : count;
  const dampRate = Math.exp(-1 / (Math.max(.004, p.damp) * rate));
  let level = velGain, tremPhase = 0;
  for (let i = 0; i < count; i++) {
    if (i >= off) level *= dampRate;
    let gain = level;
    if (i < attack) gain *= i / attack;
    if (!p.rotor && p.tremolo) { gain *= 1 - p.tremolo * (.5 + .5 * Math.sin(tremPhase)); tremPhase += tau * p.tremRate / rate; }
    out[i] *= gain;
  }
  if (p.handDamp || p.skin) {
    const end = Math.min(count, Math.round(rate * .008));
    for (let i = 0; i < end; i++) out[count - i - 1] *= i / end;
  }
  if (p.rotor && !note.direct) {
    // Render a standalone note (including the mixer's reference
    // strokes) from time zero, with the same reader used for scores.
    const mix = vibraphone(patch, note, rate), voice = {at: 0, pcm: {L: out}};
    for (let at = 0; at < count; at += 256) mix(voice, null, null, 0, 256, at);
  }
  return out;
}

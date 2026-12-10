// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';
import {profiles} from './vocal-gesture.mjs';
import {chopSlices} from './studio-patches.mjs';

// Oral position is measured from glottis to lip. A nasal opens the velum
// while closing the mouth; stops release a short noise jet at the tongue.
const attacks = {
  ma: {place: 15, gap: 0.025, nasal: 1.9, seconds: 0.076},
  na: {place: 12, gap: 0.034, nasal: 1.45, seconds: 0.063},
  la: {place: 12, gap: 0.40, seconds: 0.057},
  da: {place: 12, gap: 0.038, burst: 0.24, voiced: true, seconds: 0.042},
  doo: {place: 12, gap: 0.038, burst: 0.24, voiced: true, seconds: 0.042},
  ta: {place: 12, gap: 0.031, burst: 0.54, seconds: 0.058},
  ka: {place: 8, gap: 0.036, burst: 0.62, dorsal: true, seconds: 0.068},
  sa: {place: 13, gap: 0.095, hiss: 0.23, seconds: 0.097},
  sha: {place: 11, gap: 0.16, hiss: 0.21, dorsal: true, seconds: 0.095},
  ya: {glide: 'ee', seconds: 0.095},
  wa: {glide: 'oo', seconds: 0.100},
  hey: {breath: true, seconds: 0.069}
};
const smooth = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
const pulseSize = 1024;
const folds = [false, true].map((firm) => {
  const open = firm ? 0.49 : 0.55, shut = firm ? 0.085 : 0.13;
  return Float32Array.from({length: pulseSize + 1}, (_, i) => {
    const t = i / pulseSize;
    if (t < open) return 0.5 - 0.5 * Math.cos(Math.PI * t / open);
    return t < open + shut ? Math.cos(Math.PI * 0.5 * (t - open) / shut) ** 1.12 : 0;
  });
});

function sung(f, syllable, from, to, gate, firm) {
  const shapes = profiles[1], first = shapes[from] ?? shapes.ah, last = shapes[to] ?? first;
  const attack = attacks[syllable] ?? {}, glide = shapes[attack.glide] ?? first;
  const duration = Math.min(attack.seconds ?? 0.015, gate * 0.40);
  const release = 0.12, out = new Float32Array(Math.ceil((gate + release) * rate));
  const end = first.length - 1, noseAt = 7, place = attack.place ?? end;
  const area = new Float64Array(first.length), reflection = new Float64Array(end);
  const up = new Float64Array(first.length), down = new Float64Array(first.length);
  const nose = new Float64Array(19), pulse = folds[firm ? 1 : 0];
  let cursor = 0, phase = 0.08, seed = (976311 + Math.round(f * 31) + syllable.charCodeAt(0) * 709) >>> 0;
  let jitter = 1, shimmer = 1, air = 0, sibilance = 0, hissBand = 0;
  let noseReturn = 0, lipReturn = 0, previous = 0, radiated = 0, dc = 0;
  // The two travelling pressure waves scatter in-place. Save the next
  // incoming wave before replacing it, including at the nasal junction.
  for (let base = 0; base < out.length; base += 32) {
    const t = (base + 16) / rate, articulated = smooth((t / duration - 0.43) / 0.57);
    const closure = 1 - articulated, vowel = smooth((t - duration * 0.5 - gate * 0.11) / (gate * 0.69));
    for (let j = 0; j <= end; j++) {
      const target = first[j] + (last[j] - first[j]) * vowel;
      let section = glide[j] + (target - glide[j]) * (attack.glide ? smooth(t / duration) : 1);
      if (attack.gap && Math.abs(j - place) < 2) {
        const contact = j === place ? closure : closure * 0.58;
        section += (attack.gap - section) * contact;
      }
      area[j] = section;
    }
    for (let j = 0; j < end; j++) reflection[j] = (area[j] - area[j + 1]) / (area[j] + area[j + 1]);
    const velum = 0.025 + (attack.nasal ?? 0) * closure;
    const nasalJunction = 2 / (area[noseAt] + area[noseAt + 1] + velum);
    const gatePressure = t <= gate ? 1 : Math.max(0, 1 - ((t - gate) / release) ** 1.5);
    const breath = smooth(t / Math.min(0.014, gate * 0.23)) * gatePressure;
    const voiceOn = attack.burst || attack.hiss || attack.breath
      ? (attack.voiced ? 0.24 : 0.018) + (attack.voiced ? 0.76 : 0.982) * smooth((t / duration - 0.47) / 0.66)
      : 1;
    const openedAt = t - duration * 0.52;
    const burst = attack.burst && openedAt > 0
      ? attack.burst * (1 - Math.exp(-openedAt / 0.0016)) * Math.exp(-openedAt / (attack.dorsal ? 0.015 : 0.010))
      : 0;
    const jet = (attack.hiss ?? 0) * closure + burst;
    const scoop = (attack.glide ? -23 : -10) * Math.exp(-t / 0.038);
    const vibrato = 6.1 * smooth((t - 0.12) / 0.29) * Math.sin(2 * Math.PI * 5.2 * t);
    const step = f / rate * 2 ** ((scoop + vibrato) / 1200);
    const jetAt = Math.min(end, place + 1);
    const mouthLevel = Math.min(1.3, Math.sqrt(area[end] / 2.7));
    const nasalLevel = velum / (0.9 + velum);
    for (let i = base; i < Math.min(base + 32, out.length); i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      phase += step * jitter;
      if (phase >= 1) {
        phase--;
        jitter = 1 + noise * 0.00045;
        shimmer = 1 + noise * 0.014;
      }
      const p = phase * pulseSize, k = p | 0;
      const flow = pulse[k] + (pulse[k + 1] - pulse[k]) * (p - k);
      air += 0.31 * (noise - air);
      sibilance += (attack.dorsal ? 0.13 : 0.44) * (noise - sibilance);
      hissBand += (attack.dorsal ? 0.49 : 0.72) * (noise - sibilance - hissBand);
      const aspirate = (attack.breath ? 0.23 * closure : 0) + 0.006 + 0.018 * flow;
      let incoming = up[0];
      up[0] = (0.74 - 0.21 * flow) * down[0] + breath * (shimmer * flow * voiceOn + aspirate * air);
      for (let j = 0; j < end; j++) {
        const back = down[j + 1], next = up[j + 1];
        if (j === noseAt) {
          const pressure = nasalJunction * (area[j] * incoming + area[j + 1] * back + velum * nose[cursor]);
          up[j + 1] = 0.996 * (pressure - back);
          down[j] = 0.996 * (pressure - incoming);
          const outgoing = pressure - nose[cursor];
          noseReturn += 0.34 * (outgoing - noseReturn);
          nose[cursor] = -0.73 * noseReturn;
        } else {
          const scattered = reflection[j] * (incoming - back);
          up[j + 1] = 0.996 * (incoming + scattered);
          down[j] = 0.996 * (back + scattered);
        }
        incoming = next;
      }
      up[jetAt] += jet * breath * hissBand;
      if (++cursor === nose.length) cursor = 0;
      lipReturn += 0.74 * (incoming - lipReturn);
      down[end] = -0.83 * lipReturn;
      const emitted = incoming * mouthLevel + 0.63 * nasalLevel * noseReturn;
      radiated = 0.84 * radiated + emitted - previous;
      previous = emitted;
      const mic = radiated + 0.042 * emitted + 0.09 * jet * breath * hissBand;
      dc += 0.0026 * (mic - dc);
      out[i] = mic - dc;
    }
  }
  return out;
}

export function syllableVoice(f, variant, gate, firm) {
  const [id, syllable = 'ah', from = 'ah', to = from, chop] = variant.split('/');
  if (id !== 'vocal-chop') return sung(f, syllable, from, to, gate, firm);
  const plan = chopSlices(chop, gate);
  const count = Math.ceil((gate + 0.045) * rate), out = new Float32Array(count);
  const cuts = plan.map((slice, i) => {
    const start = Math.round(slice.start * rate);
    // The final key release belongs to this last slice. MIDI key-off uses the
    // same boundary; its receiving instrument supplies its own release.
    const stop = i === plan.length - 1 ? count : Math.round(slice.end * rate);
    return {start, length: stop - start, speed: slice.speed, offset: Math.round(slice.offset * rate)};
  });
  const sourceLength = Math.max(...cuts.map((cut) => cut.offset + cut.length * Math.abs(cut.speed)));
  const source = sung(f, syllable, from, to, Math.max(0.14, sourceLength / rate + 0.008), firm);
  for (const {start, length, speed, offset} of cuts) {
    const ramp = Math.max(1, Math.min(0.006 * rate, length * 0.18));
    let k = speed < 0 ? offset + length - 1 : offset, last = 0;
    for (let j = 0; j < length; j++, k += speed) {
      const value = speed === 2 ? (source[k] + 2 * source[k + 1] + source[k + 2]) * 0.25 : source[k];
      const edge = smooth(Math.min(j, length - 1 - j) / ramp);
      // Light high-frequency lift and a soft knee give a close-mic attack.
      const bright = value + 0.24 * (value - last);
      out[start + j] = edge * bright / (1 + 0.43 * Math.abs(bright));
      last = value;
    }
  }
  return out;
}

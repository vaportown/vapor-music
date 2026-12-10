// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';
import {roundTripSamples} from './panpipes.mjs';
import {choirRelease} from './choir.mjs';

import {profiles, singerOnsets, tractBlend, breathPressure} from './vocal-gesture.mjs';

const flowSize = 2048;
const glottal = Array.from({length: 6}, (_, index) => {
  const singer = index % 3,
    firm = index >= 3;
  const open = (firm ? 0.49 : 0.54) + singer * 0.012,
    close = (firm ? 0.102 : 0.137) + singer * 0.007;
  return Float32Array.from({length: flowSize + 1}, (_, i) => {
    const phase = i / flowSize;
    return phase < open
      ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / open)
      : phase < open + close
        ? Math.cos((0.5 * Math.PI * (phase - open)) / close) ** 0.92
        : 0;
  });
});
export function vocalTract(f, gesture, gate, firm) {
  const [startV, endV = startV] = (gesture || 'oh').split('/');
  const out = new Float32Array(Math.ceil((gate + choirRelease + 0.02) * rate));
  for (let singer = 0; singer < 3; singer++) {
    const shapes = profiles[singer],
      from = shapes[startV] ?? shapes.oh,
      to = shapes[endV] ?? from;
    const glottis = glottal[singer + (firm ? 3 : 0)];
    const count = 15 + singer,
      noseAt = Math.floor(count * 0.53),
      end = count - 1;
    let right = new Float32Array(count),
      left = new Float32Array(count);
    let nextR = new Float32Array(count),
      nextL = new Float32Array(count);
    const section = new Float32Array(count),
      scatter = new Float32Array(count);
    const nose = new Float32Array(16 + singer);
    const onset = Math.floor(singerOnsets[singer] * rate);
    const jaw = Float32Array.from(
      {length: count},
      (_, i) => 1 + Math.min(0.23, Math.max(0, (f - 320) / 900)) * Math.max(0, (i / count - 0.58) / 0.42)
    );
    let phase = [0.14, 0.39, 0.67][singer],
      rng = (Math.round(f) * 123 + singer * 917 + 31) >>> 0;
    let lipReturn = 0,
      lipLast = 0,
      lipHP = 0,
      noseCursor = 0,
      noseOpen = 0,
      air = 0,
      shimmer = 1,
      jitter = 1;
    for (let base = onset; base < out.length; base += 64) {
      const t = (base - onset) / rate,
        u = tractBlend(singer, t, gate);
      for (let i = 0; i < count; i++) {
        section[i] = (from[i] + (to[i] - from[i]) * u) * jaw[i];
      }
      for (let i = 0; i < end; i++)
        scatter[i] = (section[i] - section[i + 1]) / (section[i] + section[i + 1]);
      const velum = (startV === 'oo' ? 0.11 : 0.043) * (1 - u) + (endV === 'oo' ? 0.11 : 0.043) * u;
      const denom = 2 / (section[noseAt] + section[noseAt + 1] + velum);
      const vibrato =
        Math.min(1, t / 0.4) *
        (2.6 + singer * 0.6) *
        Math.sin(t * (4.65 + singer * 0.32) * 2 * Math.PI + singer);
      const inc =
        (f / rate) * 2 ** (([-2.7, 0.35, 2.4][singer] + vibrato + 0.8 * Math.sin(t * 6 + singer)) / 1200);
      const breath = breathPressure(singer, t, gate);
      for (let j = base; j < Math.min(base + 64, out.length); j++) {
        phase += inc * jitter;
        if (phase >= 1) {
          phase--;
          shimmer = 1 + 0.022 * (rng / 4294967296 - 0.5);
          jitter = 1 + 0.00032 * (rng / 4294967296 - 0.5);
        }
        const at = phase * flowSize,
          bin = Math.floor(at);
        const flow = glottis[bin] + (glottis[bin + 1] - glottis[bin]) * (at - bin);
        rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
        const turbulence = rng / 2147483648 - 1;
        air += 0.34 * (turbulence - air);
        const pressure = Math.sqrt(Math.max(0.45, 1 - 0.11 * left[0]));
        nextR[0] =
          (0.78 - 0.22 * flow) * left[0] +
          breath * (shimmer * pressure * flow + air * (0.004 + flow * 0.026));
        for (let i = 0; i < end; i++) {
          const r = right[i],
            l = left[i + 1],
            diff = scatter[i] * (r - l);
          nextR[i + 1] = 0.997 * (r + diff);
          nextL[i] = 0.997 * (l + diff);
        }
        const junction =
          denom *
          (section[noseAt] * right[noseAt] +
            section[noseAt + 1] * left[noseAt + 1] +
            velum * nose[noseCursor]);
        nextR[noseAt + 1] = 0.997 * (junction - left[noseAt + 1]);
        nextL[noseAt] = 0.997 * (junction - right[noseAt]);
        const nasal = junction - nose[noseCursor];
        noseOpen += 0.42 * (nasal - noseOpen);
        nose[noseCursor] = -0.73 * noseOpen;
        if (++noseCursor === nose.length) noseCursor = 0;
        const mouth = right[end];
        lipReturn += 0.72 * (mouth - lipReturn);
        nextL[end] = -0.85 * lipReturn;
        // Lip radiation is the high-passed volume velocity. Summing three
        // slightly different tract lengths gives a section without wide detune.
        const radiated = mouth + 0.08 * velum * nasal;
        lipHP = 0.76 * lipHP + radiated - lipLast;
        lipLast = radiated;
        out[j] += (lipHP * 1.08 + radiated * 0.044) * (0.88 + 0.05 * singer);
        const rr = right,
          ll = left;
        right = nextR;
        left = nextL;
        nextR = rr;
        nextL = ll;
      }
    }
  }
  return out;
}

// A closed foot and an open rim invert the returning pressure once per bore
// round trip. A saturating transverse jet locked to the first bore mode feeds
// the returning wave. Its offset at the edge also excites even harmonics.
export function panpipe(f, gate, firm, touch) {
  const out = new Float32Array(Math.ceil((gate + 0.19) * rate));
  const roundTrip = roundTripSamples(rate, f),
    delay = Math.floor(roundTrip),
    frac = roundTrip - delay;
  const tube = new Float64Array(delay + 2);
  const travel = Math.max(2, Math.round((rate / f) * (firm ? 0.12 : 0.15))),
    jet = new Float32Array(travel);
  const omega = 2 * Math.sin((Math.PI * f) / rate);
  const tongue = touch === 'tongue',
    attack = tongue ? 0.034 : 0.078;
  let cursor = 0,
    throat = 0,
    x = 0.055,
    v = 0.14,
    returning = 0,
    air = 0,
    prev = 0,
    jetLast = 0;
  let rng = (Math.round(f * 10) + 1024) >>> 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const pressure =
      Math.min(1, t / attack) * (firm ? 1 : 0.79) * Math.max(0, Math.min(1, (gate + 0.11 - t) / 0.14));
    const a = tube[(cursor + 2) % tube.length],
      b = tube[(cursor + 1) % tube.length];
    const wave = a + (b - a) * frac;
    returning = 0.79 * wave + 0.21 * returning;
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    const noise = rng / 2147483648 - 1;
    air += 0.19 * (noise - air);
    // Rayleigh jet oscillator. A small mouth-pressure coupling pulls the jet
    // back toward the standing wave; loss collapses it as the breath ends.
    v += omega * (-x + 0.16 * (pressure - v * v) * v + 0.002 * returning);
    x += omega * v;
    const arriving = jet[throat];
    jet[throat] = x * pressure + air * (0.016 + 0.042 * Math.exp(-t / 0.044));
    if (++throat === travel) throat = 0;
    const offset = firm ? 0.19 : 0.27;
    const edge = arriving + offset;
    const split = edge / (1 + Math.abs(edge));
    const injection = split - jetLast;
    jetLast = split;
    // Radiation and turbulence at the open rim absorb more energy once
    // the player leaves the edge, especially in the longest bass pipes.
    const reflection = 0.85 + 0.126 * Math.min(1, pressure / 0.55);
    tube[cursor] = -reflection * returning + injection * 1.9;
    if (++cursor === tube.length) cursor = 0;
    prev += 0.32 * (returning - prev);
    out[i] = prev + pressure * (air * 0.013 + noise * 0.002) * (1 + 2.1 * Math.exp(-t / 0.038));
  }
  return out;
}

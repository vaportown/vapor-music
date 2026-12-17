// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';

// The key meets the front rail at about the time of the hammer strike
// (Goebl, Bresin, and Fujinaga, JASA 2014). On the way back, the key hits
// the cloth on the back rail even when the pedal holds the damper clear.
// The resonances here are voicing choices for the two cases.
function rail(pitch, rate, seed, upright, returning) {
  const random = noiseSource(seed);
  const key = clamp((pitch - 45) / 44, 0, 1);
  const length = Math.ceil(rate * .125);
  const samples = new Float32Array(length);
  const scale = Math.sqrt(rate / 44100);
  const knock = section(biquad('bandpass', (upright ? 242 : 177) + key * 45, rate, 5));
  const guide = section(biquad('bandpass', 510 + 140 * key + random() * 28, rate, 2.2));
  const cloth = section(biquad('bandpass', 1550 + 310 * random(), rate, .73));
  const delay = returning ? .023 + random() * .006 : .004 + random() * .002;
  const start = Math.round(rate * delay);
  const width = Math.max(3, Math.round(rate * (.002 + .00045 * random() + (returning ? -.00038 : 0))));
  const rub = Math.exp(-1 / (rate * (returning ? .016 : .011)));
  let pressure = 1;
  for (let i = 0; i < length; i++) {
    const k = i - start;
    const force = k < 0 || k >= width ? 0 : .5 - .5 * Math.cos(tau * k / width);
    if (k === 0) pressure += returning ? .31 : .44;
    const fiber = random() * scale * pressure * Math.min(1, i / (.0025 * rate));
    const body = knock.run(2.3 * force + fiber) + guide.run(.87 * force + .7 * fiber);
    samples[i] = (body + (returning ? .16 : .22) * cloth.run(fiber)) * Math.min(1, (length - i) / (.012 * rate));
    pressure *= rub;
  }
  return samples;
}

export function keyBottom(L, R, p, rate) {
  const tap = rail(p.pitch, rate, p.seed + 994, p.body === 'upright', false);
  const scale = (.019 + .105 * p.vel ** 1.6) * p.action;
  for (let i = 0; i < Math.min(tap.length, L.length); i++) {
    L[i] += tap[i] * scale;
    R[i] += tap[i] * scale;
  }
}

// The return lives on the key's own clock. The same ringing buffer
// can serve two finger lengths, a half pedal, and a seek into the tail.
export function keyReturn(e, patch, stroke, pan, rate) {
  if (e.ring || !patch.action) return null;
  const seed = 2441 + e.pitch * 31 + stroke * 7919;
  const gain = (.044 + .023 * e.vel) * patch.action;
  return {
    start: Math.round((e.t + e.d) * rate), frames: Math.ceil(rate * .125), pan, gain,
    read(voice, L, R, from, n, position, gl, gr) {
      const tap = voice.pcm ??= rail(e.pitch, rate, seed, patch.body === 'upright', true);
      const end = Math.min(n, from + tap.length - voice.at);
      for (let i = from; i < end; i++) {
        const x = tap[voice.at++];
        L[i] += x * gl;
        R[i] += x * gr;
      }
      return voice.at >= tap.length;
    }
  };
}

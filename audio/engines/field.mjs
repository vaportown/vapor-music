// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, noiseSource, section, tau} from '../dsp.mjs';

// Unpitched air, water and surface noise. Each texture is rendered once as a
// stereo loop and the mixer fades it in and out for as long as the score
// holds it. Nothing is sampled: it is filtered noise and small oscillators.
export const loopSeconds = 9;

function stereo(rate) { const n = Math.round(loopSeconds * rate); return [new Float32Array(n), new Float32Array(n)]; }
// Make the loop seamless by folding its last half-second into its first.
function seal([left, right], rate) {
  const cross = Math.round(.6 * rate), n = left.length - cross;
  for (const channel of [left, right]) for (let i = 0; i < cross; i++) {
    const blend = i / cross;
    channel[i] = channel[i] * Math.sqrt(blend) + channel[n + i] * Math.sqrt(1 - blend);
  }
  return [left.subarray(0, n), right.subarray(0, n)];
}
function coloured(out, rate, seed, type, hz, q = .7) {
  const source = noiseSource(seed);
  for (let i = 0; i < out.length; i++) out[i] = source();
  section(biquad(type, hz, rate, q)).block(out);
  return out;
}

const textures = {
  surf(rate, seed) {
    const [l, r] = stereo(rate), n = l.length;
    const body = [coloured(new Float32Array(n), rate, seed, 'lowpass', 520), coloured(new Float32Array(n), rate, seed + 1, 'lowpass', 520)];
    const foam = [coloured(new Float32Array(n), rate, seed + 2, 'bandpass', 3400, .6), coloured(new Float32Array(n), rate, seed + 3, 'bandpass', 3400, .6)];
    for (let i = 0; i < n; i++) {
      // One swell per loop: a slow rise, a break, and a longer hiss as it draws back.
      const x = i / n, swell = Math.sin(Math.PI * x) ** 2.4, wash = Math.sin(Math.PI * Math.min(1, Math.max(0, x - .18) * 1.3)) ** 1.6;
      const drift = .5 + .5 * Math.sin(tau * x);
      l[i] = body[0][i] * (.25 + swell) * 1.5 + foam[0][i] * wash * (.55 + .25 * drift);
      r[i] = body[1][i] * (.25 + swell) * 1.5 + foam[1][i] * wash * (.8 - .25 * drift);
    }
    return [l, r];
  },
  rain(rate, seed) {
    const [l, r] = stereo(rate), n = l.length, source = noiseSource(seed);
    const bed = [coloured(new Float32Array(n), rate, seed + 5, 'highpass', 2600), coloured(new Float32Array(n), rate, seed + 6, 'highpass', 2600)];
    for (let i = 0; i < n; i++) { l[i] = bed[0][i] * .22; r[i] = bed[1][i] * .22; }
    // Individual drops: short damped clicks at random pitches and places.
    for (let k = 0; k < 520; k++) {
      const at = Math.floor((source() + 1) / 2 * (n - 800)), hz = 1800 + 5200 * (source() + 1) / 2, pan = (source() + 1) / 2;
      const level = .25 + .5 * (source() + 1) / 2, w = tau * hz / rate;
      for (let i = 0; i < 400; i++) {
        const s = Math.sin(w * i) * Math.exp(-i / (rate * .0016)) * level;
        l[at + i] += s * (1 - pan); r[at + i] += s * pan;
      }
    }
    return [l, r];
  },
  wind(rate, seed) {
    const [l, r] = stereo(rate), n = l.length, source = [noiseSource(seed), noiseSource(seed + 9)];
    const filters = [section(biquad('bandpass', 500, rate, 1.4)), section(biquad('bandpass', 500, rate, 1.4))];
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const gust = .5 + .32 * Math.sin(tau * x) + .18 * Math.sin(tau * 3 * x + 1.3);
      if (i % 64 === 0) {
        filters[0].set(biquad('bandpass', 260 + 620 * gust, rate, 1.3));
        filters[1].set(biquad('bandpass', 300 + 560 * (1 - gust * .6), rate, 1.3));
      }
      l[i] = filters[0].run(source[0]()) * (.35 + gust) * 2.4;
      r[i] = filters[1].run(source[1]()) * (.35 + gust) * 2.4;
    }
    return [l, r];
  },
  brook(rate, seed) {
    const [l, r] = stereo(rate), n = l.length, source = noiseSource(seed);
    const bed = [coloured(new Float32Array(n), rate, seed + 5, 'bandpass', 1500, .5), coloured(new Float32Array(n), rate, seed + 6, 'bandpass', 1700, .5)];
    for (let i = 0; i < n; i++) { l[i] = bed[0][i] * .5; r[i] = bed[1][i] * .5; }
    // Bubbles: brief sine chirps that rise in pitch.
    for (let k = 0; k < 900; k++) {
      const at = Math.floor((source() + 1) / 2 * (n - 2400)), hz = 500 + 2300 * ((source() + 1) / 2) ** 2, pan = (source() + 1) / 2;
      const length = Math.round(rate * (.012 + .03 * (source() + 1) / 2)), level = .1 + .22 * (source() + 1) / 2;
      let phase = 0;
      for (let i = 0; i < length; i++) {
        phase += hz * (1 + .7 * i / length) / rate;
        const s = Math.sin(tau * phase) * Math.sin(Math.PI * i / length) ** 2 * level;
        l[at + i] += s * (1 - pan); r[at + i] += s * pan;
      }
    }
    return [l, r];
  },
  birds(rate, seed) {
    const [l, r] = stereo(rate), n = l.length, source = noiseSource(seed), u = () => (source() + 1) / 2;
    for (let k = 0; k < 16; k++) {
      const start = Math.floor(u() * (n - rate * 1.2)), base = 2300 + 2600 * u(), pan = u(), notes = 2 + Math.floor(u() * 5);
      const span = .05 + .07 * u(), rise = (u() - .4) * .6, level = .1 + .2 * u();
      for (let j = 0; j < notes; j++) {
        const at = start + Math.round(j * (span + .03) * rate), length = Math.round(span * rate);
        let phase = 0;
        for (let i = 0; i < length && at + i < n; i++) {
          const x = i / length;
          phase += base * (1 + rise * x + .05 * Math.sin(tau * 28 * x * span)) * (1 + .06 * j) / rate;
          const s = Math.sin(tau * phase) * Math.sin(Math.PI * x) ** 1.5 * level;
          l[at + i] += s * (1 - pan); r[at + i] += s * pan;
        }
      }
    }
    return [l, r];
  },
  insects(rate, seed) {
    const [l, r] = stereo(rate), n = l.length;
    const voices = [[4350, 17, .3, .06], [5120, 23, .72, .05], [6240, 13, .5, .035], [3880, 29, .15, .03]];
    for (const [hz, pulse, pan, level] of voices) {
      for (let i = 0; i < n; i++) {
        const t = i / rate, chirp = Math.max(0, Math.sin(tau * pulse * t)) ** 3 * (.6 + .4 * Math.sin(tau * t / loopSeconds * 2 + hz));
        const s = Math.sin(tau * hz * t) * chirp * level;
        l[i] += s * (1 - pan); r[i] += s * pan;
      }
    }
    return [l, r];
  },
  fire(rate, seed) {
    const [l, r] = stereo(rate), n = l.length, source = noiseSource(seed), u = () => (source() + 1) / 2;
    const rumble = [coloured(new Float32Array(n), rate, seed + 5, 'lowpass', 260), coloured(new Float32Array(n), rate, seed + 6, 'lowpass', 260)];
    for (let i = 0; i < n; i++) { l[i] = rumble[0][i] * 1.2; r[i] = rumble[1][i] * 1.2; }
    for (let k = 0; k < 260; k++) {
      const at = Math.floor(u() * (n - 600)), pan = u(), level = .15 + .6 * u() ** 3, length = 60 + Math.floor(u() * 300);
      for (let i = 0; i < length; i++) { const s = source() * Math.exp(-i / (length * .22)) * level; l[at + i] += s * (1 - pan); r[at + i] += s * pan; }
    }
    return [l, r];
  },
  vinyl(rate, seed) {
    const [l, r] = stereo(rate), n = l.length, source = noiseSource(seed), u = () => (source() + 1) / 2;
    const bed = coloured(new Float32Array(n), rate, seed + 5, 'bandpass', 900, .4);
    for (let i = 0; i < n; i++) { l[i] = bed[i] * .1; r[i] = bed[(i + 311) % n] * .1; }
    for (let k = 0; k < 170; k++) {
      const at = Math.floor(u() * (n - 80)), pan = u(), level = .2 + .7 * u() ** 4, length = 6 + Math.floor(u() * 30);
      for (let i = 0; i < length; i++) { const s = source() * Math.exp(-i / 5) * level; l[at + i] += s * (1 - pan); r[at + i] += s * pan; }
    }
    // The slow thump of an off-centre record.
    for (let i = 0; i < n; i++) { const s = Math.sin(tau * 28 * i / rate) * Math.max(0, Math.sin(tau * .555 * i / rate)) ** 12 * .025; l[i] += s; r[i] += s; }
    return [l, r];
  },
  hiss(rate, seed) {
    const [l, r] = stereo(rate), n = l.length;
    const a = coloured(new Float32Array(n), rate, seed, 'highpass', 3500), b = coloured(new Float32Array(n), rate, seed + 1, 'highpass', 3500);
    for (let i = 0; i < n; i++) { l[i] = a[i] * .5; r[i] = b[i] * .5; }
    return [l, r];
  }
};

const loopCache = new Map();

export function render(patch, note, rate) {
  const name = patch.texture in textures ? patch.texture : 'hiss';
  const key = name + '|' + rate;
  let cached = loopCache.get(key);
  if (!cached) {
    const make = textures[name];
    cached = seal(make(rate, 4000 + (patch.texture?.length ?? 0) * 131), rate);
    loopCache.set(key, cached);
    if (loopCache.size > 32) loopCache.delete(loopCache.keys().next().value);
  }
  return cached;
}

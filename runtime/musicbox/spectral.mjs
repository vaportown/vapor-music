// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {timbres} from './forms.mjs';
import {tracts} from './choir.mjs';

// Overlapping log-frequency bands. Estimate the sounding partials, then weight
// each by how much of the proposed pad's time window it actually shares.
export const bands = [80, 125, 200, 315, 500, 800, 1250, 2000, 3150, 5000];
const centers = bands.map(Math.log2),
  cache = new Map();
const fOf = (p) => 440 * 2 ** ((p - 69) / 12);
const pitches = {
  panpipe: [1, 3, 5, 7],
  contrabass: [1, 2, 3],
  wood: [1, 2.9, 5.4],
  bamboo: [1, 2.9, 5.7],
  steel: [1, 2.8, 5.4],
  bronze: [1, 2.35, 3.8],
  aluminium: [1, 2.75, 4.4],
  ceramic: [1, 1.5, 2.35],
  glass: [1, 2.0, 4.1],
  rhodes: [1, 2, 3, 5.1]
};
export function spectrum(n) {
  const {family, variant} = timbres[n.tone];
  const vocal = n.vowels ?? [],
    touch = n.technique ?? '';
  const key = [family, variant, n.pitch, touch, ...vocal].join('/');
  if (cache.has(key)) return cache.get(key);
  const out = new Float32Array(bands.length);
  function add(hz, power) {
    const pos = Math.log2(hz);
    if (pos <= centers[0]) {
      out[0] += power;
      return;
    }
    for (let i = 1; i < centers.length; i++)
      if (pos <= centers[i]) {
        const t = (pos - centers[i - 1]) / (centers[i] - centers[i - 1]);
        out[i - 1] += power * (1 - t);
        out[i] += power * t;
        return;
      }
    out[out.length - 1] += power;
  }
  const f = fOf(n.pitch);
  if (family === 'kit') {
    const hz = {36: 62, 37: 960, 38: 225, 42: 5380, 46: 4700, 49: 3150, 51: 2410}[n.pitch] ?? 1000;
    add(hz, 0.68);
    add(hz * 2.2, 0.32);
  } else if (family === 'choir' || family === 'vocalTract') {
    add(f, 0.18);
    for (const v of vocal.length ? vocal : ['oo']) {
      const [freq, amp] = tracts[v];
      for (let k = 0; k < 5; k++) add(Math.max(freq[k], f), amp[k] ** 2);
    }
  } else {
    const modes = pitches[family] ?? [1, 2, 3, 4, 5, 6, 7, 8, 10];
    const slope =
      variant === 'damp' || touch === 'mute'
        ? 2.9
        : touch === 'ponticello' || variant === 'pick'
          ? 0.82
          : family === 'bass'
            ? 2.15
            : touch === 'flautando'
              ? 2.3
              : family === 'piano'
                ? 1.22
                : 1.48;
    for (const [i, h] of modes.entries()) add(f * h, 1 / (i + 1) ** slope);
  }
  const sum = out.reduce((a, b) => a + b, 0);
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  cache.set(key, out);
  return out;
}
export function occupied(notes, at, length, beats) {
  const load = new Float32Array(bands.length);
  for (const n of notes) {
    const overlap = Math.min(at + length, n.at + n.length) - Math.max(at, n.at);
    if (overlap <= 0) continue;
    const priority = n.voice === 0 ? 1.75 : n.voice === 3 ? 1.25 : n.voice === 6 ? 0.46 : 1;
    const w = (overlap / beats) * priority * (n.velocity / 60) ** 1.7;
    const profile = spectrum(n);
    for (let i = 0; i < load.length; i++) load[i] += w * profile[i];
  }
  return load;
}
export function spectralFit(note, load) {
  const profile = spectrum(note);
  let mask = 0,
    worst = 0,
    band = 0;
  for (let i = 0; i < bands.length; i++) {
    const overlap = (profile[i] * load[i]) / (0.22 + load[i]);
    mask += overlap;
    if (i >= 3 && overlap > worst) {
      worst = overlap;
      band = bands[i];
    }
  }
  return {mask, pocket: worst > 0.11 ? band : 0};
}

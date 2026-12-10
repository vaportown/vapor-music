// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, section, tau} from './dsp.mjs';

// Measurement for tests and for composing without ears: loudness, the
// balance between frequency bands, dynamics, stereo spread, and a
// spectrogram. A score that sounds wrong usually measures wrong first.

export const bands = Object.freeze([['sub', 20, 60], ['bass', 60, 250], ['lowmid', 250, 500], ['mid', 500, 2000],
  ['presence', 2000, 6000], ['air', 6000, 20000]]);

/** Integrated loudness in LUFS (ITU-R BS.1770 K-weighting with absolute and relative gating). */
export function loudness(left, right, rate) {
  const pre = [section(biquad('highshelf', 1681, rate, .707, 4)), section(biquad('highshelf', 1681, rate, .707, 4))];
  const high = [section(biquad('highpass', 38, rate, .5)), section(biquad('highpass', 38, rate, .5))];
  const size = Math.round(rate * .4), hop = Math.round(rate * .1), powers = [];
  const squared = new Float64Array(left.length);
  for (let i = 0; i < left.length; i++) {
    const l = high[0].run(pre[0].run(left[i])), r = high[1].run(pre[1].run(right[i]));
    squared[i] = l * l + r * r;
  }
  let sum = 0;
  for (let i = 0; i < left.length; i++) {
    sum += squared[i];
    if (i >= size) sum -= squared[i - size];
    if (i >= size - 1 && (i - size + 1) % hop === 0) powers.push(sum / size);
  }
  const lufs = p => -0.691 + 10 * Math.log10(Math.max(1e-12, p));
  const loud = powers.filter(p => lufs(p) > -70);
  if (!loud.length) return {integrated: -Infinity, range: 0, momentaryMax: -Infinity};
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  const gate = lufs(mean(loud)) - 10, kept = loud.filter(p => lufs(p) > gate);
  const sorted = kept.map(lufs).sort((a, b) => a - b);
  return {integrated: lufs(mean(kept)), range: sorted[Math.floor(sorted.length * .95)] - sorted[Math.floor(sorted.length * .1)],
    momentaryMax: sorted.at(-1)};
}

/** Share of energy in each band, in dB relative to the whole signal. */
export function balance(left, right, rate) {
  const mono = new Float32Array(left.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) * .5;
  let whole = 0;
  for (let i = 0; i < mono.length; i++) whole += mono[i] * mono[i];
  const out = {};
  for (const [name, lo, hi] of bands) {
    const a = [section(biquad('highpass', lo, rate, .707)), section(biquad('highpass', lo, rate, .707))];
    const b = [section(biquad('lowpass', Math.min(hi, rate * .45), rate, .707)), section(biquad('lowpass', Math.min(hi, rate * .45), rate, .707))];
    let sum = 0;
    for (let i = 0; i < mono.length; i++) { const x = b[1].run(b[0].run(a[1].run(a[0].run(mono[i])))); sum += x * x; }
    out[name] = 10 * Math.log10(Math.max(1e-12, sum / Math.max(1e-12, whole)));
  }
  return out;
}

export function stats(left, right, rate) {
  let peak = 0, sum = 0, mid = 0, side = 0, lr = 0, ll = 0, rr = 0, clipped = 0, dc = 0;
  for (let i = 0; i < left.length; i++) {
    const l = left[i], r = right[i];
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    if (Math.abs(l) >= .999 || Math.abs(r) >= .999) clipped++;
    sum += l * l + r * r; mid += (l + r) ** 2 / 4; side += (l - r) ** 2 / 4; lr += l * r; ll += l * l; rr += r * r; dc += l + r;
  }
  const rms = Math.sqrt(sum / (2 * Math.max(1, left.length)));
  return {peakDb: 20 * Math.log10(Math.max(1e-9, peak)), rmsDb: 20 * Math.log10(Math.max(1e-9, rms)),
    crest: 20 * Math.log10(Math.max(1e-9, peak) / Math.max(1e-9, rms)),
    width: 10 * Math.log10(Math.max(1e-12, side) / Math.max(1e-12, mid)), correlation: lr / Math.max(1e-12, Math.sqrt(ll * rr)),
    clipped, dc: dc / (2 * Math.max(1, left.length)), finite: Number.isFinite(sum)};
}

// Radix-2 FFT, in place.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = -tau / len, wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const next = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = next;
      }
    }
  }
}

/** Magnitudes in dB on a log-frequency grid: `columns` time slices by `rows` pitches from `low` Hz up to `high`. */
export function spectrogram(left, right, rate, {columns = 800, rows = 240, low = 30, high = 16000, size = 4096} = {}) {
  const window = Float32Array.from({length: size}, (_, i) => .5 - .5 * Math.cos(tau * i / size));
  const data = new Float32Array(columns * rows), re = new Float32Array(size), im = new Float32Array(size);
  for (let c = 0; c < columns; c++) {
    const start = Math.floor(c / columns * Math.max(1, left.length - size));
    for (let i = 0; i < size; i++) { re[i] = ((left[start + i] ?? 0) + (right[start + i] ?? 0)) * .5 * window[i]; im[i] = 0; }
    fft(re, im);
    for (let r = 0; r < rows; r++) {
      const f0 = low * (high / low) ** (r / rows), f1 = low * (high / low) ** ((r + 1) / rows);
      const b0 = Math.max(1, Math.floor(f0 * size / rate)), b1 = Math.max(b0 + 1, Math.ceil(f1 * size / rate));
      let power = 0;
      for (let b = b0; b < b1 && b < size / 2; b++) power = Math.max(power, re[b] * re[b] + im[b] * im[b]);
      data[r * columns + c] = 10 * Math.log10(Math.max(1e-12, power / (size * size / 16)));
    }
  }
  return {data, columns, rows, low, high};
}

/** Everything at once, rounded for reading. */
export function report(left, right, rate) {
  const round = n => Math.round(n * 10) / 10;
  const l = loudness(left, right, rate), s = stats(left, right, rate), b = balance(left, right, rate);
  return {lufs: round(l.integrated), range: round(l.range), peakDb: round(s.peakDb), crest: round(s.crest), width: round(s.width),
    correlation: round(s.correlation), clipped: s.clipped, finite: s.finite,
    bands: Object.fromEntries(Object.entries(b).map(([k, v]) => [k, round(v)]))};
}

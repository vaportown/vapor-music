// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Deterministic waveform, harmonic, spectrum and filter-response analysis built
// on vapor-music's DSP primitives. Pure Float32Array math with zero DOM or Web
// Audio dependencies, usable in Node, headless video renders, and browsers.

import {adsr, clamp, tau} from './dsp.mjs';

/** In-place radix-2 Cooley-Tukey FFT. `re` and `im` must share a power-of-two length. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = -tau / len, wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

/**
 * Extract a fixed-count oscilloscope waveform slice from mono PCM samples.
 * With `trigger: 'rising'` (default), scans forward up to one search period for
 * a rising zero-crossing so animated scopes stay phase-locked instead of jittering.
 */
export function oscilloscope(samples, rate = 44100, {
  startSec = 0,
  windowSec,
  cycles = 2,
  fundamentalHz = 220,
  count = 256,
  trigger = 'rising',
} = {}) {
  const spanSec = windowSec ?? Math.max(1 / rate, cycles / Math.max(20, fundamentalHz));
  const spanSamples = Math.max(2, Math.round(spanSec * rate));
  const baseIndex = clamp(Math.floor(startSec * rate), 0, Math.max(0, samples.length - spanSamples - 1));

  let triggerSample = baseIndex;
  if (trigger === 'rising' && samples.length > spanSamples + 2) {
    const searchLen = Math.min(
      Math.max(64, Math.ceil((rate / Math.max(20, fundamentalHz)) * 1.5)),
      samples.length - spanSamples - 1 - baseIndex,
    );
    for (let i = 0; i < searchLen; i++) {
      const a = samples[baseIndex + i];
      const b = samples[baseIndex + i + 1];
      if (a <= 0 && b > 0) {
        triggerSample = baseIndex + i;
        break;
      }
    }
  }

  const out = new Float32Array(count);
  const denom = Math.max(1, count - 1);
  for (let i = 0; i < count; i++) {
    const pos = triggerSample + (i / denom) * (spanSamples - 1);
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[idx + 1] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }

  return {
    samples: out,
    triggerSample,
    startSec: triggerSample / rate,
    durationSec: spanSamples / rate,
  };
}

/**
 * Compute a single-frame Hann-windowed log-frequency magnitude spectrum.
 * Returns frequencies (Hz), dB magnitudes, and normalized [0..1] heights.
 */
export function spectrum(samples, rate = 44100, {
  startSec = 0,
  size = 4096,
  bins = 96,
  low = 40,
  high = 16000,
  floorDb = -72,
} = {}) {
  const n = 1 << Math.max(6, Math.round(Math.log2(size)));
  const start = clamp(Math.floor(startSec * rate), 0, Math.max(0, samples.length - n));
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((tau * i) / n);
    re[i] = (samples[start + i] ?? 0) * w;
  }
  fft(re, im);

  const frequencies = new Float32Array(bins);
  const magnitudesDb = new Float32Array(bins);
  const normalized = new Float32Array(bins);
  const scale = 1 / ((n * n) / 16);
  const clampedHigh = Math.min(high, rate * 0.48);
  const ratio = clampedHigh / Math.max(10, low);

  for (let b = 0; b < bins; b++) {
    const f0 = low * ratio ** (b / bins);
    const f1 = low * ratio ** ((b + 1) / bins);
    frequencies[b] = Math.sqrt(f0 * f1);
    const k0 = Math.max(1, Math.floor((f0 * n) / rate));
    const k1 = Math.max(k0 + 1, Math.ceil((f1 * n) / rate));
    let peak = 0;
    for (let k = k0; k < k1 && k < n / 2; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      if (p > peak) peak = p;
    }
    const db = 10 * Math.log10(Math.max(1e-12, peak * scale));
    magnitudesDb[b] = db;
    normalized[b] = clamp((db - floorDb) / Math.max(1, -floorDb), 0, 1);
  }

  return {frequencies, magnitudesDb, normalized, low, high: clampedHigh, size: n};
}

/**
 * Measure the amplitudes of harmonic partials 1f, 2f, ..., Nf from PCM samples.
 * Searches a narrow window around each harmonic bin to account for non-integer cycles.
 */
export function harmonics(samples, rate = 44100, fundamentalHz = 220, {
  startSec = 0,
  count = 12,
  size = 4096,
} = {}) {
  const n = 1 << Math.max(8, Math.round(Math.log2(size)));
  const start = clamp(Math.floor(startSec * rate), 0, Math.max(0, samples.length - n));
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((tau * i) / n);
    re[i] = (samples[start + i] ?? 0) * w;
  }
  fft(re, im);

  const raw = [];
  let maxMag = 1e-12;
  const radius = Math.max(1, Math.min(3, Math.floor((fundamentalHz * n) / (rate * 4))));
  for (let h = 1; h <= count; h++) {
    const hz = fundamentalHz * h;
    const center = Math.round((hz * n) / rate);
    let best = 0;
    if (center > 0 && center < n / 2) {
      const lo = Math.max(1, center - radius);
      const hi = Math.min(n / 2 - 1, center + radius);
      for (let k = lo; k <= hi; k++) {
        const mag = Math.hypot(re[k], im[k]);
        if (mag > best) best = mag;
      }
    }
    if (best > maxMag) maxMag = best;
    raw.push({harmonic: h, hz, mag: best});
  }

  const partials = raw.map(({harmonic, hz, mag}) => {
    const amplitude = mag / maxMag;
    const db = 20 * Math.log10(Math.max(1e-6, amplitude));
    return {harmonic, hz, amplitude, db};
  });

  return {fundamentalHz, partials};
}

/**
 * Exact digital magnitude response (in dB) of vapor-music's zero-delay TPT
 * state-variable filter (`svf(rate)`) across a log-frequency sweep.
 *
 * Uses the exact bilinear pre-warped ratio u = tan(pi*f/rate) / tan(pi*fc/rate)
 * and damping k = 2 - 1.96 * clamp(resonance, 0, 1) from `audio/dsp.mjs`.
 */
export function svfResponse(hz, resonance = 0, rate = 44100, {
  mode = 'low',
  points = 128,
  low = 25,
  high = 18000,
} = {}) {
  const fc = clamp(hz, 12, rate * 0.45);
  const res = clamp(resonance, 0, 1);
  const g = Math.tan((Math.PI * fc) / rate);
  const k = 2 - 1.96 * res;

  const clampedHigh = Math.min(high, rate * 0.48);
  const ratio = clampedHigh / Math.max(10, low);
  const frequencies = new Float32Array(points);
  const magnitudesDb = new Float32Array(points);

  for (let i = 0; i < points; i++) {
    const f = low * ratio ** (i / Math.max(1, points - 1));
    frequencies[i] = f;
    const u = Math.tan((Math.PI * f) / rate) / g;
    const denom = Math.hypot(1 - u * u, k * u);
    const num = mode === 'high' ? u * u : mode === 'band' ? u : 1;
    magnitudesDb[i] = 20 * Math.log10(Math.max(1e-6, num / Math.max(1e-9, denom)));
  }

  return {frequencies, magnitudesDb, cutoffHz: fc, resonance: res, mode};
}

/**
 * Sample vapor-music's `adsr(spec, heldSec)` curve into fixed arrays for plotting.
 */
export function envelopeCurve(spec, heldSec = 0.6, {
  points = 160,
  totalSec,
} = {}) {
  const release = Math.max(0.02, spec.r ?? 0.2);
  const span = totalSec ?? heldSec + release * 1.35;
  const env = adsr(spec, heldSec);
  const times = new Float32Array(points);
  const levels = new Float32Array(points);
  const denom = Math.max(1, points - 1);
  for (let i = 0; i < points; i++) {
    const t = (i / denom) * span;
    times[i] = t;
    levels[i] = env(t);
  }
  return {times, levels, heldSec, totalSec: span};
}

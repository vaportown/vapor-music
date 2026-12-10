// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Signal-processing primitives shared by the synthesizers and the mixer. All
// of it is plain arithmetic on Float32Arrays, so the same code renders in a
// browser worker, in Node and in a test.

export const tau = Math.PI * 2;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const dbToGain = db => 10 ** (db / 20);
export const gainToDb = gain => 20 * Math.log10(Math.max(1e-9, gain));
export const midiHz = pitch => 440 * 2 ** ((pitch - 69) / 12);

const tableSize = 4096;
const sineTable = Float32Array.from({length: tableSize + 1}, (_, i) => Math.sin(tau * i / tableSize));
/** Sine of a phase measured in cycles. */
export function sine(phase) {
  const position = (phase - Math.floor(phase)) * tableSize, i = position | 0;
  return sineTable[i] + (sineTable[i + 1] - sineTable[i]) * (position - i);
}

/** A small deterministic generator; every noisy sound takes its own seed. */
export function noiseSource(seed = 1) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 2147483648 - 1;
  };
}

// Band-limited step correction for saw and pulse edges.
function blep(phase, step) {
  if (phase < step) { const t = phase / step; return t + t - t * t - 1; }
  if (phase > 1 - step) { const t = (phase - 1) / step; return t * t + t + t + 1; }
  return 0;
}
export const sawWave = (phase, step) => 2 * phase - 1 - blep(phase, step);
export function pulseWave(phase, step, width) {
  let second = phase + 1 - width;
  if (second >= 1) second -= 1;
  return (phase < width ? 1 : -1) + blep(phase, step) - blep(second, step) + 1 - 2 * width;   // the last term removes the offset of an uneven pulse
}
/** A triangle is the integral of a square; this closed form is clean enough below 5 kHz. */
export const triWave = phase => 4 * Math.abs(phase - .5) - 1;

/** Linear attack, exponential decay to sustain, exponential release. Returns the level at time t. */
export function adsr({a = .005, d = .2, s = .7, r = .2}, held) {
  const peakAt = Math.max(1e-4, a), invPeak = 1 / peakAt, invDecay = -1 / Math.max(1e-4, d / 3), span = 1 - s;
  const releaseFrom = t => t <= peakAt ? t * invPeak : s + span * Math.exp((t - peakAt) * invDecay);
  const atRelease = releaseFrom(held), invRel = -1 / Math.max(1e-4, r / 4.6);
  return t => {
    if (t < held) return t <= peakAt ? t * invPeak : s + span * Math.exp((t - peakAt) * invDecay);
    const x = (t - held) * invRel;
    return x < -14 ? 0 : atRelease * Math.exp(x);
  };
}

/**
 * Zero-delay state-variable filter. `set` may be called every sample; cutoff
 * sweeps stay stable. Modes read from the same state.
 */
export function svf(rate) {
  let g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0, ic1 = 0, ic2 = 0;
  const filter = {
    low: 0, band: 0, high: 0,
    set(hz, resonance = 0) {
      g = Math.tan(Math.PI * clamp(hz, 12, rate * .45) / rate);
      k = 2 - 1.96 * clamp(resonance, 0, 1);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    },
    run(x) {
      const v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
      filter.low = v2; filter.band = v1; filter.high = x - k * v1 - v2;
      return v2;
    },
    reset() { ic1 = ic2 = 0; }
  };
  filter.set(1000, 0);
  return filter;
}

/** Biquad coefficients (RBJ cookbook). */
export function biquad(type, hz, rate, q = .707, gainDb = 0) {
  const w = tau * clamp(hz, 10, rate * .49) / rate, cos = Math.cos(w), sin = Math.sin(w), alpha = sin / (2 * q);
  const A = 10 ** (gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lowpass': b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'highpass': b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'bandpass': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'notch': b0 = 1; b1 = -2 * cos; b2 = 1; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'peak': b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A; break;
    case 'lowshelf': {
      const root = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cos + root); b1 = 2 * A * (A - 1 - (A + 1) * cos); b2 = A * (A + 1 - (A - 1) * cos - root);
      a0 = A + 1 + (A - 1) * cos + root; a1 = -2 * (A - 1 + (A + 1) * cos); a2 = A + 1 + (A - 1) * cos - root; break;
    }
    case 'highshelf': {
      const root = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cos + root); b1 = -2 * A * (A - 1 + (A + 1) * cos); b2 = A * (A + 1 + (A - 1) * cos - root);
      a0 = A + 1 - (A - 1) * cos + root; a1 = 2 * (A - 1 - (A + 1) * cos); a2 = A + 1 - (A - 1) * cos - root; break;
    }
    default: throw new RangeError('Unknown filter type: ' + type);
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
/** A biquad section holding its own state. */
export function section(coefficients) {
  let [b0, b1, b2, a1, a2] = coefficients, z1 = 0, z2 = 0;
  return {
    set(c) { [b0, b1, b2, a1, a2] = c; },
    run(x) {
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      return y;
    },
    block(data) {
      for (let i = 0; i < data.length; i++) {
        const x = data[i], y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        data[i] = y;
      }
      // Flush denormals so a silent tail costs nothing.
      if (Math.abs(z1) < 1e-20) z1 = 0;
      if (Math.abs(z2) < 1e-20) z2 = 0;
    }
  };
}
/** Run a filter over a whole buffer in place. */
export function filterBuffer(data, type, hz, rate, q, gainDb) {
  section(biquad(type, hz, rate, q, gainDb)).block(data);
  return data;
}

/** One-pole smoother coefficient for a time constant in seconds. */
export const pole = (seconds, rate) => Math.exp(-1 / Math.max(1, seconds * rate));

/** A delay line with linear-interpolated fractional reads. */
export function delayLine(maxSamples) {
  const size = 1 << Math.ceil(Math.log2(Math.max(4, maxSamples + 2))), mask = size - 1;
  const data = new Float32Array(size);
  let write = 0;
  return {
    write(x) { data[write] = x; write = (write + 1) & mask; },
    /** The signal `delay` samples ago; a fractional delay reads between the two samples either side of it. */
    read(delay) {
      const position = write - 1 - delay, i = Math.floor(position), f = position - i;
      return data[i & mask] * (1 - f) + data[(i + 1) & mask] * f;
    },
    tap(delay) { return data[(write - 1 - delay) & mask]; },
    clear() { data.fill(0); }
  };
}

/** Peak, RMS and a rough perceptual loudness (K-weighted mean square in dB) of a mono or stereo signal. */
export function measure(left, right = left, rate = 44100) {
  let peak = 0, sum = 0;
  const shelf = [section(biquad('highshelf', 1500, rate, .707, 4)), section(biquad('highshelf', 1500, rate, .707, 4))];
  const high = [section(biquad('highpass', 38, rate, .5)), section(biquad('highpass', 38, rate, .5))];
  let weighted = 0;
  for (let i = 0; i < left.length; i++) {
    const l = left[i], r = right[i];
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    sum += l * l + r * r;
    const wl = high[0].run(shelf[0].run(l)), wr = high[1].run(shelf[1].run(r));
    weighted += wl * wl + wr * wr;
  }
  const n = Math.max(1, left.length) * 2;
  return {peak, rms: Math.sqrt(sum / n), loudness: -0.691 + 10 * Math.log10(Math.max(1e-12, weighted / n * 2))};
}

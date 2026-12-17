// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, midiHz, noiseSource, sine, tau} from '../dsp.mjs';

// Rosenberg pulse. The folds open along a cubic and close faster along
// a parabola. Flow modulates the aspiration. Its derivative supplies
// the harmonic source, including the effect of radiation at the lips.
const size = 512, open = 198, close = 98;
const limits = [1, 2, 3, 4, 6, 8, 11, 15, 21, 30, 42, 60, 84, 120];
const flow = Float32Array.from({length: size + 1}, (_, j) => {
  const t = j / open;
  return t < 1 ? t * t * (3 - 2 * t) : Math.max(0, 1 - ((j - open) / close) ** 2);
});

// Accumulate Fourier sums once. Each note uses a band-limited table
// that leaves headroom for its pitch slides and vibrato.
let pulses;
function makePulses() {
  const cycle = new Float64Array(size + 1);
  const sin = Float64Array.from({length: size}, (_, i) => Math.sin(tau * i / size));
  const derivative = Float64Array.from({length: open + close}, (_, j) => (flow[j + 1] - flow[j]) * 2 * open / 3);
  let h = 1;
  return limits.map(limit => {
    for (; h <= limit; h++) {
      let a = 0, b = 0;
      for (let j = 0; j < derivative.length; j++) {
        const k = h * j & (size - 1);
        a += derivative[j] * sin[k];
        b += derivative[j] * sin[(k + size / 4) & (size - 1)];
      }
      for (let j = 0; j <= size; j++) {
        const k = h * j & (size - 1);
        cycle[j] += (2 / size) * (a * sin[k] + b * sin[(k + size / 4) & (size - 1)]);
      }
    }
    return Float32Array.from(cycle);
  });
}

// Four resonant frequencies in Hz, then the last three levels relative
// to the first. Alternating signs set the phase between adjacent modes.
// Closing the lips for a hum leaves a strong low nasal resonance.
const vowels = {
  a: [752, 1170, 2530, 3020, -.72, .52, -.47],
  e: [481, 1870, 2540, 3060, -1.12, .61, -.46],
  i: [294, 2220, 2710, 3240, -1.61, .71, -.43],
  o: [476, 861, 2470, 3020, -.66, .46, -.34],
  u: [326, 705, 2360, 3010, -.51, .31, -.24],
  m: [265, 1130, 2070, 2830, -.3, .25, -.13],
};

function tract(vowel, hz, scale, upper) {
  const f = (Object.hasOwn(vowels, vowel) ? vowels[vowel] : vowels.a).slice();
  // As pitch crosses the first resonance, a soprano opens the jaw
  // to keep it near the fundamental. The second rises by less.
  const lift = Math.max(0, hz * 1.04 - scale * f[0]);
  f[0] = scale * f[0] + lift;
  f[1] = scale * f[1] + lift * .54;
  f[2] *= scale * upper;
  f[3] *= scale * upper;
  return f;
}

// Keep an open vowel from surging as its first resonance sweeps over
// a strong harmonic. Estimate that resonance's share of the first three
// partials using its bandwidth and the glottal pulse's spectral slope.
const width = 101;
function balance(first, hz) {
  const x = first * first, y = hz * hz, w = width * hz;
  const a = (x - y) / w, b = (x - 4 * y) / (2 * w), c = (x - 9 * y) / (3 * w);
  return (.064 + .66 / (1 + a * a) + .29 / (1 + b * b) + .104 / (1 + c * c)) ** -.33;
}

function singer(p, note, rate, samples, pulse, slide, position, rank, seed) {
  // Give turbulence its own generator. The number of audio samples
  // between control points varies with the playback rate.
  const rand = noiseSource(seed), turbulence = noiseSource(seed ^ 0x564f4943);
  const {hz, dur} = note, dt = 1 / rate, step = Math.max(1, Math.round(rate * .004));
  const spread = Math.round(p.voices) > 1 ? 1 : 0;
  const sequence = p.vowels?.length ? p.vowels : ['a'];
  const {a: attack = .005, d: decay = .2, r: release = .2} = p.env;
  const lag = Math.min(.056, dur * .19, attack * .32) * (.5 + .5 * rand()) * spread;
  const slur = note.glideFrom != null && p.glide !== 0;
  // A slur can continue a syllable. A fresh attack always starts at
  // the beginning, including the closed lips of an initial m.
  const carry = slur ? p.melisma ?? 0 : 0;
  const rise = Math.max(.0001, attack * (1 - .18 * spread + .125 * rand()) * (slur ? .58 : 1));
  const env = adsr({...p.env, a: rise}, dur - lag);
  const offset = Math.round(lag * rate), end = samples.length;
  const peak = offset + Math.max(1, Math.round(rate * rise)), held = Math.round(dur * rate);
  const decayStep = Math.max(1, Math.round(rate * decay / 6));
  const releaseStep = Math.max(1, Math.round(rate * release / 8));
  samples.fill(0, 0, offset);

  const scale = clamp(1 + .127 * Math.log2(hz / 190), .922, 1.15) * (1 + .054 * position + .027 * rand());
  const upper = 1 + .035 * rand();
  const shapes = Object.create(null);
  const shape = key => shapes[key] ??= tract(key, hz, scale, upper);
  const span = Math.max(.001, p.vowelGlide * Math.min(dur, 1.2) * (1 + .25 * spread * rand()));
  const depth = p.vib * (1 + .24 * rand());
  const vibrato = p.vibRate * (1 + .108 * rand()), onset = p.vibDelay * (1 + .35 * rand());
  const vibPhase = .5 + .5 * rand(), breathPhase = .5 + .5 * rand();
  const approach = slur ? 0 : -54 + 57 * rand(), port = p.glide ?? .07;
  const breathRate = .65 + .25 * rand(), detune = rank * p.detune;
  const power = clamp(.5 + p.velBright * (note.vel - .6) + .08 * rand(), .05, 1);

  // A soloist opens with an aspirated attack, sings through the
  // vowel, and eases the pitch and high partials off before release.
  const solo = 1 - spread;
  // Keep a slur aimed at the next pitch through the release.
  const fall = slur ? 0 : 54;
  const onsetAir = slur ? 0 : Math.min(1.3, p.consonant * (4 + 24 * breathPhase ** 2));
  const closeTime = Math.max(.001, Math.min(.1, dur * .28));
  const archTime = Math.max(.001, dur);

  // Parallel bandpasses keep fixed bandwidths as the center frequencies
  // move. Interpolate coefficients between the 4 ms control points.
  const r1 = Math.exp(-Math.PI * width * dt), r2 = Math.exp(-Math.PI * 122 * dt);
  const r3 = Math.exp(-Math.PI * 184 * dt), r4 = Math.exp(-Math.PI * 240 * dt);
  const k1 = (1 - r1 * r1) / 2, k2 = (1 - r2 * r2) / 2;
  const k3 = (1 - r3 * r3) / 2, k4 = (1 - r4 * r4) / 2;
  const t1 = r1 * r1, t2 = r2 * r2, t3 = r3 * r3, t4 = r4 * r4;
  const [hiss, , , pole, tail] = biquad('bandpass', Math.min(rate * .39, p.breathHz), rate, 1.2);
  const root = pulses[0];
  let phase = .5 + .5 * rand(), speed = 0, gain = 0, air = 0, tilt = 0, soft = 0, drift = 0;
  let y1 = 0, y2 = 0, y3 = 0, y4 = 0, z1 = 0, z2 = 0, z3 = 0, z4 = 0;
  let c1 = 0, c2 = 0, c3 = 0, c4 = 0, w2 = 0, w3 = 0, w4 = 0;
  let source = 0, x1 = 0, x2 = 0, energy = 0, reference = 0, prior = 0;
  let air1 = 0, air2 = 0, noise1 = 0, noise2 = 0;
  for (let start = offset, stop; start < end; start = stop) {
    // A one millisecond stroke must reach its peak between updates.
    stop = Math.min(start + step, end);
    if (start < peak) stop = Math.min(stop, peak);
    else if (start < peak + 2 * decay * rate) stop = Math.min(stop, start + decayStep);
    if (start < held) stop = Math.min(stop, held);
    else if (start < held + 2 * release * rate) stop = Math.min(stop, start + releaseStep);
    const inv = 1 / (stop - start), t = (stop - offset) * dt;
    const level = env(t);
    reference += (stop - start) * (prior * prior + prior * level + level * level) / 3;
    prior = level;

    const motion = sine(breathPhase + breathRate * t);
    const opening = Math.exp(-t / .057);
    const lead = onsetAir * opening;
    const finish = solo ? clamp(1 + (t - dur) / closeTime, 0, 1) : 0;
    const arch = solo ? .34 * sine(.5 * Math.min(1, t / archTime)) - .2 : 0;
    const vib = depth * clamp((t - onset) / (.32 - .15 * solo), 0, 1) * sine(vibPhase + vibrato * t + .087 * motion);
    drift += .11 * (rand() * 2.5 - drift);
    const remaining = slur ? Math.max(0, 1 - t / port) : 0;
    const cents = detune + vib + (drift + .73 * motion) * (1 + solo) * p.drift +
      approach * (opening + lead * (1.45 - t * 13)) + slide * remaining * remaining * (3 - 2 * remaining) -
      fall * finish * finish;
    const closing = clamp((t - dur + lag + .06) / .12, 0, 1);
    const contour = arch + solo * (.08 * drift + .004 * vib) - .72 * lead - .23 * finish;
    const effort = clamp(power * (.34 + .66 * level) + .1 * motion - .27 * closing + contour, 0, 1);
    const cutoff = 2920 * 2 ** ((9 - p.slope - p.bright * (1 - effort)) / 2.5);
    const nextSoft = .84 * (1 - effort) ** 2 + .1 * lead;
    const nextSpeed = hz * dt * 2 ** (cents / 1200);
    const nextAir = p.breath * (1.24 + 2.31 * (1 - effort) + 2.75 * Math.exp(-t / .09) +
      1.9 * solo + 4.3 * finish) + 2.6 * lead;
    const nextTilt = 1 - Math.exp(-tau * dt * cutoff);

    const vowel = (carry + (1 - carry) * Math.min(1, t / span)) * (sequence.length - 1);
    const i = Math.floor(vowel), from = shape(sequence[i]);
    const to = i + 1 < sequence.length ? shape(sequence[i + 1]) : from;
    const u = vowel - i, blend = u * u * (3 - 2 * u);
    const jaw = 1 + .12 * (power - .65) - .19 * Math.exp(-t / .041) +
      .031 * motion + .011 * drift - .046 * closing + .19 * contour - .155 * lead - .073 * finish;
    const first = Math.min(.42 * rate, jaw * (from[0] + blend * (to[0] - from[0])));
    const second = Math.min(.43 * rate, (.83 + .17 * jaw) * (from[1] + blend * (to[1] - from[1])));
    const amplitude = 1 + .09 * motion + .032 * drift + .42 * contour - .15 * finish + .08 * solo * motion;
    const nextGain = level * Math.max(.1, amplitude) * balance(first, hz);
    const a1 = 2 * r1 * Math.cos(tau * dt * first);
    const a2 = 2 * r2 * Math.cos(tau * dt * second);
    const a3 = 2 * r3 * Math.cos(tau * dt * Math.min(.44 * rate, from[2] + blend * (to[2] - from[2])));
    const a4 = 2 * r4 * Math.cos(tau * dt * Math.min(.45 * rate, from[3] + blend * (to[3] - from[3])));
    const b2 = from[4] + blend * (to[4] - from[4]);
    const b3 = from[5] + blend * (to[5] - from[5]);
    const b4 = from[6] + blend * (to[6] - from[6]);
    if (start === offset) {
      c1 = a1; c2 = a2; c3 = a3; c4 = a4;
      w2 = b2; w3 = b3; w4 = b4;
      speed = nextSpeed; air = nextAir; tilt = nextTilt; soft = nextSoft;
    }
    const dc1 = (a1 - c1) * inv, dc2 = (a2 - c2) * inv, dc3 = (a3 - c3) * inv, dc4 = (a4 - c4) * inv;
    const dw2 = (b2 - w2) * inv, dw3 = (b3 - w3) * inv, dw4 = (b4 - w4) * inv;
    const ds = (nextSpeed - speed) * inv, dg = (nextGain - gain) * inv, dn = (nextAir - air) * inv;
    const df = (nextTilt - tilt) * inv, dh = (nextSoft - soft) * inv;
    for (let j = start; j < stop; j++) {
      const at = phase * size, n = Math.floor(at), fraction = at - n;
      // Softer closure weakens upper partials without changing the
      // phase of the fundamental. Turbulence follows the opening.
      const full = pulse[n] + fraction * (pulse[n + 1] - pulse[n]);
      const base = root[n] + fraction * (root[n + 1] - root[n]);
      source += tilt * (full + soft * (base - full) - source);
      const noise = air * turbulence() * (.34 + 1.5 * flow[n]);
      const breath = hiss * (noise - noise2) - pole * air1 - tail * air2;
      air2 = air1; air1 = breath; noise2 = noise1; noise1 = noise;
      const x = source + noise, input = x - x2;
      x2 = x1; x1 = x;
      const f1 = c1 * y1 - t1 * z1 + k1 * input;
      const f2 = c2 * y2 - t2 * z2 + k2 * input;
      const f3 = c3 * y3 - t3 * z3 + k3 * input;
      const f4 = c4 * y4 - t4 * z4 + k4 * input;
      z1 = y1; z2 = y2; z3 = y3; z4 = y4;
      y1 = f1; y2 = f2; y3 = f3; y4 = f4;
      const v = (.19 * breath + .061 * source + y1 + y2 * w2 + y3 * w3 + y4 * w4) * gain;
      samples[j] = v;
      energy += v * v;
      phase += speed;
      if (phase >= 1) phase -= 1;
      c1 += dc1; c2 += dc2; c3 += dc3; c4 += dc4;
      w2 += dw2; w3 += dw3; w4 += dw4;
      speed += ds; gain += dg; air += dn; tilt += df; soft += dh;
    }
  }
  // Match each singer to the written envelope. A formant near a
  // harmonic could otherwise put that singer ahead of the section.
  return clamp(.39 * Math.sqrt(reference / Math.max(1e-16, energy)), .25, 9);
}

export function sing(p, note, rate, left, right, voices) {
  const from = note.glideFrom != null && p.glide !== 0 ? midiHz(note.glideFrom) : note.hz;
  const highest = Math.max(from, note.hz) * 2 ** (((voices > 1 ? p.detune : 0) + p.vib * 1.25 + 45) / 1200);
  if (!(note.hz > 0 && from > 0 && highest < rate * .44)) return;
  const slide = 1200 * Math.log2(from / note.hz);
  const scale = (1 - p.velAmp + p.velAmp * note.vel) / Math.sqrt(voices);
  // Leave at least twenty samples in the shortest glottal cycle
  // at reduced rates. The strongest overtones then sit below the
  // transition band of the reconstruction filter.
  const stride = clamp(Math.floor(rate / Math.max(14000, highest * 20)), 1, 6);
  const fs = rate / stride;
  pulses ??= makePulses();
  let band = 0;
  while (band + 1 < limits.length && limits[band + 1] * highest <= fs * .42) band++;
  const scratch = new Float32Array(Math.ceil(left.length / stride));
  const offset = stride === 1 ? 0 : radius - 1;
  const padded = () => new Float32Array(scratch.length + radius * 2 - 1);
  const l = stride === 1 ? left : padded();
  const r = !right ? null : stride === 1 ? right : padded();
  const random = noiseSource(note.seed);
  // Rotate pitch offsets independently of the seating order.
  const start = Math.floor((.5 + .5 * random()) * voices);
  for (let v = 0; v < voices; v++) {
    const position = !right ? 0 : 2 * v / (voices - 1) - 1;
    const rank = !right ? 0 : 2 * ((v + start) % voices) / (voices - 1) - 1;
    const seed = Math.floor(random() * 2147483648);
    const weight = singer(p, note, fs, scratch, pulses[band], slide, position, rank, seed);
    const angle = (1 + p.spread * position) * Math.PI / 4;
    const gl = (right ? Math.cos(angle) : 1) * scale * weight;
    const gr = Math.sin(angle) * scale * weight;
    for (let j = 0; j < scratch.length; j++) l[j + offset] += gl * scratch[j];
    if (right) for (let j = 0; j < scratch.length; j++) r[j + offset] += gr * scratch[j];
  }
  if (stride > 1) {
    expand(l, left, stride);
    if (right) expand(r, right, stride);
  }
}

// The tract modes fit below 5 kHz. At common output rates, compute the
// section near 16 kHz and reconstruct once per channel. Windowed sinc
// interpolation suppresses spectral images above the formants.
const radius = 6;
const filters = [];
function kernels(stride) {
  return Array.from({length: stride}, (_, p) => {
    if (!p) return null;
    const taps = Float64Array.from({length: radius * 2}, (_, j) => {
      const angle = Math.PI * (j - radius + 1 - p / stride);
      const a = angle / radius;
      const window = .42 + .5 * Math.cos(a) + .08 * Math.cos(2 * a);
      return window * Math.sin(angle) / angle;
    });
    const sum = taps.reduce((a, b) => a + b, 0);
    return taps.map(x => x / sum);
  });
}

function expand(buffer, out, stride) {
  const phases = filters[stride] ??= kernels(stride);
  for (let i = 0, j = 0; i < out.length; i += stride, j++) out[i] = buffer[j + radius - 1];
  for (let phase = 1; phase < stride; phase++) {
    const h = phases[phase];
    for (let i = phase, j = 0; i < out.length; i += stride, j++) {
      let sum = 0;
      for (let k = 0; k < 2 * radius; k++) sum += h[k] * buffer[j + k];
      out[i] = sum;
    }
  }
}

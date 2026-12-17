// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, noiseSource, section, tau} from '../dsp.mjs';

// Unpitched air, water and surface noise. Each texture is rendered once as a
// stereo loop and the mixer fades it in and out for as long as the score
// holds it. Nothing is sampled: it is filtered noise and small oscillators.
export const loopSeconds = 9;
export const fadeOutSeconds = .9;

// Leave the sound running under contiguous marks. A new mark can change
// its level. Match both ramps in frames so two identical levels sum to
// the held sound even when the last step falls between samples.
export function joinTexture(previous, voice, rate) {
  if (!previous || previous.patch.texture !== voice.patch.texture) return;
  const gap = voice.start - previous.start;
  if (gap <= 0 || Math.abs(gap - previous.loop) > .017 * rate) return;
  previous.loop = gap;
  previous.fall = voice.rise = Math.min(Math.round(rate * .6), gap, voice.loop);
}

// Read overlapping spans of the same source, starting at a different
// phase each time. Work in absolute frames. A seek needs no saved random
// state and the source buffer never grows with the length of the piece.
function offset(window, count) {
  let z = Math.imul(window + 63, 0x9e3779b1);
  z = Math.imul(z ^ z >>> 16, 0x85ebca6b);
  return Math.floor(count * ((window & 1) * .5 + .38 * (z >>> 0) / 4294967296));
}

export function mixTexture(voice, L, R, from, n, rate, gl, gr) {
  const {pcm, loop} = voice, length = pcm.L.length;
  const rise = voice.rise ?? Math.min(loop, Math.round(rate * .6));
  const fall = voice.fall ?? Math.round(rate * fadeOutSeconds);
  const stride = Math.round(length * .79), overlap = Math.round(length * .29);
  const stop = Math.min(n, from + loop + fall - voice.at);
  let i = from;
  while (i < stop) {
    const frame = voice.start + voice.at;
    const window = Math.floor(frame / stride);
    const pos = frame - window * stride;
    let a = (frame + offset(window, length)) % length;
    let b = (frame + offset(window + 1, length)) % length;
    const end = Math.min(stop, i + stride - pos);
    let j = pos + overlap - stride;
    for (; i < end; i++, j++) {
      const at = voice.at++;
      const env = at < rise ? at / rise : at > loop ? 1 - (at - loop) / fall : 1;
      let l = pcm.L[a], r = pcm.R[a];
      if (j > 0) {
        const angle = j * (Math.PI / 2) / overlap;
        const s = Math.sin(angle), c = Math.cos(angle);
        l = c * l + s * pcm.L[b]; r = c * r + s * pcm.R[b];
      }
      L[i] += l * gl * env; R[i] += r * gr * env;
      if (++a === length) a = 0;
      if (++b === length) b = 0;
    }
  }
  return voice.at >= loop + fall;
}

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
    const channels = stereo(rate), source = noiseSource(seed + 541);
    const u = () => (source() + 1) / 2;
    const n = channels[0].length;
    const salt = Math.sqrt(rate / 44100);
    // The low wash reaches the shore before the mass of bubbles bursts.
    // Change both the level and spectral balance as a wave runs along it.
    const roll = (age, rise, fall) => {
      if (age <= 0) return 0;
      if (age < rise) return age / rise * (2 - age / rise);
      const x = (age - rise) / fall;
      return 1 / (1 + x * x);
    };
    const common = coloured(new Float32Array(n), rate, seed + 4, 'bandpass', 231, .74);
    const mid = coloured(new Float32Array(n), rate, seed + 5, 'bandpass', 610, 1.2);
    for (const [ch, out] of channels.entries()) {
      const noise = noiseSource(seed + ch * 31);
      const near = section(biquad('bandpass', 1200, rate, .62));
      const low = section(biquad('lowpass', 348, rate, .77));
      const fizz = section(biquad('bandpass', Math.min(3600, rate * .37), rate, .54));
      // The front rolls across the microphones. Backwash enters from
      // the other side. Keep the long wavelengths common to both.
      const ahead = (ch ? 1 : -1) * .235;
      const across = ch ? Math.round(.00043 * rate) : 0;
      const flutter = Math.exp(-1 / (.041 * rate));
      let state = .85, goal = 1, next = 0;
      for (let i = 0; i < n; i++) {
        if (i >= next) {
          goal = .68 + .64 * u();
          next += Math.ceil((.023 + .13 * u()) * rate);
        }
        state = state * flutter + goal * (1 - flutter);
        const t = i / rate;
        const front = roll(t - .64 - ahead, 1.18, 1.06);
        const spill = roll(t - 1.53 - ahead, .47, 1.93);
        const back = roll(t - 3.78 + ahead, 1.63, 1.42);
        const far = roll(t - 5.92 + ahead * .63, .83, .94);
        const water = noise();
        const bed = low.run(water) * (.29 + front * 1.08 + .69 * far);
        const body = .55 * common[i] + .36 * mid[Math.max(0, i - across)];
        const foam = near.run(water) * (.038 + .174 * spill + .14 * far + .106 * back);
        const spray = fizz.run(noise()) * (.008 + .133 * spill + .069 * back);
        out[i] = salt * (bed + body * (.36 + 1.62 * front + .67 * far) + (foam + spray) * state);
      }
    }
    // Scatter short resonances in the draining foam. The rise in
    // frequency comes from decreasing bubble radius, with the number
    // of contacts thinning as the wash retreats.
    for (let k = 0; k < 1250; k++) {
      const head = k < 790;
      const t = head ? 1.84 + u() ** 1.6 * 2.9 : 4.2 + 3.7 * u();
      const at = Math.round(t * rate), seconds = .007 + u() * .026;
      const frames = Math.ceil(seconds * rate);
      const base = Math.min(.361 * rate, 930 + u() ** 1.3 * 3370);
      const amp = (.018 + .076 * u() ** 3) * (head ? 1 : .74);
      const pan = .5 + .43 * source();
      let phase = 0;
      for (let j = 0; j < frames; j++) {
        const x = j / frames;
        phase += tau * base * (1 + .26 * x) / rate;
        const ring = amp * Math.sin(phase) * (1 - x) ** 3 * Math.min(1, 25 * x);
        channels[0][at+j] += ring * (1 - pan);
        channels[1][at+j] += ring * pan;
      }
    }
    return channels;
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

// Each cached stereo pair retains its full pre-crossfade buffers.
const loopCache = new Map();
const maxBytes = 32 * 1024 * 1024;
let retained = 0;

export function render(patch, note, rate) {
  const name = patch.texture in textures ? patch.texture : 'hiss';
  const key = name + '|' + rate;
  let cached = loopCache.get(key);
  if (!cached) {
    const make = textures[name];
    cached = seal(make(rate, 4000 + (patch.texture?.length ?? 0) * 131), rate);
    const bytes = cached[0].buffer.byteLength + cached[1].buffer.byteLength;
    while (loopCache.size && retained + bytes > maxBytes) {
      const [id, [left, right]] = loopCache.entries().next().value;
      retained -= left.buffer.byteLength + right.buffer.byteLength;
      loopCache.delete(id);
    }
    if (bytes <= maxBytes) {
      loopCache.set(key, cached);
      retained += bytes;
    }
  }
  return cached;
}

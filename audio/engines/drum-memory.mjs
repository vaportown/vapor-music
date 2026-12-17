// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, section, svf} from '../dsp.mjs';
import {resampleMono} from '../sources.mjs';
import {crossStick, cymbal, kick, snare, tom} from './acoustic-kit.mjs';

// Original drum banks. Record the physical models once per pad. The two
// encodings follow the clock rates and bit depths documented by Roger Linn
// (About, Museum) and Dave Rossum (SP-1200 specifications). The tuning,
// microphone mix, companding curve, and filter envelopes belong to this kit.
const bank = {
  k: {source: kick, low: 32, end: .41, pitch: -3, dark: 840},
  s: {source: snare, low: 106, end: .208, pitch: -2, dark: 2880},
  r: {source: crossStick, low: 265, end: .096, pitch: -5, dark: 3380},
  c: {low: 535, end: .193, pitch: -2, dark: 3380},
  lt: {tone: 114, low: 40, end: .42, pitch: -4, dark: 1220},
  mt: {tone: 152, low: 52, end: .344, pitch: -4, dark: 1220},
  ht: {tone: 207, low: 68, end: .268, pitch: -4, dark: 1680},
  h: {low: 2980, end: .132, pitch: -3, dark: 4900},
  p: {low: 3170, end: .161, pitch: -2, dark: 4620},
  o: {low: 3310, end: .52, pitch: -3, dark: 4990},
};

function room(input, rate, depth) {
  // A cluster of short returns. Gate the more distant sound over
  // the last thirty milliseconds of the snare recording.
  const pad = input.slice();
  for (const [ms, gain] of [[5.1,.16],[8.7,-.2],[14.6,.15],[23.2,.19],[31.6,-.12],
    [37.3,.16],[43.1,-.17],[52.4,.12],[60.9,-.13],[66.7,.11],[77.5,-.09]]) {
    const d = Math.round(ms * .001 * rate);
    for (let i = d; i < pad.length; i++) pad[i] += depth * gain * input[i - d];
  }
  return pad;
}

function capture(lane, dusty, clap) {
  const p = bank[lane];
  const clock = dusty ? 26040 : 28000;
  const rate = clock * 2;
  const args = ['acoustic', dusty ? .8 : .96, rate, dusty ? 11749 : 70424];
  const raw = p.source ? p.source(...args) : lane === 'c' ? clap(...args)
    : p.tone ? tom(...args, p.tone) : cymbal(lane, ...args);
  const wire = lane === 's';
  const input = raw.subarray(0, Math.min(raw.length, Math.ceil(rate * p.end)));
  const mic = wire ? room(input, rate, dusty ? .37 : 1.33) : input;
  section(biquad('highpass', p.low, rate)).block(mic);
  // Emphasize the attack of the kick before driving the input filter.
  let peak = 0;
  for (const x of mic) peak = Math.max(peak, Math.abs(x));
  const drive = (dusty ? 2.84 : 1.74) / Math.max(.001, peak);
  const decay = lane === 'k' ? .178 : lane === 'o' ? .47 : dusty ? .15 : wire ? .75 : .21;
  const gate = Math.round(rate * (wire ? .029 : .012));
  for (let i = 0; i < mic.length; i++) {
    const t = i / rate;
    const body = Math.exp(-t / decay) * Math.min(1, (mic.length - 1 - i) / gate);
    const snap = lane === 'k' ? 1 + .49 * Math.exp(-t * 80) : 1;
    mic[i] = Math.tanh(mic[i] * drive * snap) * body;
  }
  for (const q of [.541, 1.307]) section(biquad('lowpass', .39 * clock, rate, q)).block(mic);
  const data = new Float32Array(Math.floor(mic.length / 2));
  const mu = 255, factor = 127 / Math.log1p(mu);
  for (let i = 0; i < data.length; i++) {
    const x = Math.min(1, Math.max(-1, mic[i * 2]));
    data[i] = dusty ? Math.round(x * 2047) / 2047 :
      Math.sign(x) * Math.expm1(Math.round(Math.log1p(mu * Math.abs(x)) * factor) / factor) / mu;
  }

  const playback = dusty ? clock * 2 ** (p.pitch / 12) : clock;
  if (dusty) {
    const filter = svf(playback);
    for (let i = 0; i < data.length; i++) {
      if (i % 16 === 0) filter.set(p.dark + (8540 - p.dark) * Math.exp(-i / (playback * .038)), .29);
      filter.run(data[i]);
      data[i] = filter.low;
    }
  }
  // Clear the difference tones generated in the input drive. Make both
  // velocity layers at the pad clock so the sound survives a rate change.
  section(biquad('highpass', Math.max(24, p.low * .55), playback)).block(data);
  // Leave headroom for intersample peaks on the way back out.
  let maximum = 1;
  for (const x of data) maximum = Math.max(maximum, Math.abs(x));
  for (let i = 0; i < data.length; i++) data[i] *= .9 / maximum;
  const soft = data.slice();
  section(biquad('lowpass', dusty ? 2950 : 4160, playback)).block(soft);
  return {data, soft, playback};
}

// Two banks of fixed size. Retain only the last output rate per pad. The
// mixer owns each returned buffer, so a fade or a choke cannot edit a bank.
const pads = new Map();
export function padHit(lane, style, rate, velocity, clap) {
  if (!Object.hasOwn(bank, lane)) return null;
  const key = style + lane;
  if (!pads.has(key)) pads.set(key, capture(lane, style === 'lofi', clap));
  const pad = pads.get(key);
  if (rate !== pad.rate) {
    pad.hard = resampleMono(pad.data, pad.playback / rate);
    pad.light = resampleMono(pad.soft, pad.playback / rate);
    pad.rate = rate;
  }
  const out = new Float32Array(pad.hard.length);
  const blend = .09 + .91 * velocity;
  for (let i = 0; i < out.length; i++) out[i] = pad.light[i] + blend * (pad.hard[i] - pad.light[i]);
  const n = Math.round(rate * .003);
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
  return out;
}

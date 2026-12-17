// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, section, triWave} from '../dsp.mjs';

// The two clocks of this kit are independent. A sequence of timer periods
// shapes each noise hit. A separate pitch table gives a drum its body.
// For the register taps and dividers see https://www.nesdev.org/wiki/APU_Noise
export function advance(state, tap) {
  return (state >>> 1) | (((state ^ (state >>> tap)) & 1) << 14);
}

const cpu = 1789773;
const periods = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];

// A one-bit step may fall between samples, or several may fall in one.
// Convolve each change with a triangle two samples wide. Add the early
// half to the current sample and carry the late half into the next one.
function register(rate, seed, metallic) {
  const tap = metallic ? 6 : 1;
  let bits = 1, phase = 0, correction = 0;
  if (metallic) {
    for (let i = 0; i < (seed >>> 0) % 93; i++) bits = advance(bits, tap);
  } else {
    bits = ((seed * 3187) & 32767) || 1;
  }
  return index => {
    const step = cpu / (periods[index] * rate);
    let y = (bits & 1) * 2 - 1 + correction;
    correction = 0;
    phase += step;
    while (phase >= 1) {
      phase--;
      const next = advance(bits, tap);
      const change = (next & 1) - (bits & 1);
      if (change) {
        const x = phase / step;
        y += change * x * x;
        correction -= change * (1 - x) * (1 - x);
      }
      bits = next;
    }
    return y;
  };
}

const skin = (hz, length, scale = 1, snap = .22) =>
  ({hz, length, scale, snap, clock: [4, 6, 9], decay: .003, hp: 28});
const tick = (length, hp, clock, metallic = false) =>
  ({length, hp, clock, metallic, snap: 1, decay: length / 4.5});
const pieces = {
  k: skin(65.4, .167, 2.1, .29),
  tk: skin(82.4, .361, 1.5),
  lt: skin(110, .201), mt: skin(146.83, .191), ht: skin(220, .174),
  cgl: skin(196, .216, .43, .09), cgh: skin(294, .16, .45, .13),
  bgl: skin(392, .106, .37), bgh: skin(554, .077, .24),
  s: {...tick(.145, 141, [3, 5, 6, 7, 7, 7, 8, 7, 9]), hz: 196, scale: .86, body: .44},
  c: {...tick(.16, 880, [6, 7, 6, 8, 6, 7, 8]), repeat: .009},
  sn: tick(.045, 1010, [4, 4, 7]),
  r: tick(.046, 565, [6, 8, 9], true),
  p: tick(.031, 4760, [4, 5]), h: tick(.052, 5410, [2, 3, 4]),
  o: tick(.234, 3780, [3, 3, 4, 3, 4, 5]),
  rd: tick(.315, 4020, [2, 3, 3, 4], true), rb: tick(.167, 2110, [3], true),
  cr: tick(.676, 2160, [2, 2, 3, 4, 3, 3, 4]),
  sh: tick(.085, 3240, [6, 5, 6, 7]), tb: tick(.11, 3860, [3, 4, 5, 4], true),
  cb: tick(.126, 631, [6], true), cl: tick(.045, 946, [4, 5], true),
  wb: tick(.066, 430, [7, 8], true), tr: tick(.38, 4630, [2], true),
  gu: {...tick(.187, 1600, [6, 7, 8, 7, 9]), repeat: .02, decay: .008}
};

// Pitch updates on a 240 Hz grid. The last frame holds the tuned pitch.
const bend = [2.46, 1.08, .77, .51, .29, .22, .12, .05, 0];
export function chipHit(lane, v, rate, seed) {
  if (!Object.hasOwn(pieces, lane)) return null;
  const stroke = pieces[lane];
  const {length, clock, metallic, decay, hp, snap, hz, scale, body = 1, repeat} = stroke;
  const out = new Float32Array(Math.ceil(length * rate));
  const noise = register(rate, seed ?? 1, metallic);
  const fall = 1 / (decay * (.78 + v * .27));
  let phase = .25, level = 0;
  const slew = 1 - Math.exp(-1 / (.00024 * rate));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, frame = Math.floor(t * 240);
    const time = repeat ? t % repeat : t;
    // A four-bit decay with a short smoothing filter on the DAC.
    const bursts = repeat ? Math.exp(-t * 3.8 / length) : 1;
    level += slew * (Math.round(15 * bursts * Math.exp(-time * fall)) / 15 - level);
    let y = level ? noise(clock[Math.min(frame, clock.length - 1)]) * level * snap : 0;
    if (hz) {
      const step = hz * (1 + scale * (.6 + .5 * v) * (bend[frame] ?? 0)) / rate;
      y += body * triWave(phase, step) * Math.exp(-t * 3.5 / length);
      phase += step;
      if (phase >= 1) phase--;
    }
    out[i] = y;
  }
  section(biquad('highpass', Math.min(hp, .32 * rate), rate, .68)).block(out);
  section(biquad('lowpass', Math.min(8100 + v * 3200, .43 * rate), rate, .65)).block(out);
  const tail = Math.round(.005 * rate);
  for (let i = 0; i < tail; i++) out[out.length - 1 - i] *= i / tail;
  out[out.length - 1] = 0;
  return out;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, sine, tau} from './dsp.mjs';

// Use one sine across both channels so a centred hit stays centred.
export function makeRing(rate) {
  let phase = 0;
  return (L, R, n, amount, hz = 317) => {
    const a = clamp(amount * .01, 0, 1), step = clamp(hz / rate, 0, .45);
    for (let i = 0; i < n; i++) {
      const gain = 1 + a * (sine(phase) - 1);
      L[i] *= gain; R[i] *= gain;
      phase += step;
      if (phase >= 1) phase -= 1;
    }
  };
}

// A sine wavefolder. Average sin(x) over the path between consecutive
// samples using its antiderivative. This attenuates aliases at hard settings.
export function makeFold() {
  const last = [0, 0];
  return (L, R, n, amount) => {
    const a = clamp(amount * .01, 0, 1), drive = 4 + 30 * a * a, wet = a * .84;
    for (let ch = 0; ch < 2; ch++) {
      const buf = ch ? R : L;
      let from = last[ch] * drive, prev = Math.cos(from);
      for (let i = 0; i < n; i++) {
        const x = buf[i], to = x * drive, next = Math.cos(to), delta = to - from;
        const fold = Math.abs(delta) > 1e-5 ? (prev - next) / delta : Math.sin((to + from) * .5);
        buf[i] = x * (1 - wet) + .22 * wet * fold;
        prev = next; from = to;
      }
      last[ch] = from / drive;
    }
  };
}

// A cascade of normalized second-order all-pass sections. Each reflection
// conserves energy even as its frequency moves. The group delay peaks at hz,
// stretching one band of a transient while the rest passes through.
export function makeDisperser(rate) {
  const memory = [new Float64Array(24), new Float64Array(24)];
  return (L, R, n, amount, hz = 510) => {
    const mix = clamp(amount * .01, 0, 1);
    const w = tau * clamp(hz / rate, 60 / rate, .42);
    const k = -Math.cos(w), s = Math.sin(w), alpha = s / 2.8;
    const g = (1 - alpha) / (1 + alpha), h = Math.sqrt(1 - g * g);
    for (let ch = 0; ch < 2; ch++) {
      const z = memory[ch], buf = ch ? R : L;
      for (let i = 0; i < n; i++) {
        let x = buf[i];
        for (let j = 0; j < z.length; j += 2) {
          const v = h * x - g * z[j];
          x = g * x + h * z[j];
          z[j] = k * v + s * z[j + 1];
          z[j + 1] = s * v - k * z[j + 1];
        }
        buf[i] += mix * (x - buf[i]);
      }
    }
  };
}

// Parallel upward and downward compression. Track peaks in three bands,
// link the channels, and cap the upward gain to keep tails from pumping.
export function makeLift(rate) {
  const split = hz => 1 - Math.exp(-tau * hz / rate);
  const low = split(180), high = split(3100);
  const band = (target, max, attack, release) => {
    const up = 1 - Math.exp(-1 / (rate * attack)), down = 1 - Math.exp(-1 / (rate * release));
    let envelope = 0;
    return (l, r) => {
      const peak = Math.max(Math.abs(l), Math.abs(r));
      envelope += (peak - envelope) * (peak > envelope ? up : down);
      return Math.min(max, Math.sqrt(target / (1e-9 + envelope)));
    };
  };
  const bass = band(.154, 3.2, .007, .135), mid = band(.121, 4.5, .002, .082), top = band(.064, 6.8, .0006, .046);
  let ll = 0, lr = 0, hl = 0, hr = 0;
  return (L, R, n, amount) => {
    const a = clamp(amount * .01, 0, 1);
    for (let i = 0; i < n; i++) {
      ll += low * (L[i] - ll); lr += low * (R[i] - lr);
      hl += high * (L[i] - hl); hr += high * (R[i] - hr);
      const mL = hl - ll, mR = hr - lr, tL = L[i] - hl, tR = R[i] - hr;
      const lo = bass(ll, lr) - 1, centre = mid(mL, mR) - 1, hi = top(tL, tR) - 1;
      L[i] += a * (lo * ll + centre * mL + hi * tL);
      R[i] += a * (lo * lr + centre * mR + hi * tR);
    }
  };
}

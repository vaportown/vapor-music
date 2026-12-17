// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {tau} from './dsp.mjs';

// Damping for one feedback line: a one-pole low-pass whose loss at `hz` makes the high end die in `highT60` while the lows take `t60`.
export function lineDamping(length, t60, highT60, hz, rate) {
  const g = 10 ** (-3 * length / (t60 * rate)), r = 10 ** (-3 * length / (highT60 * rate)) / g;
  if (r >= .9999) return [g, 0];
  const c = Math.cos(tau * hz / rate), r2 = r * r, k = 1 - r2 * c, q = 1 - r2;
  return [g, (k - Math.sqrt(Math.max(0, k * k - q * q))) / q];
}

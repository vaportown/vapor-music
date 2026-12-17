// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, tau} from '../dsp.mjs';

// The head and the air in a banjo's pot move the bridge. The peak
// admittances are in m/(N s), the string impedances in N s/m. See
// Woodhouse, Politzer, and Mansour, Acoustics of the banjo (2021).
// https://euphonics.org/5-4-an-extreme-case-the-banjo/
export function membrane(p, pitch, hz, rate) {
  const mix = p.resonance === undefined ? 1 : p.resonance * 2;
  if (!mix) return null;
  // Estimate the gauge from the written register in open G. Fine
  // tuning moves the resonance without changing the string.
  const z = pitch < 55 ? .287 : pitch < 59 ? .174 : pitch < 62 ? .157 : pitch < 67 ? .154 : .139;
  const w = tau * hz / rate;
  let re = 0, im = 0, d = 0, past = 0;
  const modes = new Float64Array(p.body.length * 5);
  let end = 0;
  for (const [freq, peak, q] of p.body) {
    if (freq >= rate * .47) continue;
    const [b, , , a1, a2] = biquad('bandpass', freq, rate, q);
    const g = z * peak * mix * p.board.load, theta = tau * freq / rate;
    // Evaluate ZY at the fundamental to compensate the phase shift
    // of the reflected wave in the string's allpass.
    const t = 2 * q * (Math.cos(w) - Math.cos(theta)) / (Math.sin(theta) * Math.sin(w));
    const r = g / (1 + t * t);
    re += r;
    im += r * t;
    modes[end] = g * b;
    modes[end + 1] = a1;
    modes[end + 2] = a2;
    end += 5;
    d += g * b;
  }
  const inv = 1 / (1 + d);
  return {
    delay: Math.atan2(2 * im, 1 - re * re - im * im) / w,
    direct: 1 + (p.board.direct - 1) * Math.min(1, mix),
    amp: p.board.output / z,
    side: .38 * Math.min(1, mix),
    // A unit-peak bandpass has nonnegative real part. The sum Y is
    // passive, so the reflection (1 - ZY)/(1 + ZY) never adds energy.
    // Solve the direct term once, then update every mode with the
    // same net force. The returning wave is x - 2 * velocity.
    step(x) {
      const velocity = (d * x + past) * inv;
      const force = x - velocity;
      let sum = 0;
      for (let k = 0; k < end; k += 5) {
        const input = modes[k] * force, y = input + modes[k + 3];
        const next = modes[k + 4] - modes[k + 1] * y;
        modes[k + 3] = next;
        modes[k + 4] = -input - modes[k + 2] * y;
        sum += next;
      }
      past = sum;
      return velocity;
    }
  };
}

// Move both points of reflection down the neck while the pot stays at
// the audio clock. At the destination, read an exact integer tap again.
export function slidingTap(whole, period, slide, frames) {
  const start = Math.max(2, whole + Math.ceil(period * (2 ** -slide - 1)));
  const length = Math.max(start, whole), distance = length - whole;
  return {
    start, main: 0, side: 0,
    read(first, second, i, write) {
      let at = write + distance;
      if (i < frames) {
        // Travel in semitones. Interpolating delay lengths would put
        // the middle of an octave slide about a semitone flat.
        const t = 1 - i / frames;
        const delta = period * (2 ** (-slide * t * t * (3 - 2 * t)) - 1);
        at -= Math.max(2 - whole, Math.min(distance, delta));
      }
      if (at >= length) at -= length;
      const lo = Math.floor(at), hi = lo + 1 < length ? lo + 1 : 0;
      const f = at - lo;
      this.main = first[lo] + (first[hi] - first[lo]) * f;
      this.side = second[lo] + (second[hi] - second[lo]) * f;
    }
  };
}

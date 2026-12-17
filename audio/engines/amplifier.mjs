// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, section, softClipper} from '../dsp.mjs';

// The two allpass paths approximate a half-sample delay relative
// to one another. Fit phase on [0, .86 pi] at the input rate. The
// same filters separate images on the way up and reject them on
// the way down. Only the nonlinear stages run at twice the rate.
function arm(a, b, c) {
  let first = 0, second = 0, third = 0;
  return x => {
    const p = a * x + first, q = b * p + second, r = c * q + third;
    first = x - a * p;
    second = p - b * q;
    third = q - c * r;
    return r;
  };
}

export function oversample(shape) {
  const even = () => arm(.046135753, .343447622, .716435386);
  const odd = () => arm(.171160424, .531139642, .901282042);
  const upA = even(), upB = odd(), downA = even(), downB = odd();
  let lastA = 0, lastB = 0, delay = 0;
  return x => {
    const a = shape(upA(x)), b = shape(upB(x));
    // Taper the transition at the original Nyquist limit before
    // folding. The odd branch contributes one input sample later.
    const y = downA(.18 * (a + lastA) + .64 * lastB);
    const z = delay;
    delay = downB(.18 * (b + lastB) + .64 * a);
    lastA = a;
    lastB = b;
    return .5 * (y + z);
  };
}

// One pickup feeds one amplifier. Pre-emphasis controls how hard the
// low strings drive the first stage. Coupling between stages removes
// the bias and allows a pluck to shift the operating point briefly.
export function amplifier(p, rate) {
  const closed = !!p.cab;
  const filter = (type, hz, q, level) => section(biquad(type, hz, rate, q, level));
  const pre = [
    filter('highpass', 63, .68),
    filter('peak', closed ? 960 : 1510, .85, closed ? 3.8 : 1.9)
  ];
  const input = 1.7 + p.drive * (closed ? 11.5 : 5);
  const gain = 1.4 + p.drive * (closed ? 6.17 : 2.3);
  const bias = closed ? .17 : .28;
  const dc = bias / Math.sqrt(1 + bias * bias);
  const first = softClipper(), second = softClipper();
  first(bias);
  const leak = 1 - Math.exp(-Math.PI * (closed ? 51 : 39) / rate);
  let low = 0;
  const run = oversample(x => {
    const a = first(input * x + bias) - dc;
    low += leak * (a - low);
    return second((a - low) * gain);
  });

  // Cone resonance, midrange breakup, and the rapid high-frequency
  // falloff of the speaker. Keep this linear stage after the drive.
  const speaker = [
    filter('highpass', closed ? 72 : 85, .76),
    filter('peak', closed ? 117 : 135, 1.65, closed ? 3.1 : 1.6),
    filter('peak', 486, 1.17, closed ? -5.1 : -.9),
    filter('peak', 1270, 2.4, closed ? -1.9 : 1.6),
    filter('peak', 2380, 1.43, closed ? 6.64 : 3.1),
    filter('peak', 3470, 4.5, -3.6),
    filter('lowpass', closed ? 4370 : 4860, .96),
    filter('lowpass', closed ? 5720 : 5390, .6)
  ];
  return (block, n = block.length) => {
    for (const stage of pre) stage.block(block, n);
    for (let i = 0; i < n; i++) block[i] = run(block[i]) * .48;
    for (const stage of speaker) stage.block(block, n);
  };
}

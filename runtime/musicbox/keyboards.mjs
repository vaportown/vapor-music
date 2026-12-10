// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate, body} from './modal.mjs';
// A free hammer compresses a power-law felt spring and rebounds. Higher entry
// velocity shortens contact, so the same string receives more high frequencies.
function felt(firm, ms, velocity = firm ? 1.32 : 0.83) {
  const scale = (ms * rate) / 1000,
    force = [],
    stiffness = 12 / (scale * scale);
  let x = 0,
    v = velocity / scale,
    sum = 0;
  for (let i = 0; i < scale * 4; i++) {
    x += v;
    if (x < 0) break;
    const f = stiffness * x ** 2.4;
    v -= f;
    force.push(f);
    sum += f;
  }
  return Float32Array.from(force, (v) => v / sum);
}
export function piano(f, firm, variant = '') {
  const open = variant.startsWith('action/');
  const touch = {felt: 0.64, soft: 0.85, clear: 1.14, bright: 1.44}[open ? variant.slice(7) : variant];

  const out = new Float32Array(Math.round(rate * (open ? 5.2 : 2.75))),
    hammer = felt(firm, Math.max(0.68, 2.15 - (f / 1000) * 0.52), touch);
  const stiffness = 0.000085 + 0.000045 * (f / 440) ** 1.35;
  const unisons = f < 130 ? [0] : f < 240 ? [-0.7, 0.8] : [-1.25, 0, 1.65];
  const modes = [];
  for (const [j, cents] of unisons.entries())
    for (let k = 1; k <= 15; k++) {
      const hz = f * 2 ** (cents / 1200) * k * Math.sqrt((1 + stiffness * k * k) / (1 + stiffness));
      const point = touch === undefined ? (firm ? 0.133 : 0.151) : 0.164 - 0.024 * (touch - 0.64);
      const strike = Math.sin(Math.PI * k * point);
      const decay = open ? (j ? 4.9 : 2.15) / (1 + f / 3100) : j ? 2.35 : 1.45;
      modes.push([hz, strike / (k ** 1.12 * unisons.length), decay / (1 + k * 0.13)]);
    }
  body(out, hammer, modes);
  // Bridge velocity excites broad fixed soundboard modes coupled to all unisons.
  const drive = new Float32Array(Math.round(rate * 0.24));
  let previous = 0;
  for (let i = 0; i < drive.length; i++) {
    drive[i] = (out[i] - previous) * 0.12;
    previous = out[i];
  }
  body(out, drive, [
    [118, 0.35, 0.27],
    [204, 0.29, 0.24],
    [399, 0.2, 0.17],
    [821, 0.12, 0.12]
  ]);
  return out;
}
export function electricTine(f, firm, pickup) {
  const out = new Float32Array(Math.round(rate * 2.65)),
    hammer = felt(firm, firm ? 0.69 : 1.15);
  // The cantilever and tone bar exchange energy at slightly split normal
  // modes. A much shorter second bending mode supplies the hammer's attack.
  const split = 0.003 + 0.0011 * (440 / (f + 220));
  body(out, hammer, [
    [f * (1 - split), 0.63, 2.15],
    [f * (1 + split), 0.39, 2.65],
    [f * 6.267, firm ? 0.18 : 0.09, 0.17],
    [f * 17.55, 0.043, 0.068]
  ]);
  const close = pickup === 'close',
    gap = close ? 0.65 : 1.02,
    offset = close ? 0.42 : 0.74;
  const baseline = 1 / Math.sqrt(gap * gap + offset * offset);
  let prev = baseline,
    coil = 0;
  for (let i = 0; i < out.length; i++) {
    const tip = out[i] * (firm ? 0.77 : 0.49),
      displacement = offset + tip;
    const flux = 1 / Math.sqrt(gap * gap + displacement * displacement);
    const emf = ((flux - prev) * rate) / (2 * Math.PI * f);
    prev = flux;
    coil += 0.46 * (emf - coil);
    out[i] = coil + 0.11 * tip;
  }
  return out;
}

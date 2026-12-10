// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export const rate = 32000;
export function impact(ms) {
  const n = Math.max(3, Math.round((ms * rate) / 1000)),
    force = new Float32Array(n);
  for (let i = 0; i < n; i++) force[i] = (1 - Math.cos((2 * Math.PI * i) / (n - 1))) / n;
  return force;
}
export function body(out, drive, modes, gain = 1) {
  for (const [hz, level, decay] of modes) {
    if (hz > rate * 0.46) continue;
    const w = (2 * Math.PI * hz) / rate,
      r = Math.exp(-6.91 / (decay * rate)),
      a = 2 * r * Math.cos(w),
      b = r * r;
    const force = gain * level * Math.sin(w);
    let x = 0,
      prev = 0;
    const end = Math.min(out.length, drive.length + Math.ceil(decay * rate * 1.13));
    for (let i = 0; i < end; i++) {
      const y = a * x - b * prev + (i < drive.length ? drive[i] * force : 0);
      out[i] += y;
      prev = x;
      x = y;
    }
  }
}

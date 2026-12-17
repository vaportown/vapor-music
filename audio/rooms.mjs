// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from '../track/table.mjs';

export const rooms = table({
  booth: {size: 16, decay: 3, damp: 74, pre: 1, mod: 5, early: 72, lo: 135,
    about: 'a close booth with a short tail for hand drums and dry vocals'},
  chamber: {size: 43, decay: 14, damp: 39, pre: 7, mod: 14, early: 48, lo: 110,
    about: 'a wood recital room for small string and wind ensembles'},
  scoring: {size: 74, decay: 23, damp: 33, pre: 19, mod: 19, early: 34, lo: 106,
    about: 'a wide stage with a high ceiling and a diffuse orchestral tail'},
  courtyard: {size: 87, decay: 12, damp: 68, pre: 4, mod: 8, early: 85, lo: 190,
    about: 'open air above a stone floor, with distinct returns from the far walls'},
  spring: {size: 40, decay: 18, damp: 51, pre: 12, mod: 7, early: 16, lo: 280,
    about: 'a spring tank with a pitch sweep after sharp attacks'}
});

// Dimensions in meters. Wall pairs run left/right, front/back, and floor/ceiling.
// The scattering network uses a spread of return times in milliseconds.
const shapes = table({
  booth: {box: [3.7, 4.4, 2.6], walls: [.36, .53, .36, .27, .68, .32],
    lines: [5.3, 7.1, 8.7, 11.3, 12.7, 15.3, 17.1, 19.7]},
  chamber: {box: [11.4, 16.2, 6.2], walls: [.82, .72, .86, .61, .7, .59],
    lines: [13.7, 18.7, 22.3, 23.9, 28.9, 30.1, 37.7, 43.3]},
  scoring: {box: [28, 21, 13], walls: [.72, .82, .7, .53, .44, .68],
    lines: [20.3, 25.9, 32.3, 36.1, 40.7, 45.1, 49.7, 55.3]},
  courtyard: {box: [34, 22, 14], walls: [.9, .95, .62, .82, .48, 0],
    lines: [22.1, 28.7, 34.3, 36.7, 41.3, 48.1, 54.1, 56.9]},
  spring: {lines: [16.3, 17.9, 22.7, 23.3, 29.9, 31.7, 32.9, 35.9]}
});

export function geometry(type, size, rate, preDelay, early) {
  const shape = shapes[type];
  if (!shape?.box) return shape;
  // First-order image sources. Subtract the direct path so the distance
  // between source and listener never delays the dry attack.
  const [w, d, h] = shape.box.map(v => v * size * 100 / rooms[type].size);
  const sx = .4 * w, sy = .21 * d, sz = Math.min(1.16, .45 * h);
  const mx = .55 * w, my = .64 * d, mz = Math.min(1.46, .58 * h);
  const images = [[-sx, sy, sz], [2 * w - sx, sy, sz], [sx, -sy, sz],
    [sx, 2 * d - sy, sz], [sx, sy, -sz], [sx, sy, 2 * h - sz]];
  const tap = new Int32Array(12), gain = new Float64Array(12);
  for (let k = 0; k < 12; k++) {
    const side = k % 2 ? 1 : -1, wall = k >> 1, [x, y, z] = images[wall];
    const ear = mx + side * Math.min(.32, .15 * w);
    const direct = Math.hypot(ear - sx, my - sy, mz - sz);
    const path = Math.hypot(ear - x, my - y, mz - z);
    const pan = 1 + side * .65 * (x - ear) / path;
    tap[k] = preDelay + Math.round(rate * (path - direct) / 343);
    gain[k] = .48 * early * shape.walls[wall] * pan * direct / path;
  }
  return {lines: shape.lines, tap, gain};
}

// A short chain of stretched allpasses delays the upper partials near
// each spring's transition frequency. This disperses the first impulse
// and each return while leaving the feedback matrix lossless.
export function springFilter(rate, hz) {
  const length = Math.max(1, Math.round(rate / (2 * hz)));
  const line = new Float32Array(length * 12);
  let index = 0;
  return {
    clear() { line.fill(0); index = 0; },
    run(input) {
      let out = input;
      for (let k = index; k < line.length; k += length) {
        const delayed = line[k], current = out - .84 * delayed;
        line[k] = current;
        out = delayed + .84 * current;
      }
      if (++index === length) index = 0;
      return out;
    }
  };
}

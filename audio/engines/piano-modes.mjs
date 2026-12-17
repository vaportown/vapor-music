// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {tau} from '../dsp.mjs';

// One decaying resonator supplies both channels. From this sample and
// its predecessor we recover a second sine at the same frequency with
// a phase offset, as heard from another point on the soundboard.
function ring({left, right, pad}, rate, hz, gain, phase, decay, pan, offset) {
  const w = tau * hz / rate, r = Math.exp(-1 / (rate * decay)), c = Math.cos(w);
  const a = 2 * c * r, b = r * r;
  const q = (1 + pan) * Math.sin(offset) / Math.sin(w);
  const l = 1 - pan, m = (1 + pan) * Math.cos(offset) + q * c, n = q * r;
  // Extend both ends of each low-rate sinusoid through the filter
  // support. Starting from zero would put an impulse at the attack.
  const start = phase - offset / 2 - w * pad;
  const amplitude = gain * r ** -pad;
  let y = amplitude * Math.sin(start), x = amplitude * Math.sin(start - w) / r;
  // Fade a mode over its last 5 ms if it reaches about −92 dBFS.
  const end = Math.min(left.length, pad + Math.ceil(rate * decay * Math.max(.5, 10.65 + Math.log(gain))));
  const fade = end < left.length ? Math.min(end - pad, Math.ceil(rate * .005)) : 0;
  // After two updates x and y are back in the same order.
  let i = 0;
  for (; i + 1 < end - fade; i += 2) {
    left[i] += l * y;
    right[i] += m * y - n * x;
    x = a * y - b * x;
    left[i + 1] += l * x;
    right[i + 1] += m * x - n * y;
    y = a * x - b * y;
  }
  const last = end - i;
  for (; i < end; i++) {
    const level = (end - i) / last;
    left[i] += level * l * y;
    right[i] += level * (m * y - n * x);
    const z = a * y - b * x;
    x = y;
    y = z;
  }
  return end;
}

// Symmetric 27-tap equiripple half-band filter. The passband ends at
// .142 cycles per output sample and the stopband begins at .358. The
// even samples pass through and the odd coefficients sum to one.
function twice(input, output, start, end) {
  let i = start, j = 0;
  for (; j + 1 < end; i++, j += 2) {
    const odd = .62313765651 * (input[i] + input[i+1]) - .17474825127 * (input[i-1] + input[i+2])
      + .07350888412 * (input[i-2] + input[i+3]) - .03000951489 * (input[i-3] + input[i+4])
      + .01041534395 * (input[i-4] + input[i+5]) - .00271365671 * (input[i-5] + input[i+6])
      + .00040953829 * (input[i-6] + input[i+7]);
    output[j] += input[i];
    output[j+1] += odd;
  }
  if (j < end) output[j] += input[i];
}

// Choose the slowest clock whose first interpolation pass leaves room
// for this component. At 44.1 kHz the first split is near 6.3 kHz, and
// the lowest band runs at 1/16 speed. Allocate a band only if needed.
export function pianoModes(count, rate) {
  const pad = 14; // Seven samples on each side of the odd phase.
  const bands = [];
  function band(i) {
    if (!bands[i]) {
      const edge = i ? pad : 0;
      const n = Math.ceil(count / (1 << i)) + 2 * edge;
      bands[i] = {left: new Float32Array(n), right: new Float32Array(n), pad: edge, end: 0};
    }
    return bands[i];
  }
  return {
    add(hz, gain, phase, decay, pan, offset) {
      if (!(hz > 0 && hz < rate * .47 && gain > 0)) return;
      let i = 0;
      while (i < 4 && hz * (1 << i) < rate * .142) i++;
      const layer = band(i);
      const end = ring(layer, rate / (1 << i), hz, gain, phase, decay, pan, offset);
      layer.end = Math.max(layer.end, end);
    },
    finish() {
      for (let i = bands.length - 1; i > 0; i--) {
        const from = bands[i], to = band(i - 1);
        // Align time zero in both buffers and propagate the final
        // nonzero filter tap, including when the output length is odd.
        const start = from.pad - to.pad / 2;
        const end = Math.min(to.left.length, 2 * (from.end - start) + pad - 2);
        twice(from.left, to.left, start, end);
        twice(from.right, to.right, start, end);
        to.end = Math.max(to.end, end);
      }
      const full = band(0);
      return [full.left, full.right];
    }
  };
}

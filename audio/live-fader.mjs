// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {dbToGain} from './dsp.mjs';

// A gesture is a trim relative to every point of the written automation.
// Ramp in the signal path before the effects sends, compression, and limiter.
export function createFader({part, word, delta}, rate) {
  if (!Number.isInteger(part) || part < 0 || !['vol', 'pan'].includes(word))
    throw new RangeError('Choose a part and a mixer control.');
  const pan = word === 'pan';
  const ramp = Math.max(1, Math.round(rate * 0.012));
  const control = {part, pan, ramp, target: pan ? 0 : 1, revision: 0};
  function move(amount) {
    if (!Number.isFinite(amount) || Math.abs(amount) > (pan ? 200 : 78))
      throw new RangeError('Choose a value within the mixer range.');
    control.target = pan ? amount : dbToGain(amount);
    control.revision++;
  }
  const first = follow(control, move);
  move(delta);
  return first;
}

// The outgoing tail and the incoming room follow the same gestures.
// The incoming room starts at the requested level and runs its own ramp.
function follow(control, move) {
  const {part, pan, ramp} = control;
  let value = control.target, revision = control.revision, step = 0, remaining = 0;
  function advance(n) {
    if (revision !== control.revision) {
      revision = control.revision;
      remaining = ramp;
      step = (control.target - value) / ramp;
    }
    if (!remaining) return;
    remaining = Math.max(0, remaining - n);
    value = remaining ? value + step * n : control.target;
  }
  function process(left, right, n, position = 0) {
    for (let i = 0; i < n; i++) {
      advance(1);
      if (pan) {
        const offset = Math.max(-1, Math.min(1, (position + value) / 100));
        const l = left[i],
          r = right[i];
        left[i] = offset > 0 ? l * (1 - offset) : l - r * offset * 0.5;
        right[i] = offset < 0 ? r * (1 + offset) : r + l * offset * 0.5;
      } else {
        left[i] *= value;
        right[i] *= value;
      }
    }
  }
  return {part, pan, move, advance, process, get target() { return control.target; }, fork: () => follow(control, move)};
}

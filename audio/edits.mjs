// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp} from './dsp.mjs';

// Process the return from the room and delays along with the dry parts. Keep
// at most one beat, and address it in frames so callbacks can split anywhere.
export function mixEdits(sections, rate) {
  let longest = 0;
  const plans = sections.map(sec => {
    if (!sec.into) return null;
    const words = sec.into.split('.');
    const chop = words.map(word => /^chop(\d*)$/.exec(word)).find(Boolean);
    const brake = words.includes('brake'), cut = words.includes('cut');
    if (!chop && !brake && !cut) return null;
    const end = Math.round(sec.end * rate), begin = Math.round(Math.max(sec.start, sec.end - 60 / sec.tempo) * rate);
    const length = end - begin;
    if (chop || brake) longest = Math.max(longest, length);
    return {begin, end, length, repeats: chop ? clamp(Number(chop[1] || 4), 2, 32) : 1, brake, cut};
  });
  if (!plans.some(Boolean)) return null;
  const a = new Float32Array(longest), b = new Float32Array(longest);
  const taper = Math.max(1, Math.round(rate * .002));
  return {
    // A seek into a repeat needs its first slice, even if it starts in the previous callback.
    start(position) {
      const edit = plans.find(p => p && p.begin < position && position < p.end);
      return edit && (edit.brake || edit.repeats > 1) ? edit.begin : position;
    },
    process(L, R, n, index, position) {
      const edit = plans[index];
      if (!edit || position + n <= edit.begin) return;
      const {length, repeats, brake, cut} = edit;
      const slice = length / repeats;
      const stop = cut ? Math.round(length / 2) : length;
      for (let i = Math.max(0, edit.begin - position); i < n; i++) {
        const t = position + i - edit.begin;
        if (t >= stop) { L[i] = R[i] = 0; continue; }
        let gain = Math.min(1, (stop - t) / taper);
        if (brake || repeats > 1) {
          a[t] = L[i]; b[t] = R[i];
          // Integrate a linear fall in tape speed. The read head never passes the write head.
          const head = brake ? t * (1 - .5 * t / length) : t;
          const at = head % slice, j = Math.floor(at), f = at - j;
          const k = Math.min(j + 1, t);
          L[i] = a[j] + f * (a[k] - a[j]);
          R[i] = b[j] + f * (b[k] - b[j]);
          if (repeats > 1) gain *= Math.min(1, (slice - at) / taper, head < slice ? 1 : at / taper);
          if (brake) gain *= Math.min(1, (length - t) / (.25 * length));
        }
        L[i] *= gain; R[i] *= gain;
      }
    }
  };
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export const rate = 44100;

// The deck clock never wraps. The cursor and the source both wrap at
// integer frame boundaries, even after hours of repeating a short loop.
export function loopTime(seconds, start, end) {
  const frames = Math.round(end * rate) - Math.round(start * rate);
  return start + (Math.max(0, seconds - start) % (frames / rate));
}

// Crossfade the tail into the sound before the selection. Playing the
// downbeat during this join would double its attack at each wrap.
export const overlap = (hz) => Math.round(hz * 0.008);
export function joinLoop(samples, at, first, last, lead, hz) {
  const n = Math.min(overlap(hz), last - first);
  const blend = (j) => (1 - Math.cos((Math.PI * j) / (n - 1))) / 2;
  for (let i = Math.max(0, last - n - at); i < samples.length; i++) {
    const j = at + i - (last - n);
    const w = blend(j);
    const previous = lead ? (lead[j + lead.length - n] ?? 0) : 0;
    samples[i] = samples[i] * (1 - w) + previous * w;
  }
  if (!first) {
    for (let i = 0; at + i < n && i < samples.length; i++) samples[i] *= blend(at + i);
  }
}

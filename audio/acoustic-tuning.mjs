// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A section counts chromatic steps from its tonic. Resolve the table once
// for that key so its cache entry can be shared by equivalent tunings.
export function readTuning(args) {
  if (args.length !== 12) return null;
  const offsets = [];
  for (const arg of args) {
    if (!/^[+-]?(?:100|\d{1,2})$/.test(arg)) return null;
    offsets.push(Number(arg));
  }
  return offsets;
}

export const tuning = {
  about: '12 integer offsets in cents from -100 to 100, chromatic from the scene tonic, e.g. tune=0_0_0_0_-14_0_0_2_0_0_0_0',
  probe: [Array(12).fill(0), Array(12).fill(33)],
  read: readTuning,
  apply(patch, offsets, tonic = 0) {
    if (patch.engine === 'field' || patch.engine === 'drums') return;
    if (offsets.some(Boolean)) {
      const key = Number.isInteger(tonic) ? tonic % 12 : 0;
      patch.tuning = offsets.map((_, i) => offsets[(i + 12 - key) % 12]);
    } else delete patch.tuning;
  }
};

// Render only. Keep the score, MIDI, round-robin seed, and register
// switches on the written key. Both ends of a slide use the same table.
export function tunedPitch(patch, pitch) {
  return pitch != null && patch.tuning ? pitch + (patch.tuning[pitch % 12] ?? 0) / 100 : pitch;
}

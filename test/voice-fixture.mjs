// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Periodic test tones for the local renderer. No recordings or model files.
const tone = (period, harmonic) => {
  const pcm = Buffer.alloc(4800);
  for (let i = 0; i < pcm.length; i++) {
    const phase = 2 * Math.PI * i / period;
    const x = .32 * Math.sin(phase) + .16 * Math.sin(phase * harmonic);
    pcm[i] = 128 + Math.round(Math.sign(x) * Math.log2(1 + 255 * Math.abs(x)) * 127 / 8);
  }
  const pulses = [];
  for (let i = 4 * period; i < pcm.length - 4 * period; i += period) pulses.push(i);
  return {pcm: pcm.toString('base64'), pulses};
};
export const bank = {version: 1, voice: 'bf_emma', rate: 24000,
  samples: {stay: tone(100, 2), light: tone(96, 5), oh: tone(120, 3)}};

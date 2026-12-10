// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Each tube has a stopped foot and an open rim. The effective bore is a
// quarter wavelength. An unflanged opening extends it by about 0.6 radius.
// The DSP round trip is half a period, with the small delay of its loss filter.
export const pipeLow = 67,
  pipeHigh = 86;
export const pipePitches = Array.from({length: pipeHigh - pipeLow + 1}, (_, i) => pipeLow + i);
const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const pipeName = (pitch) => names[pitch % 12] + (Math.floor(pitch / 12) - 1);
export function stoppedBore(pitch) {
  const hertz = 440 * 2 ** ((pitch - 69) / 12);
  const radius = 0.0065 * (440 / hertz) ** 0.38;
  const length = 343 / (4 * hertz) - 0.6 * radius;
  return {pitch, hertz, radius, length};
}
export const bores = pipePitches.map(stoppedBore);

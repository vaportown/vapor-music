// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Each worker measures an instrument once per rate, register, and
// articulation. The mixer bounds both maps as new sounds arrive.
export const calibrationTrims = new Map(), calibrationProfiles = new Map();

// Studio builds the table from its own scores and engine in the same
// process. It holds energy per 100 ms window, never samples or scores.
export function measureLevels() {
  return JSON.stringify([[...calibrationTrims], [...calibrationProfiles]],
    (_, x) => x instanceof Float64Array ? Array.from(x) : x);
}

export function loadLevels(data) {
  const [trims, profiles] = JSON.parse(data);
  for (const [entries, cache] of [[trims, calibrationTrims], [profiles, calibrationProfiles]]) {
    for (const [key, row] of entries) {
      if (row.shape) row.shape = new Float64Array(row.shape);
      if (row.shortShape) row.shortShape = new Float64Array(row.shortShape);
      cache.set(key, row);
    }
  }
}

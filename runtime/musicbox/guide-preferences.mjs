// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export const openingGuides = Object.freeze({blend: 3, harmony: 3, density: 3, atmosphere: 1});
export const openingHarmony = edition => edition >= 13 ? openingGuides.harmony : 2;
export const guideEditions = Object.freeze({blend: 6, harmony: 8, density: 8, atmosphere: 12});
export const atmosphereStops = ['Off', 'Light pad', 'Pad', 'Ambient', 'Drone'];

export function guideValue(name, raw) {
  if (name === 'blend' && raw === 'auto') return raw;
  if (typeof raw === 'string' && /^[0-4]$/.test(raw)) return Number(raw);
  if (Number.isInteger(raw) && raw >= 0 && raw <= 4) return raw;
}

export function selectedGuides(source, edition) {
  const result = {};
  for (const name of Object.keys(openingGuides)) {
    if (edition < guideEditions[name]) continue;
    const value = guideValue(name, source?.[name]);
    if (value !== undefined) result[name] = value;
  }
  return result;
}

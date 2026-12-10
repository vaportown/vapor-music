// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {vowelMotion, tracts, choirRelease} from './choir.mjs';

// Oral areas (cm²) from larynx to lips. Rounded lips and a back-tongue
// constriction give /u/ two cavities; the front constriction of /i/ makes a
// small bright front cavity. Interpolating areas moves the actual junctions.
const areas = {
  oo: [1.52, 1.53, 1.7, 2.59, 4.68, 4.7, 2.45, 0.8, 0.43, 0.57, 1.43, 4.1, 6.28, 3.76, 0.83, 0.28],
  oh: [1.29, 1.27, 1.25, 2.01, 3.17, 2.53, 1.12, 0.57, 0.62, 1.39, 3.41, 5.43, 5.99, 5.02, 2.36, 0.73],
  ah: [0.79, 1.16, 1.16, 0.8, 0.57, 0.58, 0.93, 1.68, 2.62, 3.6, 4.88, 5.8, 6.72, 6.56, 5.16, 3.25],
  eh: [0.88, 1.3, 1.63, 2.02, 2.47, 2.68, 3.41, 3.8, 3.17, 2.36, 1.65, 1.32, 1.56, 2.49, 3.7, 2.57],
  ee: [0.59, 0.75, 1.22, 2.32, 4.43, 5.78, 5.91, 5.2, 4.32, 3.14, 1.69, 0.76, 0.43, 0.48, 1.3, 2.91]
};
function areaAt(profile, i, count) {
  const x = ((i + 0.5) * profile.length) / count - 0.5;
  const a = Math.max(0, Math.min(profile.length - 1, x)),
    j = Math.floor(a);
  return profile[j] + (profile[Math.min(j + 1, profile.length - 1)] - profile[j]) * (a - j);
}
export const profiles = Array.from({length: 3}, (_, singer) => {
  const count = 15 + singer;
  return Object.fromEntries(
    Object.entries(areas).map(([name, profile]) => [
      name,
      Float32Array.from({length: count}, (_, i) => areaAt(profile, i, count))
    ])
  );
});
export const singerOnsets = [0, 0.017, 0.029];

export function tractBlend(singer, age, gate) {
  return vowelMotion((age + 0.009 * singer) / Math.max(0.08, gate));
}
export function breathPressure(singer, age, gate) {
  return (
    Math.max(0, Math.min(1, age / (0.067 + singer * 0.015))) *
    Math.max(0, Math.min(1, (gate + 0.16 - age) / 0.2))
  );
}
// Keep the three character throats in the same evolving areas as the DSP.
// The visible gape uses the equivalent aperture radius. A wider front cavity
// distends the throat; a front tongue constriction spreads the beak sideways.
export function singerPosture(singer, vowels, sinceNote, gate, hz) {
  const age = sinceNote - singerOnsets[singer];
  const pressure = breathPressure(singer, age, gate);
  const shapes = profiles[singer],
    a = shapes[vowels?.[0]] ?? shapes.oh,
    b = shapes[vowels?.[1]] ?? a;
  const u = tractBlend(singer, Math.max(0, age), gate),
    end = a.length - 1;
  const area = (i) =>
    (a[i] + (b[i] - a[i]) * u) *
    (1 + Math.min(0.23, Math.max(0, (hz - 320) / 900)) * Math.max(0, (i / a.length - 0.58) / 0.42));
  const front = area(end - 2),
    mouth = area(end);
  return {
    pressure,
    gape: pressure * Math.sqrt(mouth / 3.8),
    throat: pressure * Math.sqrt(front / 6.3),
    spread: pressure * Math.min(1, 1.5 / Math.max(0.5, front))
  };
}

// The archived choir uses interpolated formants and staggered 14 ms onsets.
export function formantPosture(singer, vowels, sinceNote, gate) {
  const age = Math.max(0, sinceNote - singer * 0.014);
  const rise = Math.min(1, age / (0.12 + singer * 0.025));
  const fall = Math.max(0, 1 - Math.max(0, age - (gate - 0.014 * singer)) / choirRelease);
  const pressure = rise * fall,
    u = vowelMotion(age / Math.max(0.08, gate));
  const a = (tracts[vowels?.[0]] ?? tracts.oo)[0],
    b = (tracts[vowels?.[1]] ?? tracts[vowels?.[0]] ?? tracts.oo)[0];
  const first = a[0] * (b[0] / a[0]) ** u,
    second = a[1] * (b[1] / a[1]) ** u;
  return {
    pressure,
    gape: (pressure * first) / 780,
    throat: pressure * (1 - first / 1100),
    spread: (pressure * second) / 2350
  };
}

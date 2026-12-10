// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {definePatch} from 'vapor-music/sound';

// A pure PCM patch. Each cache key starts with the same random phase.
export function softBell({pitch, sampleRate, seconds, random, controls = {}}) {
  const hz = 440 * 2 ** ((pitch - 69) / 12);
  const phase = random() * 2 * Math.PI;
  return Float32Array.from({length: Math.ceil((seconds + .25) * sampleRate)}, (_, i) => {
    const t = i / sampleRate, wave = 2 * Math.PI * hz * t;
    const onset = Math.min(1, t / .008);
    return onset * Math.exp(-5 * t) * (.55 * Math.sin(wave) + (controls.brightness ?? .16) * Math.sin(2 * wave + phase));
  });
}


export const bell = definePatch({
  id: 'soft-bell', name: 'Soft bell', range: [48, 96],
  controls: {brightness: {min: 0, max: .3, default: .16}},
  midi: {instrument: 'celesta', program: 14}, render: softBell
});

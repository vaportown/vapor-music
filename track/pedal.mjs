// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {sceneTime} from './pulse.mjs';

export function hasDampers(id) {
  return id === 'piano' || id === 'upright';
}

// A row evenly divides one bar. An unbroken 9 can sustain across a
// scene boundary. Write 0 for a lift, including a lift between chords.
export function readPedal(args) {
  if (args?.length !== 1) return null;
  const bars = args[0].split(',');
  return bars.length <= 256 && bars.every(bar => /^\d{1,24}$/.test(bar)) ? bars : null;
}

export function performPedals(parts, sections, track, limit, warn) {
  const end = sections.at(-1)?.end ?? 0;
  for (const part of parts) {
    if (!hasDampers(part.inst)) continue;
    const base = part.params.get('pedal');
    if (!base && !sections.some(s => s.clips.get(part.id)?.params.has('pedal'))) continue;
    let depth = 0;
    const moves = [];
    for (const s of sections) {
      const rows = readPedal(s.clips.get(part.id)?.params.get('pedal') ?? base) ?? ['0'];
      for (let bar = 0; bar < s.bars; bar++) {
        const row = rows[bar % rows.length];
        for (let i = 0; i < row.length; i++) {
          const next = Number(row[i]);
          if (next === depth) continue;
          if (moves.length >= limit - 1) {
            warn('The score exceeds the limit on piano pedal changes');
            return;
          }
          const t = Math.min(s.end, sceneTime((bar + i / row.length) * s.bq, s, track));
          moves.push({t, depth: next});
          depth = next;
        }
      }
    }
    if (depth) moves.push({t:end, depth:0});
    if (moves.length) part.pedal = moves;
    limit -= moves.length;
  }
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {guitarPedalFor} from './guitar-pickup.mjs';
import {pickWindow} from './tuning.mjs';

// A MIDI channel has one expression pedal. The slightly staggered strings
// of an authored strum share a single rise. Another held instrument or a
// separate articulation on the channel retains its own expression.
export function guitarExpression(notes, swells, bar, ppq, baseline = 127) {
  const pedal = guitarPedalFor(bar.edition);
  const grips = [];
  for (const n of [...swells].sort((a, b) => a.at - b.at)) {
    const last = grips.at(-1)?.at(-1);
    if (!last || n.technique !== 'strum' || last.technique !== 'strum' ||
      n.at - last.at > pickWindow || n.at >= last.at + last.length) grips.push([]);
    grips.at(-1).push(n);
  }
  const events = [], seconds = 60 / bar.qpm, barEnd = Math.round(bar.beats * ppq);
  for (const grip of grips) {
    const first = grip[0].at, start = Math.round(first * ppq);
    if (start >= barEnd) continue;
    const open = Math.max(...grip.map(n => n.at + pedal.rise(n.length * seconds) / seconds));
    const end = Math.min(barEnd, Math.round(Math.max(...grip.map(n => n.at + n.length)) * ppq));
    const rise = Math.max(1, Math.round((open - first) * ppq));
    const finish = Math.min(end, start + rise);
    if (finish <= start || notes.some(n => !grip.includes(n) &&
      Math.round(n.at * ppq) < finish && Math.round((n.at + n.length) * ppq) > start)) continue;
    const knee = Math.max(1, Math.round(rise * pedal.knee));
    const ticks = new Set([start, start + knee]);
    for (let t = start + 12; t < finish; t += 12) ticks.add(t);
    let previous = baseline;
    for (const t of [...ticks].sort((a, b) => a - b)) {
      if (t >= finish) continue;
      const dt = t - start;
      const level = dt <= knee ? pedal.kneeLevel * dt / knee :
        pedal.kneeLevel + (1 - pedal.kneeLevel) * (dt - knee) / (rise - knee);
      // GM expression/volume is quadratic in amplitude. Keep the caller's
      // existing expression as the top of the pedal, including a muted part.
      const value = Math.round(baseline * Math.sqrt(level));
      if (value !== previous) events.push([t, value]);
      previous = value;
    }
    if (previous !== baseline) events.push([finish, baseline]);
  }
  return events;
}

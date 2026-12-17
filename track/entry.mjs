// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export const mixNames = Object.freeze({auto:'Auto mix', drums:'Drums first', echo:'Echo', cut:'Cut'});

/** Downbeat for a one-based entry in the played form, including repeated scenes. */
export function entryTime(performance, bar) {
  const section = Number.isSafeInteger(bar) && bar > 0 &&
    performance.sections.find(s => bar > s.startBar && bar <= s.startBar + s.bars);
  if (!section) throw new RangeError('Choose a bar in the incoming track.');
  const length = section.beatsPerBar * 60 / section.tempo;
  const start = section.start + (bar - section.startBar - 1) * length;
  // A held note can carry through the downbeat. Look past short
  // anticipations without selecting an otherwise empty measure.
  for (const e of performance.events) {
    if (e.t >= start + length - 1e-6) break;
    if (e.t + Math.max(.03,e.d) > start + 1e-6) return start;
  }
  throw new RangeError('Choose a bar with sound in the incoming track.');
}

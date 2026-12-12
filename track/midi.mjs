// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {instrument} from './catalog.mjs';

// A performance as a Standard MIDI File (format 1): one track per part,
// General MIDI programs, drums on channel 10. For taking a score into a DAW.

const ticks = 480;
function varLen(n) { const out = [n & 127]; while ((n >>= 7)) out.unshift((n & 127) | 128); return out; }
function chunk(type, data) {
  const out = new Uint8Array(8 + data.length);
  for (let i = 0; i < 4; i++) out[i] = type.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, data.length);
  out.set(data, 8);
  return out;
}

/** Encode a performance (from `perform`) as MIDI bytes. Timing follows the performed seconds at a fixed 120 bpm grid, so swing and feel survive. */
export function trackMidi(performance) {
  const perSecond = ticks * 2, tracks = [];
  const tempo = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x2f, 0];
  tracks.push(chunk('MTrk', Uint8Array.from(tempo)));
  let channel = 0;
  for (const part of performance.parts) {
    const entry = instrument(part.inst), kit = part.kind === 'kit';
    if (part.kind === 'field') continue;
    const ch = kit ? 9 : channel === 9 ? ++channel : channel;
    if (!kit) channel = (channel + 1) % 16;
    const messages = [];
    // A long strum can place another chord between two notes of this one.
    const lyricBeats = new Set();
    for (const e of performance.events) {
      if (e.part !== part.index) continue;
      const on = Math.round(e.t * perSecond), off = Math.max(on + 1, Math.round((e.t + e.d) * perSecond));
      if (e.word && !lyricBeats.has(e.beat) && /^[a-z]{1,24}$/.test(e.word)) {
        const lyric = new TextEncoder().encode(e.word);
        messages.push([on, 1, 0xff, 0x05, ...varLen(lyric.length), ...lyric]);
        lyricBeats.add(e.beat);
      }
      messages.push([on, 2, 0x90 | ch, e.pitch, Math.max(1, Math.min(127, Math.round(e.vel * 127)))], [off, 0, 0x80 | ch, e.pitch, 0]);
    }
    if (!messages.length) continue;
    messages.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const name = [...new TextEncoder().encode(part.id + ' (' + part.name + ')')];
    const data = [0, 0xff, 0x03, ...varLen(name.length), ...name];
    if (!kit) data.push(0, 0xc0 | ch, entry?.gm ?? 0);
    let at = 0;
    for (const [time, , ...bytes] of messages) { data.push(...varLen(time - at), ...bytes); at = time; }
    data.push(0, 0xff, 0x2f, 0);
    tracks.push(chunk('MTrk', Uint8Array.from(data)));
  }
  const head = new Uint8Array(6), view = new DataView(head.buffer);
  view.setUint16(0, 1); view.setUint16(2, tracks.length); view.setUint16(4, ticks);
  const parts = [chunk('MThd', head), ...tracks], out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}

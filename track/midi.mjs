// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {instrument} from './catalog.mjs';

// A performance as a Standard MIDI File (format 1): one track per part,
// General MIDI programs, drums on channel 10. For taking a score into a DAW.

const ticks = 480;
function varLen(n) {
  if (!Number.isSafeInteger(n) || n < 0 || n > 0x0fffffff)
    throw new RangeError('Use a MIDI time or length between 0 and 268435455');
  const out = [n & 127];
  while ((n >>>= 7)) out.unshift((n & 127) | 128);
  return out;
}
function chunk(type, data) {
  const out = new Uint8Array(8 + data.length);
  for (let i = 0; i < 4; i++) out[i] = type.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, data.length);
  out.set(data, 8);
  return out;
}

const tempoEvent = micros => [0xff, 0x51, 3, micros >>> 16, (micros >>> 8) & 255, micros & 255];

// MIDI clocks per metronome click. In 6/8, 9/8 and 12/8 the click
// marks a dotted quarter. Tempo always counts quarter notes.
function signatureEvent([count, unit]) {
  const clocks = unit === 8 && count > 3 && count % 3 === 0 ? 36 : 96 / unit;
  return [0xff, 0x58, 4, count, Math.log2(unit), clocks, 8];
}

/** A performed score keeps its meter, tempo, scene markers and expressive timing. */
export function trackMidi(performance) {
  const {sections, track} = performance;
  if (!sections?.length || !track?.meter) return encodeMidi(performance, 120);

  // Place every scene downbeat on the exact written tick. Compute note
  // times from the audio clock, including early attacks and late releases
  // that cross a tempo change. Rounding one section never shifts the next.
  const events = [];
  let last = 0, tempo, signature;
  const clocks = sections.map(s => {
    const at = Math.round(s.startBeat * ticks);
    const meter = s.meter ?? track.meter, micros = Math.round(60e6 / s.tempo);
    function add(message) {
      events.push(...varLen(at - last), ...message);
      last = at;
    }
    if (tempo !== micros) add(tempoEvent(micros));
    if (signature !== meter.join('/')) add(signatureEvent(meter));
    const name = new TextEncoder().encode(s.name);
    add([0xff, 0x06, ...varLen(name.length)]);
    for (const byte of name) events.push(byte);
    tempo = micros;
    signature = meter.join('/');
    return {at, start: s.start, perSecond: ticks * 1e6 / micros};
  });
  return file(performance, events, seconds => {
    let lo = 0, hi = clocks.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (clocks[mid].start <= seconds) lo = mid;
      else hi = mid;
    }
    const {at, start, perSecond} = clocks[lo];
    return at + Math.round((seconds - start) * perSecond);
  });
}

// Recorded notes keep their timing in seconds. Choose the same tick scale
// as the stored integer microsecond tempo to avoid drift in a long take.
export function encodeMidi(performance, bpm, beats, unit = 4, duration = 0) {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 300 || ![2,4,8,16].includes(unit) ||
    (beats !== undefined && (!Number.isInteger(beats) || beats < 1 || beats > 24)))
    throw new RangeError('Use 20 to 300 bpm with 1 to 24 beats per bar and unit 2, 4, 8, or 16');
  const micros = Math.round(60e6 / bpm), perSecond = ticks * 1e6 / micros;
  const tempo = [0, ...tempoEvent(micros)];
  if (beats !== undefined) tempo.push(0, ...signatureEvent([beats, unit]));
  // An end-of-track message carries the final rest when a DAW repeats
  // a selection. Give every track the same length, even when a note at
  // the cut needs one extra tick between its attack and release.
  const tickAt = seconds => Math.round(seconds * perSecond);
  let end = tickAt(duration);
  if (duration > 0) for (const e of performance.events)
    end = Math.max(end, tickAt(e.t) + 1, tickAt(e.t + e.d));
  return file(performance, tempo, tickAt, end);
}

function file(performance, tempo, tickAt, end = 0) {
  tempo.push(...varLen(end), 0xff, 0x2f, 0);
  const tracks = [chunk('MTrk', Uint8Array.from(tempo))];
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
      const on = tickAt(e.t), off = Math.max(on + 1, tickAt(e.t + e.d));
      if (e.word && !lyricBeats.has(e.beat) && /^[a-z]{1,24}$/.test(e.word)) {
        const lyric = new TextEncoder().encode(e.word);
        messages.push([on, 1, 0xff, 0x05, ...varLen(lyric.length), ...lyric]);
        lyricBeats.add(e.beat);
      }
      messages.push([on, 2, 0x90 | ch, e.pitch, Math.max(1, Math.min(127, Math.round(e.vel * 127)))], [off, 0, 0x80 | ch, e.pitch, 0]);
    }
    if (!messages.length) continue;
    for (const {t, depth} of part.pedal ?? [])
      messages.push([tickAt(t), -1, 0xb0 | ch, 64, Math.round(depth * 127 / 9)]);
    messages.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const name = [...new TextEncoder().encode(part.id + ' (' + part.name + ')')];
    const data = [0, 0xff, 0x03, ...varLen(name.length)];
    for (const byte of name) data.push(byte);
    if (!kit) data.push(0, 0xc0 | ch, entry?.gm ?? 0);
    let at = 0;
    for (const [time, , ...bytes] of messages) { data.push(...varLen(time - at), ...bytes); at = time; }
    data.push(...varLen(Math.max(0, end - at)), 0xff, 0x2f, 0);
    tracks.push(chunk('MTrk', Uint8Array.from(data)));
  }
  const head = new Uint8Array(6), view = new DataView(head.buffer);
  view.setUint16(0, 1); view.setUint16(2, tracks.length); view.setUint16(4, ticks);
  const parts = [chunk('MThd', head), ...tracks], out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}

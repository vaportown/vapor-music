// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Offsets are in ms after the first pulse of each bar. The downbeat
// belongs to both adjacent bars. Keep it at zero for loops and cuts.
export function readRubato(text, [count, unit], tempo) {
  // At swing 80 the short part runs at 40% of straight time. Two
  // successive offsets can take at most a third of a pulse between them.
  // Interpolating between these points keeps attacks in written order.
  const limit = Math.min(120, Math.floor(40000 / (tempo * unit)));
  const bars = text.split(',');
  if (count < 2 || bars.length > 256) return null;
  const result = [];
  for (const bar of bars) {
    if (bar === '.') { result.push(Array(count).fill(0)); continue; }
    const row = bar.split('_');
    if (row.length !== count - 1 || row.some(v => !/^-?\d{1,3}$/.test(v) || Math.abs(Number(v)) > limit))
      return null;
    result.push([0, ...row.map(Number)]);
  }
  return result;
}

export function beatOffsets(offsets, from, bars) {
  return Array.from({length: bars}, (_, i) => offsets[(from + i) % offsets.length]);
}

function swingAt(beat, swing, meter, length) {
  if (swing.amount === 50 || meter[1] === 8) return beat;
  const unit = swing.grid === 8 ? 1 : .5;
  const pair = Math.floor(beat / unit + 1e-9), f = beat / unit - pair, a = swing.amount / 100;
  if ((pair + 1) * unit > length + 1e-9) return beat;
  return (pair + (f < .5 - 1e-9 ? f * a / .5 : a + (f - .5) * (1 - a) / .5)) * unit;
}

// Return quarter-note beats, relative to this occurrence. Scores without
// a curve keep pairs across bars. The unpaired end of a scene stays
// straight so the next downbeat is shared by both clocks.
export function playedBeat(at, swing, meter, tempo, curve, bars = Infinity) {
  const scale = meter[1] / 4, length = meter[0] / scale;
  if (!curve) return swingAt(at, swing, meter, bars * length);
  const bar = Math.floor(at / length), local = at - bar * length;
  const pulse = local * scale, i = Math.floor(pulse);
  const row = curve[bar % curve.length];
  const offset = row[i] + ((row[i + 1] ?? 0) - row[i]) * (pulse - i);
  return bar * length + swingAt(local, swing, meter, length) + offset * tempo / 60000;
}

/** Playback time in seconds for a quarter-note position relative to the scene. */
export function sceneTime(beat, section, track) {
  const played = playedBeat(beat, track.swing, section.meter ?? track.meter, section.tempo, section.rubato, section.bars);
  return section.start + played * (60 / section.tempo);
}

// Invert the same mapping for the playhead. No search in the audio path.
function writtenBeat(beat, swing, meter, tempo, curve, bars) {
  if (curve) {
    const length = meter[0] * 4 / meter[1];
    let lo = Math.floor(beat / length) * length, hi = lo + length;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (playedBeat(mid, swing, meter, tempo, curve) < beat) lo = mid;
      else hi = mid;
    }
    return hi;
  }
  if (swing.amount === 50 || meter[1] === 8) return beat;
  const unit = swing.grid === 8 ? 1 : .5, pair = Math.floor(beat / unit);
  if ((pair + 1) * unit > bars * meter[0] * 4 / meter[1] + 1e-9) return beat;
  const f = beat / unit - pair, a = swing.amount / 100;
  return (pair + (f < a ? f * .5 / a : .5 + (f - a) * .5 / (1 - a))) * unit;
}

// Convert absolute positions relative to the scene's own downbeat. A
// previous scene may have a different number of quarter notes per bar.
export const beatAtBar = (scene, bar) => scene.startBeat + (bar - scene.startBar) * scene.beatsPerBar;
export const barAtBeat = (scene, beat) => scene.startBar + (beat - scene.startBeat) / scene.beatsPerBar;

/** Zero-based bar and fractional position in the written score at a playback time in seconds. */
export function writtenBar(now, section, track) {
  const elapsed = Math.max(0, (now - section.start) * section.tempo / 60);
  const straight = writtenBeat(elapsed, track.swing, section.meter ?? track.meter, section.tempo, section.rubato, section.bars);
  // A downbeat can round a few nanoseconds early after the conversion.
  const bars = Math.min(section.bars - 1e-8, straight / section.beatsPerBar + 1e-9);
  return {bar: Math.floor(bars), phase: bars % 1};
}

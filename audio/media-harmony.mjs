// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {splitBars} from '../track/clips.mjs';
import {decodeSegment, formatTrack, parseTrack} from '../track/parse.mjs';
import {parseChord, parseKey} from '../track/theory.mjs';

// The chart is optional context from the musician. Admit only the key and
// chord grammar, including bars past the end of a short recording.
export function recordingHarmony({key, chords}) {
  if (key === undefined && chords === undefined) return;
  if (key === undefined) key = 'C';
  const badKey = 'Use a key such as Dm, Bb, or C.mix.';
  if (typeof key !== 'string' || key.length > 64 || /[^ A-Za-z0-9.#♯♭-]/.test(key)) throw new RangeError(badKey);
  key = decodeSegment(key.trim());
  let scale;
  try { scale = parseKey(key); }
  catch { throw new RangeError(badKey); }
  if (chords === undefined) return {key};
  if (typeof chords !== 'string' || chords.length > 4096 || /[^ A-Za-z0-9.#♯♭_,*+Δ-]/.test(chords))
    throw new RangeError('Use up to 4,096 characters for chords, as in Dm7.G7,Cmaj7.');
  chords = decodeSegment(chords.trim()).replace(/ *([.,*]) */g, '$1');
  const bars = splitBars(chords);
  if (bars.length > 256) throw new RangeError('Use at most 256 bars of chords.');
  if (/^-(?:\.|$)/.test(bars[0])) throw new RangeError('Write the first chord before a hold.');
  for (const [i, bar] of bars.entries()) {
    const slots = bar.split('.');
    if (slots.length > 16) throw new RangeError('Use at most 16 chords per bar.');
    for (const symbol of slots) {
      if (symbol === '-') continue;
      try { parseChord(symbol, scale); }
      catch { throw new RangeError('Check the chord in bar ' + (i + 1) + '. Use a symbol such as Dm7, IV, or G7.'); }
    }
  }
  return {key, chords};
}

// Apply a validated chart to a generated take. Notes in these clips have
// absolute pitches. The harmony travels with the score into an edit brief.
export function withRecordingHarmony(score, harmony) {
  if (!harmony) return score;
  const track = parseTrack(score);
  track.key = parseKey(harmony.key);
  const bars = splitBars(harmony.chords ?? '-');
  let start = 0;
  for (const scene of track.scenes) {
    const count = Number(scene.fields.find(f => f.target === 'bars').value);
    const phase = start % bars.length;
    // A scene can end early to avoid cutting a held note. If the next
    // downbeat sustains a chord, name it once there. Subsequent cycles
    // must keep the tie instead of repeating that extra attack.
    const tied = phase && /^-(?:\.|$)/.test(bars[phase]);
    const length = tied ? count : Math.min(count, bars.length);
    const line = Array.from({length}, (_, i) => bars[(phase + i) % bars.length]);
    if (tied) {
      const held = bars.slice(0, phase).join('.').split('.').findLast(s => s !== '-');
      line[0] = held + line[0].slice(1);
    }
    scene.fields.find(f => f.target === 'chords').value = line.join(',');
    start += count;
  }
  return formatTrack(track);
}

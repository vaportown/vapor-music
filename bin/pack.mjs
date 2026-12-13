// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {pinSamplePack, takeHash} from '../samples/index.mjs';
import {parseTrack, perform} from '../track/index.mjs';
import {lint} from '../check.mjs';

function assignment(text, example) {
  const match = /^([^=]+)=([^=]+)$/.exec(text);
  if (!match) throw new RangeError('Give an assignment such as ' + example);
  return match.slice(1);
}

// Prefer the longest vowel for a retrigger. Keep a short consonant pickup
// when a gap allows it, and stop by the following note.
function words(performance, source, target, file) {
  if (source.inst !== 'emma' || target.inst !== 'emma')
    throw new RangeError('Use emma parts on both sides of --chop');
  const notes = performance.events.filter(e => e.part === source.index);
  const best = new Map();
  for (const [i, note] of notes.entries()) {
    const previous = notes[i - 1], next = notes[i + 1];
    if (!note.word) continue;
    const floor = previous ? previous.t + previous.d : 0;
    const start = Math.max(0, Math.min(note.t, Math.max(floor, note.t - .05)));
    // A late attack or a long gate can outlast the final bar of the score.
    const end = Math.min(note.t + note.d, next?.t ?? Infinity, start + 30);
    const duration = end - note.t;
    if (duration > (best.get(note.word)?.duration ?? 0))
      best.set(note.word, {duration, cut: {file, start, end, root: note.pitch}});
  }
  const slices = Object.create(null);
  for (const note of performance.events) {
    if (note.part !== target.index) continue;
    const label = note.word ?? 'oh', match = best.get(label);
    if (!match) throw new RangeError('Part “' + source.id + '” needs a sung “' + label + '” for “' + target.id + '”');
    slices[label] = match.cut;
  }
  if (!Object.keys(slices).length) throw new RangeError('Give “' + target.id + '” notes to play');
  return {slices};
}

export async function makePack(score, {take, chop = []}) {
  if (!take?.length) throw new RangeError('Give at least one take with --take lead=lead.wav');
  // A whole take can supply all the audio. Check the score declarations
  // here and leave the silence diagnostic to check() with the pack loaded.
  const track = parseTrack(score), performance = perform(track);
  const warnings = new Set([...performance.warnings, ...lint(track, undefined, performance)]);
  if (warnings.size) throw new RangeError([...warnings].join('\n'));
  const parts = Object.create(null);
  const visible = new Map(performance.parts.filter(part => !part.hidden).map(part => [part.id, part]));
  function fresh(id) {
    if (!visible.has(id)) throw new RangeError('Unknown sample part “' + id + '”');
    if (Object.hasOwn(parts, id)) throw new RangeError('Give “' + id + '” one binding');
  }
  for (const entry of take) {
    const [id, file] = assignment(entry, '--take lead=lead.wav');
    fresh(id);
    parts[id] = {take: file, hash: takeHash(performance, id)};
  }
  for (const entry of chop) {
    const [id, source] = assignment(entry, '--chop bits=lead');
    fresh(id);
    if (!parts[source]?.take) throw new RangeError('Choose a --take source for “' + id + '”');
    parts[id] = words(performance, visible.get(source), visible.get(id), parts[source].take);
  }
  return pinSamplePack({version: 1, parts}, process.cwd());
}

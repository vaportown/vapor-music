// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Pass the performed melody to the optional offline singer. The score reader,
// including its swing, tempo map, and humanization, is the clock for both.
import {readFileSync} from 'node:fs';
import {parseTrack, perform} from '../track/index.mjs';
import {sectionPatch} from '../audio/patches.mjs';
import {tunedPitch} from '../audio/acoustic-tuning.mjs';
import {documentPath} from '../track/source.mjs';

function line(text, id) {
  const track = parseTrack(documentPath(text).score);
  const {seconds, events, sections, parts} = perform(track);
  const part = parts.find(p => p.id === id && p.inst === 'emma');
  if (!part) throw new Error('Choose an emma part with --part');
  const patches = sections.map(s => sectionPatch(part, s));
  const notes = [], attacks = new Set();
  for (const e of events) {
    if (e.part !== part.index) continue;
    const patch = patches[e.section];
    const {glide, formant, vib, bend = 0, flip} = patch;
    if (flip) throw new Error('Use the bank renderer for reversed syllables');
    // A strum offsets sounding times. The written beat identifies the chord.
    const attack = e.section + '/' + e.beat;
    if (attacks.has(attack) || (notes.length && e.t - notes.at(-1).t < .025))
      throw new Error('Write each harmony on its own part');
    attacks.add(attack);
    const {t, d, vel, word} = e;
    const pitch = tunedPitch(patch, e.pitch), glideFrom = tunedPitch(patch, e.glideFrom);
    notes.push({t, d, pitch, vel, word, glideFrom, glide, formant, vib, bend});
  }
  if (!notes.length) throw new Error('The selected part has no notes');
  return {seconds, notes};
}

try {
  process.stdout.write(JSON.stringify(line(readFileSync(0, 'utf8'), process.argv[2])));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

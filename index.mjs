// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Vapor Music: a score is plain text in a URL.
//
//   import {parseTrack, perform, renderAll, encodeWav} from 'vapor-music';
//   const mix = renderAll(perform(parseTrack('v19.Hello/keys:piano/A=chords:C,F,G,C;keys:x-x-')));
//
// Three layers, each usable alone:
//   vapor-music/track    the language: parse, format, catalog, idioms, perform (text → notes)
//   vapor-music/audio    the sound: patches, effects, mixer (notes → samples)
//   vapor-music/compose  the writer: styles, generate, evolve (ideas → text)
export * from './track/index.mjs';
export * from './audio/index.mjs';
export * from './compose/index.mjs';
export {check, lint} from './check.mjs';

import {parseTrack as parse} from './track/parse.mjs';
import {perform as play} from './track/perform.mjs';
import {renderAll as mix} from './audio/mixer.mjs';
/** Text in, audio out: {left, right, rate, performance}. */
export function render(score, options) {
  const performance = play(typeof score === 'string' ? parse(score) : score);
  return {...mix(performance, options), performance};
}

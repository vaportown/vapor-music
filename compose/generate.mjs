// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {styleNames} from './styles.mjs';
import {compose} from './compose.mjs';
import {writeScenes} from './scenes.mjs';

// The generator writes a complete score in the open language. It is the composer
// (compose/compose.mjs) with the historical signature: a style, an optional
// second style, and a seed.

export function randomSource(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    let t = (state = (state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.pick = list => list[Math.floor(next() * list.length)];
  next.range = ([lo, hi]) => Math.round(lo + next() * (hi - lo));
  next.chance = p => next() < p;
  return next;
}


/**
 * Write a new score.
 *   prompt  words describing the piece ("rainy tokyo night, rhodes, slow"); see compose/prompt.mjs
 *   style   a name from compose/styles.mjs
 *   with    a second style to cross it with: the first keeps its rhythm section, the second gives harmony and colour
 *   instrumental   use instrumental patches for every role, including in a blend
 *   seed    any integer; the same options and seed always write the same score
 *   key, tempo, title   fixed choices, when the caller has them
 * Returns the score as URL text (`v19.Title/…`). `compose()` returns the plan as well.
 */
export function generate({style = null, with: cross = null, seed = 1, key = null, tempo = null, title = null, prompt = '', intent = null, length = 1, drafts = 1, instrumental = false} = {}) {
  return compose({style: style ?? (prompt || intent ? null : styleNames[0]), with: cross, seed, key, tempo, title, prompt, intent, length, drafts, instrumental}).text;
}

export {writeScenes};

/** A style for a listener who did not ask for one: any style, sometimes the house style, sometimes a cross. */
export function surprise(seed) {
  const r = randomSource(seed * 40503 + 11);
  const roll = r();
  if (roll < .12) return {style: styleNames[0], seed};
  const style = r.pick(styleNames);
  if (roll < .75) return {style, seed};
  return {style, with: r.pick(styleNames.filter(name => name !== style)), seed};
}

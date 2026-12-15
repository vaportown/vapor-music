// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {generate, surprise, styles as catalog, styleNames} from '../compose/index.mjs';
import {produce} from '../compose/production.mjs';
import {performanceFor} from './core.mjs';

export const styles = styleNames.map(id => ({id, name: catalog[id].name ?? id}));

// Surprise and the unmixed option reproduce the original player recipes.
export function composeScore({style = '', seed, mix = false} = {}) {
  if (style !== '' && !styleNames.includes(style)) throw new RangeError('Choose a style or Surprise');
  const random = seed === undefined || seed === '';
  if (!random && (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff))
    throw new RangeError('Use a whole-number seed between 0 and 4294967295');
  for (let i = 0; i < 3; i++) {
    const next = random ? crypto.getRandomValues(new Uint32Array(1))[0] : seed;
    const recipe = style ? {style, seed: next} : surprise(next);
    const score = style && mix ? produce(recipe) : generate({...recipe, instrumental: true});
    try {
      performanceFor(score);
      return score;
    } catch (error) {
      // Some slow arrangements exceed the editor's four-minute limit.
      // An explicit seed must never silently change into a different piece.
      if (!random || !(error instanceof RangeError) || i === 2) throw error;
    }
  }
}

export const starter =
  'v19.Untitled/tempo=94/key=C/human=12/auto=off/shuffle=55/space=room/master=tape24' +
  '/keys:epiano.vo=rootless.n3.rev15/low:fingerbass.lp900/lead:jazzgtr.reg67.rev22' +
  '/Beat=chords:Cmaj9,Am9,Dm9,G13;keys:x-----....x---..;low:1-------5-------;lead:K..5-3---2---....,3-----1---......,..6-5---3---....,2-------........';

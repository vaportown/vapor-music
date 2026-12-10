// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {randomFor} from './musicbox/forms.mjs';
import {createPerformance} from './performance-format.mjs';

/** Each writer owns a deterministic random stream per phrase and remembers its last performed phrase. */
export function createPhraseWriter({id, seed, write}) {
  if (typeof id !== 'string' || !id.trim() || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      typeof write !== 'function') throw new TypeError('A phrase writer needs an ID, unsigned seed, and write function');
  let previous = [], index = 0;
  return function nextPhrase(bars) {
    const draft = createPerformance(bars).bars;
    const result = write({bars: draft, previous: structuredClone(previous), index, seed,
      random: randomFor(seed, id, index)});
    // Validate before advancing. A failed write can be retried at the same position.
    const next = createPerformance(result ?? draft).bars;
    previous = structuredClone(next);
    index++;
    return next;
  };
}

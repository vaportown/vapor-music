// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {listeningSet} from '../examples/listening.mjs';
import {replaceClip} from './core.mjs';

// Prepare only the selected take, once. Opening the app does not need to
// compile all eight arrangements and their alternates.
export const demos = listeningSet.map((song) => {
  let alternate;
  return {
    ...song,
    get b() {
      return (alternate ??= replaceClip(song.a, song));
    },
  };
});

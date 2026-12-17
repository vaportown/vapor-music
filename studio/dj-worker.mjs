// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {loadLevels} from '../audio/calibration.mjs';
import {performanceFor} from './core.mjs';
import {parseSet} from '../compose/set.mjs';
import {createStream} from '../audio/stream.mjs';
import {noteCache} from '../audio/mixer.mjs';

// Each deck owns a worker. A separate, short-lived instance validates an
// incoming set. Writing eight scores must never stall a sounding deck.
let stream;
self.onmessage = ({data}) => {
  if (data.type === 'levels') return loadLevels(data.data);
  if (data.type === 'set') {
    try {
      self.postMessage(parseSet(data.raw, data.id, data.after));
    } catch (error) {
      self.postMessage({error: error.message});
    }
    return;
  }
  // The deck requests extra audio for the chosen transition. A parked
  // deck only needs the ordinary playback window.
  stream ??= createStream((msg, transfer) => self.postMessage(msg, transfer ?? []), {
    compile: performanceFor, cache: noteCache(48),
  });
  stream.handle(data);
};

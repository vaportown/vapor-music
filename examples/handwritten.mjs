// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createBar} from 'vapor-music/sound';

// The same plain data can be passed to the score entry's MIDI writer.
export function handwritten() {
  return [0, 1].map(number => createBar({
    number, title: 'Two lanterns', qpm: 88, meter: [3,4],
    notes: [
      {voice: 3, instrument: 'muted-synth-bass', at: 0, length: 2.85,
        pitch: number ? 43 : 48, velocity: 60},
      ...[0, .75, 1.5, 2.5].map((at, i) => ({
        voice: 4, instrument: 'celestial-harp', at, length: .4,
        pitch: (number ? [62,67,71,67] : [60,64,67,64])[i], velocity: 57, room: .18
      }))
    ]
  }));
}

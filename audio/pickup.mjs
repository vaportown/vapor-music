// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {isTransitionPlan} from '../track/dj-contract.mjs';
import {pickupPhrase} from '../track/pickup.mjs';
import {createRenderer} from './mixer.mjs';

// Render in the incoming worker before opening the unmodified full score.
// Move the strikes to the outgoing grid. Resampling stereo PCM would
// transpose every cymbal and bring both kick drums into the same bar.
export function renderPickup(performance, cue, rate, cache) {
  if (!isTransitionPlan(cue) || cue.strategy !== 'pickup') throw new RangeError('Invalid drum pickup');
  const phrase = pickupPhrase(performance, cue);
  if (!phrase) throw new RangeError('The incoming score has no matching drum phrase');
  const {section, at, span, hits} = phrase;
  const {duration, pickupBars} = cue;
  const tempo = pickupBars * 240 / duration;
  const scale = duration / span;
  const events = hits.map(e => {
    const t = Math.max(0, e.t - at) * scale;
    return {...e, section:0, t, beat:t * tempo / 60, d:e.d * scale};
  });
  const bar = {...section, index:0, start:0, startBar:0, startBeat:0, end:duration,
    tempo, bars:pickupBars, into:null, chords:[]};
  const performanceBefore = {...performance, seconds:duration, beats:pickupBars * 4, sections:[bar], events};
  const print = createRenderer(performanceBefore,{rate, cache, tail:0});
  const frames = Math.round(duration * rate);
  const [left,right] = print.render(frames);
  // Release the last stroke before the first full-band frame.
  const fade = Math.round(.014 * rate);
  for (let i=0; i<fade; i++) {
    const g = .5 - .5 * Math.cos(Math.PI * i / fade);
    left[frames-1-i] *= g;
    right[frames-1-i] *= g;
  }
  return {at:cue.incomingAt - frames / rate, left, right, levels:print.levels(), pickup:true};
}

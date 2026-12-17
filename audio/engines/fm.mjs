// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {electricFrames, electricKeys} from './electric.mjs';
import {adsr, clamp, sine} from '../dsp.mjs';

// Frequency modulation in carrier–modulator pairs. Each pair has its own
// amplitude envelope and an index that decays, which is what makes an
// electric piano bark and then sing, or a bell ring down to one partial.
export const defaults = Object.freeze({
  pairs: [{ratio: 1, mod: 1, index: 1.2, indexDecay: .3, indexFloor: .15, level: 1, env: {a: .003, d: 1.2, s: 0, r: .25}}],
  velIndex: .8, velAmp: .65, feedback: 0, stereoDetune: 0
});

const releaseTime = pairs => Math.max(...pairs.map(pair => pair.env?.r ?? .25));
const frames = (held, release, rate) => Math.ceil((held + release * 1.6 + .02) * rate);

export function maxFrames(patch, note, rate) {
  const release = releaseTime(patch.pairs ?? defaults.pairs);
  return patch.electric === 'reed' ? electricFrames(note.dur, release, rate) : frames(note.dur, release, rate);
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const release = releaseTime(p.pairs);
  if (p.electric === 'reed') return electricKeys(p, note, rate, note.dur, release);
  const longest = Math.max(...p.pairs.map(pair => (pair.env?.s ?? 0) > 0 ? note.dur : Math.min(note.dur, (pair.env?.d ?? 1) * 2.2 + (pair.env?.a ?? 0))));
  const count = frames(longest, release, rate);
  const stereo = p.stereoDetune > 0;
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  const velIndex = 1 - p.velIndex + p.velIndex * (note.vel / .7), velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const norm = 1 / Math.max(1, p.pairs.reduce((sum, pair) => sum + (pair.level ?? 1), 0));
  for (const pair of p.pairs) {
    const env = adsr(pair.env ?? defaults.pairs[0].env, note.dur);
    const carrier = note.hz * pair.ratio * (pair.detune ? 2 ** (pair.detune / 1200) : 1);
    if (carrier > rate * .45) continue;
    // Keep the highest sideband under Nyquist as the keyboard climbs.
    const ceiling = Math.max(0, (rate * .45 - carrier) / Math.max(1, note.hz * pair.mod));
    const peak = Math.min(ceiling, pair.index * velIndex);
    const floor = Math.min(ceiling, pair.index * (pair.indexFloor ?? .15));
    const decay = Math.max(.005, pair.indexDecay ?? .3), level = (pair.level ?? 1) * norm * velGain;
    for (let channel = 0; channel < (stereo ? 2 : 1); channel++) {
      const out = channel ? right : left;
      const spread = stereo ? 2 ** ((channel ? 1 : -1) * p.stereoDetune / 2400) : 1;
      const cStep = carrier * spread / rate, mStep = note.hz * pair.mod * spread / rate;
      let cPhase = 0, mPhase = 0, last = 0;
      for (let i = 0; i < count; i++) {
        const t = i / rate, index = floor + (peak - floor) * Math.exp(-t / decay);
        const modulator = sine(mPhase + (p.feedback ? p.feedback * last : 0));
        last = modulator;
        out[i] += level * env(t) * sine(cPhase + index * modulator / 6.2832);
        cPhase += cStep; mPhase += mStep;
        if (cPhase >= 1) cPhase -= 1;
        if (mPhase >= 1) mPhase -= 1;
      }
    }
  }
  return stereo ? [left, right] : left;
}

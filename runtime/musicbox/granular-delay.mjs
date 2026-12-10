// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor} from './forms.mjs';

const memory = 1.4, headCount = 4;
const motions = ['repeat', 'lift', 'reverse'];

// Each head reads the captured instrument at rate 1 - d(delayTime)/dt.
// A retreating head really traverses the live attack backwards. Positive
// rates travel through the same input at the original or a shifted pitch.
export function grainCloud(gesture, qpm, available, percussion = false) {
  if (!gesture || !motions.includes(gesture.motion) || !(gesture.amount > 0)) return [];
  const r = randomFor(gesture.seed, 'moving delay heads');
  const capture = clamp(available, .022, percussion ? .084 : .19);
  const window = percussion ? .038 + r() * .020 : .085 + r() * .047;
  let output = clamp(60 / qpm * (.45 + r() * .18), .24, .66);
  const grains = [], count = 4 + Math.floor(r() * 3);
  const side = r() < .5 ? -1 : 1;
  for (let i = 0; i < count; i++) {
    const speed = gesture.motion === 'reverse' ? -(.84 + r() * .29) :
      gesture.motion === 'lift' ? [1, 1.25, 1.5, 1.25][i % 4] : .96 + r() * .085;
    const length = Math.min(window * (.85 + .22 * r()), (capture - .003) / Math.abs(speed));
    const span = length * Math.abs(speed);
    const slack = Math.max(0, capture - span - .002);
    const read = .001 + r() * Math.min(slack, percussion ? .009 : slack) + (speed < 0 ? span : 0);
    grains.push({at: output, length, read, speed, pan: side * (i % 2 ? -1 : 1) * (.20 + .38 * r()),
      gain: clamp(gesture.amount, 0, 1) * (percussion ? .50 : .36) * (.84 ** i)});
    output += length * (.57 + .115 * r());
  }
  return grains;
}

const windowShape = Array.from({length: 9}, (_, i) => Math.sin(Math.PI * i / 8) ** 2);

export function createGrainDelay(ctx, destination) {
  const input = ctx.createGain();
  const high = ctx.createBiquadFilter(), low = ctx.createBiquadFilter();
  high.type = 'highpass'; high.frequency.value = 230; high.Q.value = -.7;
  low.type = 'lowpass'; low.frequency.value = 3450; low.Q.value = -.7;
  high.connect(low).connect(destination);
  const heads = Array.from({length: headCount}, () => {
    const delay = ctx.createDelay(memory), window = ctx.createGain();
    const stereo = ctx.createStereoPanner?.() ?? ctx.createGain();
    window.gain.value = 0;
    input.connect(delay).connect(window).connect(stereo).connect(high);
    return {delay, window, stereo, free: -Infinity};
  });
  let inputFree = -Infinity, tail = -Infinity;
  return {
    write(source, gesture, qpm, start, available, percussion = false) {
      const grains = grainCloud(gesture, qpm, available, percussion);
      if (!grains.length || start < inputFree) return;
      // One short capture at a time. An overlapping hand-authored send cannot
      // replace another note's captured transient or multiply the return gain.
      const gate = ctx.createGain(), capture = clamp(available, .022, percussion ? .084 : .19);
      gate.gain.value = 0;
      gate.gain.setValueAtTime(1, start);
      gate.gain.setValueAtTime(1, start + capture - .003);
      gate.gain.linearRampToValueAtTime(0, start + capture);
      source.connect(gate).connect(input);
      inputFree = start + capture;
      for (const g of grains) {
        const at = start + g.at, end = at + g.length;
        const head = heads.find(h => h.free <= at - .001);
        if (!head) continue;
        const delay = g.at - g.read;
        head.delay.delayTime.setValueAtTime(delay, at);
        head.delay.delayTime.linearRampToValueAtTime(delay + g.length * (1 - g.speed), end);
        head.stereo.pan?.setValueAtTime(g.pan, at);
        head.window.gain.setValueAtTime(0, at);
        for (let j = 1; j <= 8; j++)
          head.window.gain.linearRampToValueAtTime(j === 8 ? 0 : g.gain * windowShape[j], at + j * g.length / 8);
        head.free = end;
        tail = Math.max(tail, end + .18);
      }
      return gate;
    },
    get end() { return tail; },
    get headCount() { return heads.length; },
    close() {
      input.disconnect(); high.disconnect(); low.disconnect();
      for (const head of heads) {
        head.delay.disconnect(); head.window.disconnect(); head.stereo.disconnect();
      }
      heads.length = 0;
    }
  };
}

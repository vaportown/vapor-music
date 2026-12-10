// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, dbToGain, delayLine, noiseSource, section, sine, svf, tau} from './dsp.mjs';
import {table} from '../track/table.mjs';

// Effects. Every processor works on a pair of buffers in place, a block at a
// time, and takes its amounts fresh on each block so a score can sweep them.
//
// Three kinds live here:
//   inserts  sit on one part, in a fixed order (see `insertOrder`)
//   buses    are shared rooms a part sends to: space (reverb), echo (delay), cloud (grains)
//   master   is the last stage on the whole mix

/**
 * The effect words a part can carry, in the order they are applied. `args`
 * documents what the numbers mean; the docs page and the skill are generated
 * from this table, so a new effect is one entry here and one processor below.
 */
export const insertOrder = Object.freeze([
  {name: 'hp', args: 'Hz', about: 'high-pass filter; removes everything below'},
  {name: 'lp', args: 'Hz_resonance', about: 'low-pass filter; closes the top. Sweep it with lp300~8000'},
  {name: 'lo', args: 'dB', about: 'low shelf at 200 Hz'},
  {name: 'mid', args: 'dB', about: 'bell at 1 kHz'},
  {name: 'hi', args: 'dB', about: 'high shelf at 5 kHz'},
  {name: 'tone', args: '-100..100', about: 'tilt: negative is darker and warmer, positive brighter and thinner'},
  {name: 'drive', args: '0..100', about: 'saturation, from tape warmth to fuzz'},
  {name: 'crush', args: '0..100', about: 'bit and sample-rate reduction'},
  {name: 'comp', args: '0..100', about: 'compression; evens out a dynamic part'},
  {name: 'cho', args: '0..100', about: 'chorus; thickens and widens'},
  {name: 'pha', args: '0..100', about: 'phaser; slow swirling notches'},
  {name: 'fla', args: '0..100', about: 'flanger; metallic jet sweep'},
  {name: 'rotary', args: '0..100', about: 'rotating speaker'},
  {name: 'wow', args: '0..100', about: 'tape pitch drift and flutter'},
  {name: 'trem', args: 'depth_division', about: 'tremolo locked to the beat; trem40_8 pulses in eighths'},
  {name: 'stut', args: 'division_depth', about: 'rhythmic gate; stut16 chops a held sound into sixteenths'},
  {name: 'apan', args: 'depth_bars', about: 'auto-pan; apan60_2 crosses the stereo field every two bars'},
  {name: 'duck', args: 'depth_division', about: 'ducks under the kick (sidechain pump); duck50_4 pumps on every beat even with no kick'},
  {name: 'wide', args: '0..200', about: 'stereo width; 0 is mono, 100 unchanged'},
  {name: 'pan', args: '-100..100', about: 'position, left to right'},
  {name: 'vol', args: 'dB', about: 'level offset after automatic balancing'},
  {name: 'rev', args: '0..100', about: 'send to the space (reverb)'},
  {name: 'dly', args: '0..100', about: 'send to the echo (tempo delay)'},
  {name: 'grain', args: '0..100', about: 'send to the cloud (granular smear)'}
]);
export const insertNames = new Set(insertOrder.map(entry => entry.name));

const lfo = phase => sine(phase);
const cosPhase = phase => sine(phase + .25);

function makeFilter(rate, mode) {
  const filters = [svf(rate), svf(rate)];
  return (L, R, n, hz, resonance = 0) => {
    filters[0].set(hz, resonance); filters[1].set(hz, resonance);
    for (let i = 0; i < n; i++) {
      filters[0].run(L[i]); filters[1].run(R[i]);
      L[i] = filters[0][mode]; R[i] = filters[1][mode];
    }
  };
}
function makeShelf(rate, type, hz, q = .7) {
  const sections = [section(biquad(type, hz, rate, q, 0)), section(biquad(type, hz, rate, q, 0))];
  let last = null;
  return (L, R, n, gainDb) => {
    if (gainDb !== last) { const c = biquad(type, hz, rate, q, gainDb); sections[0].set(c); sections[1].set(c); last = gainDb; }
    for (let i = 0; i < n; i++) { L[i] = sections[0].run(L[i]); R[i] = sections[1].run(R[i]); }
  };
}
function makeDrive() {
  let dcL = 0, dcR = 0, pL = 0, pR = 0;
  return (L, R, n, amount) => {
    const a = clamp(amount / 100, 0, 1), gain = 1 + a * a * 24 + a * 2, bias = .12 * a, norm = 1 / Math.tanh(Math.min(gain, 3) * .7) * .7;
    const out = 1 / (1 + a * 3.4);                         // keep the level roughly where it was; drive changes tone, not volume
    for (let i = 0; i < n; i++) {
      const l = Math.tanh(L[i] * gain + bias) * norm, r = Math.tanh(R[i] * gain + bias) * norm;
      // Remove the offset the bias introduces.
      dcL = l - pL + .995 * dcL; pL = l; dcR = r - pR + .995 * dcR; pR = r;
      L[i] = dcL * out; R[i] = dcR * out;
    }
  };
}
function makeCrush() {
  let holdL = 0, holdR = 0, count = 0;
  return (L, R, n, amount) => {
    const a = clamp(amount / 100, 0, 1), levels = 2 ** (14 - 10.5 * a), every = 1 + Math.round(a * a * 22);
    for (let i = 0; i < n; i++) {
      if (count++ % every === 0) { holdL = Math.round(L[i] * levels) / levels; holdR = Math.round(R[i] * levels) / levels; }
      L[i] = holdL; R[i] = holdR;
    }
  };
}
function makeComp(rate, {attack = .008, release = .14} = {}) {
  let envelope = 0;
  const up = Math.exp(-1 / (attack * rate)), down = Math.exp(-1 / (release * rate));
  return (L, R, n, amount, thresholdDb = null, ratio = null) => {
    const a = clamp(amount / 100, 0, 1), threshold = dbToGain(thresholdDb ?? -10 - 20 * a), slope = 1 - 1 / (ratio ?? 1.5 + 4.5 * a);
    const makeup = dbToGain((thresholdDb ?? -10 - 20 * a) * -slope * .45);
    let i = 0;
    for (; i + 8 <= n; i += 8) {
      let g0;
      {
        const al = L[i] < 0 ? -L[i] : L[i], ar = R[i] < 0 ? -R[i] : R[i], level = al > ar ? al : ar;
        envelope = level > envelope ? level + (envelope - level) * up : level + (envelope - level) * down;
        g0 = envelope > threshold ? (threshold / envelope) ** slope * makeup : makeup;
        L[i] *= g0; R[i] *= g0;
      }
      for (let k = 1; k < 7; k++) {
        const j = i + k, al = L[j] < 0 ? -L[j] : L[j], ar = R[j] < 0 ? -R[j] : R[j], level = al > ar ? al : ar;
        envelope = level > envelope ? level + (envelope - level) * up : level + (envelope - level) * down;
      }
      const j7 = i + 7, al7 = L[j7] < 0 ? -L[j7] : L[j7], ar7 = R[j7] < 0 ? -R[j7] : R[j7], level7 = al7 > ar7 ? al7 : ar7;
      envelope = level7 > envelope ? level7 + (envelope - level7) * up : level7 + (envelope - level7) * down;
      const g7 = envelope > threshold ? (threshold / envelope) ** slope * makeup : makeup;
      const step = (g7 - g0) / 7;
      let g = g0;
      for (let k = 1; k < 8; k++) { g += step; L[i + k] *= g; R[i + k] *= g; }
    }
    for (; i < n; i++) {
      const level = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      envelope = level > envelope ? level + (envelope - level) * up : level + (envelope - level) * down;
      const gain = envelope > threshold ? (threshold / envelope) ** slope * makeup : makeup;
      L[i] *= gain; R[i] *= gain;
    }
  };
}
// Ensemble chorus: three delay taps per side, each swept by a slow and a fast LFO set a third of a
// cycle apart, with the right side's taps in between the left's, so the copies never move together
// and the image widens without a wobble in the middle. The copies lose their lows, which stay centred.
function makeChorus(rate) {
  const len = 1 << Math.ceil(Math.log2(Math.max(4, rate * .04 + 2))), mask = len - 1;
  const d0 = new Float32Array(len), d1 = new Float32Array(len);
  const start = new Float64Array(6), step = new Float64Array(6);
  let w = 0, lowL = 0, lowR = 0;
  const low = 1 - Math.exp(-tau * 180 / rate), ms = rate / 1000;
  const taps = (t, a, out, k) => {
    const centre = (8 + 2.5 * k) * ms, slow = (1.1 + 2.2 * a) * ms, fast = (.08 + .12 * a) * ms;
    return centre + slow * lfo(t * .43 + k / 6) + fast * lfo(t * 5.1 + k * .37 + .2);
  };
  let cell = -1, a = 0;
  return (L, R, n, amount, ctx) => {
    a = clamp(amount / 100, 0, 1);
    const wet = .42 * a, dry = 1 - wet * .45, first = Math.round(ctx.time * rate);
    for (let i = 0; i < n; i++) {
      // The sweeps are worked out every 32 samples of track time and drawn straight between, so
      // however the track is cut into blocks every sample comes out the same.
      const clock = first + i, at = clock & 31;
      if (at === 0 || i === 0) {
        cell = clock - at;
        for (let k = 0; k < 6; k++) { start[k] = taps(cell / rate, a, null, k); step[k] = (taps((cell + 32) / rate, a, null, k) - start[k]) / 32; }
      }
      d0[w] = L[i]; d1[w] = R[i];
      let l = 0, r = 0;
      for (let k = 0; k < 6; k++) {
        const pos = w - (start[k] + step[k] * at), idx = Math.floor(pos), f = pos - idx;
        const line = k & 1 ? d1 : d0, x = line[idx & mask] + (line[(idx + 1) & mask] - line[idx & mask]) * f;
        if (k & 1) r += x; else l += x;
      }
      w = (w + 1) & mask;
      lowL += low * (l - lowL); lowR += low * (r - lowR);
      L[i] = L[i] * dry + (l - lowL) * wet; R[i] = R[i] * dry + (r - lowR) * wet;
    }
  };
}
function makePhaser(rate) {
  const state = [new Float32Array(6), new Float32Array(6)], feedback = [0, 0];
  let phase = 0;
  return (L, R, n, amount, ctx) => {
    const a = clamp(amount / 100, 0, 1), wet = .5 * Math.min(1, a * 1.6), fb = .25 + .5 * a, step = (.12 + .5 * a) / rate;
    phase = ctx.time * step * rate % 1;
    for (let i = 0; i < n; i++) {
      phase += step;
      if (phase >= 1) phase -= 1;
      for (let ch = 0; ch < 2; ch++) {
        const hz = 380 * 2 ** (2.3 * (.5 + .5 * lfo(phase + ch * .21))), g = Math.tan(Math.PI * hz / rate), c = (g - 1) / (g + 1);
        const input = ch ? R[i] : L[i];
        let x = input + feedback[ch] * fb;
        const z = state[ch];
        for (let s = 0; s < 6; s++) { const y = c * x + z[s]; z[s] = x - c * y; x = y; }
        feedback[ch] = x;
        const out = input * (1 - wet * .3) + x * wet;
        if (ch) R[i] = out; else L[i] = out;
      }
    }
  };
}
function makeFlanger(rate) {
  const lines = [delayLine(rate * .02), delayLine(rate * .02)], feedback = [0, 0];
  let phase = 0;
  return (L, R, n, amount, ctx) => {
    const a = clamp(amount / 100, 0, 1), wet = .5 * Math.min(1, a * 1.5), fb = .35 + .5 * a, step = .18 / rate;
    phase = ctx.time * .18 % 1;
    for (let i = 0; i < n; i++) {
      phase += step;
      if (phase >= 1) phase -= 1;
      for (let ch = 0; ch < 2; ch++) {
        const input = ch ? R[i] : L[i];
        lines[ch].write(input + feedback[ch] * fb);
        const y = lines[ch].read(rate * (.0006 + .0042 * (.5 + .5 * lfo(phase + ch * .25))));
        feedback[ch] = y;
        if (ch) R[i] = input + y * wet; else L[i] = input + y * wet;
      }
    }
  };
}
function makeRotary(rate) {
  const lines = [delayLine(rate * .01), delayLine(rate * .01)];
  let phase = 0, drum = 0;
  return (L, R, n, amount, ctx) => {
    const a = clamp(amount / 100, 0, 1), fast = a > .6, hornStep = (fast ? 6.6 : .85) / rate, drumStep = (fast ? 5.7 : .7) / rate;
    const depth = (.15 + .35 * a) * rate / 1000;
    phase = ctx.time * hornStep * rate % 1; drum = ctx.time * drumStep * rate % 1;
    for (let i = 0; i < n; i++) {
      phase += hornStep; drum += drumStep;
      if (phase >= 1) phase -= 1;
      if (drum >= 1) drum -= 1;
      const mono = (L[i] + R[i]) * .5;
      lines[0].write(mono); lines[1].write(mono);
      const s = lfo(phase), low = 1 + .12 * a * lfo(drum);
      const l = lines[0].read(rate * .0012 + depth * s) * (1 + .3 * a * lfo(phase + .25)) * low;
      const r = lines[1].read(rate * .0012 - depth * s) * (1 - .3 * a * lfo(phase + .25)) * low;
      L[i] = l; R[i] = r;
    }
  };
}
function makeWow(rate, seed = 5) {
  const lines = [delayLine(rate * .03), delayLine(rate * .03)], noise = noiseSource(seed);
  // The slow drift is a function of time, not of how many samples have passed through, so a slice
  // rendered on its own is the same as that slice of a whole render.
  const phases = [noise(), noise()], drift = t => .034 * Math.sin(tau * (t * .21 + phases[0])) + .022 * Math.sin(tau * (t * .57 + phases[1]));
  let slow = 0, fast = 0, clock = 0;
  return (L, R, n, amount, ctx) => {
    const a = clamp(amount / 100, 0, 1), depth = a * a * 2.4 * rate / 1000 + a * .25 * rate / 1000;
    if (ctx) { slow = ctx.time * .43 % 1; fast = ctx.time * 6.3 % 1; clock = ctx.time; }
    const wander0 = drift(clock), wanderStep = (drift(clock + n / rate) - wander0) / Math.max(1, n);
    clock += n / rate;
    for (let i = 0; i < n; i++) {
      slow += .43 / rate; fast += 6.3 / rate;
      if (slow >= 1) slow -= 1;
      if (fast >= 1) fast -= 1;
      const delay = rate * .008 + depth * (lfo(slow) + .12 * lfo(fast) + wander0 + wanderStep * i);
      lines[0].write(L[i]); lines[1].write(R[i]);
      L[i] = lines[0].read(delay); R[i] = lines[1].read(delay);
    }
  };
}
/** Processors that follow the beat take `beat` (position at block start, in quarter notes) and `beatStep` (per sample). */
function makeTremolo() {
  return (L, R, n, depth, division, ctx) => {
    const d = clamp(depth / 100, 0, 1), per = (division || 8) / 4;
    for (let i = 0; i < n; i++) {
      const gain = 1 - d * (.5 - .5 * cosPhase((ctx.beat + i * ctx.beatStep) * per));
      L[i] *= gain; R[i] *= gain;
    }
  };
}
function makeStutter(rate) {
  let level = 1;
  const smooth = Math.exp(-1 / (.003 * rate));
  return (L, R, n, division, depth, ctx) => {
    const d = clamp((depth ?? 100) / 100, 0, 1), per = (division || 16) / 4;
    for (let i = 0; i < n; i++) {
      const position = (ctx.beat + i * ctx.beatStep) * per, open = position - Math.floor(position) < .5 ? 1 : 1 - d;
      level = open + (level - open) * smooth;
      L[i] *= level; R[i] *= level;
    }
  };
}
function makeAutoPan() {
  return (L, R, n, depth, bars, ctx) => {
    const d = clamp(depth / 100, 0, 1), per = 1 / ((bars || 2) * ctx.beatsPerBar);
    for (let i = 0; i < n; i++) {
      const x = d * sine((ctx.beat + i * ctx.beatStep) * per), mono = (L[i] + R[i]) * .5;
      // Move the centre image and leave the width alone.
      L[i] = L[i] - mono * x; R[i] = R[i] + mono * x;
    }
  };
}
// How far down a ducked part is, 0–1, `since` seconds after the kick: down within 4 ms, held a moment,
// then back up along a half cosine that lands as the next beat arrives, so the swell has no corner.
function duckShape(since, recover) {
  if (since < 0 || since >= recover) return 0;
  if (since < .004) return since * 250;
  const x = (since - .004) / (recover - .004);
  return x < .08 ? 1 : .5 + .5 * Math.cos(Math.PI * (x - .08) / .92);
}
/** Sidechain: each kick (or grid beat) pushes the part down, and it swells back before the next. */
function makeDuck(rate) {
  let level = 1;
  const invRate = 1 / rate;
  return (L, R, n, depth, division, ctx) => {
    const d = clamp(depth / 100, 0, 1) * .88, recover = Math.max(.1, ctx.secondsPerBeat * .8);
    if (division) {
      const div4 = division / 4, scale = ctx.secondsPerBeat / div4, grid = Math.min(recover, scale * .95);
      for (let i = 0; i < n; i++) {
        const p = (ctx.beat + i * ctx.beatStep) * div4;
        const since = (p - Math.floor(p)) * scale;
        const target = 1 - d * duckShape(since, grid);
        level += (target - level) * .02;
        L[i] *= level; R[i] *= level;
      }
    } else {
      const t0 = ctx.time, nextKick = ctx.nextKick, lastKick = ctx.lastKick;
      for (let i = 0; i < n; i++) {
        const t = t0 + i * invRate;
        const since = t >= nextKick ? t - nextKick : t - lastKick;
        const target = 1 - d * duckShape(since, recover);
        level += (target - level) * .02;
        L[i] *= level; R[i] *= level;
      }
    }
  };
}

/** The insert chain for one part. `values(name)` returns the current argument list for an effect word, or null. */
export function createInserts(rate, seed = 1) {
  const made = {};
  const get = (name, factory) => made[name] ??= factory();
  return {
    /** Process a block in place. Returns the three send amounts. */
    process(L, R, n, value, ctx) {
      let v;
      if ((v = value('hp')) && v[0] > 20) get('hp', () => makeFilter(rate, 'high'))(L, R, n, v[0]);
      if ((v = value('lp')) && v[0] < 19000) get('lp', () => makeFilter(rate, 'low'))(L, R, n, v[0], (v[1] ?? 0) / 100);
      if ((v = value('lo')) && v[0]) get('lo', () => makeShelf(rate, 'lowshelf', 200))(L, R, n, clamp(v[0], -24, 18));
      if ((v = value('mid')) && v[0]) get('mid', () => makeShelf(rate, 'peak', 1000, .9))(L, R, n, clamp(v[0], -24, 18));
      if ((v = value('hi')) && v[0]) get('hi', () => makeShelf(rate, 'highshelf', 5000))(L, R, n, clamp(v[0], -24, 18));
      if ((v = value('tone')) && v[0]) {
        const tilt = clamp(v[0], -100, 100) * .08;
        get('toneLow', () => makeShelf(rate, 'lowshelf', 300))(L, R, n, -tilt);
        get('toneHigh', () => makeShelf(rate, 'highshelf', 2400))(L, R, n, tilt);
      }
      if ((v = value('drive')) && v[0] > 0) get('drive', makeDrive)(L, R, n, v[0]);
      if ((v = value('crush')) && v[0] > 0) get('crush', makeCrush)(L, R, n, v[0]);
      if ((v = value('comp')) && v[0] > 0) get('comp', () => makeComp(rate))(L, R, n, v[0]);
      if ((v = value('cho')) && v[0] > 0) get('cho', () => makeChorus(rate))(L, R, n, v[0], ctx);
      if ((v = value('pha')) && v[0] > 0) get('pha', () => makePhaser(rate))(L, R, n, v[0], ctx);
      if ((v = value('fla')) && v[0] > 0) get('fla', () => makeFlanger(rate))(L, R, n, v[0], ctx);
      if ((v = value('rotary')) && v[0] > 0) get('rotary', () => makeRotary(rate))(L, R, n, v[0], ctx);
      if ((v = value('wow')) && v[0] > 0) get('wow', () => makeWow(rate, seed))(L, R, n, v[0], ctx);
      if ((v = value('trem')) && v[0] > 0) get('trem', makeTremolo)(L, R, n, v[0], v[1], ctx);
      if ((v = value('stut')) && v[0] > 0) get('stut', () => makeStutter(rate))(L, R, n, v[0], v[1], ctx);
      if ((v = value('apan')) && v[0] > 0) get('apan', makeAutoPan)(L, R, n, v[0], v[1], ctx);
      if ((v = value('duck')) && v[0] > 0) get('duck', () => makeDuck(rate))(L, R, n, v[0], v[1], ctx);
      const wide = value('wide')?.[0], pan = clamp((value('pan')?.[0] ?? 0) / 100, -1, 1);
      if ((wide !== undefined && wide !== 100) || pan) {
        const w = clamp((wide ?? 100) / 100, 0, 2), gl = pan > 0 ? 1 - pan : 1, gr = pan < 0 ? 1 + pan : 1;
        for (let i = 0; i < n; i++) {
          const mid = (L[i] + R[i]) * .5, side = (L[i] - R[i]) * .5 * w;
          L[i] = (mid + side) * gl + (pan < 0 ? (mid - side) * -pan * .5 : 0);
          R[i] = (mid - side) * gr + (pan > 0 ? (mid + side) * pan * .5 : 0);
        }
      }
    }
  };
}

/** The words each bus setting understands. */
export const busWords = table({
  space: ['size', 'decay', 'damp', 'pre', 'mod', 'shim', 'lo'],
  echo: ['fb', 'tone', 'ping', 'wow', 'lo', 'rev'],
  cloud: ['size', 'dens', 'scatter', 'pitch', 'mix', 'fb', 'spread', 'rev'],
  master: ['glue', 'sat', 'air', 'low', 'wide', 'tape', 'ceil', 'gain']
});

// ------------------------------------------------------------------ space

export const spaces = table({
  room: {size: 22, decay: 6, damp: 55, pre: 4, mod: 10, early: 70, about: 'a small dry room; glue without a tail'},
  studio: {size: 35, decay: 10, damp: 45, pre: 8, mod: 15, early: 55, about: 'a tight live room'},
  plate: {size: 48, decay: 17, damp: 28, pre: 10, mod: 25, early: 0, about: 'bright, dense and smooth; vocals, snares, synth pop'},
  hall: {size: 80, decay: 28, damp: 45, pre: 24, mod: 30, early: 35, about: 'a concert hall; the default'},
  cathedral: {size: 100, decay: 60, damp: 50, pre: 40, mod: 35, early: 30, about: 'very long stone tail; ambient and choral'},
  dark: {size: 85, decay: 34, damp: 82, pre: 20, mod: 30, early: 30, about: 'a long tail with no top; dub, lo-fi, deep house'},
  shimmer: {size: 90, decay: 48, damp: 35, pre: 20, mod: 45, early: 20, shim: 45, about: 'a hall whose tail climbs an octave; ambient, post-rock'},
  bloom: {size: 95, decay: 80, damp: 60, pre: 60, mod: 60, early: 10, about: 'a slow swelling wash that all but freezes; drones'}
});

// Pitch shifter for the shimmer: two read heads sweep through a short delay at the shifted speed,
// each faded in and out with an equal-power window so the seam between grains is not heard as a flutter.
// The heads' position is a function of track time, so a render cut into any blocks, or resumed after
// the room has gone quiet, places every grain at the same sample.
function pitchShifter(rate, ratio, seconds = .085) {
  const window = Math.round(rate * seconds), line = delayLine(window * 2 + 8);
  return {
    run(x, clock) {
      line.write(x);
      const position = ((clock * (1 - ratio)) % window + window) % window;     // delay shrinks when shifting up
      const second = (position + window / 2) % window;
      return line.read(position + 2) * sine(position / window * .5) + line.read(second + 2) * sine(second / window * .5);
    },
    clear() { line.clear(); }
  };
}

const isPrime = n => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return n > 1; };
const nearestPrime = n => { for (let d = 0; ; d++) { if (isPrime(n + d)) return n + d; if (isPrime(n - d)) return n - d; } };
// Damping for one feedback line: a one-pole low-pass whose loss at `hz` makes the high end die in `highT60` while the lows take `t60`.
function lineDamping(length, t60, highT60, hz, rate) {
  const g = 10 ** (-3 * length / (t60 * rate)), r = 10 ** (-3 * length / (highT60 * rate)) / g;
  if (r >= .9999) return [g, 0];
  const c = Math.cos(tau * hz / rate), r2 = r * r, k = 1 - r2 * c, q = 1 - r2;
  return [g, (k - Math.sqrt(Math.max(0, k * k - q * q))) / q];
}

/**
 * The shared room. Sound sent here passes a pre-delay, a cluster of early reflections and four
 * all-pass diffusers into eight feedback delay lines of prime lengths, mixed by a Hadamard matrix
 * so every line feeds every other. Each line loses its highs faster than its lows, and each line's
 * length drifts slowly on its own LFO, so the tail is dense and smooth instead of ringing at fixed pitches.
 */
export function createSpace(rate, settings = {}) {
  const type = spaces[settings.type] ?? spaces.hall;
  const s = {...type, ...settings};
  const size = clamp(s.size / 100, .05, 1.2), t60 = clamp(s.decay / 10, .15, 30), damp = clamp(s.damp / 100, 0, .98);
  const pow2 = samples => 1 << Math.ceil(Math.log2(Math.max(4, samples + 2)));
  const scale = (.5 + 1.1 * size) * rate / 1000;
  const base = Int32Array.from([29.7, 34.3, 39.1, 43.7, 48.9, 54.1, 60.7, 67.3], ms => nearestPrime(Math.round(ms * scale)));
  const modDepth = clamp(s.mod / 100, 0, 1) * 11 * rate / 44100;
  // Every delay here shares one write position; each line has a power-of-two slice of one buffer.
  const T = pow2(base[7] + modDepth * 2 + 4), tMask = T - 1, tank = new Float32Array(8 * T);
  // Highs decay over a fraction of the tail that shrinks as the room gets more damped.
  const highT60 = t60 * clamp(.03 + .6 * (1 - damp) ** 1.5, .03, 1);
  const damping = Array.from(base, length => lineDamping(length, t60, highT60, 6000, rate));
  const gains = Float64Array.from(damping, d => d[0]), poles = Float64Array.from(damping, d => d[1]), lowpass = new Float64Array(8);
  const rates = [.11, .17, .23, .29, .37, .43, .53, .61].map(hz => hz * (.6 + .8 * clamp(s.mod / 100, 0, 1)));
  const offsets = new Float64Array(8), steps = new Float64Array(8);
  // Pre-delay, then early reflections tapped from the same line: sparse, panned and falling away over about 70 ms of a large room.
  const P = pow2(rate * .4), pMask = P - 1, preL = new Float32Array(P), preR = new Float32Array(P);
  const preDelay = Math.round(clamp(s.pre, 0, 240) * rate / 1000);
  const earlyAmount = clamp((s.early ?? 30) / 100, 0, 1), earlyScale = (.25 + .9 * size) * rate / 1000;
  const earlyMs = [[3.1, .9], [8.3, -.7], [14.9, .6], [23.3, -.45], [34.1, .32], [49.7, -.2]];
  const earlyAt = Int32Array.from(earlyMs.flatMap(([ms]) => [preDelay + Math.round(ms * earlyScale), preDelay + Math.round(ms * 1.17 * earlyScale)]));
  const earlyGain = Float64Array.from(earlyMs.flatMap(([, g], j) => [g, j % 3 ? g : -g]).map(g => g * earlyAmount * .38));
  const diffScale = (.55 + .45 * size) * rate / 29761;
  const diffusers = [[142, .72], [107, .72], [379, .62], [277, .62]];
  const diffTap = Int32Array.from(diffusers.flatMap(([len]) => [Math.round(len * diffScale), Math.round((len * 1.07 + 3) * diffScale)]));
  const diffGain = Float64Array.from(diffusers.flatMap(([, g]) => [g, g]));
  const D = pow2(Math.max(...diffTap) + 2), dMask = D - 1, diff = new Float32Array(8 * D);
  const meanLength = base.reduce((a, b) => a + b, 0) / 8, tankEnergy = 2 * t60 * rate / (13.8 * meanLength);
  const perTrip = clamp((s.shim ?? 0) / 100, 0, 1) * .7;
  const shimmer = s.shim ? [pitchShifter(rate, 2, .083), pitchShifter(rate, 2, .097)] : null, shimGain = Math.sqrt(perTrip / tankEnergy);
  const makeFeed = () => [0, 1].map(() => [section(biquad('highpass', 300, rate, .7)), section(biquad('lowpass', 4500, rate, .7))]);
  let feed = makeFeed();
  // The send loses its rumble and its sizzle before it reaches the room.
  const [cb0, cb1, cb2, ca1, ca2] = biquad('highpass', clamp(s.lo ?? 160, 20, 2000), rate, .7);
  const top = 1 - Math.exp(-tau * clamp(16000 * (1 - damp) ** .7, 2500, 16000) / rate);
  // A longer tail piles up more energy; trim it so every space returns about the same loudness.
  const level = .57 * (2.8 / t60) ** .35 * (s.shim ? Math.sqrt(1 - perTrip) : 1);
  const norm = 1 / Math.sqrt(8), wrap = Math.max(T, P, D) - 1, ys = new Float64Array(8);
  // The room may stop working once every buffer it reads from holds only near-silence: the send
  // and everything written into the lines must stay under `tiny` for longer than the longest buffer.
  const tiny = 1e-6, settle = Math.max(T, P, D) + 64;
  let w = 0, upL = 0, upR = 0, quiet = 0, asleep = false, z1L = 0, z2L = 0, z1R = 0, z2R = 0, topL = 0, topR = 0;
  const sleep = () => {
    tank.fill(0); preL.fill(0); preR.fill(0); diff.fill(0); lowpass.fill(0);
    z1L = z2L = z1R = z2R = topL = topR = upL = upR = 0;
    if (shimmer) { shimmer[0].clear(); shimmer[1].clear(); feed = makeFeed(); }
    asleep = true;
  };
  return {
    settings: s,
    /** Adds the room's answer to `inL`/`inR` into `outL`/`outR`. */
    process(inL, inR, outL, outR, n, ctx) {
      // Once the tail has died away, a silent send costs nothing; the room starts again from empty.
      let loud = false;
      for (let i = 0; i < n; i++) if (inL[i] !== 0 || inR[i] !== 0) { loud = true; break; }
      if (!loud && quiet >= settle) { if (!asleep) sleep(); return; }
      asleep = false;
      const first = Math.round((ctx ? ctx.time : 0) * rate);
      for (let i = 0; i < n; i++) {
        // Line lengths are worked out every 32 samples of track time and drawn straight between, so the result does not depend on the block size.
        const clock = first + i, at = clock & 31;
        if (at === 0 || i === 0) {
          const cell = clock - at;
          for (let k = 0; k < 8; k++) {
            const a = modDepth * (1 + sine(cell / rate * rates[k] + k * .131)), b = modDepth * (1 + sine((cell + 32) / rate * rates[k] + k * .131));
            offsets[k] = base[k] - a; steps[k] = (a - b) / 32;
          }
        }
        const xl = inL[i], xr = inR[i];
        const hl = cb0 * xl + z1L; z1L = cb1 * xl - ca1 * hl + z2L; z2L = cb2 * xl - ca2 * hl;
        const hr = cb0 * xr + z1R; z1R = cb1 * xr - ca1 * hr + z2R; z2R = cb2 * xr - ca2 * hr;
        topL += top * (hl - topL); topR += top * (hr - topR);
        const pw = w & pMask;
        preL[pw] = topL + upL * shimGain; preR[pw] = topR + upR * shimGain;
        let l = preL[(w - preDelay) & pMask], r = preR[(w - preDelay) & pMask], el = 0, er = 0;
        for (let j = 0; j < 12; j += 2) {
          el += preR[(w - earlyAt[j]) & pMask] * earlyGain[j];
          er += preL[(w - earlyAt[j + 1]) & pMask] * earlyGain[j + 1];
        }
        l += el * .7; r += er * .7;
        const dw = w & dMask;
        for (let d = 0; d < 8; d += 2) {
          const offL = d * D, offR = offL + D, gl = diffGain[d];
          const yl = diff[offL + ((w - diffTap[d]) & dMask)], vl = l + gl * yl;
          diff[offL + dw] = vl; l = yl - gl * vl;
          const yr = diff[offR + ((w - diffTap[d + 1]) & dMask)], vr = r + gl * yr;
          diff[offR + dw] = vr; r = yr - gl * vr;
        }
        const tw = w & tMask;
        for (let k = 0; k < 8; k++) {
          const pos = w - (offsets[k] + steps[k] * at), idx = Math.floor(pos), f = pos - idx, off = k * T;
          const x0 = tank[off + (idx & tMask)], x = x0 + (tank[off + ((idx + 1) & tMask)] - x0) * f;
          const lp = x + poles[k] * (lowpass[k] - x);
          lowpass[k] = lp;
          ys[k] = lp * gains[k];
        }
        const y0 = ys[0], y1 = ys[1], y2 = ys[2], y3 = ys[3], y4 = ys[4], y5 = ys[5], y6 = ys[6], y7 = ys[7];
        const wetL = (y0 + y1 - y2 - y3 + y4 + y5 - y6 - y7) * norm, wetR = (y0 - y1 + y2 - y3 - y4 + y5 - y6 + y7) * norm;
        // Fast Hadamard transform: every line feeds every other with equal energy.
        const a0 = y0 + y1, a1 = y0 - y1, a2 = y2 + y3, a3 = y2 - y3, a4 = y4 + y5, a5 = y4 - y5, a6 = y6 + y7, a7 = y6 - y7;
        const b0 = a0 + a2, b1 = a1 + a3, b2 = a0 - a2, b3 = a1 - a3, b4 = a4 + a6, b5 = a5 + a7, b6 = a4 - a6, b7 = a5 - a7;
        tank[tw] = (b0 + b4) * norm + l; tank[T + tw] = (b1 + b5) * norm + r;
        tank[2 * T + tw] = (b2 + b6) * norm - l; tank[3 * T + tw] = (b3 + b7) * norm - r;
        tank[4 * T + tw] = (b0 - b4) * norm + l; tank[5 * T + tw] = (b1 - b5) * norm - r;
        tank[6 * T + tw] = (b2 - b6) * norm - l; tank[7 * T + tw] = (b3 - b7) * norm + r;
        w++;
        if (shimmer) {
          upL = clamp(shimmer[0].run(feed[0][1].run(feed[0][0].run(wetL)), clock), -4, 4);
          upR = clamp(shimmer[1].run(feed[1][1].run(feed[1][0].run(wetR)), clock), -4, 4);
        }
        const still = Math.abs(xl) + Math.abs(xr) + Math.abs(hl) + Math.abs(hr) + Math.abs(topL) + Math.abs(topR) + Math.abs(l) + Math.abs(r)
          + Math.abs(y0) + Math.abs(y1) + Math.abs(y2) + Math.abs(y3) + Math.abs(y4) + Math.abs(y5) + Math.abs(y6) + Math.abs(y7) + Math.abs(upL) + Math.abs(upR);
        quiet = still < tiny ? quiet + 1 : 0;
        outL[i] += (wetL + el) * level; outR[i] += (wetR + er) * level;
      }
      w &= wrap;                                         // every buffer size divides the wrap, so the masked positions do not move
    }
  };
}

// ------------------------------------------------------------------- echo

/** Note-length words for delay times: 4 is a quarter, 8d a dotted eighth, 8t a triplet eighth. */
export function divisionBeats(word) {
  const match = /^(\d+)([dt]?)$/.exec(String(word));
  if (!match) return null;
  const beats = 4 / Number(match[1]);
  return match[2] === 'd' ? beats * 1.5 : match[2] === 't' ? beats * 2 / 3 : beats;
}

/**
 * Tempo echo in the manner of a tape delay: each repeat passes a band-pass and a soft saturator,
 * so it comes back darker and rounder than the last, and a short all-pass smears it a little more
 * each time round, so late repeats blur into the room. The heads wow and flutter slightly, the
 * repeats cross from side to side, and they step back while the sound feeding them is playing.
 */
export function createEcho(rate, settings = {}) {
  const s = {time: '8d', fb: 42, tone: 55, ping: true, wow: 12, lo: 180, ...settings};
  const len = 1 << Math.ceil(Math.log2(Math.max(4, rate * 3 + 2))), mask = len - 1;
  const d0 = new Float32Array(len), d1 = new Float32Array(len);
  let w = 0;
  const feedback = clamp(s.fb / 100, 0, .95), ping = Boolean(s.ping);
  const [lb0, lb1, lb2, la1, la2] = biquad('lowpass', 700 * 2 ** (clamp(s.tone, 0, 100) / 100 * 4.2), rate, .6);
  const [hb0, hb1, hb2, ha1, ha2] = biquad('highpass', s.lo, rate, .7);
  let lz1L = 0, lz2L = 0, lz1R = 0, lz2R = 0, hz1L = 0, hz2L = 0, hz1R = 0, hz2R = 0;
  const beats = divisionBeats(s.time) ?? .75, wobble = clamp(s.wow / 100, 0, 1) * rate * .0012;
  const smearL = delayLine(rate * .01), smearR = delayLine(rate * .01), smearTapL = Math.round(rate * .0047), smearTapR = Math.round(rate * .0061);
  const follow = Math.exp(-1 / (.12 * rate)), grab = Math.exp(-1 / (.004 * rate));
  const head = t => wobble * (1 + .8 * sine(t * .37) + .2 * sine(t * 3.1 + .3));
  let delay = 0, lastL = 0, lastR = 0, level = 0, quiet = 0, asleep = false, m0 = 0, mStep = 0;
  // The echo may stop working only once the whole tape holds near-silence: the send, every sample
  // written back and every repeat read must have stayed under `tiny` for the length of the tape.
  const tiny = 1e-6;
  const sleep = () => {
    d0.fill(0); d1.fill(0); smearL.clear(); smearR.clear();
    lz1L = lz2L = lz1R = lz2R = hz1L = hz2L = hz1R = hz2R = 0;
    lastL = lastR = level = 0;
    asleep = true;
  };
  return {
    settings: s,
    process(inL, inR, outL, outR, n, ctx) {
      const target = clamp(beats * ctx.secondsPerBeat * rate, 32, rate * 2.9);
      if (!delay) delay = target;
      let loud = false;
      for (let i = 0; i < n; i++) if (inL[i] !== 0 || inR[i] !== 0) { loud = true; break; }
      if (!loud && quiet >= len) {
        if (!asleep) sleep();
        delay = target + (delay - target) * .9996 ** n;   // the heads keep gliding to a new tempo while the tape is idle
        return;
      }
      asleep = false;
      const first = Math.round(ctx.time * rate);
      for (let i = 0; i < n; i++) {
        const clock = first + i, at = clock & 31;
        if (at === 0 || i === 0) { const cell = clock - at; m0 = head(cell / rate); mStep = (head((cell + 32) / rate) - m0) / 32; }
        delay += (target - delay) * .0004;               // a tempo change bends the repeats like tape
        const pos = w - 1 - (delay + m0 + mStep * at), idx = Math.floor(pos), f = pos - idx;
        const i0 = idx & mask, i1 = (idx + 1) & mask;
        const l = d0[i0] * (1 - f) + d0[i1] * f, r = d1[i0] * (1 - f) + d1[i1] * f;
        const mono = (inL[i] + inR[i]) * .5;
        // Ping-pong: the dry signal enters on the left and each repeat crosses over.
        d0[w] = ping ? mono + lastR * feedback : inL[i] + lastL * feedback;
        d1[w] = ping ? lastL * feedback : inR[i] + lastR * feedback;
        w = (w + 1) & mask;
        const ll = lb0 * l + lz1L; lz1L = lb1 * l - la1 * ll + lz2L; lz2L = lb2 * l - la2 * ll;
        const hl = hb0 * ll + hz1L; hz1L = hb1 * ll - ha1 * hl + hz2L; hz2L = hb2 * ll - ha2 * hl;
        const lr = lb0 * r + lz1R; lz1R = lb1 * r - la1 * lr + lz2R; lz2R = lb2 * r - la2 * lr;
        const hr = hb0 * lr + hz1R; hz1R = hb1 * lr - ha1 * hr + hz2R; hz2R = hb2 * lr - ha2 * hr;
        let yl = smearL.tap(smearTapL), yr = smearR.tap(smearTapR);
        const vl = hl + .45 * yl, vr = hr + .45 * yr;
        smearL.write(vl); smearR.write(vr);
        yl -= .45 * vl; yr -= .45 * vr;
        lastL = Math.tanh(yl * 1.1) / 1.1; lastR = Math.tanh(yr * 1.1) / 1.1;
        const a = Math.abs(mono);
        level = a > level ? a + (level - a) * grab : a + (level - a) * follow;
        const duck = 1 / (1 + level * 4);
        const still = Math.abs(mono) + Math.abs(l) + Math.abs(r) + Math.abs(lastL) + Math.abs(lastR) + Math.abs(hl) + Math.abs(hr) + Math.abs(vl) + Math.abs(vr);
        quiet = still < tiny ? quiet + 1 : 0;
        outL[i] += lastL * .9 * duck; outR[i] += lastR * .9 * duck;
      }
    }
  };
}

// ------------------------------------------------------------------ cloud

/** Granular smear: what is sent here comes back as a scatter of overlapping fragments, optionally transposed. */
export function createCloud(rate, settings = {}, seed = 9) {
  const s = {size: 140, dens: 55, scatter: 120, pitch: 0, mix: 0, fb: 0, spread: 80, ...settings};
  const length = 1 << Math.ceil(Math.log2(rate * 5)), mask = length - 1;
  const bufL = new Float32Array(length), bufR = new Float32Array(length);
  const random = noiseSource(seed), u = () => (random() + 1) / 2;
  const grains = [];
  // `pitch` chooses the transposition of some grains: 12 an octave up, -12 down, 7 a fifth; `mix` is the share of grains transposed.
  const ratio = 2 ** (s.pitch / 12), share = s.pitch ? clamp((s.mix || 50) / 100, 0, 1) : 0;
  const grainLength = Math.round(clamp(s.size, 15, 900) * rate / 1000);
  const interval = Math.max(24, Math.round(grainLength / (.5 + clamp(s.dens, 1, 100) / 100 * 7)));
  // What the grains return is fed back in, bounded: a feedback the score sets too high saturates instead of running away.
  const feedback = clamp(s.fb, 0, 100) / 250;
  let write = 0, until = 0;
  return {
    settings: s,
    process(inL, inR, outL, outR, n) {
      for (let i = 0; i < n; i++) {
        bufL[write] = inL[i]; bufR[write] = inR[i];
        if (--until <= 0) {
          until = interval * (.6 + .8 * u());
          if (grains.length < 28) {
            const speed = u() < share ? ratio : 1, back = grainLength * Math.max(1, speed) + u() * clamp(s.scatter, 0, 400) / 100 * rate;
            const pan = .5 + (u() - .5) * clamp(s.spread, 0, 100) / 100;
            grains.push({position: write - back, speed, age: 0, gl: Math.cos(pan * Math.PI / 2), gr: Math.sin(pan * Math.PI / 2), reverse: u() < .12});
          }
        }
        let l = 0, r = 0;
        for (let g = grains.length - 1; g >= 0; g--) {
          const grain = grains[g], x = grain.age / grainLength;
          if (x >= 1) { grains[g] = grains.at(-1); grains.pop(); continue; }
          const window = .5 - .5 * cosPhase(x);
          const at = grain.reverse ? grain.position + (grainLength - grain.age) * grain.speed : grain.position + grain.age * grain.speed;
          const index = Math.floor(at), f = at - index;
          const sl = bufL[index & mask] * (1 - f) + bufL[(index + 1) & mask] * f, sr = bufR[index & mask] * (1 - f) + bufR[(index + 1) & mask] * f;
          l += sl * window * grain.gl; r += sr * window * grain.gr;
          grain.age++;
        }
        if (feedback) { bufL[write] += Math.tanh(l * feedback); bufR[write] += Math.tanh(r * feedback); }
        write = (write + 1) & mask;
        outL[i] += l * .5; outR[i] += r * .5;
      }
    }
  };
}

// ----------------------------------------------------------------- master

/**
 * Bus compressor for the whole mix. It listens to the mix without its lowest octave (so the kick
 * does not pump everything), follows its power rather than its peaks, and bends over a soft knee,
 * so a loud chorus is held a decibel or two lower while the drum transients pass through.
 */
function makeGlue(rate) {
  const sideLow = 1 - Math.exp(-tau * 90 / rate);
  const attack = Math.exp(-1 / (.012 * rate)), release = Math.exp(-1 / (.2 * rate));
  const grAttack = Math.exp(-8 / (.006 * rate)), grRelease = Math.exp(-8 / (.16 * rate));
  let power = 0, reduction = 0, gain = null, step = 0, count = 0, lowL = 0, lowR = 0;
  return (L, R, n, thresholdDb, ratio, makeupDb, kneeDb = 8) => {
    const slope = 1 - 1 / ratio, half = kneeDb / 2;
    gain ??= dbToGain(makeupDb);
    for (let j = 0; j < n; j++) {
      const xl = L[j], xr = R[j];
      lowL += sideLow * (xl - lowL); lowR += sideLow * (xr - lowR);
      const l = xl - lowL, r = xr - lowR, p = (l * l + r * r) * .5;
      power = p > power ? p + (power - p) * attack : p + (power - p) * release;
      // Every eighth sample the gain is worked out afresh and the next eight glide to it.
      if (++count === 8) {
        count = 0;
        const over = 10 * Math.log10(power + 1e-12) + 3 - thresholdDb;     // +3: the power of a sine sits 3 dB under its peak
        const want = over <= -half ? 0 : over >= half ? over * slope : slope * (over + half) ** 2 / (2 * kneeDb);
        reduction = want > reduction ? want + (reduction - want) * grAttack : want + (reduction - want) * grRelease;
        step = (dbToGain(makeupDb - reduction) - gain) / 8;
      }
      gain += step;
      L[j] = xl * gain; R[j] = xr * gain;
    }
    return reduction;
  };
}

// A rational stand-in for tanh, within 2% of it and much cheaper; flat at ±1 beyond ±3.
const softClip = x => x <= -3 ? -1 : x >= 3 ? 1 : x * (27 + x * x) / (27 + 9 * x * x);

/**
 * The last stage: narrow the lows to the centre, shape the tone (a little less 300 Hz box, a
 * little more air), glue the mix with a slow compressor, add harmonic density, round off the
 * tallest transients with a soft clipper, then hold the true peak under the ceiling with a
 * look-ahead limiter whose gain is already down when a peak arrives.
 */
export function createMaster(rate, settings = {}) {
  const s = {glue: 35, sat: 12, air: 0, low: 0, wide: 100, tape: 0, ceil: -1, gain: 0, ...settings};
  // Every setting has a range, so no score can turn the master into a wall of limiting.
  s.gain = clamp(s.gain, -24, 12); s.wide = clamp(s.wide, 0, 200); s.low = clamp(s.low, -12, 12); s.air = clamp(s.air, -12, 12); s.glue = clamp(s.glue, 0, 100);
  const sideCut = section(biquad('highpass', 120, rate, .7));
  // Rumble filter, a dip in the 300 Hz box and a lift in the air, run as three filters per side.
  const tone = [biquad('highpass', 26, rate, .7), biquad('peak', 320, rate, .8, -1.2), biquad('highshelf', 8000, rate, .5, 2.5 + s.air)];
  const toneState = new Float64Array(12);
  const harshG = Math.tan(Math.PI * 3400 / rate), harshK = 1 / .9;
  const harsh = {a1: 1 / (1 + harshG * (harshG + harshK)), a2: 0, a3: 0, kq: harshK, l1: 0, l2: 0, r1: 0, r2: 0, band: 0, all: 0, count: 0, target: 0, cut: 0,
    follow: 1 - Math.exp(-1 / (.08 * rate)), glide: 1 - Math.exp(-1 / (.05 * rate)), threshold: -10};
  harsh.a2 = harshG * harsh.a1; harsh.a3 = harshG * harsh.a2;
  const glue = makeGlue(rate);
  const low = s.low ? makeShelf(rate, 'lowshelf', 90) : null;
  const tapeWow = s.tape ? makeWow(rate, 77) : null, tapeTop = s.tape ? makeFilter(rate, 'low') : null, hiss = noiseSource(31);
  const ceiling = dbToGain(clamp(s.ceil, -12, 0)), gain = dbToGain(s.gain + 1.5), lift = dbToGain(2.7);
  const sat = clamp(s.sat / 100, 0, 1), tape = clamp(s.tape / 100, 0, 1);
  // Soft clipper: untouched below `knee`, then bending towards a little above the ceiling.
  const knee = ceiling * .84, room = ceiling * 1.1 - knee;
  // Limiter. `look` samples of delay; the gain is the minimum wanted over that window, released slowly, then averaged over the window.
  const look = Math.round(rate * .003), size = 1 << Math.ceil(Math.log2(look + 8)), mask = size - 1;
  const delayL = new Float32Array(size), delayR = new Float32Array(size), held = new Float64Array(size);
  const queueAt = new Float64Array(size), queueWant = new Float64Array(size);
  const release = Math.exp(-1 / (.12 * rate));
  let head = 0, tail = 0, clock = 0, envelope = 1, sum = look, reduction = 0;
  held.fill(1);
  const history = new Float64Array(6);                 // the last three samples of each channel, for the inter-sample estimate
  return {
    settings: s,
    get reduction() { return reduction; },
    process(L, R, n, ctx = null) {
      const z = toneState, width = s.wide / 100, h = harsh;
      for (let i = 0; i < n; i++) {
        let l = L[i] * gain, r = R[i] * gain;
        for (let f = 0; f < 3; f++) {
          const [b0, b1, b2, a1, a2] = tone[f], k = f * 4;
          const yl = b0 * l + z[k]; z[k] = b1 * l - a1 * yl + z[k + 1]; z[k + 1] = b2 * l - a2 * yl; l = yl;
          const yr = b0 * r + z[k + 2]; z[k + 2] = b1 * r - a1 * yr + z[k + 3]; z[k + 3] = b2 * r - a2 * yr; r = yr;
        }
        // Harshness guard: when the 2.5–5 kHz band carries more than its share of the mix, a band-pass
        // copy of it is taken away, up to 3 dB, and handed back as the band settles.
        const vl = l - h.l2, bl = h.a1 * h.l1 + h.a2 * vl, ll = h.l2 + h.a2 * h.l1 + h.a3 * vl;
        h.l1 = 2 * bl - h.l1; h.l2 = 2 * ll - h.l2;
        const vr = r - h.r2, br = h.a1 * h.r1 + h.a2 * vr, lr = h.r2 + h.a2 * h.r1 + h.a3 * vr;
        h.r1 = 2 * br - h.r1; h.r2 = 2 * lr - h.r2;
        h.band += (bl * bl + br * br - h.band) * h.follow; h.all += (l * l + r * r - h.all) * h.follow;
        if (++h.count === 32) {
          h.count = 0;
          const over = 10 * Math.log10((h.band + 1e-12) / (h.all + 1e-12)) - h.threshold;
          h.target = over > 0 && h.all > 1e-5 ? 1 - dbToGain(-Math.min(3, over * .6)) : 0;
        }
        h.cut += (h.target - h.cut) * h.glide;
        l -= bl * h.cut * h.kq; r -= br * h.cut * h.kq;
        const mid = (l + r) * .5, side = sideCut.run((l - r) * .5) * width;
        L[i] = mid + side; R[i] = mid - side;
      }
      if (low) low(L, R, n, s.low);
      if (tape) {
        tapeWow(L, R, n, tape * 45, ctx);
        tapeTop(L, R, n, 16000 - 9500 * tape);
        for (let i = 0; i < n; i++) { const h = hiss() * .0016 * tape; L[i] += h; R[i] += hiss() * .0016 * tape; }
      }
      if (s.glue > 0) glue(L, R, n, -8 - s.glue * .2, 1.4 + s.glue * .02, s.glue * .045);
      const drive = 1 + (sat + tape * .6) * 1.6, match = 1 / drive * (1 + (drive - 1) * .12);
      reduction = 0;
      for (let i = 0; i < n; i++) {
        // The level the glue has settled is lifted into the clipper and limiter.
        let l = L[i] * lift, r = R[i] * lift;
        // Gentle odd-harmonic curve, level-matched at small signals.
        if (sat || tape) { l = softClip(l * drive) * match; r = softClip(r * drive) * match; }
        const al = l < 0 ? -l : l, ar = r < 0 ? -r : r;
        if (al > knee) l = (l < 0 ? -1 : 1) * (knee + room * Math.tanh((al - knee) / room));
        if (ar > knee) r = (r < 0 ? -1 : 1) * (knee + room * Math.tanh((ar - knee) / room));
        // The peak between the previous two samples, estimated from four (a cubic through them), stands for the true peak.
        const l0 = history[0], l1 = history[1], l2 = history[2], r0 = history[3], r1 = history[4], r2 = history[5];
        history[0] = l1; history[1] = l2; history[2] = l; history[3] = r1; history[4] = r2; history[5] = r;
        const ml = (9 * (l1 + l2) - l0 - l) * .0625, mr = (9 * (r1 + r2) - r0 - r) * .0625;
        const peak = Math.max(Math.abs(l2), Math.abs(r2), Math.abs(ml), Math.abs(mr));
        const want = peak > ceiling ? ceiling / peak : 1;
        // Sliding minimum of `want` over the last `look` samples.
        while (tail !== head && queueWant[(tail - 1) & mask] >= want) tail = (tail - 1) & mask;
        queueAt[tail] = clock; queueWant[tail] = want; tail = (tail + 1) & mask;
        while (head !== tail && queueAt[head] <= clock - look) head = (head + 1) & mask;
        const lowest = queueWant[head];
        envelope = lowest < envelope ? lowest : lowest + (envelope - lowest) * release;
        sum += envelope - held[(clock - look) & mask]; held[clock & mask] = envelope;
        // Delay the audio to line up with the averaged gain (one sample more for the estimate's own delay).
        delayL[clock & mask] = l2; delayR[clock & mask] = r2;
        const g = sum / look, at = (clock - look + 1) & mask;
        clock++;
        if ((clock & 65535) === 0) { sum = 0; for (let k = 0; k < look; k++) sum += held[(clock - 1 - k) & mask]; }
        L[i] = clamp(delayL[at] * g, -ceiling, ceiling); R[i] = clamp(delayR[at] * g, -ceiling, ceiling);
        if (1 - g > reduction) reduction = 1 - g;
      }
    }
  };
}

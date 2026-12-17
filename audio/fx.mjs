// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, dbToGain, delayLine, noiseSource, section, sine, softClipper, svf, tau} from './dsp.mjs';
import {table} from '../track/table.mjs';
import {makeDisperser, makeFold, makeLift, makeRing, makeSwell} from './color.mjs';
import {lineDamping} from './feedback.mjs';
import {makeRotary} from './rotary.mjs';
import {geometry, rooms, springFilter} from './rooms.mjs';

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
  {name: 'ring', args: 'mix_Hz', about: 'ring modulation, 0 to 100 percent. The default carrier is 317 Hz'},
  {name: 'swell', args: '0..100', about: 'reverse reverb before drive, from dry to a 300 ms rise'},
  {name: 'tape', args: '0..100', about: 'tape saturation with high-frequency compression'},
  {name: 'drive', args: '0..100', about: 'saturation, from tape warmth to fuzz'},
  {name: 'fold', args: '0..100', about: 'fold peaks back into the wave for a hollow buzz'},
  {name: 'crush', args: '0..100', about: 'bit and sample-rate reduction'},
  {name: 'disp', args: 'mix_Hz', about: 'delay a band of each attack, 0 to 100 percent. Sweep the centre with disp90_200~1200'},
  {name: 'comp', args: '0..100', about: 'compression; evens out a dynamic part'},
  {name: 'lift', args: '0..100', about: 'three-band compression. Bring up quiet detail and restrain peaks'},
  {name: 'double', args: '0..100', about: 'two short, independently drifting copies above the bass register'},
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
function makeTape(rate) {
  // A record head emphasizes fast changes before saturation. The playback
  // filter rolls them back, so a strong transient loses more edge than a soft one.
  const pre = 1 - Math.exp(-tau * 2400 / rate);
  const channel = () => {
    const clip = softClipper();
    let low = 0, replay = 0;
    return (samples, n, depth, drive) => {
      const makeup = 1 / Math.sqrt(drive);
      const last = n ? samples[n - 1] : 0;
      for (let i = 0; i < n; i++) {
        const input = samples[i];
        low += (input - low) * pre;
        const magnetized = clip((input + .62 * (input - low)) * drive);
        replay += (magnetized - replay) * pre;
        const wet = (.58 * magnetized + .42 * replay) * makeup;
        samples[i] = input + depth * (wet - input);
      }
      return Math.abs(last) + Math.abs(low) + Math.abs(replay) > 1e-7;
    };
  };
  const left = channel(), right = channel();
  return {
    pending: false,
    process(L, R, n, amount) {
      const depth = clamp(amount / 100, 0, 1), drive = 1 + depth * 3.2;
      const l = left(L, n, depth, drive), r = right(R, n, depth, drive);
      this.pending = l || r;
    }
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
function makeDouble(rate, seed) {
  const time = rate * .001, delay = delayLine(time * 36);
  const random = noiseSource(seed), a = random(), b = random();
  const hp = section(biquad('highpass', 185, rate, .64));
  const lp = section(biquad('lowpass', 6900, rate, .7));
  let pending = 0;
  return {
    get pending() { return pending > 0; },
    process(L, R, n, amount, ctx) {
      const depth = clamp(amount / 100, 0, 1), wet = .54 * depth;
      const start = Math.round(ctx.time * rate);
      for (let i = 0; i < n; i++) {
        const t = (start + i) / rate;
        const l = 16.2 + 2.8 * sine(.39 * t + a) + .42 * sine(1.23 * t + b);
        const r = 28.6 + 3.6 * sine(.29 * t + b) + .63 * sine(1.41 * t + a);
        const x = lp.run(hp.run((L[i] + R[i]) * .5));
        delay.write(x);
        if (Math.abs(x) > 1e-6) pending = Math.ceil(36 * time);
        else if (pending) pending--;
        L[i] += wet * (delay.read(l * time) - .24 * L[i]);
        R[i] += wet * (delay.read(r * time) - .24 * R[i]);
      }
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
    const d = clamp(depth / 100, 0, 1), per = 1 / (bars || 2);
    const start = ctx.bar ?? ctx.beat / ctx.beatsPerBar, step = ctx.beatStep / ctx.beatsPerBar;
    for (let i = 0; i < n; i++) {
      const x = d * sine((start + i * step) * per), mono = (L[i] + R[i]) * .5;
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
    get pending() { return !!(made.swell?.pending || made.double?.pending || made.tape?.pending || made.rotary?.pending); },
    /** Process a block in place. */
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
      if ((v = value('ring')) && (v[0] > 0 || ctx.ring?.change)) get('ring', () => makeRing(rate))(L, R, n, v[0], v[1], ctx);
      if ((v = value('swell')) && v[0] > 0) get('swell', () => makeSwell(rate)).process(L, R, n, v[0]);
      else made.swell = null;
      if ((v = value('tape')) && v[0] > 0) get('tape', () => makeTape(rate)).process(L, R, n, v[0]);
      else made.tape = null;
      if ((v = value('drive')) && v[0] > 0) get('drive', makeDrive)(L, R, n, v[0]);
      if ((v = value('fold')) && v[0] > 0) get('fold', makeFold)(L, R, n, v[0]);
      else made.fold = null;
      if ((v = value('crush')) && v[0] > 0) get('crush', makeCrush)(L, R, n, v[0]);
      if ((v = value('disp')) && v[0] > 0) get('disp', () => makeDisperser(rate))(L, R, n, v[0], v[1]);
      else made.disp = null;
      if ((v = value('comp')) && v[0] > 0) get('comp', () => makeComp(rate))(L, R, n, v[0]);
      if ((v = value('lift')) && v[0] > 0) get('lift', () => makeLift(rate))(L, R, n, v[0]);
      else made.lift = null;
      if ((v = value('double')) && v[0] > 0) get('double', () => makeDouble(rate, seed)).process(L, R, n, v[0], ctx);
      else made.double = null;
      if ((v = value('cho')) && v[0] > 0) get('cho', () => makeChorus(rate))(L, R, n, v[0], ctx);
      if ((v = value('pha')) && v[0] > 0) get('pha', () => makePhaser(rate))(L, R, n, v[0], ctx);
      if ((v = value('fla')) && v[0] > 0) get('fla', () => makeFlanger(rate))(L, R, n, v[0], ctx);
      if ((v = value('rotary')) && (v[0] > 0 || ctx.rotary?.slope)) get('rotary', () => makeRotary(rate)).process(L, R, n, v[0], ctx);
      else if (made.rotary) made.rotary = null;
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

export const echoDefaults = table({time: '8d', fb: 42, tone: 55, ping: true, wow: 12, lo: 180});
export const cloudDefaults = table({size: 140, dens: 55, scatter: 120, pitch: 0, mix: 0, fb: 0, spread: 80});
export const masterDefaults = table({glue: 35, sat: 12, air: 0, low: 0, wide: 100, tape: 0, ceil: -1, gain: 0});

/** The words each bus setting understands. */
export const busWords = table({
  space: ['size', 'decay', 'damp', 'pre', 'mod', 'shim', 'lo'],
  echo: ['fb', 'tone', 'ping', 'wow', 'lo', 'rev'],
  cloud: ['size', 'dens', 'scatter', 'pitch', 'mix', 'fb', 'spread', 'rev'],
  master: ['glue', 'sat', 'air', 'low', 'wide', 'tape', 'ceil', 'gain', 'pump', 'recover']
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
  bloom: {size: 95, decay: 80, damp: 60, pre: 60, mod: 60, early: 10, about: 'a slow swelling wash that all but freezes; drones'},
  ...rooms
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
  const preDelay = Math.round(clamp(s.pre, 0, 240) * rate / 1000);
  const earlyAmount = clamp((s.early ?? 30) / 100, 0, 1);
  const image = geometry(s.type, size, rate, preDelay, earlyAmount);
  const lengths = image?.lines ?? [29.7, 34.3, 39.1, 43.7, 48.9, 54.1, 60.7, 67.3];
  const base = Int32Array.from(lengths, ms => nearestPrime(Math.round(ms * scale)));
  const springs = s.type === 'spring' ? [springFilter(rate, 2830), springFilter(rate, 3630)] : null;
  const modDepth = clamp(s.mod / 100, 0, 1) * 11 * rate / 44100;
  // Every delay here shares one write position; each line has a power-of-two slice of one buffer.
  const T = pow2(base[7] + modDepth * 2 + 4), tMask = T - 1, tank = new Float32Array(8 * T);
  // Highs decay over a fraction of the tail that shrinks as the room gets more damped.
  const highT60 = t60 * (image ? .08 + .76 * (1 - damp) ** 1.3 : .03 + .6 * (1 - damp) ** 1.5);
  const damping = Array.from(base, length => lineDamping(length, t60, highT60, Math.min(6000, rate * .4), rate));
  // In a short, dark room the requested high-frequency loss can round the
  // pole to one, silencing a whole line. Keep its corner above the low cut.
  const lowCut = clamp(s.lo ?? 160, 20, 2000), maxPole = Math.exp(-tau * lowCut / rate);
  const gains = Float64Array.from(damping, d => d[0]), poles = Float64Array.from(damping, d => Math.min(d[1], maxPole));
  const rates = [.11, .17, .23, .29, .37, .43, .53, .61].map(hz => hz * (.6 + .8 * clamp(s.mod / 100, 0, 1)));
  const offsets = new Float64Array(8), steps = new Float64Array(8);
  // Pre-delay, then early reflections tapped from the same line: sparse, panned and falling away over about 70 ms of a large room.
  const P = pow2(rate * .4), pMask = P - 1, preL = new Float32Array(P), preR = new Float32Array(P);
  const earlyScale = (.25 + .9 * size) * rate / 1000;
  const earlyMs = [[3.1, .9], [8.3, -.7], [14.9, .6], [23.3, -.45], [34.1, .32], [49.7, -.2]];
  const earlyAt = image?.tap ?? Int32Array.from(earlyMs.flatMap(([ms]) => [preDelay + Math.round(ms * earlyScale), preDelay + Math.round(ms * 1.17 * earlyScale)]));
  const earlyGain = image?.gain ?? Float64Array.from(earlyMs.flatMap(([, g], j) => [g, j % 3 ? g : -g]).map(g => g * earlyAmount * .38));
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
  const [cb0, cb1, cb2, ca1, ca2] = biquad('highpass', lowCut, rate, .7);
  const top = 1 - Math.exp(-tau * clamp(16000 * (1 - damp) ** .7, 2500, 16000) / rate);
  // A longer tail piles up more energy; trim it so every space returns about the same loudness.
  const level = .57 * (2.8 / t60) ** .35 * (s.shim ? Math.sqrt(1 - perTrip) : 1);
  // A short path makes more trips per second. Scale its late energy
  // separately from the first reflections so moving a wall preserves the send.
  const tail = image ? Math.sqrt(meanLength / (.060 * rate)) * (s.type === 'courtyard' ? .52 : 1) : 1;
  const norm = 1 / Math.sqrt(8), wrapBase = Math.max(T, P, D), wrap = wrapBase - 1;
  // The room may stop working once every buffer it reads from holds only near-silence: the send
  // and everything written into the lines must stay under `tiny` for longer than the longest buffer.
  const tiny = 1e-6, settle = wrapBase + 64;
  let w = wrapBase, upL = 0, upR = 0, quiet = 0, asleep = false, z1L = 0, z2L = 0, z1R = 0, z2R = 0, topL = 0, topR = 0;
  const eAt0 = earlyAt[0], eAt1 = earlyAt[1], eAt2 = earlyAt[2], eAt3 = earlyAt[3], eAt4 = earlyAt[4], eAt5 = earlyAt[5];
  const eAt6 = earlyAt[6], eAt7 = earlyAt[7], eAt8 = earlyAt[8], eAt9 = earlyAt[9], eAt10 = earlyAt[10], eAt11 = earlyAt[11];
  const eG0 = earlyGain[0], eG1 = earlyGain[1], eG2 = earlyGain[2], eG3 = earlyGain[3], eG4 = earlyGain[4], eG5 = earlyGain[5];
  const eG6 = earlyGain[6], eG7 = earlyGain[7], eG8 = earlyGain[8], eG9 = earlyGain[9], eG10 = earlyGain[10], eG11 = earlyGain[11];
  // A floor or ceiling image keeps the source's horizontal position,
  // as do the front and back walls. Start from the mean of both inputs
  // and carry 80% of their difference at the weaker microphone's gain.
  // Both microphones then receive a panned source. Center sends stay put.
  const axial = !!image?.tap;
  const along = (a, b) => .5 * a + .4 * Math.min(a, b);
  const f4 = along(eG4, eG5), f5 = along(eG5, eG4), f6 = along(eG6, eG7), f7 = along(eG7, eG6);
  const f8 = along(eG8, eG9), f9 = along(eG9, eG8), f10 = along(eG10, eG11), f11 = along(eG11, eG10);
  const dt0 = diffTap[0], dt1 = diffTap[1], dt2 = diffTap[2], dt3 = diffTap[3], dt4 = diffTap[4], dt5 = diffTap[5], dt6 = diffTap[6], dt7 = diffTap[7];
  const dg0 = diffGain[0], dg2 = diffGain[2], dg4 = diffGain[4], dg6 = diffGain[6];
  const T2 = 2 * T, T3 = 3 * T, T4 = 4 * T, T5 = 5 * T, T6 = 6 * T, T7 = 7 * T;
  const D2 = 2 * D, D3 = 3 * D, D4 = 4 * D, D5 = 5 * D, D6 = 6 * D, D7 = 7 * D;
  const g0 = gains[0], g1 = gains[1], g2 = gains[2], g3 = gains[3], g4 = gains[4], g5 = gains[5], g6 = gains[6], g7 = gains[7];
  const po0 = poles[0], po1 = poles[1], po2 = poles[2], po3 = poles[3], po4 = poles[4], po5 = poles[5], po6 = poles[6], po7 = poles[7];
  let lp0 = 0, lp1 = 0, lp2 = 0, lp3 = 0, lp4 = 0, lp5 = 0, lp6 = 0, lp7 = 0;
  const sleep = () => {
    tank.fill(0); preL.fill(0); preR.fill(0); diff.fill(0);
    lp0 = lp1 = lp2 = lp3 = lp4 = lp5 = lp6 = lp7 = 0;
    z1L = z2L = z1R = z2R = topL = topR = upL = upR = 0;
    if (shimmer) { shimmer[0].clear(); shimmer[1].clear(); feed = makeFeed(); }
    if (springs) { springs[0].clear(); springs[1].clear(); }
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
      let off0 = offsets[0], off1 = offsets[1], off2 = offsets[2], off3 = offsets[3], off4 = offsets[4], off5 = offsets[5], off6 = offsets[6], off7 = offsets[7];
      let st0 = steps[0], st1 = steps[1], st2 = steps[2], st3 = steps[3], st4 = steps[4], st5 = steps[5], st6 = steps[6], st7 = steps[7];
      let lw = w, lupL = upL, lupR = upR, lquiet = quiet;
      let lz1L = z1L, lz2L = z2L, lz1R = z1R, lz2R = z2R, ltopL = topL, ltopR = topR;
      let llp0 = lp0, llp1 = lp1, llp2 = lp2, llp3 = lp3, llp4 = lp4, llp5 = lp5, llp6 = lp6, llp7 = lp7;
      for (let i = 0; i < n; i++) {
        // Line lengths are worked out every 32 samples of track time and drawn straight between, so the result does not depend on the block size.
        const clock = first + i, at = clock & 31;
        if (at === 0 || i === 0) {
          const cell = clock - at;
          for (let k = 0; k < 8; k++) {
            const a = modDepth * (1 + sine(cell / rate * rates[k] + k * .131)), b = modDepth * (1 + sine((cell + 32) / rate * rates[k] + k * .131));
            offsets[k] = base[k] - a; steps[k] = (a - b) / 32;
          }
          off0 = offsets[0]; off1 = offsets[1]; off2 = offsets[2]; off3 = offsets[3]; off4 = offsets[4]; off5 = offsets[5]; off6 = offsets[6]; off7 = offsets[7];
          st0 = steps[0]; st1 = steps[1]; st2 = steps[2]; st3 = steps[3]; st4 = steps[4]; st5 = steps[5]; st6 = steps[6]; st7 = steps[7];
        }
        const xl = inL[i], xr = inR[i];
        const hl = cb0 * xl + lz1L; lz1L = cb1 * xl - ca1 * hl + lz2L; lz2L = cb2 * xl - ca2 * hl;
        const hr = cb0 * xr + lz1R; lz1R = cb1 * xr - ca1 * hr + lz2R; lz2R = cb2 * xr - ca2 * hr;
        ltopL += top * (hl - ltopL); ltopR += top * (hr - ltopR);
        const pw = lw & pMask;
        preL[pw] = ltopL + lupL * shimGain; preR[pw] = ltopR + lupR * shimGain;
        let l = preL[(lw - preDelay) & pMask], r = preR[(lw - preDelay) & pMask];
        let el = preR[(lw - eAt0) & pMask] * eG0 + preR[(lw - eAt2) & pMask] * eG2 + preR[(lw - eAt4) & pMask] * eG4
          + preR[(lw - eAt6) & pMask] * eG6 + preR[(lw - eAt8) & pMask] * eG8 + preR[(lw - eAt10) & pMask] * eG10;
        let er = preL[(lw - eAt1) & pMask] * eG1 + preL[(lw - eAt3) & pMask] * eG3 + preL[(lw - eAt5) & pMask] * eG5
          + preL[(lw - eAt7) & pMask] * eG7 + preL[(lw - eAt9) & pMask] * eG9 + preL[(lw - eAt11) & pMask] * eG11;
        l += el * .7; r += er * .7;
        // Keep the diffuse field and lateral wall paths. Add the
        // same-side contribution only to the direct image taps.
        if (axial) {
          const i4 = (lw - eAt4) & pMask, i5 = (lw - eAt5) & pMask, i6 = (lw - eAt6) & pMask, i7 = (lw - eAt7) & pMask;
          const i8 = (lw - eAt8) & pMask, i9 = (lw - eAt9) & pMask, i10 = (lw - eAt10) & pMask, i11 = (lw - eAt11) & pMask;
          el += (preL[i4] - preR[i4]) * f4 + (preL[i6] - preR[i6]) * f6
            + (preL[i8] - preR[i8]) * f8 + (preL[i10] - preR[i10]) * f10;
          er += (preR[i5] - preL[i5]) * f5 + (preR[i7] - preL[i7]) * f7
            + (preR[i9] - preL[i9]) * f9 + (preR[i11] - preL[i11]) * f11;
        }
        const dw = lw & dMask;
        let yd = diff[(lw - dt0) & dMask], vd = l + dg0 * yd; diff[dw] = vd; l = yd - dg0 * vd;
        yd = diff[D + ((lw - dt1) & dMask)]; vd = r + dg0 * yd; diff[D + dw] = vd; r = yd - dg0 * vd;
        yd = diff[D2 + ((lw - dt2) & dMask)]; vd = l + dg2 * yd; diff[D2 + dw] = vd; l = yd - dg2 * vd;
        yd = diff[D3 + ((lw - dt3) & dMask)]; vd = r + dg2 * yd; diff[D3 + dw] = vd; r = yd - dg2 * vd;
        yd = diff[D4 + ((lw - dt4) & dMask)]; vd = l + dg4 * yd; diff[D4 + dw] = vd; l = yd - dg4 * vd;
        yd = diff[D5 + ((lw - dt5) & dMask)]; vd = r + dg4 * yd; diff[D5 + dw] = vd; r = yd - dg4 * vd;
        yd = diff[D6 + ((lw - dt6) & dMask)]; vd = l + dg6 * yd; diff[D6 + dw] = vd; l = yd - dg6 * vd;
        yd = diff[D7 + ((lw - dt7) & dMask)]; vd = r + dg6 * yd; diff[D7 + dw] = vd; r = yd - dg6 * vd;
        const tw = lw & tMask;
        let pos, idx, x0, x;
        pos = lw - (off0 + st0 * at); idx = pos | 0; x0 = tank[idx & tMask]; x = x0 + (tank[(idx + 1) & tMask] - x0) * (pos - idx); llp0 = x + po0 * (llp0 - x); const y0 = llp0 * g0;
        pos = lw - (off1 + st1 * at); idx = pos | 0; x0 = tank[T + (idx & tMask)]; x = x0 + (tank[T + ((idx + 1) & tMask)] - x0) * (pos - idx); llp1 = x + po1 * (llp1 - x); const y1 = llp1 * g1;
        pos = lw - (off2 + st2 * at); idx = pos | 0; x0 = tank[T2 + (idx & tMask)]; x = x0 + (tank[T2 + ((idx + 1) & tMask)] - x0) * (pos - idx); llp2 = x + po2 * (llp2 - x); const y2 = llp2 * g2;
        pos = lw - (off3 + st3 * at); idx = pos | 0; x0 = tank[T3 + (idx & tMask)]; x = x0 + (tank[T3 + ((idx + 1) & tMask)] - x0) * (pos - idx); llp3 = x + po3 * (llp3 - x); const y3 = llp3 * g3;
        pos = lw - (off4 + st4 * at); idx = pos | 0; x0 = tank[T4 + (idx & tMask)]; x = x0 + (tank[T4 + ((idx + 1) & tMask)] - x0) * (pos - idx); llp4 = x + po4 * (llp4 - x); const y4 = llp4 * g4;
        pos = lw - (off5 + st5 * at); idx = pos | 0; x0 = tank[T5 + (idx & tMask)]; x = x0 + (tank[T5 + ((idx + 1) & tMask)] - x0) * (pos - idx); llp5 = x + po5 * (llp5 - x); const y5 = llp5 * g5;
        pos = lw - (off6 + st6 * at); idx = pos | 0; x0 = tank[T6 + (idx & tMask)]; x = x0 + (tank[T6 + ((idx + 1) & tMask)] - x0) * (pos - idx); llp6 = x + po6 * (llp6 - x); const y6 = llp6 * g6;
        pos = lw - (off7 + st7 * at); idx = pos | 0; x0 = tank[T7 + (idx & tMask)]; x = x0 + (tank[T7 + ((idx + 1) & tMask)] - x0) * (pos - idx); llp7 = x + po7 * (llp7 - x); const y7 = llp7 * g7;
        const wetL = (y0 + y1 - y2 - y3 + y4 + y5 - y6 - y7) * norm, wetR = (y0 - y1 + y2 - y3 - y4 + y5 - y6 + y7) * norm;
        // Fast Hadamard transform: every line feeds every other with equal energy.
        const a0 = y0 + y1, a1 = y0 - y1, a2 = y2 + y3, a3 = y2 - y3, a4 = y4 + y5, a5 = y4 - y5, a6 = y6 + y7, a7 = y6 - y7;
        const b0 = a0 + a2, b1 = a1 + a3, b2 = a0 - a2, b3 = a1 - a3, b4 = a4 + a6, b5 = a5 + a7, b6 = a4 - a6, b7 = a5 - a7;
        // In natural row order, traversing two even lines in either direction
        // reinforces the left output. Permuting the rows breaks that symmetry
        // while preserving the transform's energy and the first arrivals.
        tank[tw] = (b3 - b7) * norm + l; tank[T + tw] = (b0 - b4) * norm + r;
        tank[T2 + tw] = (b1 + b5) * norm - l; tank[T3 + tw] = (b2 - b6) * norm - r;
        tank[T4 + tw] = (b2 + b6) * norm + l; tank[T5 + tw] = (b3 + b7) * norm - r;
        tank[T6 + tw] = (b1 - b5) * norm - l; tank[T7 + tw] = (b0 + b4) * norm + r;
        lw++;
        if (shimmer) {
          lupL = clamp(shimmer[0].run(feed[0][1].run(feed[0][0].run(wetL)), clock), -4, 4);
          lupR = clamp(shimmer[1].run(feed[1][1].run(feed[1][0].run(wetR)), clock), -4, 4);
        }
        const still = Math.abs(xl) + Math.abs(xr) + Math.abs(hl) + Math.abs(hr) + Math.abs(ltopL) + Math.abs(ltopR) + Math.abs(l) + Math.abs(r)
          + Math.abs(y0) + Math.abs(y1) + Math.abs(y2) + Math.abs(y3) + Math.abs(y4) + Math.abs(y5) + Math.abs(y6) + Math.abs(y7) + Math.abs(lupL) + Math.abs(lupR);
        lquiet = still < tiny ? lquiet + 1 : 0;
        const roomL = (wetL * tail + el) * level, roomR = (wetR * tail + er) * level;
        outL[i] += springs ? springs[0].run(roomL) : roomL;
        outR[i] += springs ? springs[1].run(roomR) : roomR;
      }
      w = wrapBase + (lw & wrap); upL = lupL; upR = lupR; quiet = lquiet;
      z1L = lz1L; z2L = lz2L; z1R = lz1R; z2R = lz2R; topL = ltopL; topR = ltopR;
      lp0 = llp0; lp1 = llp1; lp2 = llp2; lp3 = llp3; lp4 = llp4; lp5 = llp5; lp6 = llp6; lp7 = llp7;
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
  const s = {...echoDefaults, ...settings};
  const len = 1 << Math.ceil(Math.log2(Math.max(4, rate * 3 + 2))), mask = len - 1;
  const d0 = new Float32Array(len), d1 = new Float32Array(len);
  let w = 0;
  const feedback = clamp(s.fb / 100, 0, .95), ping = Boolean(s.ping);
  // Keep ping0 and ping1 as switches. For widths of 2 to 100 percent,
  // scale the stereo difference at the return so every repeat keeps
  // its mono level and the same signal reaches the feedback loop.
  const cross = s.ping > 1 ? Math.max(0, (100 - s.ping) / 200) : 0;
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
        const side = (lastL - lastR) * cross;
        outL[i] += (lastL - side) * .9 * duck; outR[i] += (lastR + side) * .9 * duck;
      }
    }
  };
}

// ------------------------------------------------------------------ cloud

// Grain starts use five xorshift draws (interval, speed, scatter, pan,
// and direction). Xorshift is linear over the input bits. Four byte
// lookups advance all five draws in one step when seeking late in a song.
const grainStep = new Uint32Array(4 * 256);
for (let byte = 0; byte < 4; byte++) {
  const base = byte * 256;
  for (let bit = 1; bit < 256; bit *= 2) {
    const noise = noiseSource(bit << (8 * byte));
    for (let k = 1; k < 5; k++) noise();
    const word = (noise() + 1) * 0x80000000;
    for (let j = 0; j < bit; j++) grainStep[base + bit + j] = grainStep[base + j] ^ word;
  }
}

// At the end of a reversed grain the input can be one grain older than
// the initial read position. Reserve enough tape for the longest grain
// two octaves up, in reverse, at maximum scatter. Shorter grains can
// transpose farther within the same bound.
export function grainWindow(rate, s) {
  const maxSize = 900, maxScatter = 400;
  const size = clamp(Number.isFinite(s.size) ? s.size : cloudDefaults.size, 15, maxSize);
  const grainLength = Math.max(1, Math.round(size * rate / 1000));
  const scatter = clamp(Number.isFinite(s.scatter) ? s.scatter : cloudDefaults.scatter, 0, maxScatter);
  const maxTravel = Math.ceil(rate * maxSize / 1000) * 5 + (maxScatter - scatter) / 100 * rate;
  const pitch = Number.isFinite(s.pitch) ? s.pitch : cloudDefaults.pitch;
  const ratio = 2 ** Math.min(pitch / 12, Math.log2(maxTravel / grainLength - 1));
  const frames = grainLength * (1 + Math.max(1, ratio)) + scatter / 100 * rate;
  return {grainLength, scatter, ratio, frames};
}

/** Granular smear: what is sent here comes back as a scatter of overlapping fragments, optionally transposed. */
export function createCloud(rate, settings = {}, seed = 9, first = 0) {
  const s = {...cloudDefaults, ...settings};
  // Invalid density must never produce a non-advancing seek clock.
  for (const name of Object.keys(cloudDefaults)) {
    if (!Number.isFinite(s[name])) s[name] = cloudDefaults[name];
  }
  const {grainLength, scatter, ratio, frames} = grainWindow(rate, s);
  const length = 1 << Math.ceil(Math.log2(Math.max(rate * 5, frames + 2))), mask = length - 1;
  const bufL = new Float32Array(length), bufR = new Float32Array(length);
  const grains = [];
  // `pitch` chooses the transposition of some grains: 12 an octave up, -12 down, 7 a fifth; `mix` is the share of grains transposed.
  const share = s.pitch ? clamp((s.mix || 50) / 100, 0, 1) : 0;
  const interval = Math.max(24, Math.round(grainLength / (.5 + clamp(s.dens, 1, 100) / 100 * 7)));
  // What the grains return is fed back in, bounded: a feedback the score sets too high saturates instead of running away.
  const feedback = clamp(s.fb, 0, 100) / 250;
  // Skip only the grain starts before this cut. Grains born before the
  // recording began can only read silence. Bound the work to one hour.
  const start = Number.isSafeInteger(first) ? clamp(first, 0, rate * 3600) : 0;
  let write = start & mask, until = 1 - start, random = noiseSource(seed);
  if (start) {
    let word = (random() + 1) * 0x80000000;
    for (;;) {
      until += Math.ceil(interval * (.6 + .8 * word / 0x100000000));
      if (until > 0) break;
      word = (grainStep[word & 255] ^ grainStep[256 + (word >>> 8 & 255)] ^
        grainStep[512 + (word >>> 16 & 255)] ^ grainStep[768 + (word >>> 24)]) >>> 0;
    }
    random = noiseSource(word);
    for (let k = 1; k < 5; k++) random();
  }
  const u = () => (random() + 1) / 2;
  return {
    settings: s,
    process(inL, inR, outL, outR, n) {
      for (let i = 0; i < n; i++) {
        bufL[write] = inL[i]; bufR[write] = inR[i];
        if (--until <= 0) {
          until = interval * (.6 + .8 * u());
          if (grains.length < 28) {
            const speed = u() < share ? ratio : 1, back = grainLength * Math.max(1, speed) + u() * scatter / 100 * rate;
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
  const s = {...masterDefaults, ...settings};
  // Every setting has a range, so no score can turn the master into a wall of limiting.
  s.gain = clamp(s.gain, -24, 12); s.wide = clamp(s.wide, 0, 200); s.low = clamp(s.low, -12, 12); s.air = clamp(s.air, -12, 12); s.glue = clamp(s.glue, 0, 100);
  const [sb0, sb1, sb2, sa1, sa2] = biquad('highpass', 120, rate, .7);
  let sz1 = 0, sz2 = 0;
  // Rumble filter, a dip in the 300 Hz box and a lift in the air, run as three filters per side.
  const [t0b0, t0b1, t0b2, t0a1, t0a2] = biquad('highpass', 26, rate, .7);
  const [t1b0, t1b1, t1b2, t1a1, t1a2] = biquad('peak', 320, rate, .8, -1.2);
  const [t2b0, t2b1, t2b2, t2a1, t2a2] = biquad('highshelf', 8000, rate, .5, 2.5 + s.air);
  let z0 = 0, z1 = 0, z2 = 0, z3 = 0, z4 = 0, z5 = 0, z6 = 0, z7 = 0, z8 = 0, z9 = 0, z10 = 0, z11 = 0;
  const harshG = Math.tan(Math.PI * 3400 / rate), harshK = 1 / .9;
  const hA1 = 1 / (1 + harshG * (harshG + harshK)), hA2 = harshG * hA1, hA3 = harshG * hA2;
  const hFollow = 1 - Math.exp(-1 / (.08 * rate)), hGlide = 1 - Math.exp(-1 / (.05 * rate)), hThreshold = -10;
  let hl1 = 0, hl2 = 0, hr1 = 0, hr2 = 0, hBand = 0, hAll = 0, hCount = 0, hTarget = 0, hCut = 0;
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
  let histL0 = 0, histL1 = 0, histL2 = 0, histR0 = 0, histR1 = 0, histR2 = 0;
  const width = s.wide / 100, invLook = 1 / look;
  // Let the kick's leading edge through, then duck the whole stereo return,
  // including the kick body and reverb. Ease out before the next downbeat.
  let kick = -1;
  const pump = clamp((s.pump ?? 0) / 100, 0, 1) * .94;
  const recovery = s.recover == null ? null : clamp(s.recover, 45, 1600) / 1000;
  return {
    settings: s,
    // One frame for the peak estimate and look - 1 in the delay line.
    latency: look,
    get reduction() { return reduction; },
    process(L, R, n, ctx = null) {
      if (pump && ctx?.kicks) {
        const span = recovery ?? Math.max(.045, ctx.secondsPerBeat * .72);
        for (let i = 0; i < n; i++) {
          const now = ctx.time + i / rate;
          while (ctx.kicks[kick + 1] <= now) kick++;
          const t = now - (ctx.kicks[kick] ?? -10);
          if (t < .008 || t >= span) continue;
          const x = Math.min(1, (t - .008) / .022), y = (t - .008) / (span - .008);
          const before = clamp(((ctx.kicks[kick + 1] ?? Infinity) - now) / .004, 0, 1);
          const g = 1 - pump * x * x * (3 - 2 * x) * (.5 + .5 * Math.cos(Math.PI * y)) * before;
          L[i] *= g; R[i] *= g;
        }
      }
      let lz0 = z0, lz1 = z1, lz2 = z2, lz3 = z3, lz4 = z4, lz5 = z5, lz6 = z6, lz7 = z7, lz8 = z8, lz9 = z9, lz10 = z10, lz11 = z11;
      let lhl1 = hl1, lhl2 = hl2, lhr1 = hr1, lhr2 = hr2, lhBand = hBand, lhAll = hAll, lhCount = hCount, lhTarget = hTarget, lhCut = hCut;
      let lsz1 = sz1, lsz2 = sz2;
      for (let i = 0; i < n; i++) {
        let l = L[i] * gain, r = R[i] * gain;
        let yl = t0b0 * l + lz0; lz0 = t0b1 * l - t0a1 * yl + lz1; lz1 = t0b2 * l - t0a2 * yl; l = yl;
        let yr = t0b0 * r + lz2; lz2 = t0b1 * r - t0a1 * yr + lz3; lz3 = t0b2 * r - t0a2 * yr; r = yr;
        yl = t1b0 * l + lz4; lz4 = t1b1 * l - t1a1 * yl + lz5; lz5 = t1b2 * l - t1a2 * yl; l = yl;
        yr = t1b0 * r + lz6; lz6 = t1b1 * r - t1a1 * yr + lz7; lz7 = t1b2 * r - t1a2 * yr; r = yr;
        yl = t2b0 * l + lz8; lz8 = t2b1 * l - t2a1 * yl + lz9; lz9 = t2b2 * l - t2a2 * yl; l = yl;
        yr = t2b0 * r + lz10; lz10 = t2b1 * r - t2a1 * yr + lz11; lz11 = t2b2 * r - t2a2 * yr; r = yr;
        // Harshness guard: when the 2.5–5 kHz band carries more than its share of the mix, a band-pass
        // copy of it is taken away, up to 3 dB, and handed back as the band settles.
        const vl = l - lhl2, bl = hA1 * lhl1 + hA2 * vl, ll = lhl2 + hA2 * lhl1 + hA3 * vl;
        lhl1 = 2 * bl - lhl1; lhl2 = 2 * ll - lhl2;
        const vr = r - lhr2, br = hA1 * lhr1 + hA2 * vr, lr = lhr2 + hA2 * lhr1 + hA3 * vr;
        lhr1 = 2 * br - lhr1; lhr2 = 2 * lr - lhr2;
        lhBand += (bl * bl + br * br - lhBand) * hFollow; lhAll += (l * l + r * r - lhAll) * hFollow;
        if (++lhCount === 32) {
          lhCount = 0;
          const over = 10 * Math.log10((lhBand + 1e-12) / (lhAll + 1e-12)) - hThreshold;
          lhTarget = over > 0 && lhAll > 1e-5 ? 1 - dbToGain(-Math.min(3, over * .6)) : 0;
        }
        lhCut += (lhTarget - lhCut) * hGlide;
        const cutK = lhCut * harshK;
        l -= bl * cutK; r -= br * cutK;
        const mid = (l + r) * .5, sx = (l - r) * .5;
        const sy = sb0 * sx + lsz1; lsz1 = sb1 * sx - sa1 * sy + lsz2; lsz2 = sb2 * sx - sa2 * sy;
        const side = sy * width;
        L[i] = mid + side; R[i] = mid - side;
      }
      z0 = lz0; z1 = lz1; z2 = lz2; z3 = lz3; z4 = lz4; z5 = lz5; z6 = lz6; z7 = lz7; z8 = lz8; z9 = lz9; z10 = lz10; z11 = lz11;
      hl1 = lhl1; hl2 = lhl2; hr1 = lhr1; hr2 = lhr2; hBand = lhBand; hAll = lhAll; hCount = lhCount; hTarget = lhTarget; hCut = lhCut;
      sz1 = lsz1; sz2 = lsz2;
      if (low) low(L, R, n, s.low);
      if (tape) {
        tapeWow(L, R, n, tape * 45, ctx);
        tapeTop(L, R, n, 16000 - 9500 * tape);
        for (let i = 0; i < n; i++) { const h = hiss() * .0016 * tape; L[i] += h; R[i] += hiss() * .0016 * tape; }
      }
      if (s.glue > 0) glue(L, R, n, -8 - s.glue * .2, 1.4 + s.glue * .02, s.glue * .045);
      const drive = 1 + (sat + tape * .6) * 1.6, match = 1 / drive * (1 + (drive - 1) * .12);
      const doSat = sat || tape;
      let lHead = head, lTail = tail, lClock = clock, lEnv = envelope, lSum = sum, lRed = 0;
      let l0 = histL0, l1 = histL1, l2 = histL2, r0 = histR0, r1 = histR1, r2 = histR2;
      for (let i = 0; i < n; i++) {
        // The level the glue has settled is lifted into the clipper and limiter.
        let l = L[i] * lift, r = R[i] * lift;
        // Gentle odd-harmonic curve, level-matched at small signals.
        if (doSat) { l = softClip(l * drive) * match; r = softClip(r * drive) * match; }
        const al = l < 0 ? -l : l, ar = r < 0 ? -r : r;
        if (al > knee) l = (l < 0 ? -1 : 1) * (knee + room * Math.tanh((al - knee) / room));
        if (ar > knee) r = (r < 0 ? -1 : 1) * (knee + room * Math.tanh((ar - knee) / room));
        // The peak between the previous two samples, estimated from four (a cubic through them), stands for the true peak.
        const pl0 = l0, pl1 = l1, pl2 = l2, pr0 = r0, pr1 = r1, pr2 = r2;
        l0 = pl1; l1 = pl2; l2 = l; r0 = pr1; r1 = pr2; r2 = r;
        const ml = (9 * (pl1 + pl2) - pl0 - l) * .0625, mr = (9 * (pr1 + pr2) - pr0 - r) * .0625;
        const al2 = pl2 < 0 ? -pl2 : pl2, ar2 = pr2 < 0 ? -pr2 : pr2, aml = ml < 0 ? -ml : ml, amr = mr < 0 ? -mr : mr;
        let peak = al2 > ar2 ? al2 : ar2;
        if (aml > peak) peak = aml;
        if (amr > peak) peak = amr;
        const want = peak > ceiling ? ceiling / peak : 1;
        // Sliding minimum of `want` over the last `look` samples.
        while (lTail !== lHead && queueWant[(lTail - 1) & mask] >= want) lTail = (lTail - 1) & mask;
        queueAt[lTail] = lClock; queueWant[lTail] = want; lTail = (lTail + 1) & mask;
        while (lHead !== lTail && queueAt[lHead] <= lClock - look) lHead = (lHead + 1) & mask;
        const lowest = queueWant[lHead];
        lEnv = lowest < lEnv ? lowest : lowest + (lEnv - lowest) * release;
        const ci = lClock & mask;
        lSum += lEnv - held[(lClock - look) & mask]; held[ci] = lEnv;
        // Delay the audio to line up with the averaged gain (one sample more for the estimate's own delay).
        delayL[ci] = pl2; delayR[ci] = pr2;
        const g = lSum * invLook, at = (lClock - look + 1) & mask;
        lClock++;
        if ((lClock & 65535) === 0) { lSum = 0; for (let k = 0; k < look; k++) lSum += held[(lClock - 1 - k) & mask]; }
        let outl = delayL[at] * g, outr = delayR[at] * g;
        if (outl > ceiling) outl = ceiling; else if (outl < -ceiling) outl = -ceiling;
        if (outr > ceiling) outr = ceiling; else if (outr < -ceiling) outr = -ceiling;
        L[i] = outl; R[i] = outr;
        if (1 - g > lRed) lRed = 1 - g;
      }
      head = lHead; tail = lTail; clock = lClock; envelope = lEnv; sum = lSum; reduction = lRed;
      histL0 = l0; histL1 = l1; histL2 = l2; histR0 = r0; histR1 = r1; histR2 = r2;
    }
  };
}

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
function makeChorus(rate) {
  const len = 1 << Math.ceil(Math.log2(Math.max(4, rate * .05 + 2))), mask = len - 1;
  const d0 = new Float32Array(len), d1 = new Float32Array(len);
  let w = 0, phase = 0;
  const tap0 = rate * .0125, tap1 = rate * .0195, tap2 = rate * .0145, tap3 = rate * .0215, step = .55 / rate;
  return (L, R, n, amount, ctx) => {
    const a = clamp(amount / 100, 0, 1), wet = .62 * a, dry = 1 - wet * .35, wet7 = wet * .7, depth = (1.2 + 2.6 * a) * rate / 1000;
    phase = ctx.time * .55 % 1;                          // every sweep is locked to track time, so a seek lands mid-sweep exactly
    for (let i = 0; i < n; i++) {
      d0[w] = L[i]; d1[w] = R[i]; w = (w + 1) & mask;
      phase += step;
      if (phase >= 1) phase -= 1;
      const p137 = phase * 1.37;
      let pos = w - 1 - (tap0 + depth * lfo(phase)), idx = Math.floor(pos), f = pos - idx;
      const r0 = d0[idx & mask] * (1 - f) + d0[(idx + 1) & mask] * f;
      pos = w - 1 - (tap1 + depth * lfo(p137 + .25)); idx = Math.floor(pos); f = pos - idx;
      const r1 = d1[idx & mask] * (1 - f) + d1[(idx + 1) & mask] * f;
      pos = w - 1 - (tap2 + depth * lfo(phase + .33)); idx = Math.floor(pos); f = pos - idx;
      const r2 = d1[idx & mask] * (1 - f) + d1[(idx + 1) & mask] * f;
      pos = w - 1 - (tap3 + depth * lfo(p137 + .66)); idx = Math.floor(pos); f = pos - idx;
      const r3 = d0[idx & mask] * (1 - f) + d0[(idx + 1) & mask] * f;
      L[i] = L[i] * dry + (r0 + .6 * r1) * wet7; R[i] = R[i] * dry + (r2 + .6 * r3) * wet7;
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
/** Sidechain: each kick (or grid beat) pushes the part down, and it swells back before the next. */
function makeDuck(rate) {
  let level = 1;
  const invRate = 1 / rate;
  return (L, R, n, depth, division, ctx) => {
    const d = clamp(depth / 100, 0, 1) * .88, recover = Math.max(.08, ctx.secondsPerBeat * .42), invRecover = -1 / recover;
    if (division) {
      const div4 = division / 4, scale = ctx.secondsPerBeat / div4;
      for (let i = 0; i < n; i++) {
        const p = (ctx.beat + i * ctx.beatStep) * div4;
        const since = (p - Math.floor(p)) * scale;
        const target = since < 0 || since > 2 ? 1 : 1 - d * Math.exp(since * invRecover) * Math.min(1, since * 250 + .25);
        level += (target - level) * .02;
        L[i] *= level; R[i] *= level;
      }
    } else {
      const t0 = ctx.time, nextKick = ctx.nextKick, lastKick = ctx.lastKick;
      for (let i = 0; i < n; i++) {
        const t = t0 + i * invRate;
        const since = t >= nextKick ? t - nextKick : t - lastKick;
        const target = since < 0 || since > 2 ? 1 : 1 - d * Math.exp(since * invRecover) * Math.min(1, since * 250 + .25);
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
  room: {size: 22, decay: 6, damp: 55, pre: 4, mod: 10, about: 'a small dry room; glue without a tail'},
  studio: {size: 35, decay: 10, damp: 45, pre: 8, mod: 15, about: 'a tight live room'},
  plate: {size: 48, decay: 17, damp: 28, pre: 10, mod: 25, about: 'bright, dense and smooth; vocals, snares, synth pop'},
  hall: {size: 80, decay: 28, damp: 45, pre: 24, mod: 30, about: 'a concert hall; the default'},
  cathedral: {size: 100, decay: 60, damp: 50, pre: 40, mod: 35, about: 'very long stone tail; ambient and choral'},
  dark: {size: 85, decay: 34, damp: 82, pre: 20, mod: 30, about: 'a long tail with no top; dub, lo-fi, deep house'},
  shimmer: {size: 90, decay: 48, damp: 35, pre: 20, mod: 45, shim: 45, about: 'a hall whose tail climbs an octave; ambient, post-rock'},
  bloom: {size: 95, decay: 80, damp: 60, pre: 60, mod: 60, about: 'a slow swelling wash that all but freezes; drones'}
});

function pitchShifter(rate, ratio) {
  const window = Math.round(rate * .085), line = delayLine(window * 2 + 8);
  let position = 0;
  return x => {
    line.write(x);
    position += 1 - ratio;                               // delay shrinks when shifting up
    if (position < 0) position += window;
    if (position >= window) position -= window;
    const second = (position + window / 2) % window;
    const fade = .5 - .5 * Math.cos(tau * position / window);
    return line.read(position + 2) * fade + line.read(second + 2) * (1 - fade);
  };
}

export function createSpace(rate, settings = {}) {
  const type = spaces[settings.type] ?? spaces.hall;
  const s = {...type, ...settings};
  const size = clamp(s.size / 100, .05, 1.2), t60 = clamp(s.decay / 10, .15, 30), damp = clamp(s.damp / 100, 0, .98);
  const base = Int32Array.from([29.7, 37.1, 41.1, 43.7, 47.9, 53.3, 59.9, 67.3], ms => Math.round(ms * (.35 + 1.25 * size) * rate / 1000));
  const ring = maxSamples => { const len = 1 << Math.ceil(Math.log2(Math.max(4, maxSamples + 2))); return {data: new Float32Array(len), mask: len - 1, w: 0}; };
  const rings = Array.from(base, length => ring(length + 64));
  const gains = Float64Array.from(base, length => 10 ** (-3 * length / (t60 * rate)));
  // High frequencies die roughly three times faster at full damping.
  const lowpass = new Float32Array(8), coefficient = .08 + .9 * (1 - damp) ** 1.5;
  const preL = ring(rate * .25), preR = ring(rate * .25), preDelay = Math.round(clamp(s.pre, 0, 240) * rate / 1000) + 1;
  const makeDiff = len => ({...ring(len * rate / 29761 + 4), tap: Math.round(len * rate / 29761)});
  const diffL0 = makeDiff(142), diffL1 = makeDiff(379), diffR0 = makeDiff(107), diffR1 = makeDiff(277);
  const modDepth = clamp(s.mod / 100, 0, 1) * 9;
  const meanLength = base.reduce((a, b) => a + b, 0) / 8, tankEnergy = 2 * t60 * rate / (13.8 * meanLength);
  const perTrip = clamp((s.shim ?? 0) / 100, 0, 1) * .7;
  const shimmer = s.shim ? [pitchShifter(rate, 2), pitchShifter(rate, 2)] : null, shimGain = Math.sqrt(perTrip / tankEnergy);
  const feed = [0, 1].map(() => [section(biquad('highpass', 240, rate, .7)), section(biquad('lowpass', 5200, rate, .7))]);
  const [cb0, cb1, cb2, ca1, ca2] = biquad('highpass', s.lo ?? 160, rate, .7);
  let cz1L = 0, cz2L = 0, cz1R = 0, cz2R = 0;
  // A longer tail piles up more energy; trim it so every space returns about the same loudness.
  const level = .36 * (2.8 / t60) ** .35 * (s.shim ? Math.sqrt(1 - perTrip) : 1);
  const read = new Float32Array(8);
  const phaseStep = .31 / rate;
  let phase = 0, upL = 0, upR = 0;
  return {
    settings: s,
    /** Adds the room's answer to `inL`/`inR` into `outL`/`outR`. */
    process(inL, inR, outL, outR, n, ctx) {
      if (ctx) phase = ctx.time * .31 % 1;
      for (let i = 0; i < n; i++) {
        preL.data[preL.w] = inL[i] + upL * shimGain; preL.w = (preL.w + 1) & preL.mask;
        preR.data[preR.w] = inR[i] + upR * shimGain; preR.w = (preR.w + 1) & preR.mask;
        let l = preL.data[(preL.w - preDelay) & preL.mask], r = preR.data[(preR.w - preDelay) & preR.mask];
        { const d = diffL0.data[(diffL0.w - diffL0.tap) & diffL0.mask], y = d - .6 * l; diffL0.data[diffL0.w] = l + .6 * y; diffL0.w = (diffL0.w + 1) & diffL0.mask; l = y; }
        { const d = diffL1.data[(diffL1.w - diffL1.tap) & diffL1.mask], y = d - .6 * l; diffL1.data[diffL1.w] = l + .6 * y; diffL1.w = (diffL1.w + 1) & diffL1.mask; l = y; }
        { const d = diffR0.data[(diffR0.w - diffR0.tap) & diffR0.mask], y = d - .6 * r; diffR0.data[diffR0.w] = r + .6 * y; diffR0.w = (diffR0.w + 1) & diffR0.mask; r = y; }
        { const d = diffR1.data[(diffR1.w - diffR1.tap) & diffR1.mask], y = d - .6 * r; diffR1.data[diffR1.w] = r + .6 * y; diffR1.w = (diffR1.w + 1) & diffR1.mask; r = y; }
        phase += phaseStep;
        if (phase >= 1) phase -= 1;
        let sum = 0;
        for (let k = 0; k < 8; k++) {
          const rk = rings[k], data = rk.data, mask = rk.mask;
          let x;
          if (modDepth && (k === 1 || k === 6)) {
            const delay = base[k] - 1 - modDepth * (1 + sine(phase + k * .17));
            const pos = rk.w - 1 - delay, idx = Math.floor(pos), f = pos - idx;
            x = data[idx & mask] * (1 - f) + data[(idx + 1) & mask] * f;
          } else {
            x = data[(rk.w - base[k]) & mask];
          }
          const lp = lowpass[k] + coefficient * (x - lowpass[k]);
          lowpass[k] = lp;
          const v = lp * gains[k];
          read[k] = v;
          sum += v;
        }
        sum *= .25;                                        // Householder reflection: mixes every line into every other
        for (let k = 0; k < 8; k++) {
          const rk = rings[k];
          rk.data[rk.w] = read[k] - sum + (k & 1 ? r : l);
          rk.w = (rk.w + 1) & rk.mask;
        }
        const wetL = read[0] - read[2] + read[4] - read[6], wetR = read[1] - read[3] + read[5] - read[7];
        if (shimmer) {
          upL = clamp(shimmer[0](feed[0][1].run(feed[0][0].run(wetL))), -4, 4);
          upR = clamp(shimmer[1](feed[1][1].run(feed[1][0].run(wetR))), -4, 4);
        }
        const yL = cb0 * wetL + cz1L; cz1L = cb1 * wetL - ca1 * yL + cz2L; cz2L = cb2 * wetL - ca2 * yL;
        const yR = cb0 * wetR + cz1R; cz1R = cb1 * wetR - ca1 * yR + cz2R; cz2R = cb2 * wetR - ca2 * yR;
        outL[i] += yL * level; outR[i] += yR * level;
      }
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

export function createEcho(rate, settings = {}) {
  const s = {time: '8d', fb: 42, tone: 55, ping: true, wow: 12, lo: 180, ...settings};
  const len = 1 << Math.ceil(Math.log2(Math.max(4, rate * 3 + 2))), mask = len - 1;
  const d0 = new Float32Array(len), d1 = new Float32Array(len);
  let w = 0;
  const feedback = clamp(s.fb / 100, 0, .95), ping = Boolean(s.ping);
  const [lb0, lb1, lb2, la1, la2] = biquad('lowpass', 700 * 2 ** (clamp(s.tone, 0, 100) / 100 * 4.2), rate, .6);
  const [hb0, hb1, hb2, ha1, ha2] = biquad('highpass', s.lo, rate, .7);
  let lz1L = 0, lz2L = 0, lz1R = 0, lz2R = 0, hz1L = 0, hz2L = 0, hz1R = 0, hz2R = 0;
  const beats = divisionBeats(s.time) ?? .75, wobble = clamp(s.wow / 100, 0, 1) * rate * .0012, phaseStep = .37 / rate;
  let delay = 0, phase = 0, lastL = 0, lastR = 0;
  return {
    settings: s,
    process(inL, inR, outL, outR, n, ctx) {
      const target = clamp(beats * ctx.secondsPerBeat * rate, 32, rate * 2.9);
      if (!delay) delay = target;
      phase = ctx.time * .37 % 1;
      for (let i = 0; i < n; i++) {
        delay += (target - delay) * .0004;               // a tempo change bends the repeats like tape
        phase += phaseStep;
        if (phase >= 1) phase -= 1;
        const pos = w - 1 - (delay + wobble * (1 + sine(phase))), idx = Math.floor(pos), f = pos - idx;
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
        lastL = Math.tanh(hl * 1.1) / 1.1; lastR = Math.tanh(hr * 1.1) / 1.1;
        outL[i] += lastL * .8; outR[i] += lastR * .8;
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
 * The last stage: narrow the lows to the centre, glue the mix with a slow
 * compressor, add a little harmonic density, then hold the peaks under the
 * ceiling with a look-ahead limiter.
 */
export function createMaster(rate, settings = {}) {
  const s = {glue: 35, sat: 12, air: 0, low: 0, wide: 100, tape: 0, ceil: -1, gain: 0, ...settings};
  // Every setting has a range, so no score can turn the master into a wall of limiting.
  s.gain = clamp(s.gain, -24, 12); s.wide = clamp(s.wide, 0, 200); s.low = clamp(s.low, -12, 12); s.air = clamp(s.air, -12, 12); s.glue = clamp(s.glue, 0, 100);
  const sideCut = section(biquad('highpass', 130, rate, .7));
  const rumble = [section(biquad('highpass', 26, rate, .7)), section(biquad('highpass', 26, rate, .7))];
  const glue = makeComp(rate, {attack: .03, release: .28});
  const air = s.air ? makeShelf(rate, 'highshelf', 9000) : null, low = s.low ? makeShelf(rate, 'lowshelf', 90) : null;
  const tapeWow = s.tape ? makeWow(rate, 77) : null, tapeTop = s.tape ? makeFilter(rate, 'low') : null, hiss = noiseSource(31);
  const look = Math.round(rate * .0025), aheadL = delayLine(look + 4), aheadR = delayLine(look + 4);
  const ceiling = dbToGain(clamp(s.ceil, -12, 0)), release = Math.exp(-1 / (.09 * rate)), gain = dbToGain(s.gain);
  const attack = 1 - Math.exp(-6 / look);
  const sat = clamp(s.sat / 100, 0, 1), tape = clamp(s.tape / 100, 0, 1);
  let limit = 1, reduction = 0;
  return {
    settings: s,
    get reduction() { return reduction; },
    process(L, R, n, ctx = null) {
      for (let i = 0; i < n; i++) {
        const l = rumble[0].run(L[i]) * gain, r = rumble[1].run(R[i]) * gain;
        const mid = (l + r) * .5, side = sideCut.run((l - r) * .5) * s.wide / 100;
        L[i] = mid + side; R[i] = mid - side;
      }
      if (low) low(L, R, n, s.low);
      if (air) air(L, R, n, s.air);
      if (tape) {
        tapeWow(L, R, n, tape * 45, ctx);
        tapeTop(L, R, n, 16000 - 9500 * tape);
        for (let i = 0; i < n; i++) { const h = hiss() * .0016 * tape; L[i] += h; R[i] += hiss() * .0016 * tape; }
      }
      if (s.glue > 0) glue(L, R, n, 0, -16 - s.glue * .08, 1.3 + s.glue * .012);
      const drive = 1 + (sat + tape * .6) * 1.6, norm = 1 / drive;
      reduction = 0;
      for (let i = 0; i < n; i++) {
        let l = L[i], r = R[i];
        if (sat || tape) {
          // Gentle odd-harmonic curve, level-matched at small signals.
          l = Math.tanh(l * drive) * norm * (1 + (drive - 1) * .12); r = Math.tanh(r * drive) * norm * (1 + (drive - 1) * .12);
        }
        const peak = Math.max(Math.abs(l), Math.abs(r));
        const want = peak > ceiling ? ceiling / peak : 1;
        limit = want < limit ? limit + (want - limit) * attack : want + (limit - want) * release;
        aheadL.write(l); aheadR.write(r);
        // The gain computed now is applied to audio from a moment ago, so it is already down when the peak arrives.
        const outL = aheadL.tap(look) * limit, outR = aheadR.tap(look) * limit;
        L[i] = clamp(outL, -ceiling, ceiling); R[i] = clamp(outR, -ceiling, ceiling);
        if (1 - limit > reduction) reduction = 1 - limit;
      }
    }
  };
}

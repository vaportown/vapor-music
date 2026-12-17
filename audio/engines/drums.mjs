// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {chipHit} from './chip-kit.mjs';
import {padHit} from './drum-memory.mjs';
import {bongo, clave, conga, cowbell, crossStick, cymbal, frame, guiro, kick, snare,
  tom as acousticTom} from './acoustic-kit.mjs';
import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';

// Drum and percussion synthesis. Every kit answers the same lane names; the
// style decides how each piece is built: swept sines and filtered noise for
// the drum machines, membrane modes with beater and snare-wire noise for the
// acoustic kits, struck modes and shaken grains for hand percussion.

function buffer(seconds, rate) { return new Float32Array(Math.max(32, Math.ceil(seconds * rate))); }

// A sine whose pitch falls from `from` to `to`: kicks, toms, congas. `knock` adds a much faster
// first drop from about two octaves up, the beater's thud, and `hold` keeps the body at full level
// for a moment before it decays, which is what makes a kick hit rather than blip.
function sweep(out, rate, {from, to, fall = .03, decay = .3, level = 1, drive = 0, hold = 0, knock = 0, start = 0}) {
  let phase = start;
  const gain = 1 + drive * 5, norm = drive ? 1 / Math.tanh(gain) : 1, rise = Math.max(1, Math.round(.0006 * rate));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, hz = to + (from - to) * Math.exp(-t / fall) + (knock ? knock * from * 3 * Math.exp(-t / .0022) : 0);
    phase += hz / rate;
    const env = (t < hold ? 1 : Math.exp(-(t - hold) / decay)) * (i < rise ? i / rise : 1);
    let s = Math.sin(tau * phase);
    if (drive) s = Math.tanh(s * gain) * norm;
    out[i] += s * env * level;
  }
}
// Filtered noise with its own envelope: snares, claps, hats, shakers.
function noise(out, rate, seed, {type = 'bandpass', hz = 4000, q = .8, decay = .1, level = 1, attack = 0, start = 0, second = null, gateAt = 0}) {
  const source = noiseSource(seed), temp = new Float32Array(out.length);
  const from = Math.round(start * rate), rise = Math.round(attack * rate);
  for (let i = from; i < out.length; i++) {
    const t = (i - from) / rate;
    let env = Math.exp(-t / decay);
    if (rise && i - from < rise) env *= (i - from) / rise;
    if (gateAt && t > gateAt) env *= Math.exp(-(t - gateAt) / .012);
    temp[i] = source() * env;
  }
  section(biquad(type, hz, rate, q)).block(temp);
  if (second) section(biquad(second[0], second[1], rate, second[2] ?? .7)).block(temp);
  for (let i = 0; i < out.length; i++) out[i] += temp[i] * level;
}
// Six detuned squares through a high filter: the metallic core of a machine cymbal.
// The same metal is asked for twice by a piece struck on both sides; the second time it is copied.
const metalMemo = new Map();
function metal(out, rate, options) {
  const key = rate + '|' + out.length + '|' + JSON.stringify({...options, level: 0});
  let temp = metalMemo.get(key);
  if (!temp) {
    temp = metalTone(out.length, rate, options);
    metalMemo.set(key, temp);
    if (metalMemo.size > 8) metalMemo.delete(metalMemo.keys().next().value);
  }
  const level = options.level ?? 1;
  for (let i = 0; i < out.length; i++) out[i] += temp[i] * level;
}
function metalTone(length, rate, {freqs = [205.3, 304.4, 369.6, 522.7, 540, 800], scale = 1, decay = .05, hp = 6500, bp = null, attack = .0005}) {
  const temp = new Float32Array(length), phases = freqs.map((_, i) => i * .37 % 1), fade = Math.exp(-1 / (decay * rate)), steps = freqs.map(f => f * scale / rate);
  let env = 1 / freqs.length;
  for (let i = 0; i < length; i++) {
    let s = 0;
    for (let k = 0; k < freqs.length; k++) {
      phases[k] += steps[k];
      if (phases[k] >= 1) phases[k] -= 1;
      s += phases[k] < .5 ? 1 : -1;
    }
    temp[i] = s * env * Math.min(1, i / (attack * rate));
    env *= fade;
  }
  if (bp) section(biquad('bandpass', bp, rate, 1.2)).block(temp);
  section(biquad('highpass', hp, rate, .8)).block(temp);
  section(biquad('highpass', hp, rate, .8)).block(temp);
  return temp;
}
// Decaying partials: shells, bells, wood.
function modes(out, rate, list, level = 1) {
  for (const [hz, gain, decay] of list) {
    if (hz > rate * .45) continue;
    const w = tau * hz / rate, r = Math.exp(-1 / (decay * rate)), a = 2 * r * Math.cos(w), b = r * r;
    let y1 = gain * level * Math.sin(w), y2 = 0;
    const end = Math.min(out.length, Math.ceil(decay * 7 * rate));
    for (let i = 0; i < end; i++) { out[i] += y1; const y = a * y1 - b * y2; y2 = y1; y1 = y; }
  }
}
function finish(out, rate, {lp, lpQ = .7, hp, drive, fade = .004} = {}) {
  if (hp) section(biquad('highpass', hp, rate, .7)).block(out);
  if (drive) { const g = 1 + drive * 6, n = Math.tanh(g); for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * g) / n; }
  if (lp) section(biquad('lowpass', lp, rate, lpQ)).block(out);
  const tail = Math.min(out.length, Math.round(fade * rate));
  for (let i = 0; i < tail; i++) out[out.length - 1 - i] *= i / tail;
  return out;
}

const pieces = {
  // ---- kicks
  k(style, v, rate, seed) {
    const s = {
      808: {len: 1.2, from: 140, to: 47, fall: .04, decay: .45, hold: .02, click: .1, drive: .22, knock: .25},
      909: {len: .6, from: 280, to: 52, fall: .02, decay: .21, hold: .022, click: .45, drive: .45, knock: .5, start: .2},
      hand: {len: .7, from: 110, to: 62, fall: .04, decay: .3, click: .25}
    }[style];
    const out = buffer(s.len, rate);
    // A harder hit starts higher and knocks harder.
    sweep(out, rate, {from: s.from * (.88 + .24 * v), to: s.to, fall: s.fall, decay: s.decay * (.9 + .15 * v), hold: s.hold ?? 0, drive: s.drive ?? 0,
      knock: (s.knock ?? 0) * (.4 + .6 * v), start: s.start ?? 0});
    noise(out, rate, seed, {type: 'bandpass', hz: 3000, q: .6, decay: .0035, level: s.click * (.4 + v)});
    return finish(out, rate, {hp: 24});
  },
  // ---- snares
  s(style, v, rate, seed) {
    const s = {
      808: {len: .4, tones: [[178, .7, .07], [331, .4, .05]], hz: 5200, type: 'highpass', decay: .13, noise: .7},
      909: {len: .45, tones: [[196, .8, .06], [372, .3, .04]], hz: 3400, type: 'highpass', decay: .16, noise: 1, snap: true},
      hand: {len: .3, tones: [[330, .6, .05], [520, .3, .03]], hz: 3000, type: 'bandpass', q: .7, decay: .06, noise: .5}
    }[style];
    const out = buffer(s.len, rate);
    // The head's fundamental drops a little as it is struck; the overtones ring at their own pitches.
    const [[hz, gain, decay], ...overtones] = s.tones;
    sweep(out, rate, {from: hz * (1.3 + .2 * v), to: hz, fall: .011, decay: decay * .9, level: gain * (.5 + .5 * v), start: .1});
    modes(out, rate, overtones, .5 + .5 * v);
    noise(out, rate, seed, {type: s.type, hz: s.hz, q: s.q ?? .7, decay: s.decay * (.7 + .5 * v), level: s.noise * (.4 + .6 * v), attack: .0007});
    if (s.snap) noise(out, rate, seed + 2, {type: 'highpass', hz: 1500, decay: .012, level: .6});
    return finish(out, rate, {hp: 110});
  },
  c(style, v, rate, seed) {
    const out = buffer(.5, rate), hz = style === '808' ? 1100 : style === 'acoustic' || style === 'brush' ? 1700 : 1300;
    for (const [start, level] of [[0, .8], [.011, .7], [.023, .75], [.034, 1]])
      noise(out, rate, seed + Math.round(start * 1000), {type: 'bandpass', hz, q: 1.4, decay: start > .03 ? .11 : .008, level: level * (.5 + .5 * v), start});
    return finish(out, rate, {hp: 300});
  },
  r(style, v, rate, seed) {
    const out = buffer(.12, rate);
    if (style === '808' || style === '909') modes(out, rate, [[455, .7, .012], [1667, .5, .008]]);
    else modes(out, rate, [[520, .6, .02], [1210, .5, .012], [2200, .25, .008]]);
    noise(out, rate, seed, {type: 'highpass', hz: 3000, decay: .004, level: .5});
    return finish(out, rate, {hp: 200});
  },
  sn(style, v, rate, seed) {
    const out = buffer(.2, rate);
    noise(out, rate, seed, {type: 'bandpass', hz: 2300, q: 2.2, decay: .02, level: 1});
    noise(out, rate, seed + 1, {type: 'bandpass', hz: 1400, q: 1.5, decay: .05, level: .3, start: .004});
    return finish(out, rate, {hp: 500});
  },
  // ---- hats and cymbals
  h(style, v, rate, seed) { return hat(style, v, rate, seed, 'closed'); },
  p(style, v, rate, seed) { return hat(style, v, rate, seed, 'pedal'); },
  o(style, v, rate, seed) { return hat(style, v, rate, seed, 'open'); },
  rd(style, v, rate, seed) {
    const out = buffer(2.2, rate);
    metal(out, rate, {scale: 1.9, decay: .9, level: .5, hp: 3500, bp: 6200});
    modes(out, rate, [[3970, .12, .5], [5320, .1, .4], [7310, .06, .3]], .6 + .4 * v);
    noise(out, rate, seed, {type: 'highpass', hz: 6000, decay: .03, level: .3 * v});
    return finish(out, rate, {hp: 900, lp: style === 'lofi' ? 6000 : undefined});
  },
  rb(style, v, rate, seed) {
    const out = buffer(1.6, rate);
    modes(out, rate, [[1130, .35, .5], [2710, .3, .45], [4130, .2, .35], [5890, .12, .25]], .6 + .4 * v);
    metal(out, rate, {scale: 1.7, decay: .5, level: .2, hp: 3000});
    return finish(out, rate, {hp: 600});
  },
  cr(style, v, rate, seed) {
    const out = buffer(2.6, rate), machine = style === '808' || style === '909' || style === 'linn';
    noise(out, rate, seed, {type: 'highpass', hz: machine ? 4200 : 3000, decay: machine ? .7 : .9, level: .8, attack: .002});
    metal(out, rate, {scale: 1.45, decay: .8, level: .45, hp: 2800});
    return finish(out, rate, {hp: 600, lp: style === 'lofi' ? 6500 : undefined});
  },
  // ---- toms
  lt(style, v, rate, seed) { return tom(style, v, rate, seed, 88); },
  mt(style, v, rate, seed) { return tom(style, v, rate, seed, 128); },
  ht(style, v, rate, seed) { return tom(style, v, rate, seed, 176); },
  tk(style, v, rate, seed) {
    const out = buffer(1.2, rate);
    sweep(out, rate, {from: 120, to: 62, fall: .05, decay: .45});
    modes(out, rate, [[148, .3, .2], [221, .15, .12]]);
    noise(out, rate, seed, {type: 'bandpass', hz: 900, q: .8, decay: .015, level: .8 * v});
    return finish(out, rate, {hp: 30});
  },
  // ---- small percussion
  sh(style, v, rate, seed) {
    const out = buffer(.14, rate);
    noise(out, rate, seed, {type: 'bandpass', hz: 6800, q: .9, decay: .035, level: 1, attack: .018, second: ['highpass', 4200]});
    return finish(out, rate);
  },
  tb(style, v, rate, seed) {
    const out = buffer(.4, rate);
    metal(out, rate, {scale: 2.6, decay: .12, level: .7, hp: 7000});
    noise(out, rate, seed, {type: 'highpass', hz: 7500, decay: .1, level: .5, attack: .002});
    return finish(out, rate);
  },
  cb(style, v, rate) {
    const out = buffer(.5, rate), temp = new Float32Array(out.length);
    let a = 0, b = 0;
    for (let i = 0; i < out.length; i++) {
      a += 540 / rate; b += 800 / rate;
      const t = i / rate;
      temp[i] = ((a % 1 < .5 ? 1 : -1) + (b % 1 < .5 ? 1 : -1)) * .5 * (.25 * Math.exp(-t / .25) + .75 * Math.exp(-t / .03));
    }
    section(biquad('bandpass', 860, rate, 2.2)).block(temp);
    out.set(temp);
    return finish(out, rate);
  },
  cl(style, v, rate) { const out = buffer(.1, rate); modes(out, rate, [[2500, 1, .018], [5100, .15, .008]]); return finish(out, rate); },
  wb(style, v, rate) { const out = buffer(.15, rate); modes(out, rate, [[880, 1, .03], [1490, .5, .02], [2300, .2, .012]]); return finish(out, rate); },
  tr(style, v, rate) { const out = buffer(1.6, rate); modes(out, rate, [[4410, .6, .6], [6130, .5, .5], [9270, .35, .35], [11890, .2, .25]]); return finish(out, rate, {hp: 2000}); },
  cgl(style, v, rate, seed) { return hand(v, rate, seed, 196, .22); },
  cgh(style, v, rate, seed) { return hand(v, rate, seed, 294, .16); },
  bgl(style, v, rate, seed) { return hand(v, rate, seed, 392, .11); },
  bgh(style, v, rate, seed) { return hand(v, rate, seed, 554, .08); },
  gu(style, v, rate, seed) {
    const out = buffer(.22, rate);
    for (let k = 0; k < 9; k++) noise(out, rate, seed + k, {type: 'bandpass', hz: 3400, q: 2.5, decay: .004, level: .7, start: k * .02});
    return finish(out, rate);
  },
  // ---- transitions. These take their length from the score, so a riser fills the bars it is held for.
  rise(style, v, rate, seed, seconds) { return sweepNoise(rate, seed, Math.max(.4, seconds), true); },
  fall(style, v, rate, seed, seconds) { return sweepNoise(rate, seed, Math.max(.4, seconds), false); },
  rev(style, v, rate, seed, seconds) {
    const length = Math.max(.3, seconds), out = buffer(length + .05, rate);
    const source = noiseSource(seed), end = Math.round(length * rate);
    for (let i = 0; i < end; i++) out[i] = source() * Math.exp(-(end - i) / rate / (length * .28));
    section(biquad('highpass', 3200, rate, .7)).block(out);
    return finish(out, rate, {fade: .01});
  },
  imp(style, v, rate, seed) {
    const out = buffer(2.4, rate);
    sweep(out, rate, {from: 95, to: 38, fall: .09, decay: .7, drive: .3});
    noise(out, rate, seed, {type: 'lowpass', hz: 1800, decay: .45, level: .5});
    noise(out, rate, seed + 1, {type: 'highpass', hz: 5000, decay: .9, level: .12});
    return finish(out, rate, {hp: 24});
  },
  nz(style, v, rate, seed, seconds) {
    const out = buffer(Math.max(.08, seconds), rate);
    noise(out, rate, seed, {type: 'highpass', hz: 1800, decay: Math.max(.05, seconds * .5), level: .7});
    return finish(out, rate);
  }
};

function hat(style, v, rate, seed, kind) {
  const machine = style === '808' || style === '909';
  const decay = {closed: machine ? .032 : .04, pedal: .06, open: machine ? .32 : .42}[kind] * (.8 + .4 * v);
  const out = buffer(kind === 'open' ? 1.4 : .25, rate);
  if (machine) {
    metal(out, rate, {scale: style === '909' ? 1.35 : 1, decay, level: 1, hp: style === '909' ? 7200 : 6400, bp: style === '808' ? 8400 : null});
    if (style !== '808') noise(out, rate, seed, {type: 'highpass', hz: 8000, decay: decay * .9, level: .5});
  } else {
    noise(out, rate, seed, {type: 'highpass', hz: 6800, decay, level: .9, attack: .0008});
    metal(out, rate, {scale: 2.2, decay: decay * .8, level: .35, hp: 7500});
    modes(out, rate, [[8400, .08, decay], [11200, .06, decay * .8]]);
  }
  return finish(out, rate);
}
function tom(style, v, rate, seed, hz) {
  const machine = style === '808' || style === '909';
  const out = buffer(.9, rate);
  sweep(out, rate, {from: hz * (machine ? 1.9 : 1.5), to: hz, fall: machine ? .035 : .025, decay: machine ? .3 : .22});
  if (!machine) { modes(out, rate, [[hz * 1.59, .3, .12], [hz * 2.14, .15, .08]]); noise(out, rate, seed, {type: 'bandpass', hz: 2500, q: .7, decay: .01, level: .5 * v}); }
  return finish(out, rate, {hp: 40});
}
function hand(v, rate, seed, hz, decay) {
  const out = buffer(decay * 5, rate);
  sweep(out, rate, {from: hz * 1.25, to: hz, fall: .012, decay});
  modes(out, rate, [[hz * 1.56, .25, decay * .6], [hz * 2.3, .12, decay * .4]]);
  noise(out, rate, seed, {type: 'bandpass', hz: 3000, q: .8, decay: .006, level: .5 * v});
  return finish(out, rate, {hp: 80});
}
function sweepNoise(rate, seed, seconds, up) {
  const out = buffer(seconds + .08, rate), source = noiseSource(seed), filter = section(biquad('bandpass', 400, rate, 2));
  const end = Math.round(seconds * rate);
  let phase = 0;
  for (let i = 0; i < end; i++) {
    const x = i / end, position = up ? x : 1 - x;
    if (i % 32 === 0) filter.set(biquad('bandpass', 300 * 2 ** (position * 5), rate, 1.6));
    phase += 110 * 2 ** (position * 2) / rate;
    const tone = Math.sin(tau * phase) * .12;
    out[i] = (filter.run(source()) * 1.6 + tone) * (up ? x * x : (1 - x) ** 1.5);
  }
  return finish(out, rate, {fade: .03});
}

// Open the acoustic filter gradually through the middle dynamics.
// Filter before the terminal fade so the last sample reaches zero.
function acousticStroke(make, hp) {
  return (style, v, rate, seed) => {
    const open = clamp((v - .5) * 4, 0, 1);
    const lp = open < 1 ? (2500 + 16000 * v) * (1 - open) + rate * .49 * open : undefined;
    return finish(make(style, v, rate, seed), rate, {hp, lp, lpQ: .6});
  };
}

const plate = lane => acousticStroke((style, v, rate, seed) => cymbal(lane, style, v, rate, seed));
const tunedTom = hz => acousticStroke((style, v, rate, seed) => acousticTom(style, v, rate, seed, hz), 42);
const acoustic = {
  k: (style, v, rate, seed) => finish(kick(style, v, rate, seed), rate, {hp: 24}),
  lt: tunedTom(103), mt: tunedTom(137), ht: tunedTom(181),
  s: acousticStroke(snare, 94), r: acousticStroke(crossStick, 145),
  h: plate('h'), p: plate('p'), o: plate('o'),
  rd: plate('rd'), rb: plate('rb'), cr: plate('cr')
};

// Impact. The closed hat dies within a sixteenth at 165 BPM. The open hat
// rings through the offbeat unless another hat chokes it.
function impactHat(v, rate, seed, decay) {
  const out = buffer(5 * decay, rate), colour = Math.min(1, rate / 30000);
  const d = decay * (.72 + .32 * v);
  noise(out, rate, seed, {type: 'highpass', hz: 6200 * colour, decay: d, attack: .0004, level: .56});
  // Closely spaced ridges in the noise beat against one another as the metal rings.
  modes(out, rate, [[6360, .105], [6443, .09], [7821, .12], [9074, .084], [9132, .065], [11055, .06]]
    .map(([hz, gain]) => [hz * colour, gain, d * .68]));
  noise(out, rate, seed + 1, {hz: 5150 * colour, q: 1.75, decay: .005, level: .38 * v, attack: .0003});
  return finish(out, rate, {hp: 4100 * colour, lp: 12400 * colour});
}

// A falling pitch over the ring of an inharmonic shell. The lengths
// range from a rim click to a ride bell.
function impactMetal(v, rate, seed, hz, decay) {
  const out = buffer(5 * decay, rate);
  sweep(out, rate, {from: hz * (1.55 + .8 * v), to: hz, fall: decay * .15, decay, drive: .21});
  modes(out, rate, [[hz * 2.37, .44, decay * .86], [hz * 2.53, .29, decay * .6],
    [hz * 5.23, .28, decay * .42], [hz * 8.6, .18, decay * .23]], .42 + .6 * v);
  noise(out, rate, seed, {hz: 1860, q: .65, decay: .008, level: .42 + .44 * v, attack: .0004});
  return finish(out, rate, {hp: hz * .45, drive: .135, lp: 8700});
}

const impact = {
  ...pieces,
  k(style, v, rate, seed) {
    const out = buffer(.31, rate);
    // One pitch trajectory keeps the sub and its clipped parallel copy
    // phase-locked. Drive recedes before level, leaving a sine in the tail.
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const hz = 49 + 130 * Math.exp(-t / .0105) + 530 * Math.exp(-t / .0025);
      phase += tau * hz / rate;
      const fundamental = Math.sin(phase), grit = Math.exp(-t / .058);
      const clipped = Math.tanh((fundamental + .24 * Math.sin(phase * 2)) * (3 + v * 3));
      const env = Math.min(1, t / .00045) * Math.exp(-Math.max(0, t - .055) / .051);
      out[i] = (fundamental + (clipped - fundamental) * grit * .87) * env;
    }
    modes(out, rate, [[1190, .25, .0034], [2190, .14, .0021]], v);
    noise(out, rate, seed, {hz: 3400, q: .8, decay: .003, attack: .00025, level: .76 * v});
    return finish(out, rate, {hp: 23, lp: 10200, fade: .02});
  },
  s(style, v, rate, seed) {
    const out = buffer(.23, rate);
    sweep(out, rate, {from: 350 + 130 * v, to: 196, fall: .006, hold: .009, decay: .033, drive: .26, level: .72});
    modes(out, rate, [[343, .34, .028], [731, .21, .015], [1588, .17, .009]]);
    noise(out, rate, seed, {hz: 2650, q: .75, decay: .053, attack: .0005, level: .9 + .6 * v, gateAt: .097});
    noise(out, rate, seed + 1, {type: 'highpass', hz: 5200, decay: .035, level: .72 * v, start: .003});
    return finish(out, rate, {hp: 125, drive: .28, lp: 10900});
  },
  c(style, v, rate, seed) {
    const out = buffer(.205, rate);
    for (const [start, hz, decay] of [[0, 1740, .004], [.007, 1170, .0045], [.015, 2480, .004], [.021, 1420, .048]])
      noise(out, rate, seed + hz, {hz, q: 1.1, start, attack: .0004, decay, gateAt: .09});
    noise(out, rate, seed, {hz: 4600, q: .68, decay: .036, level: .68 * v, start: .019});
    return finish(out, rate, {hp: 480, drive: .35, lp: 9200});
  },
  h(style, v, rate, seed) { return impactHat(v, rate, seed, .018); },
  p(style, v, rate, seed) { return impactHat(v, rate, seed, .036); },
  o(style, v, rate, seed) { return impactHat(v, rate, seed, .128); },
  lt(style, v, rate, seed) { return impactMetal(v, rate, seed, 98, .072); },
  mt(style, v, rate, seed) { return impactMetal(v, rate, seed, 147, .062); },
  ht(style, v, rate, seed) { return impactMetal(v, rate, seed, 196, .052); },
  r(style, v, rate, seed) { return impactMetal(v, rate, seed, 392, .015); },
  rb(style, v, rate, seed) { return impactMetal(v, rate, seed, 784, .095); }
};

// Strike the same cajón at the bass port or the top edge. The slap
// excites the plate modes and two wire bursts as the panel springs back.
function box(v, rate, seed, slap) {
  const out = buffer(slap ? .32 : .52, rate), rand = noiseSource(seed);
  const low = 89 + rand() * 3;
  sweep(out, rate, {from: low * (1.12 + .16 * v), to: low, fall: .009,
    decay: slap ? .037 : .092, level: slap ? .22 : .93});
  modes(out, rate, [[163, .51, .042], [264, .69, .036], [413, .35, .026],
    [758, .31, .019], [1172, .2, .012]], (slap ? .63 : .32) * (.7 + .4 * v));
  noise(out, rate, seed, {hz: 780 + rand() * 100, q: .7, decay: .005, level: .35 + .26 * v});
  for (const start of [.001, .008 + rand() * .002])
    noise(out, rate, seed + (start * rate | 0), {type: 'highpass', hz: 1650, decay: .023 + .008 * v,
      level: (slap ? .57 : .072) * (.28 + v), start, second: ['lowpass', 7400]});
  return finish(out, rate, {hp: 46});
}

// The centre, half-open, rim, and muted strokes share the same head.
// The two hat lanes let a player mute the jingles or let them ring.
const frameHit = stroke => (_, v, rate, seed) => finish(frame(v, rate, seed, stroke), rate, {hp: 57});
const frameStrokes = {
  lt: frameHit({edge: .08, decay: .096}), mt: frameHit({edge: .5, decay: .061}),
  ht: frameHit({edge: .86, decay: .052}), p: frameHit({edge: .39, decay: .022}),
  h: frameHit({jingle: 'closed'}), o: frameHit({jingle: 'open'}),
};

const handHit = (stroke, hp, high) => (_, v, rate, seed) => finish(stroke(v, rate, seed, high), rate, {hp});
const handStrokes = {
  cgh: handHit(conga, 41, true), cgl: handHit(conga, 41, false),
  bgh: handHit(bongo, 103, true), bgl: handHit(bongo, 103, false),
  cb: handHit(cowbell, 154), cl: handHit(clave, 320), gu: handHit(guiro, 139),
};

const skins = {
  ...pieces,
  k: (_, v, rate, seed) => box(v, rate, seed, false),
  s: (_, v, rate, seed) => box(v, rate, seed, true),
  r(_, v, rate, seed) {
    const out = buffer(.115, rate);
    modes(out, rate, [[441, .32, .017], [1120, .59, .013], [1930, .49, .011], [3150, .28, .008]]);
    noise(out, rate, seed, {hz: 2540, q: .6, decay: .005, level: .53 + .31 * v});
    return finish(out, rate, {hp: 245});
  },
  c(_, v, rate, seed) {
    // Move from cupped palms to an open finger strike. The vent between
    // the palms sets a Helmholtz resonance. The grooves between adjacent
    // fingers sound as shorter, closed-end pipes (PhysRevResearch.7.013259).
    const out = buffer(.10, rate), rand = noiseSource(seed), air = noiseSource(seed + 293);
    const x = clamp((v - .30) * 1.63 + .035 * rand(), 0, 1);
    const open = x * x * (3 - 2 * x);
    const volume = (34 - 20 * open + 2.4 * rand()) * 1e-6; // cubic metres
    const vent = (57 + 38 * open + 9 * rand()) * 1e-6;
    const depth = .016 + .002 * rand();
    const cavity = 343 / tau * Math.sqrt(vent / (volume * depth));
    const groove = 343 / (4 * (.064 + .006 * rand() - .006 * open));
    const cup = section(biquad('bandpass', cavity, rate, 3.2));
    const fingers = section(biquad('bandpass', groove, rate, 6));
    const venting = section(biquad('bandpass', Math.min(2650 + 2200 * open, rate * .38), rate, .71));
    // Each fingertip expels a short pressure pulse followed by a jet.
    // No room tail here. Let the score place the hands in the room.
    const offset = .00025 * (1 + rand());
    let at = offset;
    for (let k = 0; k < 4; k++) {
      const start = Math.round(at * rate), span = .00051 - open * .00026 + .000067 * rand();
      const strength = (1 - .18 * k) * (1 + .10 * rand());
      const decay = (6.6 + 1.5 * rand()) / 1000;
      const fade = Math.exp(-1 / (rate * decay));
      let level = Math.sqrt(rate / 44100);
      for (let i = start; i < out.length; i++) {
        const phase = (i - start) / (span * rate);
        const push = phase < 1 ? Math.sin(Math.PI * phase) : 0;
        const flow = air() * Math.min(1, phase) * level;
        level *= fade;
        out[i] += strength * (push + (.51 + .19 * open) * flow);
      }
      at += .0026 + .00145 * rand() - .00097 * open;
    }
    for (let i = 0; i < out.length; i++) {
      const drive = out[i];
      out[i] = cup.run(drive) * (1.32 - .78 * open)
        + fingers.run(drive) * (.43 + .91 * open)
        + venting.run(drive) * (.27 + .61 * open);
    }
    return finish(out, rate, {hp: 247, lp: Math.min(4900 + 4600 * open, rate * .45)});
  },
};

// Each side has its own noise. The amount blends them back towards the
// centre (1 gives identical sides). Omitted pieces are mono.
const spread = {cr: .55, rd: .35, o: .3, c: .35, sh: .45, tb: .4, gu: .3};
const impactSpread = {...spread, c: .23};

// The mixer can share one hit across subdivisions unless its envelope
// follows the written duration. The impact has a fixed tail.
export function usesDuration(lane) {
  return lane === 'rise' || lane === 'fall' || lane === 'rev' || lane === 'nz';
}

// Rotate the sticks and hands independently on each instrument.
// Machine kits and transitions follow the full event sequence.
function rotatingStroke(style, lane) {
  if (style === 'hand' && Object.hasOwn(handStrokes, lane)) return handStrokes[lane];
  if (style === 'skins' && lane === 'c') return skins.c;
  if ((style === 'acoustic' || style === 'brush') && Object.hasOwn(acoustic, lane)) return acoustic[lane];
  return null;
}

export function rotatesByLane(style, lane) {
  return rotatingStroke(style, lane) !== null;
}

/** Render one hit. `lane` is a catalog lane id, `style` a kit style, `seconds` the written length for transition sounds. */
export function render(patch, note, rate) {
  const style = patch.style ?? 'acoustic', vel = clamp(note.vel, 0, 1);
  if (style === 'lofi' || style === 'linn') {
    const hit = padHit(note.lane, style, rate, vel, pieces.c);
    if (hit) return hit;
  }
  if (style === 'chip') {
    const hit = chipHit(note.lane, vel, rate, note.seed);
    if (hit) return hit;
  }
  // The acoustic strokes shape their own response to velocity.
  const stroke = rotatingStroke(style, note.lane)
    ?? (style === 'skins' && Object.hasOwn(frameStrokes, note.lane) ? frameStrokes[note.lane] : null);
  const make = stroke ?? (style === 'impact' ? impact : style === 'skins' ? skins : pieces)[note.lane] ?? pieces.wb;
  const seed = stroke ? note.seed ?? 1 : note.seed;
  const out = make(style, vel, rate, seed, note.dur);
  let result = out;
  const width = (style === 'impact' ? impactSpread : spread)[note.lane];
  if (width) {
    // Keep each side distinct from the next stroke in the mixer's rotation.
    const offset = stroke ? 286333 : 7919;
    const other = make(style, vel, rate, seed + offset, note.dur);
    const angle = width * Math.PI / 4, near = Math.cos(angle), far = Math.sin(angle);
    const left = new Float32Array(out.length), right = new Float32Array(out.length);
    for (let i = 0; i < out.length; i++) { const a = out[i], b = other[i] ?? 0; left[i] = a * near + b * far; right[i] = b * near + a * far; }
    result = [left, right];
  }
  if (!stroke && note.vel < .5 && !['k', 'imp', 'rise', 'fall', 'rev'].includes(note.lane))
    for (const channel of Array.isArray(result) ? result : [result]) section(biquad('lowpass', 2500 + 16000 * note.vel, rate, .6)).block(channel);
  return result;
}

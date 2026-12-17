// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, filterBuffer, noiseSource, tau} from '../dsp.mjs';
import {lineDamping} from '../feedback.mjs';

// The head gives a stroke its pitch. A different point of contact favors
// different partials. Each mode has a finite rise.
function strike(out, rate, modes, attack, level, rand, bend = null) {
  const rise = Math.exp(-1 / (rate * attack));
  for (const [hz, gain, decay] of modes) {
    const amp = gain * level * (1 + (bend ? .16 : .28) * rand());
    const f = hz * (1 + .009 * rand());
    if (f >= rate * (bend ? .31 : .455)) continue;
    const w = tau * f / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = r * r;
    // For the low drum modes, linearize cos(w * sqrt(1 + bend)) at rest.
    const start = Math.sin(w), slope = r * w * start;
    let y1 = amp * start, y2 = 0, edge = 1;
    const end = Math.min(out.length, Math.ceil(6.7 * decay * rate));
    for (let i = 0; i < end; i++) {
      out[i] += y1 * (1 - edge);
      const y = (bend ? a - slope * bend[i] : a) * y1 - b * y2;
      y2 = y1; y1 = y;
      edge *= rise;
    }
  }
}

function band(data, rate, hz, q, kind = 'bandpass') {
  filterBuffer(data, kind, Math.min(rate * .42, hz), rate, q);
}

function add(dst, src, gain) {
  const n = Math.min(dst.length, src.length);
  for (let i = 0; i < n; i++) dst[i] += src[i] * gain;
}

// Air between the heads splits the lowest resonance in two. Higher
// membrane modes are more sensitive to where the player hits the head.
const head = [
  [172, .17, .03], [228, .56, .033], [306, .275, .048], [385, .16, .033],
  [534, .26, .023], [706, .144, .025], [862, .14, .017], [1274, .1, .01],
];

// As the bottom head vibrates, the wires leave it and make contact
// again. Group nearby contacts into short bursts that fade with the head.
function wires(out, rate, v, rand, brush) {
  const wire = new Float32Array(Math.min(out.length, Math.ceil(.25 * rate)));
  const decay = Math.exp(-1 / (.0036 * rate));
  const follow = 1 - Math.exp(-1 / (.0014 * rate));
  let pressure = 0, ring = 0;
  for (let i = Math.floor(.0017 * rate); i < wire.length; i++) {
    pressure += follow * (Math.abs(out[i]) - pressure);
    ring *= decay;
    if ((1 - rand()) * rate < 1450 + 9200 * pressure)
      ring += pressure * (.58 + .36 * rand());
    wire[i] = rand() * (.48 * ring + pressure) * (brush ? .32 + .32 * v : .85 + .46 * v);
  }
  band(wire, rate, 2470 + v * 1150, .62);
  band(wire, rate, brush ? 5100 : 8250, .69, 'lowpass');
  add(out, wire, 1);
}

// A quiet stroke keeps the brush tips in contact through an arc. More
// speed brings more bristles over the rough coating per sample. On an
// accent the player lifts the brush as the head starts to ring.
function sweep(out, rate, v, rand) {
  const lifted = clamp((v - .25) / .57, 0, 1);
  const length = Math.ceil(rate * (.402 - .322 * lifted) * (1 + .07 * rand()));
  const grit = new Float32Array(length), skin = new Float32Array(length);
  const fade = Math.exp(-1 / (.0016 * rate));
  const place = rand() * .82, travel = .29 + .08 * rand();
  let grain = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const centre = .5 - .5 * Math.cos(tau * t + place);
    const speed = .87 + travel * (1 - 2 * centre);
    const pressure = 4 * t * (1 - t) * speed;
    grain *= fade;
    if ((1 - rand()) * rate < speed * 4400) grain += .36 + .23 * rand();
    const force = rand() * pressure * (.58 + .42 * grain);
    grit[i] = force * (1.13 - .31 * centre);
    skin[i] = force * centre;
  }
  band(grit, rate, 1940 + 520 * v, .79);
  band(grit, rate, 4890, .76, 'lowpass');
  band(skin, rate, 865, 1.9);
  add(out, grit, .36 - .18 * lifted);
  add(out, skin, .29 - .18 * lifted);
}

function tap(rate, rand, rise, decay, hz, q, limit = Infinity) {
  const out = new Float32Array(Math.min(limit, Math.ceil(6 * decay * rate)));
  const loss = Math.exp(-1 / (decay * rate));
  let level = 1;
  for (let i = 0; i < out.length; i++) {
    out[i] = rand() * level * Math.min(1, i / (rise * rate));
    level *= loss;
  }
  band(out, rate, hz, q);
  return out;
}

// The faster modes give up energy first. Approximate their combined
// energy and that of the low modes with two decays. Tension follows this
// energy, so a hard stroke starts sharper and bends further on release.
function tension(length, rate, strength, decay) {
  const bend = new Float32Array(length);
  const fast = Math.exp(-1 / (rate * .013)), slow = Math.exp(-2 / (rate * decay));
  let upper = .34 * strength, body = .18 * strength;
  for (let i = 0; i < length; i++) {
    bend[i] = upper + body;
    upper *= fast;
    body *= slow;
  }
  return bend;
}

export function kick(style, v, rate, seed) {
  const brush = style === 'brush', rand = noiseSource(seed);
  const out = new Float32Array(Math.ceil(rate * (brush ? .4 : .5)));
  const decay = brush ? .095 : .15;
  const modes = brush
    ? [[67, .68, decay], [108, .61, .073], [161, .38, .055], [236, .32, .047], [397, .37, .049], [500, .18, .027]]
    : [[61, .81, decay], [84, .58, .097], [147, .39, .086], [176, .25, .064], [222, .24, .053], [384, .18, .047]];
  const bend = tension(out.length, rate, v * v, decay);
  strike(out, rate, modes, brush ? .0015 : .00092, .92, rand, bend);
  const knock = [[589, .14, .029], [674, -.14, .039], [911, .11, .031], [1240, .091, .019], [2135, -.067, .013]];
  strike(out, rate, knock, .00079, brush ? .58 + .6 * v : .24 + .55 * v, rand);
  const tip = tap(rate, rand, brush ? .0017 : .00042, .012, brush ? 2180 : 2350 + 1040 * v, .72);
  add(out, tip, brush ? .64 * v : .96 * v);
  return out;
}

export function tom(style, v, rate, seed, hz) {
  const brush = style === 'brush', rand = noiseSource(seed);
  const out = new Float32Array(Math.ceil(.9 * rate));
  const decay = 24.4 / hz;
  const position = .59 + .21 * rand();
  const modes = [
    [hz, .8, decay], [1.59 * hz, .44 * position, decay * .91], [1.94 * hz, .19, decay * .39],
    [2.38 * hz, .2, decay * .47], [2.67 * hz, .34 * position, decay * .61], [3.38 * hz, -.16 * position, .162],
    [3.81 * hz, .103, .121], [4.59 * hz, .16 * position, .088], [5.3 * hz, .089, .096],
    [6.23 * hz, -.079, .072], [7.46 * hz, .072, .074], [8.45 * hz, .049, .052], [9.3 * hz, .046, .039],
  ];
  const bend = tension(out.length, rate, v * v * (brush ? .67 : 1), decay);
  strike(out, rate, modes, brush ? .0021 : .00094, 1, rand, bend);
  const tip = tap(rate, rand, brush ? .0023 : .00044, .013, (brush ? 1780 : 2260) + 730 * v, .83);
  add(out, tip, (brush ? .53 : .79) * v);
  return out;
}

export function snare(style, v, rate, seed) {
  const brush = style === 'brush';
  const out = new Float32Array(Math.ceil((brush ? .44 : .4) * rate));
  const rand = noiseSource(seed);
  const rise = brush ? .0041 - .0012 * v : .00043;
  strike(out, rate, head, rise, brush ? .21 + .79 * v : .46 + .55 * v, rand);
  wires(out, rate, v, rand, brush);
  if (brush) sweep(out, rate, v, rand);
  else add(out, tap(rate, rand, .00035, .0038, 2150 + v * 1020, 1.12), .53 * v);
  return out;
}

const rim = [
  [236, .28, .022], [521, .2, .009], [976, .27, .013], [1160, .38, .015],
  [1327, .22, .009], [1757, .27, .009], [1923, .36, .011], [2451, .19, .014],
  [3024, .21, .009], [4388, .19, .006],
];

export function crossStick(style, v, rate, seed) {
  const out = new Float32Array(Math.ceil(.12 * rate));
  const brush = style === 'brush', rand = noiseSource(seed);
  strike(out, rate, rim, brush ? .0029 : .0007, .38 + .49 * v, rand);
  const contact = tap(rate, rand, brush ? .003 : .0009, .011, 1510 + 1250 * v, .83);
  band(contact, rate, brush ? 4650 : 8250, .68, 'lowpass');
  add(out, contact, 1.62 * (.53 + .53 * v));
  return out;
}

// For a thin plate, modes crowd together above the lowest few resonances.
// A four-way junction sends waves down paths of different lengths.
// The scattering matrix preserves energy before each reflection loses treble.
function scatter(input, rate, span, low, high) {
  const delays = [.0056, .00875, .01237, .0189].map(t => Math.max(2, Math.round(t * rate * span)));
  const trip = delays.reduce((a, b) => a + b) / 4;
  // Convert the two decay constants into times to fall by 60 dB.
  const [attenuation, loss] = lineDamping(trip, Math.log(1000) * low, Math.log(1000) * high,
    Math.min(rate * .42, 7500), rate);
  const gain = attenuation * (1 - loss) * .5;
  const [a, b, c, d] = delays.map(n => new Float32Array(n));
  let ia = 0, ib = 0, ic = 0, id = 0;
  let p = 0, q = 0, r = 0, s = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const sumAB = a[ia] + b[ib], sumCD = c[ic] + d[id];
    const diffAB = a[ia] - b[ib], diffCD = c[ic] - d[id];
    input[i] = .5 * (diffAB + sumCD);
    p = gain * (sumAB + sumCD) + loss * p;
    q = gain * (diffAB + diffCD) + loss * q;
    r = gain * (sumAB - sumCD) + loss * r;
    s = gain * (diffAB - diffCD) + loss * s;
    a[ia] = p + .5 * x;
    b[ib] = q - .5 * x;
    c[ic] = r + .5 * x;
    d[id] = s + .5 * x;
    if (++ia === a.length) ia = 0;
    if (++ib === b.length) ib = 0;
    if (++ic === c.length) ic = 0;
    if (++id === d.length) id = 0;
  }
}

const plates = {
  rd: {time: 2, size: 1, body: 750, upper: 5210, low: .94, high: .25, direct: .96, tail: .67},
  rb: {time: 1.5, size: 1, body: 1650, upper: 4970, low: .52, high: .17, direct: .72, tail: .55},
  cr: {time: 2.6, size: .89, body: 780, low: .84, high: .35, direct: .32, tail: .66},
  h: {time: .25, size: .47, body: 810, upper: 6250, low: .047, high: .025, direct: 1.08, tail: .49},
  p: {time: .25, size: .47, body: 947, upper: 5890, low: .072, high: .037, direct: .7, tail: .69},
  o: {time: 1.4, size: .47, body: 940, upper: 7210, low: .77, high: .21, direct: .78, tail: .64},
};

// The pedal lets the two plates rebound against each other. A brush
// spreads the initial force across many tips over a longer interval.
function excite(length, rate, rand, v, {brush, hat, pedal, crash}) {
  const contact = pedal ? .026 : brush && hat ? .045 : crash ? .027 : brush ? .0195 : .0046;
  const release = rate * contact * (.87 + .2 * v + .08 * rand());
  const force = new Float32Array(Math.min(length, Math.ceil(release * 8)));
  const loss = Math.exp(-1 / release);
  const touch = (pedal ? .014 : brush ? .007 : .00065) * rate * (1.2 - .35 * v);
  const bounce = Math.exp(-1 / (rate * .0017));
  let pressure = 1, slip = 0;
  for (let i = 0; i < force.length; i++) {
    if (hat) {
      slip *= bounce;
      if ((rand() + 1) * rate < (pedal ? 1940 : 950) * pressure)
        slip += .64 + .28 * rand();
    }
    const collisions = hat ? .67 * slip / (1 + slip) : 0;
    force[i] = rand() * pressure * Math.min(1, i / touch) * (.64 + collisions);
    pressure *= loss;
  }
  return force;
}

// For a crash the wash grows as low modes feed the high ones. Only
// energy that leaves the body can enter the high band.
function wash(out, rate, rand, v, brush) {
  let body = .55 + .45 * v, middle = 0, bright = 0;
  const gain = (7 + v * 11) / rate, transfer = 1 - Math.exp(-1 / (.044 * rate));
  const low = Math.exp(-1 / (.76 * rate)), high = Math.exp(-1 / ((brush ? .122 : .208) * rate));
  for (let i = 0; i < out.length; i++) {
    const sends = gain * body * body;
    body = low * (body - sends);
    bright = high * bright + middle * transfer;
    middle += sends - middle * transfer;
    out[i] = rand() * Math.sqrt(bright);
  }
  band(out, rate, brush ? 6540 : 4040, 1.92);
  band(out, rate, brush ? 11900 : 5610, .7, 'lowpass');
}

export function cymbal(lane, style, v, rate, seed) {
  const p = plates[lane];
  const brush = style === 'brush', rand = noiseSource(seed);
  const hat = lane === 'h' || lane === 'o' || lane === 'p';
  const closed = lane === 'h', pedal = lane === 'p', crash = lane === 'cr';
  const length = Math.ceil(rate * p.time);
  const out = new Float32Array(length);
  const force = excite(length, rate, rand, v, {brush, hat, pedal, crash});
  const plate = new Float32Array(length);
  plate.set(force);
  const edge = crash && !brush;
  if (closed) {
    band(force, rate, brush ? 5800 : 6700, .76, 'highpass');
    band(force, rate, 16800, .72, 'lowpass');
  } else band(force, rate, edge ? 995 : 6350 + 3580 * v, edge ? 1.53 : .8);
  add(out, force, p.direct * (brush ? .84 : 1) * (closed ? .43 + .81 * v : .64 + .54 * v));
  scatter(plate, rate, p.size, brush && !hat ? p.low * .84 : p.low, p.high);
  // The crash has a separate source of high frequencies, so it can reuse
  // the body buffer once the low frequencies have been mixed in.
  const air = crash ? plate : plate.slice();
  band(plate, rate, p.body, .83);
  band(plate, rate, p.body * 2.1, .8, 'lowpass');
  const body = closed && !brush ? .61 : brush && !hat ? .66 : .92;
  add(out, plate, p.tail * body);
  if (crash) {
    wash(air, rate, noiseSource(seed ^ 0x49f11), v, brush);
    add(out, air, .32);
  } else {
    const upper = brush && lane === 'rd' ? 6570 : p.upper;
    band(air, rate, upper * (1 + .04 * rand()), closed ? .86 : 1.65);
    if (!closed) band(air, rate, upper, .85);
    add(out, air, p.tail * (.7 + .33 * v));
  }
  if (hat) {
    if (closed) {
      // A pressed pair rattles briefly as the two rims settle.
      const buzz = tap(rate, noiseSource(seed ^ 0x51efa), .0016, brush ? .079 : .028, 5420, .66, out.length);
      add(out, buzz, (brush ? .35 : .178) * (.67 + .4 * v));
    }
    const thump = pedal ? .154 : closed ? (brush ? .16 : .05) : .029;
    strike(out, rate, [[218, .85, .032], [315, .7, .027], [434, .39, .017], [582, .37, .017]], .0049, thump, rand);
  }
  if (lane === 'rb') {
    strike(out, rate, [[938, .29, .105], [2597, .28, .074], [4210, .52, .079], [5012, .59, .071], [6082, .38, .034]],
      .0015, brush ? .084 : .056, rand);
  }
  return out;
}

// Brass pairs share the motion of the frame but reach one another at
// different times. A finger holds most of them still on the closed tap.
function jingles(out, rate, v, rand, open, weight) {
  // Allow both rebounds and seven decay times beyond the last contact.
  const n = Math.ceil(rate * (open ? .24 : .106));
  const hits = new Float32Array(n);
  const pairs = open ? 10 : 4;
  const spread = open ? .031 : .012;
  for (let i = 0; i < pairs; i++) {
    let time = .001 + (1 + rand()) * spread;
    const bell = 3290 + 460 * rand();
    const ring = [[bell * .77, .39, .012], [bell, .72, .016], [bell * 1.025, -.47, .014], [bell * 1.81, .23, .008]];
    strike(out.subarray(Math.round(time * rate)), rate, ring, .0009,
      weight * (open ? .087 : .116) * (.72 + .43 * v), rand);
    let gain = .76 + .33 * rand();
    for (let j = 0; j < 3; j++) {
      hits[Math.round(time * rate)] += gain;
      time += spread * (1.7 + .56 * rand());
      gain *= (open ? .84 : .64) + .115 * rand();
    }
  }
  // Each contact also starts a short burst of noise that fills the
  // gaps between the individual brass resonances.
  const loss = Math.exp(-1 / (rate * (open ? .0051 : .0037)));
  let pressure = 0;
  for (let i = 0; i < n; i++) {
    pressure = pressure * loss + hits[i];
    hits[i] = rand() * pressure;
  }
  const high = hits.slice();
  // Compensate for the narrower bandwidth near Nyquist at preview rates.
  const hz = 3310, w = tau * Math.min(hz / rate, .42);
  band(hits, rate, hz, 5.3 * Math.sin(w) / w);
  band(hits, rate, 2500, .69, 'highpass');
  band(high, rate, 6140, 2.5);
  band(high, rate, 5300, .66, 'highpass');
  const gain = weight * Math.sqrt(rate / 44100) * (.87 + .34 * v);
  add(out, hits, gain * (open ? .58 : .91));
  add(out, high, gain * (.035 + .086 * v));
}

// A centre stroke (dum) brings out the low and radial modes. At the
// rim (tak), the fingertip excites shorter asymmetric modes. The
// higher modes also sound when a finger touches the jingles.
export function frame(v, rate, seed, {edge, decay, jingle}) {
  const rand = noiseSource(seed), brass = noiseSource(seed ^ 0xe50d);
  if (jingle) {
    const open = jingle === 'open';
    const out = new Float32Array(Math.ceil(rate * (open ? .24 : .14)));
    // Fingers touch the brass directly. A little of the stroke reaches
    // the frame, especially when the playing hand mutes the jingles.
    const wood = [[386, .39, .016], [685, .65, .013], [978, .43, .016],
      [1256, -.44, .014], [1662, .4, .01], [2180, -.23, .012]];
    const level = open ? .064 : .18 + .07 * (1 - v);
    strike(out, rate, wood, .0021, level, rand);
    const finger = tap(rate, rand, .0026, .011, 1600 + 860 * v, 1.6);
    add(out, finger, level * 1.67 * Math.sqrt(rate / 44100));
    jingles(out, rate, v, brass, open, open ? .72 : .81);
    return out;
  }

  const out = new Float32Array(Math.ceil(rate * (decay * 6.7 + .026)));
  const p = clamp(edge + .078 * rand(), 0, 1), centre = 1 - p;
  const mid = 4 * p * centre, bright = .52 + .72 * v;
  // On a soft rim tap the resting fingers damp the lower modes.
  const pressure = p * p * (1 - v);
  const ring = decay * (1 + .08 * v - .59 * pressure);
  const modes = [
    [151, (.19 + .46 * v * v) * centre ** 2, ring * .93],
    [222, (.45 + .17 * v * v) * centre ** 2, ring * .71], [284, -.29 * mid, ring * .58],
    [386, .7 - .58 * p ** 2, ring * .58], [521, .22 * mid, ring * .56],
    [684, (.26 + .29 * p) * bright * (1 - .68 * pressure), ring * (.64 + .19 * p)], [762, -.25 * p, ring * .65],
    [968, .28 + .12 * p, ring * .52], [1147, .42 * p * bright + .59 * pressure, ring * .45],
    [1256, -.19 - .18 * p, ring * .45], [1662, .51 * p * bright, ring * .43],
  ];
  const bend = tension(out.length, rate, (.28 + .06 * rand()) * v * v, ring);
  const level = .266;
  strike(out, rate, modes, .0021 + .0009 * centre + .00052 * rand(), level, rand, bend);

  // The pad and fingertip land a few milliseconds apart. Keep their
  // noise independent of the choice of contact point and tension.
  const skin = noiseSource(seed ^ 0x38aa);
  const pad = tap(rate, skin, .0023, .017, 920 + 470 * p, 1.75);
  const snap = tap(rate, skin, .0024, .012 + .005 * p, 2750 + v * 660, 2.4);
  const gain = Math.sqrt(rate / 44100) * level * (1 + .11 * rand());
  band(pad, rate, 3040, .7, 'lowpass');
  band(snap, rate, 5700, .72, 'lowpass');
  add(out, pad, gain * (1.49 + .87 * v));
  add(out, snap, gain * (1.21 + .24 * p) * (.15 + 1.21 * v));
  const touch = [[1735, .27, .017], [2245, -.16, .016], [2641, .14, .014], [3380, .12, .012]];
  strike(out.subarray(Math.round(rate * (.0038 + .0012 * rand()))), rate,
    touch, .0015, level * (.29 + 1.24 * v) * (.5 + .77 * p), rand);
  // A small sympathetic rattle follows the head even with a muted grip.
  jingles(out, rate, v, brass, false, level * (.09 + .85 * v));
  const rise = rate * (.0031 + .0012 * centre + .00075 * rand());
  for (let i = 0; i < rise; i++) out[i] *= i / rise;
  return out;
}

// Hand percussion. The mixer handles loudness. Velocity also changes
// where the hand lands and how much of it stays on the drum.
function between(v, lo, hi) {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

// The palm and fingertips arrive a few milliseconds apart. The pad
// rolls off the highs. The fingers snap back on a slap.
function contact(out, rate, seed, pad, snap) {
  const rand = noiseSource(seed ^ 0xae35);
  const delay = Math.round(rate * (.0045 + .0016 * rand()));
  // The bandpass passes alpha / (1 + alpha) of white noise power.
  // Match it at preview rates where the fingertip approaches Nyquist.
  function hit(start, rise, decay, hz, q, level, cutoff) {
    const noise = tap(rate, rand, rise, decay, hz, q);
    if (cutoff) band(noise, rate, cutoff, .69, 'lowpass');
    const loss = r => 1 + 2 * q / Math.sin(tau * Math.min(hz / r, .42));
    add(out.subarray(start), noise, level * Math.sqrt(loss(rate) / loss(44100)));
  }
  hit(0, .0026, .012, 1057, 1.36, pad, 2790);
  hit(delay, .0007, .0091, 4970, .8, snap);
  hit(Math.round(delay * 1.64), .00054, .019, 2370, 1.83, snap * .64);
}

// The bottom of the barrel is open. The head and air move together
// in the lowest mode. A heel brings out this bass note. Toe taps stay
// on the skin, leaving a much shorter, higher sound. Lifting the hand
// lets the tuned modes speak. A slap damps them and excites the edge.
export function conga(v, rate, seed, high) {
  const out = new Float32Array(Math.ceil(rate * .49)), rand = noiseSource(seed);
  const free = between(v, .36, .56), slap = between(v, .67, .82);
  const heel = between(v, .23, .36) * (1 - free), open = free * (1 - slap);
  const sustain = high ? .055 : .064;
  const loose = .028 + sustain * free + .021 * heel;
  const ring = loose - sustain * slap;
  const air = .14 + .93 * heel + .28 * slap + (high ? .04 : .43) * open;
  // The energy in a decaying mode is proportional to amplitude squared
  // times decay. Transfer it to the slap as the palm shortens the ring.
  const tone = (.71 + .12 * free - .27 * heel) * Math.sqrt((1 - slap) * loose / ring + .055 * slap);
  // Tune the open pair a fourth apart. Keep the barrel resonances below it.
  const body = [
    [high ? 83 : 78, air, .046 + .016 * heel],
    [high ? 174 : 130.5, tone, ring],
    [high ? 276 : 199, (high ? -.13 : -.31) * tone, ring * .79],
    [high ? 361 : 276, .35 - .25 * open - .15 * slap, .023],
  ];
  const bend = tension(out.length, rate, .31 * v * v, ring);
  const rise = .0024 + .002 * (1 - free - heel) + .00094 * rand();
  strike(out, rate, body, rise, .31 + .06 * (1 - free), rand, bend);
  const edge = [
    [high ? 438 : 374, .49, .04], [high ? 509 : 428, -.39, .035],
    [high ? 627 : 546, .31, .039], [704, .29, .036], [824, -.26, .032], [983, .22, .03],
    [1235, -.21, .023], [1552, .15, .018], [2126, .09, .015],
  ];
  const hard = Math.sqrt(slap) * (.67 + .61 * v);
  const fingers = .15 - .05 * free + .99 * hard + .102 * heel;
  const start = Math.round(rate * (.0028 + .0016 * rand()));
  strike(out.subarray(start), rate, edge, .0011, fingers * .29, rand, bend);
  contact(out, rate, seed, .128 + .156 * heel + .7 * hard, .034 + .045 * heel + .327 * hard);
  return out;
}

// On the smaller bongo the player's thumb damps the higher modes
// between open finger strikes. Each shell has its own tuning.
export function bongo(v, rate, seed, high) {
  const out = new Float32Array(Math.ceil(rate * .251)), rand = noiseSource(seed);
  const open = between(v, high ? .37 : .3, .58), accent = between(v, .61, .94);
  const mute = 1 - open;
  const ring = .048 - .033 * mute - .01 * accent;
  const body = high
    ? [[288, -.28, .019], [311, .46 + .37 * mute, .03 - .017 * mute], [459, .48 + .24 * open, ring],
      [484, .25, ring * .56], [532, -.17 - .22 * mute, .016], [841, .19 + .2 * mute, .014]]
    : [[235, .27, .023], [263, .63 + .15 * open, ring], [346, -.19, .018],
      [405, .2 + .33 * mute, .028 - .009 * mute], [516, -.16, .016], [753, .21 + .11 * mute, .019]];
  const bend = tension(out.length, rate, .22 * v * v, ring);
  strike(out, rate, body, .0021 + .00082 * rand() - .0011 * mute, .42 + .064 * mute, rand, bend);
  const edge = [[899, .29, .018], [1110, -.21, .019], [1492, .16, .016],
    [2142, .13, .013], [2950, .081, .011]];
  strike(out, rate, edge, .00073, .14 + .32 * accent + .27 * mute, rand);
  contact(out, rate, seed, .174 + .17 * mute, .056 + .137 * accent + .083 * mute);
  return out;
}

// The open mouth of a campana rings in two nearby modes. Moving
// the stick up the body shortens that ring and brings out the sides.
export function cowbell(v, rate, seed) {
  const out = new Float32Array(Math.ceil(rate * .32)), rand = noiseSource(seed);
  const mouth = between(v, .44, .76), ring = .021 + .033 * mouth;
  const lip = [[455, .76, ring], [491, -.56, ring * .86], [946, .2, .031], [997, -.18, .022]];
  const sides = [[893, .17, .022], [1289, .24, .018], [1834, -.61, .026], [1912, .22, .021],
    [2320, .36, .02], [2871, .3, .013], [2963, .42, .017], [3498, -.24, .011],
    [3952, .28, .009], [4901, .27, .013], [6036, -.23, .011], [8270, .17, .008]];
  strike(out, rate, lip, .0018, .133 + .32 * Math.sqrt(mouth), rand);
  strike(out, rate, sides, .00084, .415 - .268 * mouth, rand);
  const stick = tap(rate, rand, .0005, .0083, 4870 - 1520 * mouth, .89);
  add(out, stick, (.46 - .047 * mouth) * Math.sqrt(rate / 44100));
  return out;
}

// Both sticks vibrate. The one cupped in the hand rings longer.
export function clave(v, rate, seed) {
  const out = new Float32Array(Math.ceil(rate * .1)), rand = noiseSource(seed);
  const wood = [[1132, .18, .007], [1842, -.46, .011], [1982, .61, .017],
    [2291, -.19, .006], [3044, .14, .006], [4752, .23, .009], [5332, .16, .005]];
  strike(out, rate, wood, .00072, .406, rand);
  add(out, tap(rate, rand, .00033, .0041, 3350, .84), (.23 + .24 * v) * Math.sqrt(rate / 44100));
  return out;
}

// The stick accelerates over the ridges. Each catch launches a short
// burst of grain. All the bursts excite the same hollow gourd.
export function guiro(v, rate, seed) {
  const rand = noiseSource(seed), grain = noiseSource(seed ^ 0xd50e);
  const out = new Float32Array(Math.ceil(rate * .22));
  const scale = Math.sqrt(rate / 44100), length = rate * (.194 + .009 * rand());
  const loss = Math.exp(-1 / (rate * .0019)), rub = Math.exp(-1 / (rate * .0059));
  let pulse = 0, slide = 0, next = 1;
  for (let i = 1; i < out.length; i++) {
    let tick = 0;
    if (i >= next && i < length) {
      const t = i / length;
      const speed = .28 + .88 * t;
      next += rate * .0068 * (1 + .18 * rand()) / speed;
      const force = (.4 + t) * (1 - between(t, .8, 1)) * (1 + .21 * rand());
      pulse += force;
      slide += .21 * force;
      tick = force * 3.3 * scale;
    }
    out[i] = (pulse + slide) * grain() + tick;
    pulse *= loss;
    slide *= rub;
  }
  const shell = out.slice(), body = out.slice(), ridges = out.slice();
  band(out, rate, 285, 23);
  band(body, rate, 904, 5.3);
  band(shell, rate, 1680, 5.2);
  band(ridges, rate, 3140 + 672 * v, 1.38);
  band(ridges, rate, 6280, .7, 'lowpass');
  add(out, body, .46);
  add(out, shell, .68);
  add(out, ridges, .36);
  const level = .87 * scale;
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, section, sine, tau} from './dsp.mjs';

// Leslie 122H manual, rotor defaults. Model each rise and fall as
// three time constants, by which point the motor has made 95% of the change.
const horn = {slow: 44/60, fast: 402/60, rise: 1.8, fall: 2.4};
const drum = {slow: 42/60, fast: 372/60, rise: 7, fall: 5.5};

function motor(spec, start, fast, previous) {
  const target = fast ? spec.fast : spec.slow;
  const response = (fast ? spec.rise : spec.fall) / 3;
  const offset = previous ? previous.phase(start) : start * target;
  const diff = previous ? previous.speed(start) - target : 0;
  return {
    speed: t => target + diff * Math.exp((start - t) / response),
    phase: diff ? t => offset + (t - start) * target - diff * response * Math.expm1((start - t) / response)
      : t => offset + (t - start) * target
  };
}

function run(time, fast, prior) {
  return prior?.fast === fast ? prior :
    {fast, horn: motor(horn, time, fast, prior?.horn), drum: motor(drum, time, fast, prior?.drum)};
}

// Integrate once at each switch. Even when the mixer skips a rest or
// seeks into a speed change, the drum and horn keep their own momentum.
export function rotaryTimeline({sections, seconds}, tables) {
  if (!tables.some(table => table.has('rotary'))) return null;
  let previous, depth = 0;
  return tables.map((table, i) => {
    const {start, end} = sections[i], rotary = table.get('rotary');
    const [a = 0, b = a] = rotary?.ramp[0] ?? [];
    const scene = rotary?.scope === 'scene', low = clamp(a / 100, 0, 1);
    const slope = (clamp(b / 100, 0, 1) - low) / Math.max(1e-6, scene ? end - start : seconds);
    const amount = low + (scene ? 0 : start * slope);
    const fast = amount > .6 || (amount === .6 && slope > 0);
    const before = run(start, fast, previous);
    const switchAt = slope ? start + (.6 - amount) / slope : Infinity;
    const change = switchAt > start && switchAt < end ? switchAt : Infinity;
    const after = change === Infinity ? before : run(change, !fast, before);
    const jump = depth && amount ? depth - amount : 0;
    depth = amount + (end - start) * slope;
    previous = after;
    return {start, end, amount, slope, change, before, after, jump};
  });
}

function angle(time, score, steady, amount, out) {
  const motor = score ? (time < score.change ? score.before : score.after) : steady;
  const h = motor.horn.phase(time), d = .31 - motor.drum.phase(time);
  // Two microphones, 90 degrees apart. The drum rotates the other way.
  out[0] = sine(h + .125);
  out[1] = sine(h + .375);
  out[2] = sine(d + .125);
  out[3] = sine(d + .375);
  if (score) {
    const depth = score.amount + score.slope * clamp(time - score.start, 0, score.end - score.start);
    out[4] = depth + score.jump * clamp(1 - (time - score.start) / .03, 0, 1) ** 2;
  } else out[4] = amount;
}

export function makeRotary(rate) {
  // A fourth-order Linkwitz-Riley crossover at 800 Hz. The sum of
  // the two branches is an allpass with the poles of one low-pass section.
  const coeff = biquad('lowpass', 800, rate, Math.SQRT1_2);
  const lo1 = section(coeff), lo2 = section(coeff);
  const all = section([coeff[4], coeff[3], 1, coeff[3], coeff[4]]);
  // The two bands share one write head. All seven paths arrive
  // within 3 ms, between adjacent samples in the same pair of rings.
  const ms = rate / 1000, size = 1 << Math.ceil(Math.log2(3 * ms + 2)), mask = size - 1;
  const low = new Float32Array(size), high = new Float32Array(size);
  let write = 0;
  function tap(line, delay) {
    const j = delay | 0, first = line[(write - j) & mask];
    return first + (delay - j) * (line[(write - j - 1) & mask] - first);
  }
  const origin = new Float64Array(5), steps = new Float64Array(5);
  const pole = 1 - Math.exp(-tau * 2100 / rate), drain = Math.ceil(rate * .014);
  let steady, shadeL = 0, shadeR = 0, tail = 0;

  function process(L, R, n, value, ctx) {
    const first = Math.round(ctx.time * rate), amount = clamp(value / 100, 0, 1);
    if (!ctx.rotary) steady = run(ctx.time, amount > .6, steady);
    for (let i = 0; i < n; i++) {
      // Sample the paths on a fixed grid, independent of render blocks.
      const frame = first + i, at = frame & 31;
      if (i === 0 || at === 0) {
        angle((frame - at) / rate, ctx.rotary, steady, amount, origin);
        angle((frame - at + 32) / rate, ctx.rotary, steady, amount, steps);
        for (let j = 0; j < 5; j++) steps[j] = (steps[j] - origin[j]) / 32;
      }
      const hl = origin[0] + at * steps[0], hr = origin[1] + at * steps[1];
      const dl = origin[2] + at * steps[2], dr = origin[3] + at * steps[3];
      const mix = origin[4] + at * steps[4];
      const x = (L[i] + R[i]) * .5, woofer = lo2.run(lo1.run(x));
      if (Math.abs(x) > 1e-8) tail = drain;
      else if (tail) tail--;
      low[write] = woofer;
      high[write] = all.run(x) - woofer;

      // Smith et al., DAFx 2002. One rotating horn radiates toward
      // each microphone and into the cabinet. The reflected path gets
      // shorter as the direct path gets longer. Bass radiates through
      // a moving port, with more amplitude change than Doppler shift.
      const swing = ms * (.18 + .32 * mix), port = ms * (.064 + .124 * mix);
      const focus = .12 + .48 * mix, reflection = .07 + .14 * mix;
      const bassL = tap(low, 1.12 * ms - port * dl) * (1 + .32 * mix * dl);
      const bassR = tap(low, 1.12 * ms - port * dr) * (1 + .32 * mix * dr);
      const directL = tap(high, 1.12 * ms - swing * hl);
      const directR = tap(high, 1.12 * ms - swing * hr);
      // The horn loses more treble when it turns away. A weaker
      // sound escapes from the fixed base before the horn reaches us.
      shadeL += pole * (directL - shadeL);
      shadeR += pole * (directR - shadeR);
      const leak = .08 * tap(high, .52 * ms), shade = .16 + .18 * mix;
      const trebleL = (directL + (shadeL - directL) * shade * (1 - hl)) * (1 + focus * hl);
      const trebleR = (directR + (shadeR - directR) * shade * (1 - hr)) * (1 + focus * hr);
      const l = bassL + trebleL + leak + reflection * tap(high, 2.23 * ms + swing * hr);
      const r = bassR + trebleR + leak + reflection * tap(high, 2.23 * ms + swing * hl);
      // A sweep to zero returns to the undelayed stereo input.
      const wet = Math.min(1, mix * 10);
      L[i] += wet * (l - L[i]);
      R[i] += wet * (r - R[i]);
      write = (write + 1) & mask;
    }
  }
  return {process, get pending() { return tail > 0; }};
}

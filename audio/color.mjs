// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, sine, tau} from './dsp.mjs';

// Reverse the first six terms of an allpass impulse response. Each stage
// scatters a note into six reflections, with the strongest at the end.
// Cascading the stages gives a dense rise without reading future samples,
// storing a whole take, or feeding the distorted output back into itself.
function scatter(delay) {
  const [a, b, c, d, e] = Array.from({length: 5}, () => new Float32Array(delay));
  const g = .57, k = 1 - g * g;
  let cursor = 0;
  return (samples, n) => {
    for (let i = 0; i < n; i++) {
      const x = samples[i], j = cursor;
      const sum = d[j] + g * (c[j] + g * (b[j] + g * (a[j] + g * x)));
      samples[i] = k * sum - g * e[j];
      e[j] = d[j]; d[j] = c[j]; c[j] = b[j]; b[j] = a[j]; a[j] = x;
      if (++cursor === delay) cursor = 0;
    }
  };
}

export function makeSwell(rate) {
  // Keep the two reflection trains slightly apart, with a finite tail
  // of about 300 ms. Both channels use the same dry-to-wet balance.
  const delays = [[.71, 1.91, 4.13, 8.73, 16.37, 27.83], [.83, 1.73, 4.67, 9.31, 15.07, 28.11]]
    .map(channel => channel.map(ms => Math.max(1, Math.round(rate * ms / 1000))));
  const duration = 5 * Math.max(...delays.map(line => line.reduce((a, b) => a + b)));
  const stages = delays.map(line => line.map(scatter));
  let tail = 0, wet = new Float32Array(0);
  function blend(channel, train, n, dry, send) {
    wet.set(channel.subarray(0, n));
    for (const stage of train) stage(wet, n);
    for (let i = 0; i < n; i++) channel[i] = dry * channel[i] + send * wet[i];
  }
  return {
    get pending() { return tail > 0; },
    process(L, R, n, amount) {
      if (n > wet.length) wet = new Float32Array(n);
      tail = Math.max(0, tail - n);
      for (let i = n - 1; i >= 0; i--) {
        if (Math.abs(L[i]) + Math.abs(R[i]) > 1e-8) { tail = duration - (n - i - 1); break; }
      }
      const mix = clamp(amount / 100, 0, 1);
      const dry = Math.sqrt(1 - mix), send = Math.sqrt(mix);
      blend(L, stages[0], n, dry, send);
      blend(R, stages[1], n, dry, send);
    }
  };
}

// Integrate the carrier frequency in score time. The mixer can skip silent
// parts or start halfway through a sweep without changing the next attack.
export function ringTimeline({sections, seconds}, tables, rate) {
  if (!tables.some(table => table.has('ring'))) return null;
  let phase = 0;
  return tables.map((table, i) => {
    const ring = table.get('ring'), {start, end} = sections[i];
    const span = Math.max(1e-6, end - start);
    const ramp = (index, fallback, max) => {
      const [a = fallback, b = a] = ring?.ramp[index] ?? [];
      const from = clamp(a, 0, max), to = clamp(b, 0, max);
      const slope = (to - from) / (ring?.scope === 'scene' ? span : Math.max(1e-6, seconds));
      return [ring?.scope === 'scene' ? from : from + start * slope, slope];
    };
    const [hz, slope] = ramp(1, 317, .45 * rate);
    const [mix, change] = ramp(0, 0, 100);
    const clock = {start, span, phase, hz, slope, mix, change};
    phase += span * (hz + .5 * slope * span);
    return clock;
  });
}

export function makeRing(rate) {
  return (L, R, n, amount, frequency = 317, ctx) => {
    const frame = Math.round(ctx.time * rate);
    const {start = 0, span = Infinity, phase = 0, hz = clamp(frequency, 0, rate * .45), slope = 0,
      mix = clamp(amount, 0, 100), change = 0} = ctx.ring ?? {};
    for (let i = 0; i < n; i++) {
      const t = (frame + i) / rate - start, u = Math.min(t, span);
      // Hold the last frequency during the release tail.
      const cycles = phase + t * hz + u * slope * (t - .5 * u);
      const gain = 1 + .01 * (mix + u * change) * (sine(cycles) - 1);
      L[i] *= gain; R[i] *= gain;
    }
  };
}

// A sine wavefolder. Average sin(x) over the path between consecutive
// samples using its antiderivative. This attenuates aliases at hard settings.
export function makeFold() {
  const last = [0, 0];
  return (L, R, n, amount) => {
    const a = clamp(amount * .01, 0, 1), drive = 4 + 30 * a * a, wet = a * .84;
    for (let ch = 0; ch < 2; ch++) {
      const buf = ch ? R : L;
      let from = last[ch] * drive, prev = Math.cos(from);
      for (let i = 0; i < n; i++) {
        const x = buf[i], to = x * drive, next = Math.cos(to), delta = to - from;
        const fold = Math.abs(delta) > 1e-5 ? (prev - next) / delta : Math.sin((to + from) * .5);
        buf[i] = x * (1 - wet) + .22 * wet * fold;
        prev = next; from = to;
      }
      last[ch] = from / drive;
    }
  };
}

// A cascade of normalized second-order all-pass sections. Each reflection
// conserves energy even as its frequency moves. The group delay peaks at hz,
// stretching one band of a transient while the rest passes through.
export function makeDisperser(rate) {
  const memory = [new Float64Array(24), new Float64Array(24)];
  return (L, R, n, amount, hz = 510) => {
    const mix = clamp(amount * .01, 0, 1);
    const w = tau * clamp(hz / rate, 60 / rate, .42);
    const k = -Math.cos(w), s = Math.sin(w), alpha = s / 2.8;
    const g = (1 - alpha) / (1 + alpha), h = Math.sqrt(1 - g * g);
    for (let ch = 0; ch < 2; ch++) {
      const z = memory[ch], buf = ch ? R : L;
      for (let i = 0; i < n; i++) {
        let x = buf[i];
        for (let j = 0; j < z.length; j += 2) {
          const v = h * x - g * z[j];
          x = g * x + h * z[j];
          z[j] = k * v + s * z[j + 1];
          z[j + 1] = s * v - k * z[j + 1];
        }
        buf[i] += mix * (x - buf[i]);
      }
    }
  };
}

// Parallel upward and downward compression. Track peaks in three bands,
// link the channels, and cap the upward gain to keep tails from pumping.
export function makeLift(rate) {
  const split = hz => 1 - Math.exp(-tau * hz / rate);
  const low = split(180), high = split(3100);
  const band = (target, max, attack, release) => {
    const up = 1 - Math.exp(-1 / (rate * attack)), down = 1 - Math.exp(-1 / (rate * release));
    let envelope = 0;
    return (l, r) => {
      const peak = Math.max(Math.abs(l), Math.abs(r));
      envelope += (peak - envelope) * (peak > envelope ? up : down);
      return Math.min(max, Math.sqrt(target / (1e-9 + envelope)));
    };
  };
  const bass = band(.154, 3.2, .007, .135), mid = band(.121, 4.5, .002, .082), top = band(.064, 6.8, .0006, .046);
  let ll = 0, lr = 0, hl = 0, hr = 0;
  return (L, R, n, amount) => {
    const a = clamp(amount * .01, 0, 1);
    for (let i = 0; i < n; i++) {
      ll += low * (L[i] - ll); lr += low * (R[i] - lr);
      hl += high * (L[i] - hl); hr += high * (R[i] - hr);
      const mL = hl - ll, mR = hr - lr, tL = L[i] - hl, tR = R[i] - hr;
      const lo = bass(ll, lr) - 1, centre = mid(mL, mR) - 1, hi = top(tL, tR) - 1;
      L[i] += a * (lo * ll + centre * mL + hi * tL);
      R[i] += a * (lo * lr + centre * mR + hi * tR);
    }
  };
}

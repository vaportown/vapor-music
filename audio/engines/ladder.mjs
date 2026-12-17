// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {oversample} from './amplifier.mjs';
import {adsr, clamp, pulseWave, sawWave, sine, softClipper} from '../dsp.mjs';

// Stinchcombe's half-capacitance diode ladder. Express frequency in
// units of the -180 degree crossing, so D(j) = -17. Factoring the
// coupled network gives D(s) = 1 + 8√2 s + 20 s² + 8√2 s³ + 2 s⁴.
const diodePoles = [1, 3, 5, 7].map(k => Math.SQRT2 * (1 - Math.cos(k * Math.PI / 8)));

// A pulse is the difference of two ramps. Above .02 cycles per sample
// the Fourier series fits in 24 partials. Fade each out as it
// approaches Nyquist and crossfade with the edge correction on a slide.
export const additiveStart = .02, oversampleStart = .025;
export function highWave(phase, step, width, change) {
  let sum = 0;
  for (let i = 1; i <= 24 && i * step < .5; i++) {
    const edge = width ? sine(i * phase) - sine(i * (phase - width)) : -sine(i * phase);
    sum += edge * Math.min(1, (.5 - i * step) * 8) / i;
  }
  sum *= 2 / Math.PI;
  if (step >= oversampleStart) return sum;
  const base = width ? pulseWave(phase, step, width, Math.max(1e-12, step - change)) : sawWave(phase, step);
  return base + (sum - base) * (step - additiveStart) / (oversampleStart - additiveStart);
}

// A 303 accent hits the amplifier directly and the cutoff through a
// resonance-dependent lag. Keep the charge local to the played note
// so a seek or a cached slide has the same attack as live playback.
export function acidTouch(p, note, seconds) {
  const accent = clamp((note.vel - .75) * 4, 0, 1);
  const strike = note.glideFrom != null && p.glide > 0 ? .53 : 1;
  const amp = adsr(p.aenv, note.dur);
  const main = adsr({...p.fenv, d: p.fenv.d * (1 - .36 * accent)}, note.dur);
  const lag = 1 - Math.exp(-seconds / (.0015 + .027 * p.res * p.res));
  let sweep = 0;
  return {
    amp: accent ? t => amp(t) * (1 + .22 * accent * main(t)) : amp,
    cut(t) {
      const level = main(t);
      sweep += lag * (level - sweep);
      return level * strike + .65 * accent * sweep;
    }
  };
}

// Trapezoidal integrators with current-sample feedback. The four
// identical transistor stages reach -180 degrees at D(j) = -4.
// Stay below each network's oscillation threshold. Keep the two
// antiderivative clippers outside the loop to avoid a phase lag.
export function ladder(rate, p, velocity, block, factor = 1) {
  const input = softClipper(), output = softClipper(), scale = 1 / factor;
  const diode = p.filter === 'diode';
  const [a, b, c, d] = diode ? diodePoles : [1, 1, 1, 1];
  // Vary drive with touch while keeping the full-scale level fixed.
  const push = (1 + p.drive * 6) * (.53 + .59 * velocity);
  const gain = (diode ? .88 : .72) * Math.sqrt(1 + push * push) / push;
  const saturation = diode ? .16 : .54;
  const feedback = (diode ? 17 : 4) * .985 * clamp(p.res, 0, 1);
  // Restore passband level including the drive loss at low feedback.
  const restore = Math.sqrt((1 + feedback) ** 2 + saturation);
  // Without resonance the diode's half-power point lies at .106 of
  // the phase crossing versus .435 for four identical poles. Match
  // the cutoff control there, tapering to unity as the peak appears.
  const corner = diode ? Math.max(1, 4.1 / (1 + 22 * p.res)) : 1;
  const shape = diode ? .45 : .59, post = shape * restore;
  // The nonlinear stages can rectify a saw. AC-couple at 8 Hz
  // before the amplitude envelope to keep the release intact.
  const highpass = 1 / (1 + Math.tan(Math.PI * 8 * scale / rate));
  const level = highpass * Math.sqrt(1 + (.8 * shape) ** 2) / shape;
  const coupling = 2 * (1 - highpass);
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0, dc = 0;
  let g = 0, step = 0, remaining = 0;
  function tick(x) {
    if (remaining > 0) { g += step; remaining--; }
    const A = a * g / (1 + a * g);
    const B = diode ? b * g / (1 + b * g) : A;
    const C = diode ? c * g / (1 + c * g) : A;
    const D = diode ? d * g / (1 + d * g) : A;
    const u1 = (1 - A) * s1, u2 = (1 - B) * s2, u3 = (1 - C) * s3, u4 = (1 - D) * s4;
    // y4 = bias + ABCD v. Solve v = input - feedback y4, then
    // soften that stage's drive, preserving the small-signal poles.
    const bias = u4 + D * (u3 + C * (u2 + B * u1));
    const source = input(push * x) * gain - feedback * bias;
    const den = 1 + feedback * A * B * C * D;
    const v = source / Math.sqrt(den * den + saturation * source * source);
    const y1 = A * v + u1, y2 = B * y1 + u2, y3 = C * y2 + u3, y4 = D * y3 + u4;
    s1 = 2 * y1 - s1; s2 = 2 * y2 - s2; s3 = 2 * y3 - s3; s4 = 2 * y4 - s4;
    const delta = level * output(post * y4) - dc;
    dc += coupling * delta;
    return delta;
  }
  return {
    set(hz) {
      const target = corner * Math.tan(Math.PI * clamp(hz, 12, rate * .45) * scale / rate);
      if (!g) g = target;
      remaining = block * factor;
      step = (target - g) / remaining;
    },
    run: factor === 4 ? oversample(oversample(tick)) : factor === 2 ? oversample(tick) : tick
  };
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';

// A piano note as its partials: stretched slightly sharp by string
// stiffness, struck by a felt hammer that brightens with force, each partial
// dying in two stages (the quick first ring and the long aftersound), with a
// second string a hair out of tune for the slow beat of a real unison. The
// two strings lean to opposite sides, as a stereo pair over the lid hears
// them, so the beat moves across the image instead of pulsing in the middle.
export const defaults = Object.freeze({
  hammer: 1, felt: 0, sustain: 1, thump: .5, detune: .7, velAmp: .8, damp: .09
});

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const pitch = note.pitch, hz = note.hz, vel = note.vel;
  const stiffness = 1e-4 * 2 ** ((pitch - 28) / 15);
  const ringTime = 7 * p.sustain * 2 ** (-(pitch - 40) / 15);
  const dampers = pitch < 90;
  const held = note.ring ? ringTime * 3 : note.dur;
  const total = Math.min(ringTime * 3, held + (dampers ? p.damp * 7 : ringTime * 3) + .05);
  const count = Math.max(64, Math.ceil(total * rate));
  // Felt hardens with speed: a soft touch rolls off near 1 kHz, a hard one opens past 8 kHz.
  const corner = (700 + 7600 * clamp(vel, 0, 1) ** 1.7 * p.hammer) * 2 ** ((pitch - 60) / 30) * (1 - .6 * p.felt);
  const strings = pitch > 44 ? 2 : 1, stereo = strings === 2;
  const out = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  const partials = Math.min(48, Math.floor(rate * .45 / hz));
  // Both stages of one string's partial (the quick ring and the long aftersound) in a single pass over the buffer.
  const add2 = (f, g1, d1, g2, d2) => {
    const w = tau * f / rate, c = Math.cos(w), sn = Math.sin(w);
    const r1 = Math.exp(-1 / (d1 * rate)), r2 = Math.exp(-1 / (d2 * rate));
    const a1 = 2 * r1 * c, b1 = r1 * r1, a2 = 2 * r2 * c, b2 = r2 * r2;
    let p1 = g1 * sn, q1 = 0, p2 = g2 * sn, q2 = 0;
    const e1 = Math.min(count, Math.ceil(d1 * 6.5 * rate)), e2 = Math.min(count, Math.ceil(d2 * 6.5 * rate));
    const both = Math.min(e1, e2);
    let i = 0;
    for (; i < both; i++) {
      out[i] += p1 + p2;
      const y1 = a1 * p1 - b1 * q1; q1 = p1; p1 = y1;
      const y2 = a2 * p2 - b2 * q2; q2 = p2; p2 = y2;
    }
    if (e2 > e1) for (; i < e2; i++) { out[i] += p2; const y = a2 * p2 - b2 * q2; q2 = p2; p2 = y; }
    else for (; i < e1; i++) { out[i] += p1; const y = a1 * p1 - b1 * q1; q1 = p1; p1 = y; }
  };
  // Both strings of a partial share its decay, so their four resonators run in one pass with one buffer load/store per sample.
  const add4 = (fa, qa, la, lna, fb, qb, lb, lnb, d1, d2) => {
    const r1 = Math.exp(-1 / (d1 * rate)), r2 = Math.exp(-1 / (d2 * rate)), b1 = r1 * r1, b2 = r2 * r2;
    const wa = tau * fa / rate, wb = tau * fb / rate, ca = Math.cos(wa), cb = Math.cos(wb), sa = Math.sin(wa), sb = Math.sin(wb);
    const a1a = 2 * r1 * ca, a2a = 2 * r2 * ca, a1b = 2 * r1 * cb, a2b = 2 * r2 * cb;
    const gla = 1 - lna, gra = 1 + lna, glb = 1 - lnb, grb = 1 + lnb;
    let pa1 = qa * sa, qa1 = 0, pa2 = la * sa, qa2 = 0, pb1 = qb * sb, qb1 = 0, pb2 = lb * sb, qb2 = 0;
    const e1 = Math.min(count, Math.ceil(d1 * 6.5 * rate)), e2 = Math.min(count, Math.ceil(d2 * 6.5 * rate));
    const both = Math.min(e1, e2);
    let i = 0;
    for (; i < both; i++) {
      const saSum = pa1 + pa2, sbSum = pb1 + pb2;
      out[i] += saSum * gla + sbSum * glb;
      right[i] += saSum * gra + sbSum * grb;
      let y = a1a * pa1 - b1 * qa1; qa1 = pa1; pa1 = y;
      y = a2a * pa2 - b2 * qa2; qa2 = pa2; pa2 = y;
      y = a1b * pb1 - b1 * qb1; qb1 = pb1; pb1 = y;
      y = a2b * pb2 - b2 * qb2; qb2 = pb2; pb2 = y;
    }
    if (e2 > e1) for (; i < e2; i++) {
      out[i] += pa2 * gla + pb2 * glb;
      right[i] += pa2 * gra + pb2 * grb;
      let y = a2a * pa2 - b2 * qa2; qa2 = pa2; pa2 = y;
      y = a2b * pb2 - b2 * qb2; qb2 = pb2; pb2 = y;
    } else for (; i < e1; i++) {
      out[i] += pa1 * gla + pb1 * glb;
      right[i] += pa1 * gra + pb1 * grb;
      let y = a1a * pa1 - b1 * qa1; qa1 = pa1; pa1 = y;
      y = a1b * pb1 - b1 * qb1; qb1 = pb1; pb1 = y;
    }
  };
  let norm = 0;
  for (let k = 1; k <= partials; k++) {
    const f = k * hz * Math.sqrt(1 + stiffness * k * k);
    if (f > rate * .45) break;
    // The hammer strikes about an eighth of the way along, thinning every eighth partial.
    const strike = .25 + .75 * Math.abs(Math.sin(Math.PI * k / 8.3));
    const gain = strike / k ** .85 / (1 + (f / corner) ** 2.4);
    if (gain < 2e-4) continue;
    norm += gain;
    const decay = ringTime / (1 + .22 * (k - 1) ** 1.25);
    if (stereo) {
      const mistune = 2 ** (p.detune * (1 + .13 * k) / 1200);
      add4(f, gain * .58 * .72, gain * .58 * .28, -.35, f * mistune, gain * .42 * .72, gain * .42 * .28, .35, decay * .32, decay * 1.7);
    } else add2(f, gain * .72, decay * .32, gain * .28, decay * 1.7);
  }
  const level = 1 / Math.max(.5, norm) * (1 - p.velAmp + p.velAmp * vel ** 1.3);
  // The hammer itself: a low knock and a little felt noise.
  if (p.thump) {
    const noise = noiseSource(note.seed), length = Math.min(count, Math.round(.03 * rate));
    let low = 0;
    const knock = tau * (90 + pitch) / rate;
    for (let i = 0; i < length; i++) {
      low += .12 * (noise() - low);
      const fall = (1 - i / length) ** 2;
      const x = (low * .9 + .5 * Math.sin(knock * i)) * p.thump * .22 * fall * norm * (.4 + vel);
      out[i] += x; if (stereo) right[i] += x;
    }
  }
  const off = Math.round(held * rate), dampRate = Math.exp(-1 / (p.damp * rate));
  let release = 1;
  const attack = Math.max(1, Math.round((.0012 + .004 * p.felt) * rate));
  if (stereo) {
    for (let i = 0; i < count; i++) {
      if (i >= off && dampers) release *= dampRate;
      const g = level * release * (i < attack ? i / attack : 1);
      out[i] *= g; right[i] *= g;
    }
  } else {
    for (let i = 0; i < count; i++) {
      if (i >= off && dampers) release *= dampRate;
      out[i] *= level * release * (i < attack ? i / attack : 1);
    }
  }
  // The soundboard lifts the low mids and softens the very top.
  const peakCoeff = biquad('peak', 220, rate, .8, 2.5);
  const feltCoeff = p.felt ? biquad('lowpass', 5200 - 2600 * p.felt, rate, .6) : null;
  section(peakCoeff).block(out);
  if (feltCoeff) section(feltCoeff).block(out);
  if (stereo) {
    section(peakCoeff).block(right);
    if (feltCoeff) section(feltCoeff).block(right);
  }
  return stereo ? [out, right] : out;
}

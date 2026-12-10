// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Velocity waves travel from the bow to each end of the string and back.
// A compliant stick/slip junction adds equal velocity to both outgoing waves.
import {rate} from './modal.mjs';
export const isBowed = (family) => family === 'cello' || family === 'viola';
export const bowRelease = 0.38;
const bodies = {
  cello: [
    [176, 1, 0.052],
    [278, 0.84, 0.044],
    [484, 0.64, 0.035],
    [763, 0.38, 0.025],
    [1480, 0.24, 0.018],
    [2400, 0.15, 0.012]
  ],
  viola: [
    [245, 0.86, 0.054],
    [389, 1, 0.042],
    [586, 0.63, 0.037],
    [955, 0.49, 0.026],
    [1620, 0.34, 0.018],
    [2650, 0.18, 0.014]
  ]
};
function radiate(signal, modes) {
  const out = Float32Array.from(signal, (x) => x * 0.3);
  for (const [hz, weight, decay] of modes) {
    const w = (2 * Math.PI * hz) / rate,
      r = Math.exp(-3 / (rate * decay)),
      a = 2 * r * Math.cos(w),
      b = r * r;
    const drive = weight * (1 - r) * 2;
    let one = 0,
      two = 0;
    for (let i = 0; i < out.length; i++) {
      const y = a * one - b * two + drive * signal[i];
      out[i] += y;
      two = one;
      one = y;
    }
  }
  return out;
}
export function bowedString(f, family, firm, stroke = 'legato', gate = 1.2) {
  const light = stroke === 'flautando',
    swell = stroke === 'crescendo',
    nearBridge = stroke === 'ponticello',
    cello = family === 'cello';
  const bowPosition = light ? 0.195 : nearBridge ? 0.077 : swell ? 0.115 : 0.14;
  const period = rate / f,
    bridgeDelay = period * bowPosition - 0.32,
    nutDelay = period * (1 - bowPosition) - 0.12;
  const size = Math.ceil(period * 1.03) + 2,
    bridge = new Float64Array(size),
    nut = new Float64Array(size);
  const out = new Float32Array(Math.ceil((gate + bowRelease + 0.02) * rate));
  const bowSpeed = (cello ? 0.52 : 0.47) * (firm ? 1 : 0.89),
    width = light ? 6.9 : firm ? 4.6 : 5.5,
    hairWidth = light ? 3.4 : nearBridge ? 1.15 : firm ? 1.5 : 2;
  const vibRate = cello ? 4.55 : 5.15,
    depth = light ? 0.001 : swell ? 0.0028 : 0.002;
  const attack = light ? 0.115 : swell ? 0.16 : 0.075,
    releaseStart = Math.max(attack, gate - 0.065);
  // The wider, lighter contact rounds the corner reaching the bridge.
  const bridgeCoupling = (cello ? 0.21 : 0.27) * (light ? 0.55 : nearBridge ? 1.72 : 1);
  // A short torsional round trip returns surface velocity to the contact.
  // Loss and travel time differ from the transverse string.
  const twistDelay = period / (cello ? 4.7 : 5.3),
    twistWhole = Math.floor(twistDelay),
    twistFrac = twistDelay - twistWhole;
  const twist = new Float64Array(twistWhole + 2);
  const normal = (light ? 0.68 : nearBridge ? 1.16 : 1) * (firm ? 1 : 0.87);
  const stiffness = normal * (cello ? 0.18 : 0.21),
    cooling = 1 / (rate * 0.024);
  let twistAt = 0,
    shear = 0,
    heat = 0,
    twistHistory = 0,
    grain = 81371 + Math.round(f * 19),
    lastGrain = 0;
  const bridgeWhole = Math.floor(bridgeDelay),
    frac = bridgeDelay - bridgeWhole;
  let cornerPhase = 0.5,
    at = 0,
    oldBridge = 0,
    oldNut = 0,
    body = 0,
    dc = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const speed =
      bowSpeed *
      Math.min(1, t / attack) *
      Math.max(0, Math.min(1, (gate - t) / Math.max(0.001, gate - releaseStart))) *
      (swell
        ? 0.48 + 0.5 * Math.sin(Math.PI * Math.min(1, t / gate) * 0.78)
        : 0.92 + 0.06 * Math.sin(t * 2.4));
    const motion = nutDelay * (1 + depth * Math.min(1, t / 0.38) * Math.sin(2 * Math.PI * vibRate * t));
    const ni = Math.floor(motion),
      u = motion - ni;
    let j = at - bridgeWhole;
    if (j < 0) j += size;
    const fromBridge = bridge[j] + frac * (bridge[j ? j - 1 : size - 1] - bridge[j]);
    j = at - ni;
    if (j < 0) j += size;
    const fromNut = nut[j] + u * (nut[j ? j - 1 : size - 1] - nut[j]);
    const b = -0.996 * (0.75 * fromBridge + 0.25 * oldBridge),
      n = -0.998 * (0.9 * fromNut + 0.1 * oldNut);
    const read = (twistAt + 2) % twist.length;
    const returnTwist = twist[read] + twistFrac * (twist[read ? read - 1 : twist.length - 1] - twist[read]);
    const slip = speed - b - n - 0.18 * returnTwist;
    // Elastic shear builds while the hair sticks. The rosin yields at a
    // pressure- and temperature-dependent limit. Sliding work heats the
    // contact; heat leaks away continuously between strokes.
    const contact = 1 / (0.72 + width * Math.abs(slip));
    // A sustained Helmholtz stroke slips once as the travelling corner crosses
    // the bow. The bow-to-bridge distance fixes the slipping fraction of the
    // round trip. A finite ribbon of hair rounds its edges. With the bow up,
    // only reflected waves and their losses act on the string.
    cornerPhase += 1 / (period + motion - nutDelay);
    if (cornerPhase >= 1) cornerPhase--;
    const edge = Math.min(cornerPhase, 1 - cornerPhase);
    const sliding = Math.max(0, Math.min(1, ((bowPosition * 0.5 - edge) * period) / hairWidth + 0.5));
    const friction = Math.min(1, contact ** 4);
    const grip = (1 - sliding) * (0.97 + 0.03 * friction) + sliding * (0.03 + 0.4 * friction);
    const limit = normal * (1 - 0.66 * heat) * (1 - 0.84 * sliding);
    const trial = (shear + stiffness * slip) / (1 + stiffness);
    shear = Math.max(-limit, Math.min(limit, trial));
    const plastic = Math.abs(trial - shear) / stiffness;
    heat += cooling * (Math.min(1, 7 * plastic * Math.abs(shear)) - heat);
    grain = (Math.imul(grain, 1664525) + 1013904223) >>> 0;
    const rough = grain / 2147483648 - 1,
      bristle = (rough - lastGrain) * Math.min(0.032, plastic * 0.06);
    lastGrain = rough;
    const force =
      t < gate
        ? slip * grip + sliding * (0.2 * (shear - slip * (0.03 + 0.4 * friction)) + bristle * normal)
        : 0;
    twistHistory = 0.52 * twistHistory + 0.48 * returnTwist;
    twist[twistAt] = 0.11 * force - 0.57 * twistHistory;
    if (++twistAt === twist.length) twistAt = 0;
    bridge[at] = n + force;
    nut[at] = b + force;
    oldBridge = fromBridge;
    oldNut = fromNut;
    // The pickup here is the bridge force, radiated by the wooden body.
    dc += 0.0026 * (fromBridge - dc);
    body += bridgeCoupling * (fromBridge - dc - body);
    out[i] = body;
    if (++at === size) at = 0;
  }
  return radiate(out, bodies[family]);
}

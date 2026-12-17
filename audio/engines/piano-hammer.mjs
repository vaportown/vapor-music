// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, tau} from '../dsp.mjs';

// Solve only the contact, on the same clock at every output rate. The
// hammer and strings exchange impulses. Each string mode rotates freely
// between impulses, in coordinates x = angular frequency × displacement,
// y = velocity. Woodhouse, Euphonics 12.2.1, gives the mass scale.
const rate = 128000;

export function strikePiano({pitch, hz, vel, hammer, felt}, hand) {
  const key = clamp(pitch, 21, 108);
  const mass = .009 - (key - 60) / 12000;
  // Twice the hammer mass divided by the vibrating mass of the course.
  const ratio = 1.42 * 2 ** ((key - 60) / (key < 60 ? 10.5 : 12.8));
  const hardness = clamp(hammer + .042 * hand(), .32, 2.1);
  const position = .126 - clamp((key - 52) * .00062, 0, .045) + .0018 * hand();

  // Kartofelev and Stulov, Acta Mechanica 225 (2014), Eqs. 3 to 7.
  // Key 1 is A0. See doi 10.1007/s00707-014-1109-1.
  // Compression is in mm, spring in N/mm^exponent, and time in µs.
  // Integrate the exponential memory exactly for a linear change in
  // compression^exponent between samples. Only one past force is needed.
  const n = key - 20;
  const exponent = 3.7 + .015 * n;
  const spring = 15500 * Math.exp(.059 * n) * hardness ** 1.55 * (1 - .3 * felt);
  const memory = .9894 + .000088 * n;
  const relaxationSamples = (2.72 - .02 * n + .00009 * n * n) * 1e-6 * rate;
  const leak = Math.exp(-1 / relaxationSamples);
  const response = relaxationSamples * (1 - leak);
  const direct = spring * (1 - memory + memory * response);
  const history = spring * memory * response * (1 - leak);

  // Normalizing by the stiffness of the first mode keeps it on the
  // tuned pitch. The higher partials stretch, especially in the treble.
  const stiffness = .00003 + .00016 * 2 ** ((24 - key) / 6.1) + .000271 * 2 ** ((key - 60) / 7.45);
  const modes = [];
  // Apply the impulse halfway through the step. A force moves both
  // the hammer and the contact point. Accumulate their displacement
  // per unit change in hammer velocity for the implicit solve.
  let compliance = .5 / rate;
  for (let k = 1; k <= 64; k++) {
    const stretch = Math.sqrt((1 + stiffness * k * k) / (1 + stiffness));
    const f = hz * k * stretch;
    if (f > 14100) break;
    const omega = tau * f, s = Math.sin(Math.PI * position * k);
    const cos = Math.cos(omega / rate), sin = Math.sin(omega / rate);
    const driveX = ratio * s * Math.sin(omega / (2 * rate));
    const driveY = ratio * s * Math.cos(omega / (2 * rate));
    compliance += s * driveX / omega;
    modes.push({k, f, stretch, cos, sin, driveX, driveY,
      contactX: .5 * (1 + cos) * s / omega, contactY: .5 * sin * s / omega, x: 0, y: 0});
  }

  const force = new Float64Array(Math.round(.016 * rate));
  const initial = .4 + 4.8 * vel ** 1.94;
  let velocity = initial, travel = 0, compression = .5 * initial / rate;
  // Mean of the two end positions, in millimetres per newton.
  const complianceMM = 500 * compliance / (mass * rate);
  let recovery = 0;
  let peak = 0, last = 0, i = 0;
  for (; i < force.length; i++) {
    // Solve u + complianceMM * F(u) = free compression. Start at the
    // unloaded position. The positive branch is convex, so Newton steps
    // approach the root from above while keeping compression positive.
    const free = Math.max(0, compression * 1000);
    let u = free, load = free ** exponent;
    let reaction = direct * load - recovery;
    if (reaction > 0) {
      for (let j = 0; j < 8; j++) {
        const slope = direct * exponent * load / u;
        const change = (u + complianceMM * reaction - free) / (1 + complianceMM * slope);
        u -= change;
        load = u ** exponent;
        reaction = direct * load - recovery;
        if (change < .000001) break;
      }
    }
    recovery = leak * recovery + history * load;
    if (reaction > 0) {
      force[i] = reaction;
      peak = Math.max(peak, force[i]);
      last = i;
    } else if (velocity < 0 && i - last > .0015 * rate) {
      // Allow the rebounding hammer to meet a reflected wave first.
      break;
    }
    const kick = force[i] / (rate * mass);
    velocity -= kick;
    travel += (velocity + .5 * kick) / rate;
    let string = 0;
    for (const m of modes) {
      const x = m.x;
      m.x = m.cos * x + m.sin * m.y + m.driveX * kick;
      m.y = m.cos * m.y - m.sin * x + m.driveY * kick;
      string += m.contactX * m.x + m.contactY * m.y;
    }
    compression = travel + .5 * velocity / rate - string;
  }
  // Backdate each free mode to the key press. Adjacent modes pull on the
  // far bridge in opposite directions, proportional to the string slope.
  const partials = modes.map(({f, k, stretch, x, y}) => ({
    f, k, gain: Math.hypot(x, y) / stretch,
    phase: Math.atan2(x, y) - tau * f * i / rate + Math.PI * (k % 2)
  }));
  const impulse = (initial - velocity) * ratio;
  return {partials, force: force.subarray(0, last + 1), peak, rate, position, impulse};
}

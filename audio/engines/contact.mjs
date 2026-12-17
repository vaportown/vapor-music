// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {tau} from '../dsp.mjs';

// Solve the interaction at two playing pressures, in samples per period.
// Keep the resulting complex harmonics. A note can then change pressure
// and pitch continuously without moving the delay taps or repeating an
// implicit reed solve per sample and per player.
const n = 256, mask = n - 1;
const sin = Float64Array.from({length: n}, (_, i) => Math.sin(tau * i / n));
const cache = new Map();

function bow(firm) {
  // The bow splits a string into two paths. Waves reflect at the nut and
  // bridge with reversed polarity. The bridge also absorbs treble. Stick
  // when the force can match bow velocity, slip under falling friction.
  // Use paired force and contact positions. Keep the settled bridge
  // wave close to one slip per cycle through both pressure extremes.
  const bridge = firm ? 21 : 36, nut = n - bridge;
  const limit = firm ? 4.5 : 2.8;
  const left = new Float64Array(n), right = new Float64Array(n);
  for (let i = 0; i < 60 * n; i++) {
    const j = i - bridge;
    const a = -.999 * left[(i - nut) & mask];
    const b = -.988 * (.25 * right[(j - 1) & mask] + .5 * right[j & mask] + .25 * right[(j + 1) & mask]);
    const delta = 1 - a - b, slip = Math.abs(delta) - limit;
    const force = slip < 0 ? delta : Math.sign(delta) * limit * (.18 + .17 / (1 + slip * .5));
    left[i & mask] = b + force;
    right[i & mask] = a + force;
  }
  return right;
}

function reed(kind, firm) {
  // A cylinder returns an inverted reflection after half a period.
  // Approximate a cone by a full-period return without the DC pressure.
  const cylinder = kind === 'cylinder', pair = kind === 'double';
  const bore = cylinder ? n / 2 : n, reflection = cylinder ? -.965 : .965;
  const mouth = cylinder ? (firm ? .54 : .40) : pair ? (firm ? .49 : .46) : (firm ? .66 : .53);
  const width = pair ? .48 : .38;
  const wave = sin.map(s => .15 * s);
  let prev = 0;
  for (let turn = 0; turn < 47; turn++) {
    let dc = 0;
    if (!cylinder) {
      for (let i = 0; i < n; i++) dc += wave[i];
      dc /= n;
    }
    for (let i = 0; i < n; i++) {
      const z = wave[(i - bore) & mask];
      const back = reflection * (.45 * prev + .55 * z - dc);
      prev = z;
      const drop = mouth - 2 * back;
      // Solve the Bernoulli flow at the same instant as the reflection.
      // y = sqrt(|pressure across reed|). The aperture closes at unity.
      // The narrow staple behind a double reed adds a quadratic loss.
      if (drop >= 1) { wave[i] = back; continue; }
      const sign = Math.sign(drop), d = Math.abs(drop);
      let y = Math.sqrt(d);
      for (let j = 0; j < 4; j++) {
        const gap = 1 - sign * y * y, u = width * gap * y;
        const du = width * (1 - 3 * sign * y * y);
        const err = y * y + u + (pair ? .6 * u * u : 0) - d;
        y -= err / (2 * y + du * (pair ? 1 + 1.2 * u : 1));
      }
      wave[i] = back + sign * width * (1 - sign * y * y) * y;
    }
  }
  return wave;
}

function jet(firm, membrane, lipPlate) {
  // A jet crosses the labium a quarter-period after a change at the
  // upstream edge. Differentiate the split flow to drive the pipe.
  // A transverse player can roll the lip plate and change the
  // division of the air column as the excursion grows.
  const width = lipPlate ? (firm ? 2.36 : 1.42) : (firm ? 2.18 : 1.34);
  const offset = lipPlate ? (firm ? .58 : .60) : (firm ? .68 : .19);
  const flow = sin.map((_, i) => Math.tanh(width * sin[(i - n / 4) & mask] + offset));
  const drive = flow.map((v, i) => (v - flow[(i - 1) & mask]) * n / tau);
  const pipe = new Float64Array(n), next = new Float64Array(n);
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 0; i < n; i++) {
      const back = pipe[(i - 1) & mask] + 2 * pipe[i] + pipe[(i + 1) & mask];
      next[i] = .09 * drive[i] + .91 * .25 * back;
    }
    pipe.set(next);
  }
  if (membrane) {
    // Dimo model. A thin, tensioned film stiffens with displacement.
    // Integrate displacement and velocity with a symplectic Euler step
    // and radiate its acceleration into the high register.
    const dt = tau * membrane / n;
    let v = 0, x = 0;
    for (let i = 0; i < 12 * n; i++) {
      const a = pipe[i & mask] - x * (1 + .46 * x * x) - .30 * v;
      v += dt * a;
      x += dt * v;
      if (i >= 11 * n) pipe[i & mask] -= .72 * a;
    }
  }
  return pipe;
}

// Relative dimensions and pressure endpoints for the three voicings.
// Frequencies are set later, so each profile needs only one solve.
const slots = {
  free:   {soft: .75, hard: .97, step: .0195, edge: .048, plate: .35, swept: .16},
  octave: {soft: .69, hard: .95, step: .026, edge: .055, plate: .29, swept: .32},
  harp:   {soft: .74, hard: .93, step: .021, edge: .048, plate: .24, swept: .29}
};

export function isFreeReed(kind) {
  return Object.hasOwn(slots, kind);
}

function freeReed(kind, firm) {
  // Prescribe the tongue motion and let the inlet flow lag the moving
  // aperture. Solve q' = k (1 - (q / area)^2) implicitly to keep the
  // flow positive at both crossings of the slot.
  const {soft, hard, step, edge, plate, swept} = slots[kind];
  const excursion = firm ? hard : soft;
  const drive = new Float64Array(n);
  let q = 0;
  for (let i = 0; i < 4 * n; i++) {
    const x = .48 + excursion * sin[i & mask];
    const area = Math.sqrt(edge * edge + x * x), next = q + step;
    q = 2 * next / (1 + Math.sqrt(1 + 4 * step * next / (area * area)));
    // Reduced radiation model after Ricot et al. (2005), eq. 17.
    // Combine the change in jet momentum and pressure on the plate
    // with the moving tongue's contribution to the flow.
    drive[i & mask] = (area + plate) * (q / area) ** 2 + swept * x;
  }
  return drive.map((v, i) => v - drive[(i - 1) & mask]);
}

function lip(firm) {
  // Outward opening valve. Pressure drives air through the gap while
  // the moving lip also displaces a small volume in quadrature. Bell
  // radiation emphasizes the rate of change of the combined flow.
  const flow = sin.map((s, i) => {
    const speed = sin[(i + n / 4) & mask];
    const gap = Math.max(0, (firm ? .21 : .54) + s);
    const drop = 1 + (firm ? .62 : .4) * s;
    return gap * Math.sqrt(drop) + .13 * speed;
  });
  // In a brass bore, the compressed part of a wave arrives earlier.
  // Advect one cycle to its arrival times and resample it there. Bound
  // the advance by the steepest slope so characteristics never cross.
  const front = new Float64Array(n);
  let slope = 0;
  for (let i = 0; i < n; i++) slope = Math.max(slope, flow[(i + 1) & mask] - flow[i]);
  const advance = (firm ? .86 : .31) / slope;
  for (let i = 0; i < n; i++) {
    const a = flow[i], b = flow[(i + 1) & mask];
    const start = i - advance * a, end = i + 1 - advance * b;
    for (let j = Math.ceil(start); j < end; j++) front[j & mask] = a + (b - a) * (j - start) / (end - start);
  }
  return front.map((v, i) => v - front[(i - 1) & mask]);
}

export function contact(kind, firm, hz) {
  const key = kind + (firm ? '+' : '-');
  if (cache.has(key)) return cache.get(key);
  // The film resonance belongs to the instrument, not the fingering.
  // Limit the normalized step when playing outside the dizi's range.
  const film = kind === 'membrane' ? Math.min(12, Math.max(1, 3450 / hz)) : 0;
  const cycle = kind === 'bow' ? bow(firm)
    : kind === 'lip' ? lip(firm)
    : kind === 'jet' || kind === 'membrane' || kind === 'boehm' ? jet(firm, film, kind === 'boehm')
    : isFreeReed(kind) ? freeReed(kind, firm)
    : reed(kind, firm);
  const magnitude = new Float64Array(73), phase = new Float64Array(73);
  let root = 0, origin = 0;
  for (let h = 1; h < magnitude.length; h++) {
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      a += cycle[i] * sin[h * i & mask];
      b += cycle[i] * sin[(h * i + n / 4) & mask];
    }
    // Align fundamentals so pressure changes don't cancel the note.
    if (h === 1) { root = Math.hypot(a, b); origin = Math.atan2(b, a); }
    magnitude[h] = Math.hypot(a, b) / root;
    phase[h] = Math.atan2(b, a) - h * origin;
  }
  const profile = {magnitude, phase};
  // The pitch-dependent membrane is cached with its band-limited table.
  if (kind !== 'membrane') cache.set(key, profile);
  return profile;
}

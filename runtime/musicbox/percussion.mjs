// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Reduced-order physical models. State is rendered once per strike zone.
// The impact is a short force pulse; the instrument stores and loses its energy.
import {randomFor} from './forms.mjs';
import {rate, impact, body} from './modal.mjs';
import {layerMachine} from './drum-machine.mjs';
const membrane = [
  [1, 1],
  [1.594, 0.52],
  [2.136, 0.32],
  [2.296, 0.24],
  [2.653, 0.16],
  [2.917, 0.12]
];
function head(hz, decay, edge) {
  return membrane.map(([ratio, energy], i) => [hz * ratio, energy * (i ? edge : 1), decay / (1 + i * 0.29)]);
}
// Diameter, head tension, damping and beater contact define the kit. The
// neutral shell is also the original instrument on the first two score editions.
const shells = {
  neutral: {kick: 1, snare: 1, ring: 1, contact: 1, wire: 1, plate: 1, grains: 1},
  frame: {kick: 1.16, snare: 1.17, ring: 0.71, contact: 1.39, wire: 0.49, plate: 1.14, grains: 1.24},
  breaks: {kick: 1.08, snare: 1.13, ring: 0.75, contact: 0.77, wire: 1.29, plate: 1.07, grains: 0.83},
  club: {kick: 0.91, snare: 0.98, ring: 0.89, contact: 0.83, wire: 1.06, plate: 0.92, grains: 0.88},
  brush: {kick: 0.97, snare: 0.91, ring: 0.81, contact: 1.55, wire: 0.74, plate: 0.96, grains: 1.39}
};
function drumHead(kick, firm, edge, shell) {
  const out = new Float32Array(Math.round(rate * (kick ? 0.77 : 0.55))),
    drive = impact((kick ? (firm ? 2.2 : 3.5) : firm ? 0.37 : 0.73) * shell.contact);
  const top = new Float32Array(out.length),
    fundamental = kick ? (firm ? 59 : 55) * shell.kick : (firm ? 187 : 177) * shell.snare;
  body(
    top,
    drive,
    head(fundamental, (kick ? 0.43 : 0.21) * shell.ring, kick ? (edge ? 0.66 : 0.4) : edge ? 1.4 : 0.89)
  );
  // The displaced batter head drives the enclosed air and the opposite head.
  // Radiation is proportional to motion; high-pass the common displacement.
  const coupling = new Float32Array(Math.ceil(rate * (kick ? 0.2 : 0.17)));
  let slow = 0;
  for (let i = 0; i < coupling.length; i++) {
    slow += (top[i] - slow) * 0.06;
    coupling[i] = (top[i] - slow) * 0.037;
  }
  body(out, coupling, head(fundamental * (kick ? 0.83 : 1.36), (kick ? 0.48 : 0.19) * shell.ring, 0.45), 0.7);
  for (let i = 0; i < out.length; i++) out[i] += top[i];
  if (kick) {
    body(out, drive, [
      [93, 0.34, 0.23],
      [211, 0.16, 0.1],
      [1740, firm ? 0.32 : 0.18, 0.023]
    ]);
  } else {
    // Slack wires cross the moving snare-side head at unequal clearances.
    // The changes in contact force excite short, bright wire resonances.
    const contact = new Float32Array(coupling.length);
    let last = 0;
    for (let i = 1; i < contact.length; i++) {
      const displacement = out[i] - top[i] + top[i] * 0.24;
      const force = Math.max(0, displacement - 0.026) + 0.7 * Math.max(0, -displacement - 0.049);
      contact[i] = (force - last) * 10;
      last = force;
    }
    const wires = Array.from({length: 17}, (_, i) => [
      810 + 216 * i + ((i * 53) % 109),
      0.72 / (1 + i * 0.085),
      0.077 + i * 0.0017
    ]);
    body(out, contact, wires, 1.15 * shell.wire);
  }
  return out;
}
function plate(pitch, firm, edge, shell) {
  const hat = pitch === 42 || pitch === 46,
    closed = pitch === 42,
    ride = pitch === 51;
  const decay = (closed ? 0.105 : hat ? 0.43 : ride ? 1.15 : 1.65) * shell.ring;
  const out = new Float32Array(Math.ceil(rate * (decay + 0.07)));
  const drive = impact(firm ? 0.13 : 0.31);
  const makeModes = (root, detune, n) =>
    Array.from({length: n}, (_, i) => {
      const ratio = 1 + 0.39 * i + 0.036 * i * i + 0.21 * Math.sin(i * 2.4);
      const shape = edge
        ? 0.5 + 0.8 * Math.abs(Math.sin((i + 1) * 0.79))
        : ride
          ? i % 4 === 0
            ? 1
            : 0.48
          : 0.8 + 0.18 * Math.cos(i * 1.8);
      return [root * ratio * detune, shape / (1 + i * 0.085), decay / (1 + 0.073 * i)];
    });
  const root = (hat ? 487 : ride ? 348 : 239) * shell.plate;
  body(out, drive, makeModes(root, 1, hat ? 16 : 23));
  if (hat) {
    const lower = new Float32Array(out.length);
    body(lower, drive, makeModes(root, 1.034, 14), 0.79);
    const contact = new Float32Array(Math.ceil(rate * (closed ? 0.071 : 0.16)));
    let last = 0;
    for (let i = 0; i < contact.length; i++) {
      const force = Math.max(0, out[i] - lower[i] - (closed ? 0.03 : 0.52));
      contact[i] = (force - last) * 0.42;
      last = force;
    }
    for (let i = 0; i < out.length; i++) out[i] += lower[i] * 0.62;
    body(out, contact, [
      [3720, 0.83, 0.035],
      [4981, 0.64, 0.027],
      [6432, 0.51, 0.031],
      [8711, 0.24, 0.023]
    ]);
  } else {
    // Small modal splits and a bell strike give the larger plate a longer,
    // irregular beat pattern than the two pedal-damped hat plates.
    body(out, drive, makeModes(root, 1.008, 15), 0.44);
    if (ride)
      body(out, drive, [
        [1384, 0.9, 0.66],
        [2931, 0.44, 0.41],
        [4280, 0.25, 0.24]
      ]);
  }
  return out;
}
export function strikeDrum(pitch, firm, edge = false, variant = '') {
  const broken = variant === 'circuit-breaks';
  if (broken || variant === 'circuit-floor') {
    const skin = broken ? shells.breaks : shells.club;
    if (pitch === 36 || pitch === 38)
      return layerMachine(drumHead(pitch === 36, firm, edge, skin), pitch, firm, edge, broken);
    if ([42, 46, 49, 51].includes(pitch))
      return layerMachine(plate(pitch, firm, edge, skin), pitch, firm, edge, broken);
  }
  const shell = shells[variant] ?? shells.neutral;
  if (pitch === 39 || pitch === 70) {
    const clap = pitch === 39,
      out = new Float32Array(Math.ceil(rate * (clap ? 0.31 : 0.19)));
    const drive = new Float32Array(Math.ceil(rate * (clap ? 0.047 : 0.089)));
    const r = randomFor(pitch, firm, edge);
    // Finger/palm contacts arrive in small clusters. In a shaker a moving
    // bed of grains hits the shell most often halfway through the stroke.
    const hits = Math.round((clap ? 19 : 57) * shell.grains);
    for (let k = 0; k < hits; k++) {
      const t = clap ? (Math.floor(k / Math.ceil(hits / 4)) + r() * 0.43) / 4 : (r() + r()) / 2;
      const index = Math.floor(t * (drive.length - 2));
      const strength = (firm ? 1 : 0.63) * (0.3 + r() * 0.7);
      drive[index] += strength;
      drive[index + 1] += strength * (edge ? -0.54 : 0.24);
    }
    body(
      out,
      drive,
      clap
        ? [
            [742, 0.66, 0.09],
            [1184, 1, 0.112],
            [1695, 0.78, 0.076],
            [2487, 0.67, 0.062],
            [3570, 0.39, 0.04]
          ]
        : [
            [2230, 0.37, 0.022],
            [3611, 0.64, 0.016],
            [4963, 1, 0.025],
            [7252, 0.81, 0.019],
            [9430, 0.52, 0.012]
          ]
    );
    return out;
  }
  if (pitch === 36 || pitch === 38) return drumHead(pitch === 36, firm, edge, shell);
  if (pitch === 37) {
    const out = new Float32Array(Math.ceil(rate * 0.2)),
      drive = impact(edge ? 0.23 : firm ? 0.31 : 0.56);
    body(out, drive, [
      [476, 0.65, 0.099],
      [841, 0.85, 0.081],
      [1403, 0.39, 0.097],
      [2301, 0.27, 0.05],
      [3460, 0.22, 0.04]
    ]);
    return out;
  }
  return plate(pitch, firm, edge, shell);
}

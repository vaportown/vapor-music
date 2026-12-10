// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';

export const shoegazeGuitar = {
  id: 'shoegaze-guitar', name: 'Shoegaze guitar', family: 'shoegazeGuitar',
  role: 'guitar', group: 0, program: 30, release: 0.27
};
const durations = [0.65, 1.2, 2.1, 3.5, 5.2];
export const guitarPedal = {knee: .40, kneeLevel: .17, rise: seconds => Math.min(.25, .70 * Math.max(.018, seconds))};
const slowPedal = {knee: .47, kneeLevel: .18, rise: seconds => Math.min(.48, .76 * Math.max(.018, seconds))};
export const guitarPedalFor = edition => edition >= 10 ? slowPedal : guitarPedal;

export function guitarZone(n, seconds) {
  const course = Math.max(0, Math.min(5, Math.round(n.course ?? 3)));
  const fret = Math.max(0, Math.min(24, Math.round(n.fret ?? 0)));
  const pickup = ['neck', 'bridge', 'pair'].includes(n.pickup) ? n.pickup : 'pair';
  const touch = n.technique === 'mute' ? 'mute' : 'pluck', firm = n.velocity >= 72;
  const needed = seconds + shoegazeGuitar.release + .04;
  const gate = durations.find(d => d >= needed) ?? Math.ceil(needed);
  const variant = course + '/' + fret;
  // Amplification and the volume pedal are shared by the string sources.
  // Both modes can therefore use the very same prepared pickup buffer.
  return {family: shoegazeGuitar.family, root: n.pitch, open: fret === 0, firm, touch, pickup, gate, variant,
    key: ['electric', n.pitch, firm, touch, pickup, gate, variant].join('/')};
}

// A pickup is bolted to the body. Fretting shortens the sounding string;
// the same magnet consequently senses a different set of harmonic nodes.
// The delay ring contains a full round trip, or twice the string length.
export function magneticGuitarPickup(ring, fret, which) {
  if (which !== 'neck' && which !== 'bridge') which = 'pair';
  const size = ring.length, samplesPerMm = size / (2 * 648) * 2 ** (fret / 12);
  const coils = which === 'pair' ? [[46, .44], [151, .56]] : [[which === 'bridge' ? 46 : 151, 1]];
  const taps = [];
  // Integrate motion across an 11 mm field, including fractional positions
  // on the shortest strings. Returning waves subtract at the fixed bridge.
  for (const [center, weight] of coils) {
    for (const [offset, aperture] of [[-5.5,.22],[0,.56],[5.5,.22]]) {
      const point = (center + offset) * samplesPerMm, near = Math.floor(point), fraction = point - near;
      taps.push([near, weight * aperture * (1 - fraction)], [near + 1, weight * aperture * fraction]);
    }
  }
  // Combine neighboring quadrature taps once per zone.
  const combined = new Map();
  for (const [offset, weight] of taps) combined.set(offset, (combined.get(offset) ?? 0) + weight);
  const offsets = Int32Array.from(combined.keys()), weights = Float64Array.from(combined.values());
  // Pickup inductance and cable capacitance form a damped resonant lowpass.
  const hz = which === 'neck' ? 2890 : which === 'bridge' ? 4180 : 3650;
  const g = Math.tan(Math.PI * hz / rate), damp = which === 'pair' ? 1.15 : .87;
  const a = 1 / (1 + g * (g + damp));
  let previous, band = 0, low = 0, dc = 0;
  return (near) => {
    let motion = 0;
    for (let i = 0; i < offsets.length; i++) {
      let right = near + offsets[i], left = near - offsets[i];
      if (right >= size) right -= size;
      if (left < 0) left += size;
      motion += weights[i] * (ring[right] - ring[left]);
    }
    const flux = motion / (1 + .074 * motion * motion);
    const voltage = (flux - (previous ?? flux)) * size * .13;
    previous = flux;
    const v1 = a * (band + g * (voltage - low)), v2 = low + g * v1;
    band = 2 * v1 - band;
    low = 2 * v2 - low;
    dc += .004 * (v2 - dc);
    return v2 - dc;
  };
}

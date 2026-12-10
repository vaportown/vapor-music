// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';

export const expressivePatches = [
  {id: 'acoustic-strum', name: 'Acoustic strum', family: 'acousticStrum', role: 'guitar', group: 0, program: 25, release: .13},
  {id: 'electric-strum', name: 'Clean electric strum', family: 'electricStrum', role: 'guitar', group: 2, program: 27, release: .16},
  {id: 'glide-synth', name: 'Ribbon synth', family: 'studioSynth', variant: 'glide-synth', role: 'lead', group: 0, program: 81, release: .105},
];
export const strummed = family => family === 'acousticStrum' || family === 'electricStrum';

export function strumZone(n, patch, seconds) {
  const course = Math.max(0, Math.min(5, Math.round(n.course ?? 3)));
  const fret = Math.max(0, Math.min(20, Math.round(n.fret ?? 0)));
  const up = n.strumDirection === 'up';
  const open = fret === 0, firm = n.velocity >= 62, touch = n.technique === 'mute' ? 'mute' : 'strum';
  const pickup = patch.family === 'acousticStrum' ? 'body' : n.pickup === 'neck' ? 'neck' : 'pair';
  const needed = seconds + patch.release + .035;
  // Even an open electric course has fallen more than 80 dB below
  // the pick by 9.8 seconds. A finger holding the fret cannot replenish it.
  const gate = [.44, .84, 1.55, 2.65, 4.4, 6.2].find(d => d >= needed) ?? 9.8;
  const variant = [course, fret, Number(up)].join('/');
  return {family: patch.family, root: n.pitch, firm, open, touch, pickup, gate, variant,
    key: [patch.id, n.pitch, firm, touch, pickup, gate, variant].join('/')};
}

// Drive the acoustic guitar's fixed cavity and soundboard resonances from the
// bridge of each individually fretted string. These modes do not transpose.
function bodyMode(hz, q) {
  const omega = 2 * Math.PI * hz / rate, alpha = Math.sin(omega) / (2 * q);
  const a = 2 * Math.cos(omega) / (1 + alpha), b = (1 - alpha) / (1 + alpha), k = alpha / (1 + alpha);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = k * (x - x2) + a * y1 - b * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

export function strummedString(stringWave, family, pitch, firm, open, touch, pickup, gate, variant) {
  const [course = 3, fret = 0, up = 0] = variant ? variant.split('/').map(Number) : [];
  const hz = 440 * 2 ** ((pitch - 69) / 12), electric = family === 'electricStrum';
  const mute = touch === 'mute', wound = course < 3;
  // A returning upstroke brushes closer to the bridge with less of the pick.
  // Fretting moves that fixed position toward the centre of the sounding length.
  const position = Math.min(.56, (up ? .105 : .176) * 2 ** (fret / 12));
  const material = [position, (electric ? 1.22 : 1.52) + (wound ? .24 : 0),
    (wound ? .23 : .13) + (up ? .016 : 0)];
  const out = new Float32Array(Math.ceil(rate * gate));
  const seed = 73 * pitch + 19 * course + 31 * up;
  stringWave(out, hz, material, firm, open, touch, 1, seed, pickup, undefined, electric ? fret : undefined);
  const air = bodyMode(104, 3.1), top = bodyMode(193, 4.4), plate = bodyMode(412, 5.4);
  const treble = bodyMode(835, 3.9);
  let ahead = 0, speaker = 0, cone = 0, dc = 0, random = seed, lastNoise = 0;
  const loss = Math.exp(-1 / (rate * .070));
  let palm = 1;
  for (let i = 0; i < out.length; i++) {
    const pluck = out[i];
    // A short, velocity-dependent scrape follows the pick across each winding.
    let pick = 0;
    if (i < 210) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const noise = (random / 0x80000000 - 1) * (1 - i / 210) ** 2;
      lastNoise += .36 * (noise - lastNoise);
      pick = lastNoise * (firm ? .095 : .053) * (wound ? 1 : .64);
    }
    if (electric) {
      const voltage = pluck + .48 * pick;
      dc += .012 * (voltage - dc);
      const input = 1.38 * (voltage - dc);
      const preamp = input / (1 + .28 * Math.abs(input));
      speaker += .48 * (preamp - speaker);
      cone += .58 * (speaker - cone);
      out[i] = cone;
    } else {
      const bridge = pluck + pick;
      ahead += .68 * (bridge - ahead);
      out[i] = .51 * ahead + .66 * air(bridge) + .55 * top(bridge) + .31 * plate(bridge) + .18 * treble(bridge);
    }
    if (mute) { out[i] *= palm; palm *= loss; }
  }
  return out;
}

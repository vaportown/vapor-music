// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section} from '../dsp.mjs';

// MIDI 52 separates the hands. Keep the choice of drum independent
// of any cent offsets applied to the note's sounding frequency.
export const isBayan = pitch => pitch < 52;
export const tablaDecay = note => isBayan(note.pitch) ? (note.short ? .022 : .28) : .18;

// Contact at the fingertip or heel of the hand briefly excites a band
// above the tuned modes. Bring up the modes and noise together over
// the time it takes the hand to reach its full contact force.
function touch(out, rate, random, frequency, strength, time, rise) {
  const hit = section(biquad('bandpass', Math.min(.38 * rate, frequency), rate, .9));
  const decay = Math.exp(-1 / (time * rate));
  const n = Math.min(out.length, Math.ceil(6 * rate * time));
  const attack = Math.max(1, Math.round(rate * rise));
  let level = strength * Math.sqrt(rate / 44100);
  for (let i = 0; i < n; i++) {
    out[i] += level * hit.run(random());
    if (i < attack) out[i] *= i / attack;
    level *= decay;
  }
}

// A ring finger resting on the loaded head damps its lowest mode.
// Different strike points select the second and third harmonics.
// See Tiwari and Gupta (JASA 2017, Sec. III F) and Raman (1935).
export function tabla(out, note, rate, add, pressure, hard, shorten) {
  const hz = note.hz, hand = noiseSource(Math.imul(2017, (note.seed ?? 0) + 91));
  const contact = 1 + .13 * hand();
  const color = hard * contact;
  if (isBayan(note.pitch)) {
    // A free stroke (Ge) slides into pitch. Roll the wrist onto the
    // head on accents and off it on lighter taps. A firmly held palm
    // (Ke) cuts off both the slide and the ring.
    const mute = note.short ? 1 : 0;
    const bend = pressure * (1 - mute) * clamp((note.vel - .58) * 1.5 + .033 * hand(), -.27, .34);
    const ring = (mute ? .078 - .04 * pressure : 1) * shorten;
    const edge = color * (1 - 2.65 * Math.abs(bend));
    add(hz, .46, .24 * contact * ring, bend);
    add(hz * 1.91, .041 + .19 * mute, .103 * ring, bend * .61);
    add(hz * 3.012, .164 * edge, .18 * ring, bend);
    add(hz * 4.96, .11 * edge, .113 * ring, bend);
    add(hz * 7.2, .074 * hard, .009, bend);
    add(hz * 3.98, .116 * mute, .008);
    add(hz * 7.16, .15 * mute, .009);
    add(hz * 11.21, .12 * mute, .007);
    touch(out, rate, hand, 1570, (.24 + mute * .49) * color, .0062, mute ? .00056 : .00078);
    return;
  }
  // Strike at the rim (Na) or a little further in (Tin).
  const rim = note.short;
  const finger = 1 - pressure;
  // A brief drumhead displacement precedes the remaining tone.
  // The loaded membrane leaves pairs of modes near one harmonic.
  add(hz, .43 * finger ** 1.5, (.083 + .089 * finger) * shorten);
  add(hz * 1.125, (rim ? .082 : .49) * contact, .012);
  add(hz * (2 + .002 * hand()), (rim ? .055 : .196) * contact, (rim ? .14 : .16) * shorten);
  add(hz * (rim ? 1.957 : 1.972), .18 * color, .013);
  add(hz * (3 + .003 * hand()), (rim ? .34 : .096) * hard, (rim ? .077 : .052) * shorten);
  add(hz * 2.942, (rim ? .107 : .084) * color, .025);
  add(hz * (4.025 + .015 * hand()), (rim ? .138 : .09) * color, (rim ? .067 : .089) * shorten);
  add(hz * (5.112 + .052 * hand()), (rim ? .224 : .06) * color, (rim ? .045 : .032) * shorten);
  add(hz * 6.101, (rim ? .106 : .062) * color, .033);
  add(hz * 8.87, (rim ? .084 : .026) * color, .008);
  touch(out, rate, hand, 3420 + 1280 * hard, (rim ? 1.3 : .89) * color, .0053, rim ? .0002 : .0018);
}

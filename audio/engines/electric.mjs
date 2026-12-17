// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, filterBuffer, noiseSource, section, sine, tau} from '../dsp.mjs';
import {tunedPitch} from '../acoustic-tuning.mjs';

// Displacement of one freely decaying mode. Stop after eight time constants.
function mode(out, rate, hz, gain, decay) {
  if (hz > .4 * rate) return;
  const w = tau * hz / rate, r = Math.exp(-1 / (rate * decay));
  const b = 2 * r * Math.cos(w), c = r * r, stop = Math.round(8 * decay * rate);
  const end = Math.min(out.length, stop);
  let y = gain * Math.sin(w) * r, x = 0;
  for (let i = 1; i < end; i++) {
    out[i] += y * Math.min(1, (stop - i) / (decay * rate));
    const z = b * y - c * x;
    x = y; y = z;
  }
}

// The tone bar moves below the fundamental. The higher modes come from the
// bending metal. Cantarini, table 8.6, gives the approximate tine ratios.
function strike(out, rate, hz, tine, hard, key, hand) {
  const sub = Math.min(.54 * hz, 125) * (1 + .071 * key());
  mode(out, rate, sub, (tine ? .187 : .069) * (1 + .21 * hand()), .042 + .009 * key());
  // A shorter contact excites higher modes. Weight each by the spectrum
  // of a half-sine hammer force, with its removable limit at half a cycle.
  const contact = (tine ? .000264 : .00043) * (.97 + .09 * hand()) * clamp((228 / hz) ** .37, .3, 1.54) / (.67 + .65 * hard);
  const upper = (ratio, velocity, decay) => {
    const f = ratio * hz, t = f * contact;
    const force = Math.abs(t - .5) < 1e-5 ? Math.PI / 4 : Math.cos(Math.PI * t) / (1 - 4 * t * t);
    const gain = velocity * (.59 + hard * .87) * force * (1 + .18 * hand());
    mode(out, rate, f, gain / ratio, decay);
  };
  if (tine) {
    upper(7.26 + .19 * key(), -.153, .058 + .016 * key());
    upper(20.6 + .52 * key(), .087, .043 + .012 * key());
    upper(38.7 + .87 * key(), -.068, .028 + .007 * key());
  } else upper(8.62 + .97 * key(), -.123, .041);
}

function tap(out, rate, start, hz, duration, level, hand) {
  const bp = section(biquad('bandpass', hz, rate, 1.48));
  const end = Math.min(Math.round(duration * rate), out.length - start);
  const gain = level * Math.sqrt(rate / 44100);
  for (let i = 0; i < end; i++) {
    out[start + i] += gain * bp.run(hand()) * Math.min(1, i / (rate * .0007)) * (1 - i / end) ** 2;
  }
}

// Approximations to the pickup curves in Pfeifle, DAFx 2017. The tine moves
// across a magnetic pole. The reed changes capacitance in a slot, with its
// solder weight making the two directions unequal.
function pickup(x, tine) {
  if (tine) return 1 / (1 + x * x);
  const y = x * (1 + .40 * x / Math.sqrt(1 + x * x));
  return 1 / Math.sqrt(1 + y * y);
}

export function electricFrames(held, release, rate, natural = Infinity) {
  return Math.max(64, Math.ceil(Math.min(held + 1.5 * release + .02, natural) * rate));
}

export function electricKeys(p, note, sampleRate, held, release) {
  const {pitch, hz} = note, tine = p.electric !== 'reed';
  const pair = p.pairs?.[0], env = pair?.env;
  if (![sampleRate, held, release, pitch].every(Number.isFinite) || sampleRate <= 0 || held < 0) return new Float32Array(0);

  // Pickup alignment and damping belong to the key. Each stroke varies
  // contact time, hammer speed, and the balance of the initial modes.
  const key = noiseSource(Math.imul(23879 + pitch, 0x9e3779b1));
  const hand = noiseSource(Math.imul(note.seed ?? 111, 0x9e3779b1));
  const color = p.bright ?? .5, vel = clamp(note.vel, 0, 1.08);
  const hard = clamp(color + .72 * (vel - .62) + .077 * hand(), 0, 1);
  const offset = (tine ? .476 : .811) + .054 * key();
  const bass = clamp((58 - pitch) / 18, 0, 1), treble = clamp((pitch - 62) / 16, 0, 1);
  const reach = tine ? .093 + .29 * vel + 1.22 * vel ** 3 : .226 + 2.71 * vel ** 1.32;
  const excursion = reach * (.64 + .72 * color) * (1 + .053 * hand() + .051 * key()) * (1 + .63 * bass - (tine ? .60 : .84) * treble);
  const forte = clamp((vel - .58) / .42, 0, 1);
  const decay = (tine ? (2.64 + bass * 1.05 - 1.94 * treble) * (1 - .53 * forte ** 2)
    : env.d / 3 * (1 + .48 * bass - .84 * treble)) * (1 + .107 * key());
  const sustain = env?.s ?? 0;
  const attack = Math.max(.0008, (p.attack ?? env?.a ?? .0018) + .0013 * (1 - hard) + .00035 * hand());
  const natural = sustain ? Infinity : Math.max(.2, attack + decay * 7.5);
  const frames = electricFrames(held, release, sampleRate, natural);
  const pcm = new Float32Array(frames);
  if (!(vel > 0 && hz >= 1 && hz < sampleRate * .46)) return pcm;

  // Oversample at preview rates. Limit travel through the nonlinear pickup
  // at high pitches to keep the resulting harmonics below Nyquist.
  const rate = sampleRate < 22050 ? sampleRate * 2 : sampleRate;
  const out = rate === sampleRate ? pcm : new Float32Array(frames * 2);
  const glide = p.glide ?? .09;
  let slide = tine && Number.isFinite(note.glideFrom) && glide > 0
    ? clamp(2 ** ((note.glideFrom - tunedPitch(p, pitch)) / 12), 1 / hz, sampleRate * .45 / hz) - 1 : 0;
  const step = hz / rate, limit = step * Math.max(1, 1 + slide);
  // The reed preamp filters the upper harmonics of low and middle keys,
  // so those reeds can swing farther without folding energy into the bass.
  const travel = tine ? .032 : .032 + .016 * clamp((.049 - limit) / .022, 0, 1);
  const ceiling = travel / limit * clamp((.16 - limit) / .07, .006, 1);
  const depth = Math.min(excursion, ceiling, tine ? 1.68 : 2.95);
  const index = Math.min(pair?.index ?? 0, Math.max(0, .12 / limit - 1));
  if (!slide) strike(out, rate, hz, tine, hard, key, hand);

  const fc = tine ? 4850 : 665, pole = 1 - Math.exp(-tau * fc / rate);
  const level = .568 * vel ** .78;
  const gain = (tine ? 1.71 * (1 + .097 * depth ** 2) : 2.15 * (1 + .18 * depth ** 2)) / depth;
  // Compensate the preamp at the fundamental, following both ends of a slide.
  const drive = gain * level * (1 + .022 * hand());
  const swing = drive * Math.hypot(1, hz / fc);
  const tilt = slide ? (drive * Math.hypot(1, hz * (1 + slide) / fc) - swing) / slide : 0;
  const move = Math.exp(-3 / (rate * Math.max(.053, release)));
  const mute = Math.exp(-4.6 / (rate * Math.max(.004, release))) / move;
  const fall = Math.exp(-1 / (rate * Math.max(.003, decay)));
  const hit = Math.exp(-1 / (rate * Math.min(decay, tine ? .074 : .085)));
  const slope = Math.exp(-3 / (rate * Math.max(.001, glide)));
  const onset = Math.round(attack * rate), off = Math.round(held * rate);
  const shock = (tine ? .29 : .23) + .058 * hand();
  let pressure = 1 - sustain, damper = 1, volume = 1, transient = 1;
  let phase = 0, delta = step * (1 + slide), last = pickup(offset, tine), filtered = 0;
  for (let i = 0; i < out.length; i++) {
    let y = sine(phase);
    if (index) y += .09 * (sine(phase + index * transient * y / tau) - y);
    const x = offset + depth * damper * ((pressure + sustain + shock * transient) * y + out[i]);
    const field = pickup(x, tine);
    // Sense the change in flux or charge from the combined motion. Scale
    // by phase advance to keep a comparable level across the keyboard.
    filtered += pole * ((last - field) / (tau * delta) - filtered);
    out[i] = (swing + tilt * slide) * filtered * volume;
    last = field;
    delta = step * (1 + slide);
    phase += delta;
    if (phase > 1) phase--;
    if (i >= onset && pressure > 1e-12) pressure *= fall;
    if (i >= off) { damper *= move; volume *= mute; }
    if (transient > 1e-12) transient *= hit;
    if (Math.abs(slide) > 1e-12) slide *= slope;
  }
  if (out !== pcm) {
    filterBuffer(out, 'lowpass', rate * .206, rate, .5412);
    filterBuffer(out, 'lowpass', rate * .206, rate, 1.3066);
    for (let i = 0; i < frames; i++) pcm[i] = out[2 * i];
  }
  const action = level * (p.noise ?? .134);
  if (action) {
    tap(pcm, sampleRate, 0, 670 + 125 * hand(), .039, 2.45 * action, hand);
    tap(pcm, sampleRate, 0, 2230 + 420 * hand(), .022, action * (.74 + hard), hand);
    if (!(tine && note.ring)) tap(pcm, sampleRate, Math.round(held * sampleRate), 297 + 65 * hand(), .044, 1.33 * action, hand);
  }
  filterBuffer(pcm, 'highpass', tine ? 53 : 90, sampleRate, .66);
  if (!tine) filterBuffer(pcm, 'highshelf', 1200, sampleRate, .73, 3);
  for (let i = 0; i < frames; i++) {
    const rise = Math.min(1, i / (sampleRate * attack), held / attack);
    pcm[i] *= rise * rise * (3 - 2 * rise) * Math.min(1, (frames - 1 - i) / (sampleRate * .008));
  }
  return pcm;
}

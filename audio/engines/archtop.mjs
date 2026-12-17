// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section, sine, tau} from '../dsp.mjs';
import {soundboard} from './soundboard.mjs';

// While the pick is touching the string, the short segment between
// pick and bridge rings at a higher pitch. Let the pressure and scrape
// build into the first force pulse. Keep both outside the string loop.
function contact(p, note, rate, out, hard) {
  const noise = noiseSource(note.seed + 81), series = p.coils?.series;
  const pull = -.23 * out[0] * (1 + .25 * noise());
  const hz = note.hz / p.pick * (.95 + .08 * noise());
  const rake = 1 + (p.coils?.single ? .67 : .45) * noise();
  const length = Math.round((series ? .011 : .007) * rate * (1.3 - .47 * hard) * rake);
  const held = note.ring ? out.length : Math.round(note.dur * rate);
  const n = Math.min(length, Math.floor(held / 2), Math.floor(out.length / 4));
  if (n < 2) return 0;
  out.copyWithin(n, 0);
  const segment = biquad('bandpass', Math.min(rate * .4, hz), rate, 3.9);
  const string = section(segment);
  const scrape = (series || p.archtop ? 2.31 * hard * rake : 3.1) * (.58 + .45 * hard) * (.8 + .2 * rake) * Math.sqrt(rate / 44100);
  for (let i = 0; i < n; i++) {
    const x = i / n, window = Math.sin(Math.PI * x);
    out[i] = (pull * window + scrape * string.run(noise())) * window + out[n] * x ** 5;
  }
  if ((series || p.archtop) && !p.palm && held < out.length - n) {
    // A finger dividing the ringing string briefly excites the
    // short bridge segment in proportion to the remaining motion.
    const stop = section(segment);
    const end = Math.min(out.length - held, Math.round(.012 * rate * rake));
    for (let i = 0; i < end; i++) {
      const x = i / end, contact = x * (1 - x);
      out[held + i] += 7 * contact * stop.run(noise() * out[held + i]);
    }
  }
  // A hard stroke already brings more scrape into the soundboard. Keep
  // the short treble boost from multiplying that rise a second time.
  const stroke = series ? .27 + 1.25 * hard ** 2 : p.coils?.single ? .16 + 1.78 * hard ** 2
    : Math.min(.45 + 1.25 * hard ** 2, .5 / (hard ** 2));
  return stroke * (.55 + .45 * rake) * clamp(445 / note.hz, .68, 1);
}

// Rock the stopped string after the note settles. Read a little ahead
// in the travelling wave, leaving the pickup and plate resonances fixed.
// The derivative of the read offset gives the change in pitch.
function vibrato(depth, note, rate, out, series) {
  const noise = noiseSource(note.seed + 91);
  // A wide bend starts earlier. Let the finger settle into a longer hold.
  const reach = series ? clamp((depth - 11) / 19, 0, 1) : 0;
  const start = Math.round(rate * (.205 - .12 * reach + (.024 + .03 * reach) * noise()));
  const held = note.ring ? out.length : Math.round(note.dur * rate);
  if (held <= start) return;
  const hz = 5.15 + .67 * noise() + .81 * reach, step = hz / rate;
  const amount = (2 ** (depth / 1200) - 1) / (tau * step);
  const sustain = series ? clamp((held - start) / rate - .14, 0, .36) : 0;
  const rise = (.17 - .07 * reach + sustain * (.33 + .3 * noise())) * rate;
  let previous = out[start - 1];
  for (let i = start; i < out.length; i++) {
    const x = Math.min(1, (Math.min(i, held) - start) / rise);
    const motion = x * x * (3 - 2 * x) * (1 - sine(.25 + (i - start) * step));
    const head = i + amount * motion, j = Math.floor(head);
    if (j + 2 >= out.length) {
      out.fill(0, i);
      break;
    }
    // Cubic interpolation keeps the slope continuous as the read
    // position crosses a sample. Save one untouched point for j == i.
    const a = j === i ? previous : out[j - 1], b = out[j], c = out[j + 1], d = out[j + 2];
    const u = head - j;
    previous = out[i];
    out[i] = b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  }
}

function tap(line, delay) {
  const n = Math.floor(delay), a = delay - n;
  return i => i < n ? 0 : line[i - n] * (1 - a) + (i > n ? line[i - n - 1] * a : 0);
}

// Interpolate the returning wave with four Lagrange weights. At low
// output rates a linear read leaks energy into the pickup's notches.
function returnWave(line, delay) {
  if (delay < 1) return tap(line, delay);
  const n = Math.floor(delay), x = delay - n;
  const a = -x * (x - 1) * (x - 2) / 6, b = (x + 1) * (x - 1) * (x - 2) / 2;
  const c = -(x + 1) * x * (x - 2) / 2, d = (x + 1) * x * (x - 1) / 6;
  return i => {
    const j = i - n;
    if (j < -1) return 0;
    return a * line[j + 1] + (j >= 0 ? b * line[j] : 0)
      + (j >= 1 ? c * line[j - 1] : 0) + (j >= 2 ? d * line[j - 2] : 0);
  };
}

// Average the difference of the travelling waves over a pole piece.
// The field has a fixed width on the open string. A wave crosses the
// aperture once each way during one period. Interpolate the last sample
// to avoid jumps in tone as the delay falls between samples.
function singleCoil(pickup, rate, out, period, stroke) {
  const width = Math.max(1, .5 * period * pickup.width);
  const distance = returnWave(out, period * pickup.position);
  const volts = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) volts[i] = out[i] - distance(i);
  return loadCoils(volts, width, pickup.single, rate, stroke);
}

function loadCoils(volts, width, circuit, rate, stroke) {
  const n = Math.floor(width), a = width - n;
  // Roll the window backwards so each difference needs one delay read.
  let sum = 0;
  for (let i = Math.max(0, volts.length - n); i < volts.length; i++) sum += volts[i];
  const scale = .5 / width;
  for (let i = volts.length - 1; i >= 0; i--) {
    const next = i < n ? 0 : volts[i - n];
    const current = volts[i];
    volts[i] = scale * (sum + a * next);
    sum += next - current;
  }
  // A wound coil (L, R) sees the cable capacitance and volume control
  // in parallel. Derive the second-order low-pass from the loaded coil.
  const {henry, ohm, load, farad} = circuit;
  const omega = Math.sqrt((1 + ohm / load) / (henry * farad));
  const q = omega / (1 / (load * farad) + ohm / henry);
  section(biquad('lowpass', Math.min(rate * .37, omega / tau), rate, q)).block(volts);
  // The contact excites a short, bright pulse before the sustain.
  // Skip that pulse on a slide that keeps the string moving.
  if (stroke) {
    const treble = section(biquad('highpass', 1790, rate, .86));
    let edge = stroke * .72;
    const dim = Math.exp(-1 / (.014 * rate));
    for (let i = 0; i < volts.length && edge > .0001; i++) {
      volts[i] += edge * treble.run(volts[i]);
      edge *= dim;
    }
  }
  return volts;
}

// Choose a string near fourth position. The coils sit at fixed distances
// from the bridge. Their delays depend on the open string, so the comb
// moves through the partials as the player changes frets.
export function fretRatio(key) {
  const open = key < 47 ? 40 : key < 52 ? 45 : key < 57 ? 50 : key < 61 ? 55 : key < 66 ? 59 : 64;
  return 2 ** (clamp(key - open, 0, 18) / 12);
}

function magnetic(pickup, note, rate, out, stroke) {
  const hz = note.hz / fretRatio(note.pitch);
  const period = rate / hz;
  if (pickup.single) return singleCoil(pickup, rate, out, period, stroke);
  // At each coil subtract the returning wave from the outgoing wave.
  // Centre both pairs on the same instant. The coils are about 19 mm
  // apart on a 640 mm scale, with a small difference in sensitivity.
  const center = period * pickup.position, half = period * .0146;
  const far = tap(out, center + half), near = tap(out, center), offset = tap(out, half);
  const volts = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    volts[i] = .5 * (.57 * (out[i] - far(i)) + .43 * (offset(i) - near(i)));
  }
  // The hollow body carries its pick attack through the microphone.
  if (pickup.neck) {
    return loadCoils(volts, Math.max(1, .5 * period * pickup.width), pickup.neck, rate, 0);
  }
  if (pickup.series) {
    // Flux curvature changes the response as the string approaches
    // the pole. Integrate velocity, leaking any offset below the root.
    const omega = tau * note.hz / rate;
    const scale = .17 * note.vel * omega;
    const decay = Math.exp(-.18 * omega);
    let displacement = 0;
    for (let i = 0; i < volts.length; i++) {
      const next = decay * displacement + volts[i] * scale;
      volts[i] *= 1 + .5 * (next + displacement);
      displacement = next;
    }
    // Sum the pole voltages before the shared cable and volume load.
    return loadCoils(volts, Math.max(1, .5 * period * pickup.width), pickup.series, rate, stroke);
  }
  // The field samples a short length of string. The pickup circuit
  // rolls off the upper partials further, independently of the string.
  section(biquad('lowpass', Math.min(rate * .43, hz * 42), rate, .69)).block(volts);
  section(biquad('lowpass', Math.min(rate * .39, pickup.cutoff), rate, .88)).block(volts);
  return volts;
}

export function electricPickup(p, pickup, note, rate, out, slur) {
  const hard = clamp(p.hard + p.velHard * (note.vel - .7), .05, 1);
  const stroke = slur ? 0 : contact(p, note, rate, out, hard);
  if (p.vib) vibrato(p.vib, note, rate, out, pickup.series);
  const volts = magnetic(pickup, note, rate, out, stroke);
  return {volts, stroke};
}

export function archtop(p, note, rate, out, slur) {
  const pickup = p.archtop;
  const {volts, stroke} = electricPickup(p, pickup, note, rate, out, slur);
  soundboard(p, note, rate, out, slur);
  const resonance = p.resonance === undefined ? 1 : p.resonance * 2;
  const mic = pickup.mic * resonance;
  const trim = 1 / Math.max(1, .5 + .5 * resonance);
  // Above the wound strings the plate keeps radiating the upper
  // partials after the brief noise of the pick has died away.
  const treble = 1.35 * mic * clamp((note.hz - 196) / 179, 0, 1);
  const high = section(biquad('highpass', 1510, rate, .72));
  const loss = Math.exp(-1 / (pickup.decay * rate));
  let pick = stroke * pickup.strike;
  for (let i = 0; i < out.length; i++) {
    const body = out[i];
    out[i] = volts[i] + trim * (body * mic + (pick + treble) * high.run(body));
    pick *= loss;
  }
}

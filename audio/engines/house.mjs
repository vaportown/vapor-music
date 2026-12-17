// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {electricFrames, electricKeys} from './electric.mjs';
import {noiseSource, sine, tau} from '../dsp.mjs';
import {tunedPitch} from '../acoustic-tuning.mjs';

// The house voices: the plucks, harp, muted bass and glass that the earlier
// editions of Vapor Music were tuned around by ear. They are carried over
// formula for formula so the sound people already know stays the same,
// rendered at whatever sample rate the mixer asks for.
function blep(phase, step) {
  if (phase < step) return -((1 - phase / step) ** 2);
  if (phase > 1 - step) return ((phase - 1) / step + 1) ** 2;
  return 0;
}
const saw = (phase, step) => 2 * phase - 1 - blep(phase, step);
function pulse(phase, step, width) {
  const second = phase - width + (phase < width ? 1 : 0);
  return (phase < width ? 1 : -1) + blep(phase, step) - blep(second, step) + 1 - 2 * width;
}

function celestial(f, count, firm, rate) {
  const out = new Float32Array(count), position = firm ? .18 : .235;
  function partial(hz, gain, decay, delay = 0, bloom = 0) {
    if (hz > rate * .42) return;
    const w = tau * hz / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = r * r, start = Math.round(delay * rate);
    const end = Math.min(count, start + Math.ceil(6.2 * decay * rate));
    let now = gain * Math.sin(w), last = 0;
    const rise = Math.max(1, Math.round(bloom * rate));
    for (let i = start; i < end; i++) {
      out[i] += now * Math.min(1, (i - start) / rise);
      const next = a * now - b * last;
      last = now; now = next;
    }
  }
  for (let k = 1; k <= 12; k++) {
    const hz = k * f * Math.sqrt(1 + .000027 * (k * k - 1));
    const touch = Math.sin(Math.PI * position * k) / (Math.sin(Math.PI * position) * k ** 1.75);
    const warm = 1 / (1 + (hz / (firm ? 5100 : 3900)) ** 2);
    const decay = 1.21 / (1 + .16 * (k - 1) ** 1.27 + .23 * f / 800);
    partial(hz, .83 * touch * warm, decay);
    if (k <= 5) partial(hz * 1.00105, .20 * touch * warm, decay * 1.26, .004);
  }
  partial(2 * f, .104, 1.03, .021, .065);
  partial(3 * f * .9991, .053, .83, .029, .093);
  const attack = Math.round((firm ? .006 : .011) * rate);
  for (let i = 0; i < Math.min(count, attack); i++) out[i] *= .5 - .5 * Math.cos(Math.PI * i / attack);
  return out;
}

// Natural ring time of each voice when the key is left alone, and its release once the key lifts.
const shape = {
  celestial: {ring: 5.5, release: .28}, sinepluck: {ring: 1.5, release: .145}, pulsepluck: {ring: 1.6, release: .095},
  glasspluck: {ring: 1.9, release: .24}, pluckbass: {ring: 0, release: .095}, airpad: {ring: 0, release: .39},
  glide: {ring: 0, release: .12}, contour: {ring: 0, release: .082}, chorus: {ring: 0, release: .205},
  bellkeys: {ring: 7, release: .185}, fmkeys: {ring: 6, release: .24}
};

export const rings = id => (shape[id]?.ring ?? 0) > 0;

function envelope(patch, note, rate) {
  const voice = shape[patch.voice], release = patch.release ?? voice.release;
  const held = note.ring && voice.ring ? voice.ring : note.dur;
  const count = patch.voice === 'bellkeys' ? electricFrames(held, release, rate)
    : Math.max(64, Math.ceil((held + release * 1.4 + .02) * rate));
  return {held, release, count};
}

export const maxFrames = (patch, note, rate) => envelope(patch, note, rate).count;

export function render(patch, note, rate) {
  const id = patch.voice, {held, release, count} = envelope(patch, note, rate);
  const firm = note.vel >= .62, f = note.hz;
  if (id === 'bellkeys') return electricKeys(patch, note, rate, held, release);
  // The oscillators wrap once per sample. A fundamental outside the
  // output band would run past the wrap and drive an unbounded saw.
  if (!(f > 0 && f <= rate * .44)) return new Float32Array(count);
  let output;
  if (id === 'celestial') output = celestial(f, count, firm, rate);
  else {
    output = new Float32Array(count);
    const step = f / rate, random = noiseSource(81291 + Math.round(f * 139));
    let phase = 0, second = .27, octave = .09, air = 0;
    let amp = 0, color = 0, width = .47, cutoff = .1, band = 0, low = 0;
    let secondaryStep = step, highStep = step * 2, damping = 1.35;
    const detune = cents => step * 2 ** (cents / 1200);
    const lowpass = input => {
      const a = 1 / (1 + cutoff * (cutoff + damping));
      const v1 = a * (band + cutoff * (input - low)), v2 = low + cutoff * v1;
      band = 2 * v1 - band; low = 2 * v2 - low;
      return v2;
    };
    let controls, oscillator;
    switch (id) {
      case 'contour':
        damping = 1.22;
        controls = t => [(1 - Math.exp(-t / .008)) * (.72 + .28 * Math.exp(-t / .19)), 0, .36,
          Math.min(2800, 130 + 1.58 * f + (firm ? 1230 : 685) * (1 - Math.exp(-t / .008)) * Math.exp(-t / .117))];
        oscillator = () => .66 * sine(phase) + lowpass(-.43 * saw(phase, step) + .21 * pulse(phase, step, width));
        break;
      case 'chorus':
        secondaryStep = detune(3.4); damping = 1.47;
        controls = t => [(1 - Math.exp(-t / .027)) * (.65 + .35 * Math.exp(-t / .25)), 0, .417 + .050 * sine(t * .23),
          Math.min(3500, 660 + 1.65 * f + (firm ? 1170 : 720) * (1 - Math.exp(-t / .034)) * Math.exp(-t / .25))];
        oscillator = () => .22 * sine(phase) + lowpass(-.43 * saw(phase, step) + .37 * pulse(second, secondaryStep, width));
        break;
      case 'fmkeys':
        secondaryStep = detune(2.2);
        controls = t => [(1 - Math.exp(-t / .0035)) * (.24 + .76 * Math.exp(-t / 1.12)),
          Math.min(.033 / step, .07 + (firm ? .52 : .27) * Math.exp(-t / .23))];
        oscillator = () => .78 * sine(phase + color * sine(phase * 2)) + .22 * sine(second);
        break;
      case 'pluckbass':
        controls = t => [(1 - Math.exp(-t / .019)) * (.77 + .23 * Math.exp(-t / .19)), .10 + (firm ? .46 : .31) * Math.exp(-t / .085)];
        oscillator = () => sine(phase) + (2 * step < .45 ? (.17 + .54 * color) * sine(2 * phase) : 0)
          + (3 * step < .45 ? (.078 + .38 * color) * sine(3 * phase) : 0) + (5 * step < .45 ? color * .29 * sine(5 * phase) : 0);
        break;
      case 'glasspluck':
        secondaryStep = step * 2.704; highStep = step * 4.027;
        controls = t => [(1 - Math.exp(-t / .002)) * Math.exp(-t / .27), Math.min(.03 / step, (firm ? .36 : .23) * Math.exp(-t / .12))];
        oscillator = () => sine(phase + color * sine(second)) + color * .65 * sine(octave);
        break;
      case 'pulsepluck': {
        const duty = firm ? .29 : .32, harmonics = [1];
        for (let k = 2; k <= 8 && k * f < 7900; k++) {
          const taper = Math.min(1, (7900 - k * f) / 2300);
          harmonics.push(taper * sine(k * duty / 2) / (k * sine(duty / 2)));
        }
        damping = 1.42;
        controls = t => {
          const open = (1 - Math.exp(-t / .017)) * Math.exp(-t / .076);
          return [(1 - Math.exp(-t / .012)) * (.77 * Math.exp(-t / .105) + .23 * Math.exp(-t / .30)), 0, .5,
            Math.min(7300, f * (1.16 + (firm ? 5.4 : 4.4) * open))];
        };
        oscillator = () => {
          let wave = 0;
          for (let k = 1; k <= harmonics.length; k++) wave += harmonics[k - 1] * sine(k * phase + .25);
          return lowpass(wave);
        };
        break;
      }
      case 'sinepluck': {
        const octaveLevel = Math.max(0, Math.min(1, (7600 - 2 * f) / 2100)) * (firm ? .25 : .18);
        const thirdLevel = Math.max(0, Math.min(1, (7100 - 3 * f) / 2000)) * (firm ? .073 : .055);
        controls = t => [(1 - Math.exp(-t / .017)) * Math.exp(-t / .20), (1 - Math.exp(-t / .014)) * Math.exp(-t / .071)];
        oscillator = () => sine(phase) + color * (octaveLevel * sine(2 * phase) + thirdLevel * sine(3 * phase));
        break;
      }
      case 'airpad':
        secondaryStep = detune(3); highStep = detune(-3.2) * 2;
        controls = t => [1 - Math.exp(-t / .12), .15 + .072 * sine(t * .42), .5, 2110 + 510 * sine(t * .27)];
        oscillator = () => {
          const noise = random();
          air += .07 * (noise - air);
          return .76 * sine(phase) + (.13 + color * .5) * sine(second) + color * sine(octave) + (firm ? .10 : .074) * (lowpass(noise) - air);
        };
        break;
      case 'glide':
        secondaryStep = detune(-2.3); damping = 1.48;
        controls = t => [(1 - Math.exp(-t / .019)) * (.76 + .24 * Math.exp(-t / .21)), .22 + .035 * sine(t * .43), .50,
          Math.min(2850, 620 + 1.95 * f + 560 * Math.exp(-t / .16))];
        oscillator = () => .51 * sine(phase) + lowpass(.23 * pulse(second, secondaryStep, color)
          + .24 * (1 - 4 * Math.abs(phase - .5)) + .035 * sine(2 * phase));
        break;
      default: throw new RangeError('Unknown house voice ' + id);
    }
    // A glide note slides its three oscillators together from the previous pitch.
    const ratio = note.glideFrom !== undefined ? 2 ** ((note.glideFrom - tunedPitch(patch, note.pitch)) / 12) : 1;
    const bendFrom = ratio > 0 && step * ratio <= .44 ? ratio : 1;
    const bendTime = (patch.glide ?? .09) * rate;
    for (let start = 0; start < count; start += 32) {
      const block = Math.min(32, count - start);
      const [nextAmp, nextColor, nextWidth = width, hz] = controls((start + block) / rate);
      const ampStep = (nextAmp - amp) / block, colorStep = (nextColor - color) / block, widthStep = (nextWidth - width) / block;
      const cutoffStep = hz === undefined ? 0 : (Math.tan(Math.PI * Math.min(hz, rate * .45) / rate) - cutoff) / block;
      for (let i = start; i < start + block; i++) {
        amp += ampStep; color += colorStep; width += widthStep; cutoff += cutoffStep;
        output[i] = oscillator() * amp;
        const bend = bendFrom !== 1 && i < bendTime * 4 ? 1 + (bendFrom - 1) * Math.exp(-i / bendTime * 3) : 1;
        phase += step * bend; second += secondaryStep * bend; octave += highStep * bend;
        if (phase >= 1) phase -= 1;
        if (second >= 1) second -= 1;
        if (octave >= 1) octave -= 1;
      }
    }
  }
  const off = Math.round(held * rate), fall = Math.exp(-1 / (release / 4.6 * rate));
  const attack = Math.max(1, Math.round((patch.attack ?? .0025) * rate)), level = .35 + .65 * note.vel;
  let gain = level;
  for (let i = 0; i < count; i++) {
    if (i >= off) gain *= fall;
    output[i] *= gain * (i < attack ? i / attack : 1);
  }
  return output;
}

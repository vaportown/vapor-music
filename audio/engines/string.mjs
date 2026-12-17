// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';
import {membrane, slidingTap} from './membrane.mjs';
import {playBass} from './electric-bass.mjs';
import {amplifier} from './amplifier.mjs';
import {archtop, electricPickup, fretRatio} from './archtop.mjs';
import {bridgeFilter, coupledDecay, releaseForce, soundboard} from './soundboard.mjs';
import {tunedPitch} from '../acoustic-tuning.mjs';

// A plucked string: a displacement circulating in a tuned delay that loses
// its highs each pass. Pick position, hardness, ring time and what the string
// is mounted on (a hollow body, a pickup, an overdriven amplifier) make it a
// nylon guitar, a harp, a koto, a bass or a wall of shoegaze.
export const defaults = Object.freeze({
  decay: 4, bright: .55, pick: .18, hard: .6, velHard: .5, velAmp: .7, damp: .06, pitchDecay: .5,
  body: null, pickup: 0, tone: 0, drive: 0, buzz: 0, double: 0, doubleCents: 0, thump: .2, level: 1
});

// Run the plucked string on a variable clock during a bend. Its fixed
// number of samples per period is chosen at the highest pitch reached,
// so at most one update is needed per output sample. A symmetric loss
// filter avoids adding a phase delay to the moving pitch.
function bend(line, out, p, octaves, rate, hz, t60, bright, off, lossScale, noise) {
  const block = Math.max(1, Math.round(rate * .002)), n = line.length;
  const span = (p.glide ?? .07) * rate;
  const color = .125 * (1 - bright * bright);
  // On a fretted slide, each wire stops the string in turn. Keep
  // the two endpoints in the score's tuning. The short step ramp
  // below joins the frets without breaking the travelling wave.
  const frets = p.archtop ? Math.round(Math.abs(octaves) * 12) : 0;
  const fade = frets ? Math.exp(-1 / (.00145 * rate)) : 0;
  let fret = frets, touch = 0;
  let at = 0, phase = 0, previous = line[n - 1];
  let step = n * hz * 2 ** octaves / rate;
  for (let i = 0; i < out.length; i += block) {
    const end = Math.min(i + block, out.length);
    const u = Math.max(0, 1 - end / span);
    let remaining = octaves * u * u * (3 - 2 * u);
    if (frets) {
      const next = Math.round(frets * remaining / octaves);
      if (next !== fret && i < off) touch = 1.5 * Math.sqrt(rate / 44100);
      fret = next;
      remaining = octaves * fret / frets;
    }
    const pitch = hz * 2 ** remaining;
    // The loss filter runs on the moving string clock.
    const loss = p.coils?.series || p.archtop ? Math.min(.25, color * lossScale * (n * pitch / 44100) ** 2) : color;
    const change = (n * pitch / rate - step) / (end - i);
    const hold = 10 ** (-3 / (pitch * t60));
    const damp = 10 ** (-3 / (pitch * Math.max(.02, p.damp)));
    for (let j = i; j < end; j++) {
      const next = at + 1 < n ? at + 1 : 0;
      const x = line[at], y = line[next];
      out[j] = x + phase * (y - x);
      // The string taps the fret once. Keep this impulse out of
      // the delay loop so it passes through the pickup only once.
      if (touch > .0001) {
        out[j] += touch * noise();
        touch *= fade;
      }
      phase += step;
      step += change;
      if (phase >= 1) {
        let value = (x + loss * (previous - 2 * x + y)) * (j < off ? hold : damp);
        if (p.buzz && value > .19) value -= p.buzz * (value - .19) ** 2 / (.81 + value);
        line[at] = value;
        previous = x;
        at = next;
        phase -= 1;
      }
    }
  }
  return out;
}

// A thread holds the string a small distance off the curved bridge.
// Two traveling waves meet above that obstacle. Redistribute only
// their excess displacement, so a collision cannot add wave energy.
// The polarization parallel to the bridge continues ringing freely.
function jawari(line, out, bridge, allpass, blend, hold, damp, off, vel) {
  const length = clamp(Math.round(line.length * bridge.position), 1, line.length - 1);
  const gap = length / line.length * bridge.gap * (1.2 - .27 * vel);
  const far = line.length - length, near = line.slice(far), free = line.slice();
  const direct = .4 * (1 - bridge.radiation), edge = 8 * bridge.radiation;
  let j = 0, k = 0, m = 0;
  let prev = line[far - 1], input = prev, output = prev;
  let last = free[m], x1 = last, y1 = last;
  for (let i = 0; i < out.length; i++) {
    const a = line[j], b = near[k], open = free[m];
    const impulse = .995 * Math.max(0, a - b - gap);
    const right = a - impulse, left = b + impulse;
    near[k] = right;
    const gain = i < off ? hold : damp;
    const x = left + blend * (prev - left);
    output = (x - output) * allpass + input;
    input = x;
    prev = left;
    line[j] = gain * output;
    const z = open + blend * (last - open);
    y1 = (z - y1) * allpass + x1;
    x1 = z;
    last = open;
    free[m] = gain * y1;
    out[i] = direct * (open + right) + edge * (right - b);
    if (++j === far) j = 0;
    if (++k === length) k = 0;
    if (++m === line.length) m = 0;
  }
  return out;
}

function excite(line, p, vel, hz, rate, noise) {
  const whole = line.length;
  // Excitation: noise softened by the fingertip, with a notch where the string is plucked. A soft
  // finger excites only the first few harmonics; a plectrum or a quill reaches thirty and more.
  const hard = clamp(p.hard + p.velHard * (vel - .7), .05, 1);
  if (p.board || p.coils) {
    // A quill plucks from a fixed rail. The harpist plays near the middle
    // of the gut strings and moves closer to the board on the wound bass.
    const acoustic = p.board?.bridgeLoss;
    const spread = p.coils?.series ? .31 : p.coils?.single ? .195 : p.quill ? .009 : p.harp ? .056 : acoustic || p.archtop ? .22 : .13;
    const shift = p.harp ? .059 * clamp((171 - hz) / 118, 0, 1) + .163 * clamp((hz - 487) / 692, 0, 1) : 0;
    // Fretting shortens the speaking string. A pluck near the sound
    // hole then moves toward the middle as a fraction of the length.
    const neck = acoustic ? p.board.reach * clamp((hz - 230) / 239, 0, 1) : 0;
    const pick = clamp(p.pick * (1 - shift + spread * noise() + neck), .03, .5);
    releaseForce(line, p.board ?? p.coils, pick, hard, hz, noise);
    return;
  }
  const corner = clamp(hz * (2.5 + 30 * hard * hard), 350, Math.min(11000, rate * .4));
  const shape = [section(biquad('lowpass', corner, rate, .6)), section(biquad('lowpass', corner * 1.6, rate, .6))];
  const burst = new Float32Array(whole);
  // A plucked string's harmonics fall away from the fundamental; a hard plectrum flattens that slope.
  const tilt = 1 - Math.exp(-6.2832 * hz * 1.4 / rate), flat = hard * .55;
  let body = 0;
  for (let i = 0; i < whole * 3; i++) {
    const x = shape[1].run(shape[0].run(noise()));
    body += tilt * (x - body);
    if (i >= whole * 2) burst[i - whole * 2] = x * flat + body * (1 - flat) * 3;
  }
  const pick = clamp(p.pick * (1 + (p.guitar ? .19 : .08) * noise()), .03, .5);
  const notch = Math.floor(whole * pick), mix = whole * pick - notch;
  for (let i = 0; i < whole; i++) {
    const at = (i + notch) % whole;
    line[i] = burst[i] - burst[at] * (1 - mix) - burst[(at + 1) % whole] * mix;
  }
  let mean = 0;
  for (let i = 0; i < whole; i++) mean += line[i];
  mean /= whole;
  let peak = 1e-9;
  for (let i = 0; i < whole; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  for (let i = 0; i < whole; i++) line[i] /= peak;
  {
    // The two straight lengths either side of the finger give the string
    // its triangular displacement. Mix in the contact noise after scaling
    // it so even a hard pick leaves a pitched note beneath the attack.
    const contact = p.jawari ? .012 + .028 * hard : .09 + .3 * hard;
    const triangle = x => 2 * (x < pick ? x / pick : (1 - x) / (1 - pick)) - 1;
    // A stiff pick imparts more velocity as it comes off the string.
    // The difference spans a fraction of one period at every sample rate.
    for (let i = 0; i < whole; i++) {
      const x = (i + .5) / whole, now = triangle(x);
      const velocity = now - triangle(x < .04 ? x + .96 : x - .04);
      line[i] = .76 * now + hard * clamp((p.jawari ? .55 : 1.75) * velocity, -1.18, 1.18) + contact * line[i];
    }
  }
}

const decay = (p, pitch) => p.decay * 2 ** (-p.pitchDecay * (pitch - 55) / 12);

function frames(p, note, rate, t60) {
  // Leave room for the damped string, finger contact, and filter tail.
  const tail = p.electric === 'bass' ? 2.5 * Math.max(.02, p.damp) + 3 / (p.tone || 5000)
    : p.harp ? 1.38 : p.coils?.series ? 2 * Math.max(.02, p.damp) + .032 + 3 / (p.tone || 5000)
    : p.board || p.coils?.single ? p.damp * 2.5 + .08 : p.damp * 7 + .04;
  // The bridge filter also drains the acoustic guitar during its
  // sustain. Leave one full decay and a margin for the final taper.
  const free = t60 * (p.board?.bridgeLoss ? 1.05 : 1.15) / (p.pizzicato ? .31 : 1);
  const ring = note.ring ? free : Math.min(free, note.dur + tail);
  return Math.max(64, Math.ceil(ring * rate));
}

export function maxFrames(patch, note, rate) {
  // The palm and the board can only shorten the string's decay.
  const p = {...defaults, ...patch};
  return frames(p, note, rate, decay(p, note.pitch));
}

function pluck(p, hz, note, rate, seed) {
  const acoustic = p.board?.bridgeLoss;
  const loss = p.palm ? 1 + 16.3 * p.palm ** 2 : 1;
  // The three unwound strings lose less energy to friction than
  // the wound basses. The palm damps both polarizations.
  const open = p.coils?.series || p.archtop ? Math.max(0, 1 - 2 * (p.palm || 0)) : 0;
  const unwound = open ? open * clamp((note.pitch - 54) / 9, 0, 1) : 0;
  const t60 = decay(p, note.pitch) * (p.board ? coupledDecay(p, hz) : 1) / loss;
  const count = frames(p, note, rate, t60);
  const out = new Float32Array(count);
  const slide = p.glide !== 0 && note.glideFrom != null ? (note.glideFrom - tunedPitch(p, note.pitch)) / 12 : 0;
  const moving = slide && p.board?.membrane && p.resonance !== 0;
  const period = rate / (slide && !moving ? hz * Math.max(1, 2 ** slide) : hz);
  // Both endpoints size the delay line. A caller may supply pitches
  // outside the score parser's range. Allow periods up to one second.
  if (!(period >= 2.2 && period <= rate)) return out;
  if (moving) {
    const first = period / 2 ** slide;
    if (!(first >= 2.2 && first <= rate)) return out;
  }
  if (p.electric === 'bass') return playBass(out, p, note, rate, t60, slide, note.ring ? count : Math.round(note.dur * rate));
  // Match the quadratic loss per round trip across render rates. Then
  // subtract the actual loss-filter phase at the written pitch and tune
  // the allpass there, including short high-register delays.
  const bright = clamp(p.bright + .25 * (note.vel - .7), 0, 1);
  // More passes per second would drain the upper strings too quickly.
  // Lower the loss per pass in proportion to their shorter period.
  const lossScale = unwound ? 1 - unwound * (1 - Math.min(1, 30 / hz)) : 1;
  const blend = .5 * (1 - Math.sqrt(Math.max(0, 1 - lossScale * (1 - bright * bright) * (rate / 44100) ** 2)));
  const w = tau / period, tangent = Math.tan(w / 2);
  const tune = delay => {
    const d = Math.tan(w * delay / 2) / tangent;
    return (1 - d) / (1 + d);
  };
  // A hard stroke pulls the string sharp, then tension settles.
  const stretch = p.palm ? Math.min(11, period * (.006 + .021 * p.palm) * note.vel)
    : p.pizzicato ? Math.min(4, period * .0047 * note.vel)
    : acoustic ? Math.min(rate * .000084, period * (.006 + .007 * clamp((312 - hz) / 211, 0, 1)) * note.vel)
    : unwound ? Math.min(1.2, period * .008 * note.vel ** 2)
    : p.guitar && !p.jawari ? Math.min(.8, period * .006 * note.vel) : 0;
  const bare = period - Math.atan2(blend * Math.sin(w), 1 - blend + blend * Math.cos(w)) / w;
  // The top loads the perpendicular motion. Tune the other polarization
  // against the bare string, before compensating for the top's phase.
  const bridge = acoustic && !slide ? bridgeFilter(p, note, rate, bright) : null;
  const head = p.board?.membrane ? membrane(p, note.pitch, hz, rate) : null;
  const exact = bare - (head?.delay ?? bridge?.delay ?? 0);
  // A longer allpass delay at the root advances upper partials slightly.
  // Scale it with period so inharmonicity follows the string across rates.
  const dispersion = p.dispersion ? Math.sqrt(1 + (p.dispersion * period) ** 2) - .5 : 0;
  const whole = Math.floor((head ? Math.min(exact, bare) : exact) - stretch - dispersion), fraction = exact - whole;
  if (whole < 2) return out;
  let allpass = tune(fraction);
  const tap = moving ? slidingTap(whole, period, slide, (p.glide ?? .07) * rate) : null;
  // At the high end of a wide downward slide, the destination's
  // phase correction can leave fewer than three samples. That line
  // cannot hold a single pluck harmonic. Use the variable clock for
  // this bend and let the body filter radiate the result.
  if (tap && tap.start < 3) return pluck({...p, resonance: 0}, hz, note, rate, seed);
  const start = tap?.start ?? whole;
  const line = new Float32Array(Math.max(start, whole));
  const noise = noiseSource(seed);
  excite(tap ? line.subarray(line.length - start) : line, p, note.vel, hz, rate, noise);
  const loopGain = 10 ** (-3 * period / (t60 * rate));
  const dampGain = 10 ** (-3 * period / (Math.max(.02, p.damp) * rate));
  const off = note.ring ? count : Math.round(note.dur * rate);
  if (slide && !tap) return bend(line, out, p, slide, rate, hz, t60, bright, off, lossScale, noise);
  if (p.jawari) return jawari(line, out, p.jawari, allpass, blend, loopGain, dampGain, off, note.vel);
  const buzz = p.buzz, settle = Math.round(rate * (p.palm ? .11 : acoustic ? .19 : .065));
  // At the heel of the hand the incident wave partly cancels its
  // reflection. Each circuit removes energy according to the squared
  // motion at that point, sin²(pi * partial * distance). A symmetric
  // average adds this loss without detuning the low string.
  const single = p.coils?.single;
  // The wound E, A, and D shed upper partials more quickly. A shorter
  // symmetric average damps the winding each round trip.
  const wound = single && note.pitch < 57 && !p.palm;
  const palm = p.palm || wound ? new Float32Array(whole) : null;
  const distance = palm && clamp(Math.round(wound ? rate * .000164 : whole * (.045 + .011 * noise())), 1, whole - 1);
  const grip = palm && (wound ? .049 * Math.min(1, 103 / hz) ** 2 : p.palm * (.386 + .066 * noise()));
  // The bridge couples the two transverse polarizations of the
  // string. The second polarization loses energy more slowly. A rotation
  // scatters between the two paths without injecting energy. Paired
  // courses already carry two independent strings.
  const coupled = p.body || unwound || (single && !p.palm && !wound);
  const across = head || (coupled && !p.double && !p.pickup && !buzz) ? new Float32Array(line.length) : null;
  const coupling = (.005 + .002 * noise()) * (acoustic ? Math.min(1, 171 / hz)
    : head ? Math.min(.52, 124 / hz) : single ? Math.min(.46, 199 / hz) : unwound ? Math.min(.51, 148 / hz) : 1);
  const direct = Math.sqrt(1 - coupling * coupling);
  // A sideways pizzicato pull puts more energy into the slowly
  // decaying polarization parallel to the bridge.
  const split = acoustic ? .00189 + .00089 * noise() : p.pizzicato ? .00057
    : head ? .00031 + .00029 * noise() : single ? .0016 + .0004 * noise() : unwound ? .0017 + .0008 * noise() : .0012;
  // The banjo's sideways motion sustains the root as the high
  // partials die away. Put one pole at twice the prewarped root.
  // Its response there is .8 - .4i. Choose the shelf's DC gain
  // for the desired magnitude and subtract its phase delay.
  const sustain = loopGain ** (p.pizzicato ? .31 : head ? .4 : .76);
  const high = head ? sustain * sustain : sustain;
  const low = head ? Math.sqrt(high * (1.25 - .25 * high)) : sustain;
  const band = 2 * tangent, shelf = low - high;
  const rolloff = shelf / (1 + band), follow = 2 * band / (1 + band);
  const delay = head ? Math.atan2(.4 * shelf, high + .8 * shelf) / w : 0;
  // A very short decay can spend more phase in the shelf than
  // remains in the fractional delay. A negative allpass delay is unstable.
  const sideLength = bare - whole + Math.min(.65, split * period);
  const transverse = tune(head ? Math.max(.01, sideLength - delay) : sideLength);
  let slow = 0;
  // A fingertip damps the string as its contact area grows. Ramp
  // the pressure over the first few ms without adding a key-off click.
  const contact = acoustic || single || unwound ? rate * Math.min(p.damp * .21,
    (.012 - .004 * note.vel + .003 * noise()) * clamp(hz / 338, .21, 1)) : 0;
  const radiation = p.pizzicato ? .55 : unwound ? .38 * open : .38;
  if (across) {
    const offset = Math.round(start * (p.pizzicato ? .032 + .032 * noise()
      : head ? .058 + .032 * noise() : unwound ? .13 + .035 * noise() : .11 + .045 * noise()));
    const amount = head ? .58 + .12 * noise() : acoustic ? .41 + .12 * noise() : unwound ? .48 + .24 * noise()
      : single ? .25 + .33 * noise() : p.pizzicato ? .75 : .23;
    const base = line.length - start;
    for (let i = 0; i < start; i++) across[base + i] = amount * line[base + (i + offset) % start];
  }
  const {b, a1, a2, slope, smoothing} = bridge ?? {};
  let s1 = 0, s2 = 0, bass = 0;
  let last = 0, in2 = 0, out2 = 0;
  let index = 0, previous = 0, apIn = 0, apOut = 0;
  if (p.board || p.coils) {
    // The first force pulse straddles the join of the periodic table.
    // Starting the allpass at rest would insert a broad impulse there.
    previous = apIn = apOut = line[line.length - 1];
    if (across) last = in2 = out2 = across[across.length - 1];
  }
  for (let i = 0; i < count; i++) {
    if (stretch && i <= settle && (!(i & 31) || i === settle)) {
      allpass = tune(fraction - stretch * (1 - i / settle) ** 3);
    }
    if (palm && !index && i) {
      palm.set(line);
      for (let j = 0; j < whole; j++) {
        const left = j < distance ? j + whole - distance : j - distance;
        const right = j + distance >= whole ? j + distance - whole : j + distance;
        line[j] += grip * (.5 * (palm[left] + palm[right]) - palm[j]);
      }
    }
    if (tap) tap.read(line, across, i, index);
    const current = tap ? tap.main : line[index];
    let y = (1 - blend) * current + blend * previous;
    previous = current;
    const tuned = allpass * y + apIn - allpass * apOut;
    apIn = y; apOut = tuned;
    const damping = i >= off && i < off + contact
      ? 1 - (1 - dampGain) * (i - off) / contact : dampGain;
    y = tuned * (i < off ? loopGain : damping);
    if (across) {
      const x = tap ? tap.side : across[index], loss = (1 - blend) * x + blend * last;
      last = x;
      out2 = transverse * loss + in2 - transverse * out2;
      in2 = loss;
      let z = out2 * (i < off ? low : damping);
      if (head && i < off) {
        const fast = out2 - slow;
        slow += follow * fast;
        z -= rolloff * fast;
      }
      if (bridge) {
        const input = b * y, absorbed = input + s1;
        s1 = s2 - a1 * absorbed;
        s2 = -input - a2 * absorbed;
        y -= absorbed;
        const high = y - bass;
        bass += smoothing * high;
        y -= slope * high;
      }
      if (head) {
        const velocity = head.step(y);
        y -= 2 * velocity;
        out[i] = head.direct * current + head.side * x + head.amp * velocity;
      } else out[i] = current + radiation * x;
      across[index] = direct * z + coupling * y;
      line[index] = direct * y - coupling * z;
    } else {
      // A shallow bridge contacts only the near side of the string.
      // Limit the returning displacement, including hard strokes.
      if (buzz && y > .19) {
        const travel = y - .19;
        y -= buzz * travel * travel / (1 + travel);
      }
      line[index] = y;
      out[i] = current;
    }
    if (++index >= line.length) index = 0;
  }
  return out;
}

// A measured lun uses index, middle, ring, little finger, then thumb.
// An oud tremolo alternates down and up. Use written beats so a
// humanized onset, a long final ring, or a seek keeps its stroke.
export function tremoloStrokes(p, events) {
  if (!p.nail && !p.risha) return null;
  const strokes = new Map();
  const limit = p.nail ? .25 : 1 / 6;
  const cycle = p.nail ? 5 : 4;
  const line = [...events].sort((a, b) => a.beat - b.beat);
  for (let i = 0; i < line.length;) {
    const first = line[i];
    let end = i + 1;
    const step = line[end]?.beat - first.beat;
    if (step > 0 && step <= limit + 1e-7 && line[i - 1]?.beat !== first.beat) {
      while (end < line.length && line[end].pitch === first.pitch && line[end].section === first.section
        && line[end].beat !== line[end + 1]?.beat
        && Math.abs(line[end].beat - line[end - 1].beat - step) < 1e-7) end++;
    }
    if (p.nail ? (end - i) % 5 === 0 : end - i >= 3) {
      for (let j = i; j < end; j++) strokes.set(line[j], (j - i) % cycle);
    }
    i = end;
  }
  return strokes;
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  // The first random draw sets the pluck point. Mix nearby stroke
  // seeds before drawing so a chord does not share the same notch.
  const acoustic = p.board?.bridgeLoss;
  const slur = p.glide !== 0 && note.glideFrom != null;
  const humbucker = p.coils?.series || p.archtop;
  if (acoustic || p.coils?.single || humbucker) note = {...note, seed: Math.imul(note.seed, 0x9e3779b1)};
  if (humbucker) {
    // Keep the picking hand at a fixed distance from the bridge.
    p.pick = Math.min(.5, p.pick * fretRatio(note.pitch));
    p.hard *= 1 + .14 * noiseSource(note.seed + 571)();
    if (slur) {
      p.hard *= .68;
      p.level *= .74;
    }
  }
  // A pipa's thumb and finger stroke the string in opposite directions.
  // Vary the point of contact and the nail's noise with the attack seed.
  const thumb = p.nail && (note.stroke == null ? note.seed & 1 : note.stroke === 4);
  if (thumb) { p.pick *= 1.17; p.hard *= .86; }
  // Returning with the risha, the second string meets the pick first.
  // A shallower contact transfers less energy to the pair.
  const up = p.risha && (note.stroke & 1);
  if (p.risha) {
    // A shorter speaking length puts the same hand farther from
    // the bridge as a fraction of the string. Ease the attack there.
    const treble = clamp((note.hz - 285) / 150, 0, 1);
    p.pick *= (1 + .32 * treble) * (up ? 1.12 : 1);
    p.hard *= (1 - .09 * treble) * (up ? .91 : 1);
    if (up) { p.level *= .89; p.risha *= 1.3; }
  }
  const pair = p.double && !(note.pitch < p.singleBelow);
  const octave = p.double === 2 || note.pitch < p.octaveBelow;
  // Keep the pitch midpoint. Cap beating at half a cycle per second on
  // the oud, or the upper pairs can cancel during the first half second.
  const unison = pair && !octave ? 2 ** (p.doubleCents / 2400) : 1;
  const split = p.quill ? Math.min(unison, 1 + .49 / note.hz) : p.risha ? Math.min(unison, 1 + .25 / note.hz) : unison;
  const out = pluck(p, up ? note.hz * split : note.hz / split, note, rate, note.seed);
  if (pair) {
    // Two eight-foot registers pluck at different points along the string.
    const mate = p.quill ? {...p, pick: p.pick * .55} : p;
    const second = pluck(mate, up ? note.hz / split : note.hz * (octave ? 2 : split), note, rate, note.seed + 7);
    // Keep the pick crossing within a fraction of the period. A fixed
    // crossing time can cancel the root of a unison course on some keys.
    // A risha can brush both strings in quick succession. Vary the
    // crossing with the stroke to avoid a fixed comb in every note.
    const crossing = p.risha ? p.risha * (1 + .46 * noiseSource(note.seed + 542)()) : .17;
    const late = Math.round(rate * Math.min(.0024, crossing / note.hz));
    for (let i = 0; i < out.length; i++) {
      // Each pitch has its own decay time. A shorter mate falls silent first.
      const other = i >= late && i - late < second.length ? second[i - late] : 0;
      out[i] = (out[i] + other * (octave ? .55 : .78)) * (octave ? .83 : .68);
    }
  }
  if (p.buzz || p.jawari) section(biquad('highpass', Math.min(55, note.hz * .48), rate, .72)).block(out);
  // A pickup hears the string at one point: a comb across its harmonics.
  if (p.pickup) {
    const delay = Math.max(1, Math.round(rate / note.hz * p.pickup));
    for (let i = out.length - 1; i >= delay; i--) out[i] -= out[i - delay] * .7;
  }
  if (p.guitar && !slur && !p.board && !p.coils) {
    // The scrape stops as soon as the pick clears the string. Keeping it
    // out of the delay prevents the same click on every revolution.
    const noise = noiseSource(note.seed + 17);
    const touch = section(biquad('bandpass', 1200 + 2600 * p.hard, rate, .85));
    const length = Math.min(out.length, Math.ceil((.012 + .012 * (1 - p.hard)) * rate));
    const gain = (.06 + .13 * p.hard) * note.vel * (p.pickup ? .48 : p.jawari ? .2 : 1);
    for (let i = 0; i < length; i++) out[i] += gain * touch.run(noise()) * (1 - i / length) ** 2;
    if (p.nail) {
      const edge = section(biquad('bandpass', thumb ? 3470 : 5160, rate, 1.6));
      const duration = Math.min(out.length, Math.round((thumb ? .009 : .006) * rate));
      for (let i = 0; i < duration; i++) out[i] += .49 * note.vel * edge.run(noise()) * (1 - i / duration);
    }
  }
  const mode = p.body?.[0]?.[0];
  if (!slur && (p.pizzicato || (p.board?.pull && mode > 0))) {
    // Before the fingertip clears the string it also loads the bridge.
    // Release that force over a few ms. The body below radiates both
    // the pull and the free string through the same set of modes.
    const noise = noiseSource(note.seed + 72);
    const lift = acoustic ? .12 * clamp((note.hz - 225) / 175, 0, 1) : 0;
    const span = p.pizzicato ? .006 : (.86 - lift) / mode;
    const contact = (span + span / 3 * noise()) * (1.39 - .63 * note.vel);
    const n = Math.max(2, Math.ceil(contact * rate));
    const strength = p.pizzicato ? clamp((87 / note.hz) ** 1.75, .34, 3.2)
      : clamp((acoustic ? .33 : .42) * note.hz / mode, .25, 1);
    const pull = (p.board?.pull ?? 2.4) * (.32 + note.vel) * (.97 + .14 * noise()) * strength;
    for (let i = 0; i < Math.min(n, out.length); i++) {
      const x = i / (contact * rate);
      const free = acoustic ? x * x : x;
      const pressure = acoustic ? x * (.62 + .38 * x) : x;
      out[i] = out[i] * free - pull * Math.sin(Math.PI * pressure) ** 2;
    }
  }
  if (p.thump && !slur) {
    const noise = noiseSource(note.seed + 3), length = Math.min(out.length, Math.round(.02 * rate));
    const weight = p.pizzicato ? 1 - .92 ** (44100 / rate) : .08;
    let low = 0, lower = 0;
    for (let i = 0; i < length; i++) {
      low += weight * (noise() - low);
      lower += weight * (low - lower);
      out[i] += lower * p.thump * 5 * note.vel * (1 - i / length) ** 2;
    }
  }
  if (p.coils) out.set(electricPickup(p, p.coils, note, rate, out, slur).volts);
  else if (p.archtop) archtop(p, note, rate, out, slur);
  else if (p.board) soundboard(p, note, rate, out, slur);
  else if (p.body) {
    const resonance = p.resonance === undefined ? 1 : p.resonance * 2;
    for (const [hz, gainDb, q] of p.body) section(biquad('peak', hz, rate, q, gainDb * resonance)).block(out);
  }
  if (p.tone) section(biquad('lowpass', p.tone, rate, .7)).block(out);
  const velGain = (1 - p.velAmp + p.velAmp * note.vel) * p.level;
  const attack = Math.round((p.harp ? .0022 + .0051 * clamp((415 - note.hz) / 318, 0, 1)
    : p.guitar ? (acoustic ? .006 : .004) - .0025 * p.hard : .0015) * rate);
  for (let i = 0; i < out.length; i++) out[i] *= velGain * (i < attack ? i / attack : 1);
  if (p.drive && !note.direct) amplifier(p, rate)(out);
  // A short string decay can leave energy in the body and tone filters.
  // Fade the guitar over at least a cycle of its low cavity mode.
  const taper = acoustic || p.board?.membrane;
  const release = Math.min(Math.floor(out.length / 2), Math.round((taper ? .024 : .0025) * rate));
  if (taper) {
    // Advance the longer cosine taper with one multiply per sample.
    const step = 2 * Math.cos(Math.PI / release);
    let previous = step / 2, value = 1;
    for (let i = 0; i < release; i++) {
      out[out.length - 1 - i] *= .5 - .5 * value;
      const next = step * value - previous;
      previous = value;
      value = next;
    }
  } else {
    for (let i = 0; i < release; i++)
      out[out.length - 1 - i] *= .5 - .5 * Math.cos(Math.PI * i / release);
  }
  return out;
}

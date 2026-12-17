// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, midiHz, noiseSource, section, sine, tau} from '../dsp.mjs';
import {sing} from './singing.mjs';
import {tonewheel} from './tonewheel.mjs';
import {bowStroke} from './bow.mjs';
import {brass, lipTone} from './brass.mjs';
import {freeReeds} from './free-reed.mjs';
import {contact, isFreeReed} from './contact.mjs';
import {bowTilt, radiation, resonate} from './radiation.mjs';

// A harmonic series shaped by a spectral envelope: the method behind bowed
// strings, brass, reeds, flutes, organs and sung vowels. The source sets how
// fast the harmonics fall away, the formants are the resonances of the body
// or the mouth, and loudness opens the top as it does on a real instrument.
export const defaults = Object.freeze({
  slope: 9, odd: 0, formants: [], bright: 6, velBright: 1, drawbars: null,
  env: {a: .06, d: .2, s: .85, r: .18}, swell: 0,
  vib: 0, vibRate: 5.4, vibDelay: .22, drift: 3,
  voices: 1, detune: 8, spread: .7,
  breath: 0, breathHz: 2500, chiff: 0, velAmp: .65, vowels: null, vowelGlide: .35, consonant: 0, trem: 0, tremRate: 11
});

export const vowelFormants = Object.freeze({
  a: [[800, 14, 4], [1150, 10, 6], [2900, 6, 8], [3900, 3, 8]],
  e: [[500, 13, 5], [1800, 11, 8], [2550, 7, 9], [3500, 3, 8]],
  i: [[300, 12, 5], [2250, 11, 9], [3000, 8, 10], [3700, 3, 8]],
  o: [[470, 14, 5], [850, 10, 6], [2700, 4, 8], [3500, 2, 8]],
  u: [[340, 13, 5], [750, 8, 6], [2500, 2, 8], [3400, 1, 8]],
  m: [[280, 12, 4], [1100, -2, 6], [2500, -4, 8]]
});

const size = 2048, sizeMask = size - 1;
const sinTable = Float64Array.from({length: size}, (_, i) => Math.sin(tau * i / size));
const wavetableCache = new Map();
const LN2_OVER_1200 = Math.LN2 / 1200;
const INV_2P31 = 1 / 2147483648;

// Approximate native dB/octave of each source. The patch's radiation
// curve adds the remaining roll-off before the body resonances.
const rollOff = {bow: 6, cylinder: 6.25, double: 4.8, cone: 5.6, jet: 11, boehm: 11, membrane: 9, free: 3, octave: 3, harp: 3, lip: 7.15};

function table(p, hz, rate, tilt, formants, firm, highest, forte = false) {
  const kind = !p.vowels && (p.bow ? 'bow' : Object.hasOwn(rollOff, p.reed) && p.reed);
  const resonance = p.resonance === undefined ? 1 : p.resonance * 2;
  const top = Math.min(72, Math.floor(rate * .44 / highest));
  const lip = kind === 'lip';
  const pressure = forte ? 1 : firm ? 0 : -1;
  const state = lip ? pressure + '|' + !!p.mute : firm;
  // Vowels bypass the contact model but keep the body and glide-dependent cutoff.
  const key = (kind || '') + '|' + state + '|' + resonance + '|' + top + '|'
    + (p.radiator ?? p.id ?? '') + '|' + hz + '|' + rate + '|' + tilt + '|' + p.slope + '|' + p.odd + '|'
    + (p.drawbars ? JSON.stringify(p.drawbars) : '') + '|' + JSON.stringify(formants);
  const hit = wavetableCache.get(key);
  if (hit) { wavetableCache.delete(key); wavetableCache.set(key, hit); return hit; }
  // Take alternate samples where three brass cycles fit in less
  // space than two. Keep the full sine table's phase resolution.
  const tone = lip && lipTone(p, hz, pressure);
  const compact = tone && tone.compact;
  const length = compact ? size / 2 : size;
  const data = new Float32Array(length + 1);
  const source = kind && contact(kind, firm || lip, hz);
  const aperture = lip && !forte && contact(kind, false, hz);
  // Align the harmonics at both pressures so a changing aperture
  // can move the spectral dips without cancelling partials.
  const reed = isFreeReed(kind);
  const alto = p.radiator === 'altosax';
  const sax = kind === 'cone' && (alto || p.radiator === 'sax');
  const phases = !firm && (reed || sax) ? contact(kind, true, hz).phase : source?.phase;
  if (kind === 'bow') tilt += bowTilt(p.radiator, hz);
  if (kind === 'boehm') tilt -= 2.15 * clamp(Math.log2(523 / hz), 0, 1);
  // The B-flat clarinet opens its register key at written B4 (concert
  // A4). Blend across the preceding semitone for intermediate tunings.
  const clarinet = kind === 'cylinder';
  const vent = clarinet ? clamp((hz - 415) / 25, 0, 1) : 0;
  // Kergomard et al., Formants in Saxophone Sounds, fig. 2. Approximate
  // the beating time by a round trip through the cone's missing apex.
  // A fixed time moves the spectral dips between harmonics as pitch rises.
  const baritone = p.radiator === 'baritone';
  let width = 0, amount = 0;
  if (baritone) {
    width = Math.PI * Math.min(.33, hz * (firm ? .00186 : .00169));
    amount = clamp(1.01 - hz * .0025, .19, .87);
    tilt -= clamp(1.87 * Math.log2(hz / 91), 0, 2.43);
  } else if (sax) {
    const travel = alto ? .00087 : .00124;
    width = Math.PI * Math.min(.47, hz * travel * (firm ? 1 : .91));
    amount = alto ? (firm ? .68 : .42) : (firm ? .84 : .59);
    if (alto && firm) tilt -= clamp(6.1 * Math.log2(hz / 438), -.85, 4);
  }
  for (let h = 1; h <= top; h++) {
    let gainDb;
    if (p.drawbars) {
      gainDb = p.drawbars[h] !== undefined ? 20 * Math.log10(Math.max(1e-4, p.drawbars[h])) : -90;
    } else {
      gainDb = ((source ? rollOff[kind] : 0) - p.slope - tilt) * Math.log2(h);
      if (p.odd && kind !== 'cylinder' && h % 2 === 0) gainDb -= p.odd * 24;
    }
    const f = h * hz;
    if (p.radiator) gainDb += radiation(p.radiator, f);
    let phase = phases ? phases[h] : 0;
    let magnitude = source ? source.magnitude[h] : 1;
    if (lip) {
      if (aperture) magnitude += (aperture.magnitude[h] - magnitude) * (firm ? .30 : .72);
      gainDb += tone.level(h, f);
      phase += tone.phase(h);
    }
    if (sax && width) {
      // Mix power here. The pulse changes sign across a dip, which
      // can cancel a nearby harmonic as the player changes pressure.
      const pulse = Math.sin(h * width) / (h * Math.sin(width));
      magnitude = Math.sqrt((1 - amount) * magnitude ** 2 + amount * pulse ** 2);
    } else if (baritone) {
      // Add the rectangular pressure pulse to the reed solution in
      // phase at the fundamental, before filtering by the vocal tract.
      const pulse = Math.sin(h * width) / (h * Math.sin(width));
      const a = magnitude * (1 - amount);
      const real = a * Math.cos(phase) + amount * pulse * Math.cos((h - 1) * Math.PI / 2);
      const imag = a * Math.sin(phase) + amount * pulse * Math.sin((h - 1) * Math.PI / 2);
      phase = Math.atan2(imag, real);
      magnitude = Math.hypot(real, imag);
    }
    for (const [center, db, q, range = 0] of formants) {
      // Reed players also shape resonances upstream. The optional
      // fourth value gives the dB change between the two tract shapes.
      const gain = (db + (firm ? .5 : -.5) * range) * resonance;
      const x = (f - center) / (center / q);
      gainDb += gain / (1 + x * x);
      // Across a body resonance the upper partials lag the lower ones.
      // Derive the phase of the peak filter once, at table construction.
      if (source) phase += Math.atan2(x, 10 ** (gain / 20)) - Math.atan(x);
    }
    if (clarinet) {
      // The third has strong support below the tone-hole cutoff. Even
      // harmonics return above it, and the second gains across the break.
      const open = 1 / (1 + (1500 / f) ** 5);
      if (h === 3) gainDb += 3 * (1 - open - vent);
      if (h % 2 === 0) {
        const leak = h === 2 ? .16 * vent : 0;
        magnitude += .55 * (open + leak * (1 - open)) / h;
      }
      // Worman's rule near threshold. Relative to the fundamental,
      // attenuate partial n by the excitation raised to n - 1.
      if (!firm) magnitude *= .46 ** (h - 1);
    }
    const amp = 10 ** (gainDb / 20) * magnitude;
    if (amp < 1e-4) continue;
    const shift = Math.round(phase * size / tau);
    const step = compact ? 2 * h : h;
    for (let i = 0; i <= length; i++) data[i] += amp * sinTable[(step * i + shift) & sizeMask];
  }
  // A bright reed can have a much higher crest factor. Matching only
  // peaks would make its tone fade as the player blows harder.
  const match = kind === 'bow' || reed || lip || sax || clarinet;
  let peak = 1e-9, energy = 0;
  for (let i = 0; i < length; i++) {
    peak = Math.max(peak, Math.abs(data[i]));
    if (match) energy += data[i] ** 2;
  }
  const rms = lip ? tone.rms : sax ? .385 : clarinet ? .38 : .33;
  const limit = sax ? 1 : clarinet ? .95 : 1.3;
  const scale = match ? Math.min(limit / peak, rms * Math.sqrt(length / energy)) : 1 / peak;
  for (let i = 0; i <= length; i++) data[i] *= scale;
  wavetableCache.set(key, data);
  if (wavetableCache.size > 512) wavetableCache.delete(wavetableCache.keys().next().value);
  return data;
}

// Each player takes a separate breath. Update pressure and intonation
// every four milliseconds, then interpolate between those points.
function stroke(p, note, rate, dark, light, left, right, voices) {
  const random = noiseSource(note.seed);
  const block = Math.max(1, Math.round(rate * .004)), scale = (1 - p.velAmp + p.velAmp * note.vel) / Math.sqrt(voices);
  const glide = p.glide ?? .07;
  const slur = glide > 0 && note.glideFrom != null;
  const from = slur ? midiHz(note.glideFrom) : note.hz;
  const slide = 1200 * Math.log2(from / note.hz);
  const concert = p.reed === 'boehm';
  const alto = p.radiator === 'altosax';
  const sax = p.reed === 'cone' && (alto || p.radiator === 'sax');
  const vibratoDepth = sax ? p.vib * (.36 + .64 * note.vel) : p.vib;
  const jet = concert || p.reed === 'jet' || p.reed === 'membrane';
  // Let a long high note open more gradually. Keep the tongued
  // entrance for quick figures and the heavier low register.
  const upper = concert ? clamp((note.hz - 600) / 260, 0, 1) * clamp((note.dur - .4) / .65, 0, 1) : 0;
  const accent = concert && !slur ? .14 * (1 - upper) : 0;
  const clarinet = p.reed === 'cylinder', quiet = 1 - note.vel;
  const wind = jet || p.reed === 'cone' || clarinet || p.reed === 'double';
  const movement = jet ? .41 : clarinet ? .10 + .17 * quiet : .24;
  // At low pressure, air through the reed stands out against the tone.
  // White noise puts less energy into a fixed bandwidth at higher rates.
  let breathLevel = p.breath;
  if (clarinet) {
    const air = (1.5 + 2 * quiet * quiet) * Math.sqrt(clamp(rate / 24000, .5, 4));
    // Keep both ends of the noise control fixed (nz100 gives 1/3).
    breathLevel *= air / (1 + 3 * breathLevel * (air - 1));
  }
  // A tongue transient dies away in the first quarter second. Only
  // instruments with sustained air need a full-length noise buffer.
  const airLength = p.breath ? left.length : Math.min(left.length, Math.ceil(rate * .25));
  const air = wind && (p.chiff || p.breath) ? new Float32Array(airLength) : null;
  const turbulence = air && noiseSource(note.seed ^ 0x9e3779b9);
  for (let v = 0; v < voices; v++) {
    const position = voices > 1 ? 2 * v / (voices - 1) - 1 : 0;
    const angle = (1 + p.spread * position) * Math.PI / 4;
    const gl = right ? Math.cos(angle) : 1, gr = Math.sin(angle);
    const cents = position * p.detune + (voices > 1 ? random() * 2 : 0);
    const start = voices > 1 ? Math.floor(.012 * rate * (1 + random())) : 0;
    const length = Math.max(.01, note.dur - start/rate);
    const attackTime = wind ? clamp(.28 + length * 1.12, .36, 1.32) : 1;
    // A soft alto entrance takes longer to speak. Keep the fast
    // attack for passing notes and changes under one breath.
    const airy = alto && !slur ? clamp((.54 - note.vel) * 4.1, 0, 1) * clamp((length - .23) * 1.6, 0, 1) : 0;
    // The quiet reed starts closer to a sine. Start it promptly so
    // the new overtones speak on the attack of a short note.
    const attack = p.env.a * attackTime * (clarinet ? .82 : 1 + 1.65 * airy)
      * (1 - .4 * (note.vel - .7) + .13 * random()) * (slur ? .37 : 1);
    const envelope = adsr({...p.env, a: attack}, Math.max(0, note.dur - start / rate));
    const vibrato = p.vibRate * (1 + .09 * random());
    const delay = p.vibDelay * (1 + .4 * random());
    const strokeRate = .43 + .19 * random(), offset = random(), turn = random();
    const turnAt = wind ? .46 + .12 * random() : .5;
    const pressure = (p.pressure ?? .53) + p.velBright * (note.vel - .65) + .055 * random();
    // A short figure can start with a tongue accent or end with
    // the tongue damping the reed. Leave a slurred onset alone.
    const quick = sax ? clamp((.72 - length) * 1.9, 0, 1) : 0;
    const bite = sax && !slur ? quick * clamp((note.vel - .45) * 1.7 + .53 * turn, 0, 1) : 0;
    const damp = sax ? quick * clamp(.35 - turn, 0, 1) : 0;
    const scoop = sax ? (11 + 13 * note.vel + 22 * quick) * (1 + .87 * random()) :
      wind ? (p.reed === 'cone' ? 48 : 21) * (1 + .48 * random()) : 12;
    const taper = wind ? clamp((length - .28) * 1.6, 0, 1) * (.62 + .36 * random()) : 0;
    let phase = (random() + 1) * size / 2, vibratoPhase = random(), wander = 0;
    let step = from * size / rate, gain = 0, colour = 0, edge = 0, airLevel = 0;
    for (let i = start; i < left.length; i += block) {
      const end = Math.min(i + block, left.length), n = end - i, t = (end - start) / rate;
      const motion = sine(offset + t * strokeRate) + .34 * sine(turn + t * 1.63);
      const level = envelope(t);
      const tremolo = p.trem ? 1 - p.trem * (.5 + .5 * sine(p.tremRate * t + offset)) : 1;
      wander += .09 * (random() - wander);
      vibratoPhase += vibrato * (1 + .05 * motion) * n / rate;
      const depth = vibratoDepth * clamp((t - delay) / .32, 0, 1) * (.85 + .15 * motion);
      let bend = cents + p.drift * 3 * wander + depth * sine(vibratoPhase);
      // A slow arch follows a long breath. Short notes have
      // a quicker tongue and less time to swell before the release.
      const shape = wind ? clamp(t / length, 0, 1) : 0;
      const arch = sine(.5 * (shape + (.5-turnAt) * 4 * shape * (1-shape)));
      let nextGain, nextColour, nextEdge = 0;
      if (wind) {
        // Let a long note run out of air before the written release.
        const tail = clamp(1 - (length - t) / Math.min(.29, .32 * length), 0, 1);
        const fade = taper * tail * tail * (3 - 2 * tail);
        // A flute gets louder as pitch rises. A sax player's jaw can
        // relax on the way down, opening the reed and brightening the tone.
        const pulse = sax ? -Math.min(1, depth / 10) * sine(vibratoPhase + .02)
          : Math.min(1, depth / 14) * sine(vibratoPhase + (concert ? -.05 : .13));
        const support = concert ? Math.min(1, upper + t / .35) : 1;
        const breath = (arch - .54) * Math.min(1, length) * support + .45 * motion + (sax ? .44 : .18) * pulse;
        let force = (1 + movement * breath) * (1 - (sax ? .62 : .36) * fade);
        if (sax && !slur) force *= 1 + .16 * (1 - quick) * Math.max(0, 1 - t / .36);
        if (concert) force *= 1 + .21 * pulse + accent * Math.max(0, 1 - t / .32);
        nextGain = level * scale * tremolo * force;
        // The pressure pulse excites the upper modes after the column
        // starts moving. A slur enters with the pipe already sounding.
        const rise = Math.min(1, t / (.009 + (jet ? 1.45 : .83) * attack));
        const tongue = slur ? 0 : rise * Math.exp(1 - t / (.018 + attack));
        const voiced = slur ? 1 : .2 + .8 * rise * rise * (3 - 2 * rise);
        const push = concert ? .47 * (breath + .32 * pulse)
          : clarinet ? .08 * (breath + wander) : (jet ? .28 : .23) * breath;
        const drive = pressure + p.swell * level + push + (jet ? .05 : .16) * tongue;
        if (sax) {
          const close = damp * tail * tail;
          const opening = drive + (.078 * pulse + (.37 * bite - .14 * quick) * tongue);
          nextGain *= (1 + (.04 * quick + .35 * bite) * tongue) * (1 - .46 * close);
          nextColour = clamp(opening, 0, 1) * voiced * Math.min(1, 1.16 * level * level) * (1 - .8 * fade - .48 * close);
          bend += p.drift * quick * (1.5 * turn * (1 - tail) + 1.1 * tail);
          bend += p.drift * (breath - .44 * pulse + .85 * fade);
        } else {
          let opening = clamp(drive, 0, 1);
          if (clarinet) {
            // Bring in the overtones as the reed starts beating. Keep
            // pressure audible on either side of the transition.
            const x = clamp((opening - .24) / .42, 0, 1);
            opening = .05 * opening + (.60 + .35 * opening) * x * x * (3 - 2 * x);
            nextGain *= 1 + .22 * quiet;
          }
          nextColour = opening * voiced * (.28 + .72 * level) * (1 - .4 * fade);
          bend += p.drift * (breath - 2 * (1 - level) - 4 * fade);
        }
        if (jet) {
          const roll = sine(turn + .89 * t);
          nextEdge = (.22 + nextColour) * (concert
            ? .09 * pulse + .36 * roll + .50 * wander
            : .21 * pulse + .19 * roll + .27 * wander);
        }
        if (air && v === 0 && i < air.length) {
          const chiff = p.chiff * (slur ? .12 : 1) * Math.exp(-t / .024 - Math.max(0, t - length) / .008);
          const nextAir = scale * (breathLevel * level * force + chiff);
          const da = (nextAir - airLevel) / n;
          const stop = Math.min(end, air.length);
          for (let j = i; j < stop; j++) { air[j] = turbulence() * airLevel; airLevel += da; }
        }
      } else {
        nextGain = level * scale * tremolo * (1 + .055 * motion);
        const bite = (slur ? .03 : .2) * Math.exp(-t / .055);
        nextColour = clamp(pressure + .15 * motion + bite + p.swell * level, 0, 1) * (.46 + .54 * level);
      }
      // Interpolate in cents, easing into and out of a finger slide.
      const u = slur ? Math.max(0, 1 - t / glide) : 0;
      const approach = slur ? slide * u * u * (3 - 2 * u) : -scoop * Math.exp(-t / .04);
      const nextStep = note.hz * 2 ** ((bend + approach) / 1200) * size / rate;
      const ds = (nextStep - step) / n, dg = (nextGain - gain) / n, dc = (nextColour - colour) / n, de = (nextEdge - edge) / n;
      for (let j = i; j < end; j++) {
        const k = phase | 0, f = phase - k;
        const soft = dark[k] + f * (dark[k + 1] - dark[k]);
        const firm = light[k] + f * (light[k + 1] - light[k]);
        let tone = soft + (firm - soft) * colour;
        if (jet) {
          // A change in jet angle changes the split at the labium. Add
          // opposite phases to isolate its even harmonics so they can
          // move independently of pitch vibrato and breath intensity.
          const other = k ^ (size >> 1);
          const half = light[other] + f * (light[other + 1] - light[other]);
          tone += edge * (firm + half);
          edge += de;
        }
        const x = gain * tone;
        left[j] += x * gl;
        if (right) right[j] += x * gr;
        phase += step;
        if (phase >= size) phase -= size * Math.floor(phase / size);
        step += ds;
        gain += dg;
        colour += dc;
      }
    }
  }
  return air;
}

const releaseTime = p => (p.env ?? defaults.env).r ?? .2;

export function maxFrames(patch, note, rate) {
  if ((patch.electric === 'tonewheel' || patch.reed === 'lip')
    && (!(note.dur > 0 && rate > 0) || !Number.isFinite(note.dur * rate))) return 0;
  return Math.ceil((note.dur + releaseTime(patch) * 1.6 + .03) * rate);
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const envSpec = p.env, envA = envSpec.a ?? .005, envD = envSpec.d ?? .2, envS = envSpec.s ?? .7, envR = releaseTime(p);
  const held = note.dur, peakAt = Math.max(1e-4, envA), invPeak = 1 / peakAt;
  const invDecay = -1 / Math.max(1e-4, envD / 3), span = 1 - envS;
  const atRelease = held <= peakAt ? held * invPeak : envS + span * Math.exp((held - peakAt) * invDecay);
  const invRel = -1 / Math.max(1e-4, envR / 4.6);
  const count = maxFrames(p, note, rate);
  const voices = clamp(Math.round(p.voices), 1, p.singing ? 9 : 8), stereo = voices > 1;
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  if (p.electric === 'tonewheel' && !p.vowels) {
    tonewheel(p, note, rate, left, right, voices);
    return stereo ? [left, right] : left;
  }
  // Keep the fixed vowel tables for cuts, pads, and instrument effects.
  // A sung line moves the resonances of each singer through the vowel.
  if (p.singing) {
    sing(p, note, rate, left, right, voices);
    return stereo ? [left, right] : left;
  }
  const shapes = p.vowels ? p.vowels.map(v => vowelFormants[v] ?? vowelFormants.a) : [p.formants];
  const physical = (p.bow || p.reed) && !p.vowels;
  const slur = physical && note.glideFrom != null && p.glide !== 0;
  const sourceHz = slur ? midiHz(note.glideFrom) : note.hz;
  const maxHz = slur ? Math.max(note.hz, sourceHz) : note.hz;
  // Cap the accordion's two middle ranks at about 5.4 beats per
  // second in the treble. A written detune overrides the ceiling.
  if (p.reed === 'free' && patch.detune == null) p.detune = Math.min(10, 4670 / note.hz);
  const highest = physical ? maxHz * 2 ** (((voices > 1 ? p.detune : 0) + p.vib) / 1200) : maxHz;
  // With no playable harmonic, skip both the contact solve and the attack
  // noise. Keep an invalid slide from seeding a table for another note.
  const reed = isFreeReed(p.reed), lip = p.reed === 'lip';
  const invalidStroke = (p.bow || reed || lip)
    && (!(held > 0) || !Number.isFinite(rate / Math.min(note.hz, sourceHz)) || (lip && !count));
  if ((physical && invalidStroke) || !(note.hz > 0 && sourceHz > 0 && highest <= rate * .44)) {
    return stereo ? [left, right] : left;
  }
  const dark = shapes.map(f => table(p, note.hz, rate, p.bright, f, false, highest));
  const light = shapes.map(f => table(p, note.hz, rate, 0, f, true, highest));
  if (physical && lip) {
    const forte = table(p, note.hz, rate, 0, p.formants, true, highest, true);
    brass(p, note, rate, left, right, voices, dark[0], light[0], forte, slur ? sourceHz : null);
    return stereo ? [left, right] : left;
  }
  if (physical && p.bow) {
    bowStroke(p, note, rate, dark[0], light[0], left, right, voices, slur ? sourceHz : null);
    return stereo ? [left, right] : left;
  }
  if (physical && reed) {
    // Band-limit the octave separately, including the top of a slide.
    const upper = p.reed === 'octave' && 2 * highest <= rate * .44
      ? [table(p, 2 * note.hz, rate, p.bright, p.formants, false, 2 * highest),
        table(p, 2 * note.hz, rate, 0, p.formants, true, 2 * highest)] : null;
    freeReeds(p, note, rate, left, right, voices, [dark[0], light[0]], upper, slur ? sourceHz : null);
    return stereo ? [left, right] : left;
  }
  let ns = (note.seed >>> 0) || 1;
  const nextNoise = () => { ns ^= ns << 13; ns >>>= 0; ns ^= ns >>> 17; ns ^= ns << 5; ns >>>= 0; return ns * INV_2P31 - 1; };
  const velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const open = clamp(.5 + p.velBright * (note.vel - .6), 0, 1);
  const invRate = 1 / rate;
  const pPhase = new Float64Array(voices), pBaseRatio = new Float64Array(voices);
  const pVibPhase = new Float64Array(voices), pVibStep = new Float64Array(voices);
  const pWander = new Float64Array(voices), pGl = new Float64Array(voices), pGr = new Float64Array(voices);
  for (let v = 0; v < voices; v++) {
    const position = voices === 1 ? 0 : v / (voices - 1) * 2 - 1, pan = position * p.spread;
    const baseCents = voices === 1 ? 0 : position * p.detune + nextNoise() * 2;
    pPhase[v] = voices === 1 ? 0 : (nextNoise() + 1) / 2;
    pBaseRatio[v] = baseCents ? 2 ** (baseCents / 1200) : 1;
    pVibPhase[v] = (nextNoise() + 1) / 2;
    pVibStep[v] = p.vibRate * (1 + nextNoise() * (voices === 1 ? 0 : .12)) * invRate;
    pGl[v] = Math.cos((pan + 1) * Math.PI / 4);
    pGr[v] = Math.sin((pan + 1) * Math.PI / 4);
  }
  const targetHz = note.hz;
  const from = note.glideFrom == null ? targetHz : midiHz(note.glideFrom);
  const glide = Math.exp(-1 / (.07 * rate / 3));
  // A glide can arrive from a pitch this output rate cannot represent.
  // Start on the new note instead of reading beyond the wavetable.
  let hz = from > 0 && from <= rate * .44 ? from : targetHz;
  const scale = 1 / Math.sqrt(voices), velScale = velGain * scale;
  const glideSamples = Math.max(1, p.vowelGlide * Math.min(note.dur, 1.2) * rate);
  const invGlideSamples = 1 / glideSamples;
  const multiVowel = shapes.length > 1, driftScale = p.drift * 30;
  const hasVib = p.vib !== 0, vibAmt = p.vib, vibDelay = p.vibDelay, hasTrem = p.trem !== 0, tremAmt = p.trem, tremRate = p.tremRate;
  const swell = p.swell;
  const decayStepMul = Math.exp(invRate * invDecay), relStepMul = Math.exp(invRate * invRel);
  const heldSample = Math.ceil(held * rate), peakSample = Math.min(heldSample, Math.floor(peakAt * rate));
  const relEndSample = Math.min(count, Math.ceil((held + -14 / invRel) * rate));
  let decayExp = peakSample < heldSample ? Math.exp(((peakSample + 1) * invRate - peakAt) * invDecay) / decayStepMul : 0;
  let relExp = heldSample < count ? Math.exp((heldSample * invRate - held) * invRel) / relStepMul : 0;

  let windAir;
  if (physical) {
    windAir = stroke(p, note, rate, dark[0], light[0], left, right, voices);
  } else if (!multiVowel && voices === 1) {
    const d0 = dark[0], l0 = light[0], baseRatio0 = pBaseRatio[0], vibStep0 = pVibStep[0];
    const monoGain = (pGl[0] + pGr[0]) * .707 * velScale;
    let phase = pPhase[0], vibPhase = pVibPhase[0], wander = 0;
    for (let i = 0; i < count; i++) {
      const t = i * invRate;
      let level;
      if (i < heldSample) {
        if (i <= peakSample) level = t * invPeak;
        else { decayExp *= decayStepMul; level = envS + span * decayExp; }
      } else if (i < relEndSample) {
        relExp *= relStepMul; level = atRelease * relExp;
      } else level = 0;
      if (hz !== targetHz) hz = targetHz + (hz - targetHz) * glide;
      let bright = open * (.35 + .65 * level) + swell * level;
      if (bright < 0) bright = 0; else if (bright > 1) bright = 1;
      const darkWeight = 1 - bright;
      ns ^= ns << 13; ns >>>= 0; ns ^= ns >>> 17; ns ^= ns << 5; ns >>>= 0;
      wander += .0004 * (ns * INV_2P31 - 1 - wander);
      let modCents = driftScale * wander;
      if (hasVib) {
        if (t > vibDelay) {
          let vd = (t - vibDelay) * (1 / .35);
          if (vd > 1) vd = 1;
          modCents += vibAmt * vd * sine(vibPhase);
        }
        vibPhase += vibStep0;
        if (vibPhase >= 1) vibPhase -= 1;
      }
      const x = modCents * LN2_OVER_1200;
      phase += hz * invRate * baseRatio0 * (1 + x * (1 + .5 * x * (1 + x * .33333333)));
      if (phase >= 1) phase -= 1;
      const position = phase * size, index = position | 0, f = position - index;
      const sDark0 = d0[index] + (d0[index + 1] - d0[index]) * f;
      const sLight0 = l0[index] + (l0[index + 1] - l0[index]) * f;
      const sample = darkWeight * sDark0 + bright * sLight0;
      const gain = level * monoGain * (hasTrem ? 1 - tremAmt * (.5 + .5 * sine(tremRate * t)) : 1);
      left[i] = sample * gain;
    }
  } else if (!multiVowel) {
    const d0 = dark[0], l0 = light[0];
    for (let i = 0; i < count; i++) {
      const t = i * invRate;
      let level;
      if (i < heldSample) {
        if (i <= peakSample) level = t * invPeak;
        else { decayExp *= decayStepMul; level = envS + span * decayExp; }
      } else if (i < relEndSample) {
        relExp *= relStepMul; level = atRelease * relExp;
      } else level = 0;
      if (hz !== targetHz) hz = targetHz + (hz - targetHz) * glide;
      let bright = open * (.35 + .65 * level) + swell * level;
      if (bright < 0) bright = 0; else if (bright > 1) bright = 1;
      const darkWeight = 1 - bright;
      let vibDepth = 0;
      if (hasVib && t > vibDelay) {
        let vd = (t - vibDelay) * (1 / .35);
        if (vd > 1) vd = 1;
        vibDepth = vibAmt * vd;
      }
      const baseStep = hz * invRate;
      let l = 0, r = 0;
      for (let v = 0; v < voices; v++) {
        ns ^= ns << 13; ns >>>= 0; ns ^= ns >>> 17; ns ^= ns << 5; ns >>>= 0;
        const w = pWander[v] + .0004 * (ns * INV_2P31 - 1 - pWander[v]);
        pWander[v] = w;
        let modCents = driftScale * w;
        if (hasVib) {
          let vp = pVibPhase[v];
          if (vibDepth) modCents += vibDepth * sine(vp);
          vp += pVibStep[v];
          if (vp >= 1) vp -= 1;
          pVibPhase[v] = vp;
        }
        const x = modCents * LN2_OVER_1200;
        let ph = pPhase[v] + baseStep * pBaseRatio[v] * (1 + x * (1 + .5 * x * (1 + x * .33333333)));
        if (ph >= 1) ph -= 1;
        pPhase[v] = ph;
        const position = ph * size, index = position | 0, f = position - index;
        const sDark0 = d0[index] + (d0[index + 1] - d0[index]) * f;
        const sLight0 = l0[index] + (l0[index + 1] - l0[index]) * f;
        const sample = darkWeight * sDark0 + bright * sLight0;
        l += sample * pGl[v]; r += sample * pGr[v];
      }
      const gain = level * velScale * (hasTrem ? 1 - tremAmt * (.5 + .5 * sine(tremRate * t)) : 1);
      left[i] = l * gain; right[i] = r * gain;
    }
  } else {
    const lastShape = shapes.length - 1;
    for (let i = 0; i < count; i++) {
      const t = i * invRate;
      let level;
      if (i < heldSample) {
        if (i <= peakSample) level = t * invPeak;
        else { decayExp *= decayStepMul; level = envS + span * decayExp; }
      } else if (i < relEndSample) {
        relExp *= relStepMul; level = atRelease * relExp;
      } else level = 0;
      if (hz !== targetHz) hz = targetHz + (hz - targetHz) * glide;
      let bright = open * (.35 + .65 * level) + swell * level;
      if (bright < 0) bright = 0; else if (bright > 1) bright = 1;
      const darkWeight = 1 - bright;
      let vibDepth = 0;
      if (hasVib && t > vibDelay) {
        let vd = (t - vibDelay) * (1 / .35);
        if (vd > 1) vd = 1;
        vibDepth = vibAmt * vd;
      }
      let frac = i * invGlideSamples;
      if (frac > 1) frac = 1;
      const vowel = frac * lastShape;
      const v0 = Math.min(lastShape, vowel | 0);
      const v1 = Math.min(lastShape, v0 + 1);
      const vf = vowel - v0;
      const d0 = dark[v0], l0 = light[v0], d1 = dark[v1], l1 = light[v1];
      const baseStep = hz * invRate;
      let l = 0, r = 0;
      for (let v = 0; v < voices; v++) {
        ns ^= ns << 13; ns >>>= 0; ns ^= ns >>> 17; ns ^= ns << 5; ns >>>= 0;
        const w = pWander[v] + .0004 * (ns * INV_2P31 - 1 - pWander[v]);
        pWander[v] = w;
        let modCents = driftScale * w;
        if (hasVib) {
          let vp = pVibPhase[v];
          if (vibDepth) modCents += vibDepth * sine(vp);
          vp += pVibStep[v];
          if (vp >= 1) vp -= 1;
          pVibPhase[v] = vp;
        }
        const x = modCents * LN2_OVER_1200;
        let ph = pPhase[v] + baseStep * pBaseRatio[v] * (1 + x * (1 + .5 * x * (1 + x * .33333333)));
        if (ph >= 1) ph -= 1;
        pPhase[v] = ph;
        const position = ph * size, index = position | 0, f = position - index;
        const sDark0 = d0[index] + (d0[index + 1] - d0[index]) * f;
        const sLight0 = l0[index] + (l0[index + 1] - l0[index]) * f;
        let sample = darkWeight * sDark0 + bright * sLight0;
        if (vf > 0) {
          const sDark1 = d1[index] + (d1[index + 1] - d1[index]) * f;
          const sLight1 = l1[index] + (l1[index + 1] - l1[index]) * f;
          sample = sample * (1 - vf) + vf * (darkWeight * sDark1 + bright * sLight1);
        }
        l += sample * pGl[v]; r += sample * pGr[v];
      }
      const gain = level * velScale * (hasTrem ? 1 - tremAmt * (.5 + .5 * sine(tremRate * t)) : 1);
      if (stereo) { left[i] = l * gain; right[i] = r * gain; } else left[i] = (l + r) * .707 * gain;
    }
  }
  // Air: breath or bow noise through the instrument's own resonance, strongest at the attack.
  if (p.breath || p.chiff || p.consonant) {
    const air = windAir ?? new Float32Array(count);
    if (!windAir) {
      const env = adsr(p.env, note.dur);
      let onset = slur ? .18 : 1, cons = 1;
      const onsetMul = Math.exp(-invRate / .03), consMul = Math.exp(-invRate / .012);
      for (let i = 0; i < count; i++) {
        const t = i * invRate;
        ns ^= ns << 13; ns >>>= 0; ns ^= ns >>> 17; ns ^= ns << 5; ns >>>= 0;
        air[i] = (ns * INV_2P31 - 1) * (p.breath * env(t) + p.chiff * onset + p.consonant * cons) * velGain;
        onset *= onsetMul; cons *= consMul;
      }
    }
    section(biquad('bandpass', p.breathHz, rate, 1.1)).block(air);
    if (windAir) {
      // During the first few cycles the turbulent jet excites the bore
      // before a pitched oscillation has had time to build.
      const mode = p.reed === 'cylinder' ? 3 : 2;
      if (mode * targetHz < rate * .44) section(biquad('peak', mode * targetHz, rate, 7, 11)).block(air);
    }
    for (let i = 0; i < air.length; i++) { left[i] += air[i]; if (stereo) right[i] += air[i]; }
  }
  if (p.radiator) resonate(left, rate, p.radiator, p.resonance);
  if (right && p.bow && p.radiator) resonate(right, rate, p.radiator, p.resonance);
  return stereo ? [left, right] : left;
}

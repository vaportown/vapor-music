// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, noiseSource, section, sine, tau} from '../dsp.mjs';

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

function table(p, hz, rate, tilt, formants) {
  const body = p.bow && !p.vowels;
  const key = (body ? 'bow|' : '') + (p.id ?? '') + '|' + Math.round(hz * 100) + '|' + rate + '|' + tilt + '|' + p.slope + '|' + p.odd + '|'
    + (p.drawbars ? JSON.stringify(p.drawbars) : '') + '|' + JSON.stringify(formants);
  const hit = wavetableCache.get(key);
  if (hit) { wavetableCache.delete(key); wavetableCache.set(key, hit); return hit; }
  const data = new Float32Array(size + 1);
  const top = Math.min(72, Math.floor(rate * .44 / hz));
  for (let h = 1; h <= top; h++) {
    let gainDb;
    if (p.drawbars) {
      gainDb = p.drawbars[h] !== undefined ? 20 * Math.log10(Math.max(1e-4, p.drawbars[h])) : -90;
    } else {
      gainDb = -(p.slope + tilt) * Math.log2(h);
      if (p.odd && h % 2 === 0) gainDb -= p.odd * 24;
    }
    const f = h * hz;
    let phase = 0;
    for (const [center, gain, q] of formants) {
      const x = (f - center) / (center / q);
      gainDb += gain / (1 + x * x);
      // Across a body resonance the upper partials lag the lower ones.
      // Derive the phase of the peak filter once, at table construction.
      if (body) phase += Math.atan2(x, 10 ** (gain / 20)) - Math.atan(x);
    }
    const amp = 10 ** (gainDb / 20);
    if (amp < 1e-4) continue;
    const shift = Math.round(phase * size / tau);
    for (let i = 0; i <= size; i++) data[i] += amp * sinTable[(h * i + shift) & sizeMask];
  }
  let peak = 1e-9;
  for (let i = 0; i <= size; i++) peak = Math.max(peak, Math.abs(data[i]));
  const invPeak = 1 / peak;
  for (let i = 0; i <= size; i++) data[i] *= invPeak;
  wavetableCache.set(key, data);
  if (wavetableCache.size > 512) wavetableCache.delete(wavetableCache.keys().next().value);
  return data;
}

// Each player takes a separate bow. Update the speed, pressure, and
// intonation together every four milliseconds, then interpolate between
// those points. A section shares the room but not the same bow changes.
function bowStroke(p, note, rate, dark, light, left, right, voices) {
  const random = noiseSource(note.seed);
  const block = Math.max(1, Math.round(rate * .004)), scale = (1 - p.velAmp + p.velAmp * note.vel) / Math.sqrt(voices);
  const from = note.glideFrom ? 440 * 2 ** ((note.glideFrom - 69) / 12) : note.hz;
  for (let v = 0; v < voices; v++) {
    const position = voices > 1 ? 2 * v / (voices - 1) - 1 : 0;
    const angle = (1 + p.spread * position) * Math.PI / 4;
    const gl = right ? Math.cos(angle) : 1, gr = Math.sin(angle);
    const cents = position * p.detune + (voices > 1 ? random() * 2 : 0);
    const start = voices > 1 ? Math.floor(.012 * rate * (1 + random())) : 0;
    const attack = p.env.a * (1 - .4 * (note.vel - .7) + .13 * random());
    const envelope = adsr({...p.env, a: attack}, Math.max(0, note.dur - start / rate));
    const vibrato = p.vibRate * (1 + .09 * random());
    const delay = p.vibDelay * (1 + .4 * random());
    const bowRate = .58 + .19 * random(), offset = random(), turn = random();
    const pressure = .53 + p.velBright * (note.vel - .65) + .055 * random();
    let phase = (random() + 1) * size / 2, vibratoPhase = random(), wander = 0;
    let step = from * size / rate, gain = 0, colour = 0;
    for (let i = start; i < left.length; i += block) {
      const end = Math.min(i + block, left.length), n = end - i, t = (end - start) / rate;
      const stroke = sine(offset + t * bowRate) + .34 * sine(turn + t * 1.63);
      const level = envelope(t);
      const tremolo = p.trem ? 1 - p.trem * (.5 + .5 * sine(p.tremRate * t + offset)) : 1;
      const nextGain = level * scale * tremolo * (1 + .09 * stroke);
      const bite = .2 * Math.exp(-t / .055);
      const nextColour = clamp(pressure + .15 * stroke + bite, 0, 1) * (.46 + .54 * level);
      wander += .09 * (random() - wander);
      vibratoPhase += vibrato * (1 + .05 * stroke) * n / rate;
      const depth = p.vib * clamp((t - delay) / .32, 0, 1) * (.85 + .15 * stroke);
      const bend = cents + p.drift * 3 * wander + depth * sine(vibratoPhase) - 12 * Math.exp(-t / .04);
      const hz = note.hz + (from - note.hz) * Math.exp(-t * 3 / .07);
      const nextStep = hz * 2 ** (bend / 1200) * size / rate;
      const ds = (nextStep - step) / n, dg = (nextGain - gain) / n, dc = (nextColour - colour) / n;
      for (let j = i; j < end; j++) {
        const k = phase | 0, f = phase - k;
        const soft = dark[k] + f * (dark[k + 1] - dark[k]);
        const firm = light[k] + f * (light[k + 1] - light[k]);
        const x = gain * (soft + (firm - soft) * colour);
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
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const envSpec = p.env, envA = envSpec.a ?? .005, envD = envSpec.d ?? .2, envS = envSpec.s ?? .7, envR = envSpec.r ?? .2;
  const held = note.dur, peakAt = Math.max(1e-4, envA), invPeak = 1 / peakAt;
  const invDecay = -1 / Math.max(1e-4, envD / 3), span = 1 - envS;
  const atRelease = held <= peakAt ? held * invPeak : envS + span * Math.exp((held - peakAt) * invDecay);
  const invRel = -1 / Math.max(1e-4, envR / 4.6);
  const count = Math.ceil((note.dur + envR * 1.6 + .03) * rate);
  const voices = clamp(Math.round(p.voices), 1, 8), stereo = voices > 1;
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  const shapes = p.vowels ? p.vowels.map(v => vowelFormants[v] ?? vowelFormants.a) : [p.formants];
  const dark = shapes.map(f => table(p, note.hz, rate, p.bright, f));
  const light = shapes.map(f => table(p, note.hz, rate, 0, f));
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
  const from = note.glideFrom ? 440 * 2 ** ((note.glideFrom - 69) / 12) : targetHz;
  const glide = Math.exp(-1 / (.07 * rate / 3));
  let hz = from;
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

  if (p.bow && !multiVowel) {
    bowStroke(p, note, rate, dark[0], light[0], left, right, voices);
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
    const env = adsr(p.env, note.dur);
    const air = new Float32Array(count);
    let onset = 1, cons = 1;
    const onsetMul = Math.exp(-invRate / .03), consMul = Math.exp(-invRate / .012);
    for (let i = 0; i < count; i++) {
      const t = i * invRate;
      ns ^= ns << 13; ns >>>= 0; ns ^= ns >>> 17; ns ^= ns << 5; ns >>>= 0;
      air[i] = (ns * INV_2P31 - 1) * (p.breath * env(t) + p.chiff * onset + p.consonant * cons) * velGain;
      onset *= onsetMul; cons *= consMul;
    }
    section(biquad('bandpass', p.breathHz, rate, 1.1)).block(air);
    for (let i = 0; i < count; i++) { left[i] += air[i]; if (stereo) right[i] += air[i]; }
  }
  return stereo ? [left, right] : left;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {acidTouch, additiveStart, highWave, ladder, oversampleStart} from './ladder.mjs';
import {bassString, sampleBass} from './electric-bass.mjs';
import {adsr, clamp, midiHz, noiseSource, pulseWave, sawWave, sine, svf, triWave} from '../dsp.mjs';

// Subtractive synthesis: up to three oscillators, optionally stacked in a
// detuned unison, through a resonant filter with its own envelope. This one
// engine covers leads, basses, pads, plucks, stabs and synth brass; a patch is
// only the numbers below.
export const defaults = Object.freeze({
  osc: [{wave: 'saw', level: 1}],
  unison: 1, detune: 0, spread: .6,
  sub: 0, noise: 0,
  filter: 'lp', cutoff: 2400, track: .5, res: .15, env: 0, velCut: 1,
  fenv: {a: .005, d: .25, s: .3, r: .2}, aenv: {a: .005, d: .2, s: .8, r: .12},
  vib: 0, vibRate: 5.2, vibDelay: .25, lfoCut: 0, lfoRate: .3, pwm: 0, pwmRate: .6,
  drive: 0, glide: .06, velAmp: .6, drift: 0, penv: 0, pdecay: .05
});

export function maxFrames(patch, note, rate) {
  return Math.ceil((note.dur + (patch.aenv ?? defaults.aenv).r * 1.6 + .02) * rate);
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const diode = p.filter === 'diode', useLadder = diode || p.filter === 'ladder';
  const target = note.hz, from = note.glideFrom == null || (useLadder && !p.glide) ? target : midiHz(note.glideFrom);
  const stereo = p.unison > 1 && p.spread > 0;
  const count = useLadder && !(note.dur > 0 && Number.isFinite(note.dur)) ? 0 : maxFrames(p, note, rate);
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  if (useLadder && !(count && target >= 1 && target < rate / 2 && from >= 1 && from < rate / 2 &&
      Number.isFinite(note.vel) && Number.isFinite(note.pitch))) return stereo ? [left, right] : left;

  const block = useLadder && rate < 22050 ? 4 : 16;
  const {amp, cut} = diode ? acidTouch(p, note, block / rate)
    : {amp: adsr(p.aenv, note.dur), cut: adsr(p.fenv, note.dur)};
  const noise = noiseSource(note.seed);
  const oscSpecs = p.osc.map(osc => ({
    wave: osc.wave === 'saw' ? 0 : (osc.wave === 'pulse' || osc.wave === 'square') ? 1 : osc.wave === 'tri' ? 2 : 3,
    level: osc.level ?? 1,
    center: osc.width ?? .5, width: osc.width ?? .5, change: 0,
    stepScale: 2 ** ((osc.oct ?? 0) + ((osc.semi ?? 0) + (osc.cents ?? 0) / 100) / 12) / rate
  }));
  const oscCount = oscSpecs.length;
  const voices = [];
  const strings = p.electric === 'bass' ? [] : null;
  const unison = clamp(Math.round(p.unison), 1, 9);
  for (let u = 0; u < unison; u++) {
    const position = unison === 1 ? 0 : u / (unison - 1) * 2 - 1;
    const pan = stereo ? position * p.spread : 0;
    // The inner voices sit closer to the centre pitch than the outer ones, as on a supersaw, so the
    // stack beats slowly near the middle and shimmers at its edges instead of pulsing at one rate.
    const cents = Math.sign(position) * Math.abs(position) ** 1.4 * p.detune + (noise() * p.drift);
    if (strings) {
      // Keep the sounding string on the same pitch clock as the
      // fretless part's unison, slide, vibrato, and bend controls.
      const t60 = p.decay / (1 + 16.3 * (p.palm || 0) ** 2);
      strings.push(bassString(p, note, rate, t60, note.seed + u));
    }
    voices.push({
      freqRatio: cents ? 2 ** (cents / 1200) : 1, ratio: 1,
      // Each stacked voice also wanders a few cents on its own slow cycle, like free-running analog oscillators.
      wander: unison > 1 ? 1.5 + p.detune * .06 : 0, wanderRate: .09 + .05 * u + .04 * (noise() + 1), wanderPhase: (noise() + 1) / 2,
      gl: Math.cos((pan + 1) * Math.PI / 4), gr: Math.sin((pan + 1) * Math.PI / 4),
      phases: Float64Array.from({length: oscCount}, () => unison === 1 ? 0 : (noise() + 1) / 2)
    });
  }
  // Use one oversampling rate across a bend or slide. Above .2
  // cycles per sample the fifth harmonic also exceeds twice-rate Nyquist.
  let factor = 1;
  if (useLadder) {
    const rise = Math.max(0, p.bend ?? 0) + Math.max(0, p.penv) + p.vib / 100;
    const top = Math.max(target, from) * 2 ** (rise / 12);
    const ratio = Math.max(...voices.map(v => v.freqRatio * 2 ** (v.wander / 1200)));
    const step = top * ratio * Math.max(...oscSpecs.map(o => o.stepScale));
    factor = step > .2 ? 4 : step > oversampleStart ? 2 : 1;
  }
  const filter = useLadder ? () => ladder(rate, p, note.vel, block, factor) : () => svf(rate);
  const f0 = filter(), f1 = stereo ? filter() : null;
  const s0 = p.filter === 'lp24' ? svf(rate) : null, s1 = s0 && stereo ? svf(rate) : null;
  const filterMode = p.filter === 'bp' ? 1 : p.filter === 'hp' ? 2 : 0;
  const subGain = p.sub, noiseGain = p.noise;
  let subPhase = 0, vibPhase = 0, lfoPhase = (note.seed % 97) / 97, pwmPhase = ((note.seed ?? 0) % 89) / 89;
  const glideRate = p.glide > 0 ? Math.exp(-1 / (p.glide * rate / 3)) : 0;
  let hz = from;
  const velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const scale = 1 / Math.sqrt(unison) / Math.max(1, oscSpecs.reduce((sum, o) => sum + o.level, 0) * .8);
  const hasDrive = !useLadder && p.drive > 0, driveGain = 1 + p.drive * 6, driveNorm = hasDrive ? .9 / Math.tanh(driveGain) : 0;
  const invRate = 1 / rate, vibStep = p.vibRate * invRate;
  const hasPenv = p.penv !== 0;
  // A phase-modulated oscillator follows the glide and pitch envelopes.
  // Its bright attack decays into the dry oscillator stack.
  const warp = p.warp ?? 0, decay = warp ? Math.exp(-1 / (.068 * rate)) : 1;
  let carrier = 0, modulator = 0, depth = warp * (.32 + .68 * note.vel);
  // A log drum keeps both modulators locked to the sliding fundamental.
  // The higher ratio dies away before the octave in the body of the note.
  let knock = depth * note.vel;
  const knockDecay = p.log ? Math.exp(-1 / (.024 * rate)) : 1;
  let penvSemi = p.penv / 12;
  const penvMul = hasPenv ? Math.exp(-1 / (rate * p.pdecay)) : 1;
  const baseCutExp = p.track * (note.pitch - 60) / 12 + p.velCut * (note.vel - .7);

  const blockL = new Float64Array(block), blockR = stereo ? new Float64Array(block) : null;
  // Read controls once per note. Adjacent blocks meet at the same
  // envelope value, including where a key is released during the attack.
  const {lfoCut,lfoRate,cutoff,env,res,vib,vibDelay,pwm,pwmRate,log,bend:pitchBend} = p;
  const fixedFilter = !useLadder && !lfoCut && !env;
  let level = amp(0) * velGain;
  for (let start = 0; start < count; start += block) {
    const t = start * invRate;
    // Ladder coefficients ramp toward the end of the block.
    if (!fixedFilter || start === 0) {
      const envCut = cut(useLadder ? t + block * invRate : t);
      const lfo = lfoCut ? sine(lfoPhase + t * lfoRate) * lfoCut : 0;
      const cutoffHz = cutoff * 2 ** (baseCutExp + env * envCut + lfo);
      f0.set(cutoffHz, res);
      if (f1) f1.set(cutoffHz, res);
      if (s0) { s0.set(cutoffHz, res * .5); if (s1) s1.set(cutoffHz, res * .5); }
    }
    const vibDepth = vib ? vib * clamp((t - vibDelay) / .3, 0, 1) : 0;
    if (pwm) {
      // Modulate about each oscillator's own duty cycle. Interpolate the
      // moving edge across the block and correct it at its relative speed.
      const offset = sine(pwmPhase + t * pwmRate);
      const slope = (sine(pwmPhase + (t + block * invRate) * pwmRate) - offset) / block;
      for (const osc of oscSpecs) if (osc.wave === 1) {
        const depth = .9 * Math.min(osc.center, 1 - osc.center) * pwm;
        osc.width = osc.center + depth * offset;
        osc.change = depth * slope;
      }
    }
    for (let v = 0; v < unison; v++) {
      const voice = voices[v];
      voice.ratio = voice.wander ? voice.freqRatio * 2 ** (voice.wander * sine(voice.wanderPhase + t * voice.wanderRate) / 1200) : voice.freqRatio;
    }
    const end = Math.min(count, start + block), len = end - start;
    let a0 = level;
    level = amp(end * invRate) * velGain;
    const aStep = (level - a0) / len;
    if (hz === target && vibDepth === 0 && !hasPenv && !pitchBend && !warp && factor === 1) {
      vibPhase += vibStep * len;
      blockL.fill(0, 0, len);
      if (stereo) blockR.fill(0, 0, len);
      for (let v = 0; v < unison; v++) {
        const voice = voices[v], voiceHz = hz * voice.ratio, phases = voice.phases;
        const vgl = stereo ? voice.gl : (voice.gl + voice.gr) * .707, vgr = voice.gr;
        if (strings) {
          for (let j = 0; j < len; j++) {
            const s = sampleBass(strings[v], voiceHz);
            blockL[j] += s * vgl;
            if (stereo) blockR[j] += s * vgr;
          }
        }
        for (let o = 0; o < oscCount; o++) {
          const osc = oscSpecs[o];
          let step = voiceHz * osc.stepScale;
          if (step > .45) step = .45;
          let phase = phases[o];
          const w = osc.wave, gl = osc.level * vgl, gr = osc.level * vgr;
          if (w === 0) {
            const invStep = 1 / step, high = 1 - step;
            for (let j = 0; j < len; j++) {
              phase += step;
              if (phase >= 1) phase -= 1;
              let s = 2 * phase - 1;
              if (phase < step) { const u = phase * invStep; s -= u + u - u * u - 1; }
              else if (phase > high) { const u = (phase - 1) * invStep; s -= u * u + u + u + 1; }
              blockL[j] += s * gl;
              if (stereo) blockR[j] += s * gr;
            }
          } else if (w === 1) {
            const invStep = 1 / step, high = 1 - step;
            const fall = Math.max(1e-12, step - osc.change), invFall = 1 / fall;
            for (let j = 0; j < len; j++) {
              phase += step;
              if (phase >= 1) phase -= 1;
              const pw = osc.width + j * osc.change;
              let secondP = phase + (1 - pw);
              if (secondP >= 1) secondP -= 1;
              let s = (phase < pw ? 1 : -1) + (1 - 2 * pw);
              if (phase < step) { const u = phase * invStep; s += u + u - u * u - 1; }
              else if (phase > high) { const u = (phase - 1) * invStep; s += u * u + u + u + 1; }
              if (secondP < fall) { const u = secondP * invFall; s -= u + u - u * u - 1; }
              else if (secondP > 1 - fall) { const u = (secondP - 1) * invFall; s -= u * u + u + u + 1; }
              blockL[j] += s * gl;
              if (stereo) blockR[j] += s * gr;
            }
          } else if (w === 2) {
            for (let j = 0; j < len; j++) {
              phase += step;
              if (phase >= 1) phase -= 1;
              const s = triWave(phase, step);
              blockL[j] += s * gl;
              if (stereo) blockR[j] += s * gr;
            }
          } else {
            for (let j = 0; j < len; j++) {
              phase += step;
              if (phase >= 1) phase -= 1;
              const s = sine(phase);
              blockL[j] += s * gl;
              if (stereo) blockR[j] += s * gr;
            }
          }
          phases[o] = phase;
        }
      }
      if (subGain) {
        const subStep = hz * .5 * invRate, subMul = stereo ? subGain * 1.2 * .707 : subGain * 1.2 * .707 * 1.414;
        for (let j = 0; j < len; j++) {
          subPhase += subStep;
          if (subPhase >= 1) subPhase -= 1;
          const sub = sine(subPhase) * subMul;
          blockL[j] += sub;
          if (stereo) blockR[j] += sub;
        }
      }
      if (noiseGain) {
        const nMul = stereo ? noiseGain * .707 : noiseGain * .707 * 1.414;
        for (let j = 0; j < len; j++) {
          const nv = noise() * nMul;
          blockL[j] += nv;
          if (stereo) blockR[j] += nv;
        }
      }
      // Keep separate call sites for the ladder and state-variable filters.
      if (useLadder) {
        for (let j = 0; j < len; j++) {
          left[start + j] = f0.run(blockL[j] * scale) * a0;
          if (f1) right[start + j] = f1.run(blockR[j] * scale) * a0;
          a0 += aStep;
        }
        continue;
      }
      for (let j = 0; j < len; j++) {
        let l = blockL[j] * scale;
        if (hasDrive) l = Math.tanh(l * driveGain) * driveNorm;
        const a = a0; a0 += aStep;
        let x0 = f0.run(l);
        if (filterMode) x0 = filterMode === 1 ? f0.band : f0.high;
        if (s0) x0 = s0.run(x0);
        left[start + j] = x0 * a;
        if (stereo) {
          let r = blockR[j] * scale;
          if (hasDrive) r = Math.tanh(r * driveGain) * driveNorm;
          let x1 = f1.run(r);
          if (filterMode) x1 = filterMode === 1 ? f1.band : f1.high;
          if (s1) x1 = s1.run(x1);
          right[start + j] = x1 * a;
        }
      }
      continue;
    }
    for (let i = start; i < end; i++) {
      if (hz !== target) hz = glideRate ? target + (hz - target) * glideRate : target;
      let bend = vibDepth ? 2 ** (vibDepth * sine(vibPhase) / 1200) : 1;
      if (pitchBend) {
        const x = clamp(2 * i * invRate / note.dur - 1, 0, 1);
        bend *= 2 ** (pitchBend * x * x * (3 - 2 * x) / 12);
      }
      if (hasPenv) { if (Math.abs(penvSemi) > 1e-6) bend *= 2 ** penvSemi; penvSemi *= penvMul; }
      vibPhase += vibStep;
      const baseHz = hz * bend;
      let l = 0, r = 0;
      for (let v = 0; v < unison; v++) {
        const voice = voices[v], voiceHz = baseHz * voice.ratio, phases = voice.phases;
        let sample = strings ? sampleBass(strings[v], voiceHz) : 0;
        for (let o = 0; o < oscCount; o++) {
          const osc = oscSpecs[o];
          let step = voiceHz * osc.stepScale;
          if (step > .45) step = factor > 1 ? Math.min(.5, step) : .45;
          let phase = phases[o] + step;
          if (phase >= 1) phase -= 1;
          phases[o] = phase;
          const w = osc.wave;
          if (factor > 1 && step > additiveStart && w <= 1)
            sample += osc.level * highWave(phase, step, w === 1 ? osc.width + (i - start) * osc.change : 0, osc.change);
          else if (w === 0) sample += osc.level * sawWave(phase, step);
          else if (w === 1) sample += osc.level * pulseWave(phase, step, osc.width + (i - start) * osc.change, Math.max(1e-12, step - osc.change));
          else if (w === 2) sample += osc.level * triWave(phase, step);
          else sample += osc.level * sine(phase);
        }
        l += sample * voice.gl; r += sample * voice.gr;
      }
      if (subGain) {
        const step = (useLadder ? baseHz : hz) * .5 * invRate;
        subPhase += step;
        if (subPhase >= 1) subPhase -= 1;
        let sub = subGain * sine(subPhase) * 1.2 * .707;
        if (factor > 1 && step > .4) sub *= Math.max(0, (.5 - step) * 10);
        l += sub; r += sub;
      }
      if (noiseGain) { const n = noise() * noiseGain * .707; l += n; r += n; }
      l *= scale; r *= scale;
      if (!stereo) l = (l + r) * .707;
      if (warp) {
        // Taper the upper sidebands first as the pitch approaches Nyquist.
        const step = Math.min(.45, baseHz * invRate);
        carrier += step;
        if (log) {
          const headroom = .45 / step - 1;
          const body = .217 * depth * clamp(headroom / 4, 0, 1);
          const attack = .27 * knock * clamp((headroom - 8) / 24, 0, 1);
          const struck = sine(carrier + body * sine(carrier) + attack * sine(8 * carrier));
          const mix = Math.min(.88, 1.15 * warp);
          const y = struck * (stereo ? .707 : 1);
          l += mix * (y - l);
          if (stereo) r += mix * (y - r);
          knock *= knockDecay;
        } else {
          modulator += step * (2 + .37 * warp * warp);
          const room = Math.max(0, (.45 / step - 1) / 2.37);
          const index = Math.min(.118 * (depth * 5.6 + warp), Math.max(0, room - 1) * .14);
          const mix = (.34 * warp + .53 * depth) * Math.min(1, room);
          const partial = sine(carrier + index * sine(modulator)) * (stereo ? .707 : 1);
          l += mix * (partial - l);
          if (stereo) r += mix * (partial - r);
        }
        depth *= decay;
      }
      if (useLadder) {
        left[i] = f0.run(l) * a0;
        if (f1) right[i] = f1.run(r) * a0;
        a0 += aStep;
        continue;
      }
      if (hasDrive) { l = Math.tanh(l * driveGain) * driveNorm; if (stereo) r = Math.tanh(r * driveGain) * driveNorm; }
      const a = a0; a0 += aStep;
      let x0 = f0.run(l);
      if (filterMode) x0 = filterMode === 1 ? f0.band : f0.high;
      if (s0) x0 = s0.run(x0);
      left[i] = x0 * a;
      if (stereo) {
        let x1 = f1.run(r);
        if (filterMode) x1 = filterMode === 1 ? f1.band : f1.high;
        if (s1) x1 = s1.run(x1);
        right[i] = x1 * a;
      }
    }
  }
  return stereo ? [left, right] : left;
}

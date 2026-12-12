// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, clamp, noiseSource, pulseWave, sawWave, sine, svf, triWave} from '../dsp.mjs';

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

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const amp = adsr(p.aenv, note.dur), cut = adsr(p.fenv, note.dur);
  const total = note.dur + p.aenv.r * 1.6 + .02, count = Math.ceil(total * rate);
  const stereo = p.unison > 1 && p.spread > 0;
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  const noise = noiseSource(note.seed);
  const oscSpecs = p.osc.map(osc => ({
    wave: osc.wave === 'saw' ? 0 : (osc.wave === 'pulse' || osc.wave === 'square') ? 1 : osc.wave === 'tri' ? 2 : 3,
    level: osc.level ?? 1,
    width: osc.width,
    stepScale: 2 ** ((osc.oct ?? 0) + ((osc.semi ?? 0) + (osc.cents ?? 0) / 100) / 12) / rate
  }));
  const oscCount = oscSpecs.length;
  const voices = [];
  const unison = clamp(Math.round(p.unison), 1, 9);
  for (let u = 0; u < unison; u++) {
    const position = unison === 1 ? 0 : u / (unison - 1) * 2 - 1;
    const pan = stereo ? position * p.spread : 0;
    // The inner voices sit closer to the centre pitch than the outer ones, as on a supersaw, so the
    // stack beats slowly near the middle and shimmers at its edges instead of pulsing at one rate.
    const cents = Math.sign(position) * Math.abs(position) ** 1.4 * p.detune + (noise() * p.drift);
    voices.push({
      freqRatio: cents ? 2 ** (cents / 1200) : 1, ratio: 1,
      // Each stacked voice also wanders a few cents on its own slow cycle, like free-running analog oscillators.
      wander: unison > 1 ? 1.5 + p.detune * .06 : 0, wanderRate: .09 + .05 * u + .04 * (noise() + 1), wanderPhase: (noise() + 1) / 2,
      gl: Math.cos((pan + 1) * Math.PI / 4), gr: Math.sin((pan + 1) * Math.PI / 4),
      phases: Float64Array.from({length: oscCount}, () => unison === 1 ? 0 : (noise() + 1) / 2)
    });
  }
  const filters = stereo ? [svf(rate), svf(rate)] : [svf(rate)];
  const second = p.filter === 'lp24' ? filters.map(() => svf(rate)) : null;
  const filterMode = p.filter === 'bp' ? 1 : p.filter === 'hp' ? 2 : 0;
  const subGain = p.sub, noiseGain = p.noise;
  let subPhase = 0, vibPhase = 0, lfoPhase = (note.seed % 97) / 97, pwmPhase = (note.seed % 89) / 89;
  const target = note.hz, from = note.glideFrom ? 440 * 2 ** ((note.glideFrom - 69) / 12) : target;
  const glideRate = p.glide > 0 ? Math.exp(-1 / (p.glide * rate / 3)) : 0;
  let hz = from;
  const velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const scale = 1 / Math.sqrt(unison) / Math.max(1, oscSpecs.reduce((sum, o) => sum + o.level, 0) * .8);
  const hasDrive = p.drive > 0, driveGain = 1 + p.drive * 6, driveNorm = hasDrive ? .9 / Math.tanh(driveGain) : 0;
  const invRate = 1 / rate, vibStep = p.vibRate * invRate;
  const hasPenv = p.penv !== 0;
  // A phase-modulated oscillator follows the glide and pitch envelopes.
  // Its bright attack decays into the dry oscillator stack.
  const warp = p.warp ?? 0, decay = warp ? Math.exp(-1 / (.068 * rate)) : 1;
  let carrier = 0, modulator = 0, depth = warp * (.32 + .68 * note.vel);
  let penvSemi = p.penv / 12;
  const penvMul = hasPenv ? Math.exp(-1 / (rate * p.pdecay)) : 1;
  const baseCutExp = p.track * (note.pitch - 60) / 12 + p.velCut * (note.vel - .7);
  const block = 16;
  const blockL = new Float64Array(block), blockR = stereo ? new Float64Array(block) : null;
  const f0 = filters[0], f1 = stereo ? filters[1] : null;
  const s0 = second ? second[0] : null, s1 = second && stereo ? second[1] : null;
  for (let start = 0; start < count; start += block) {
    const t = start * invRate;
    const envCut = cut(t), lfo = p.lfoCut ? sine(lfoPhase + t * p.lfoRate) * p.lfoCut : 0;
    const cutoffHz = p.cutoff * 2 ** (baseCutExp + p.env * envCut + lfo);
    f0.set(cutoffHz, p.res);
    if (f1) f1.set(cutoffHz, p.res);
    if (s0) { s0.set(cutoffHz, p.res * .5); if (s1) s1.set(cutoffHz, p.res * .5); }
    const vibDepth = p.vib ? p.vib * clamp((t - p.vibDelay) / .3, 0, 1) : 0;
    const width = .5 + (p.pwm ? p.pwm * .45 * sine(pwmPhase + t * p.pwmRate) : 0);
    for (let v = 0; v < unison; v++) {
      const voice = voices[v];
      voice.ratio = voice.wander ? voice.freqRatio * 2 ** (voice.wander * sine(voice.wanderPhase + t * voice.wanderRate) / 1200) : voice.freqRatio;
    }
    const end = Math.min(count, start + block), len = end - start;
    let a0 = amp(t) * velGain;
    const aStep = (amp(end * invRate) * velGain - a0) / len;
    if (hz === target && vibDepth === 0 && !hasPenv && !p.bend && !warp) {
      vibPhase += vibStep * len;
      blockL.fill(0, 0, len);
      if (stereo) blockR.fill(0, 0, len);
      for (let v = 0; v < unison; v++) {
        const voice = voices[v], voiceHz = hz * voice.ratio, phases = voice.phases;
        const vgl = stereo ? voice.gl : (voice.gl + voice.gr) * .707, vgr = voice.gr;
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
            const pw = osc.width ?? width, dc = 1 - 2 * pw, invStep = 1 / step, high = 1 - step, shift = 1 - pw;
            for (let j = 0; j < len; j++) {
              phase += step;
              if (phase >= 1) phase -= 1;
              let secondP = phase + shift;
              if (secondP >= 1) secondP -= 1;
              let s = (phase < pw ? 1 : -1) + dc;
              if (phase < step) { const u = phase * invStep; s += u + u - u * u - 1; }
              else if (phase > high) { const u = (phase - 1) * invStep; s += u * u + u + u + 1; }
              if (secondP < step) { const u = secondP * invStep; s -= u + u - u * u - 1; }
              else if (secondP > high) { const u = (secondP - 1) * invStep; s -= u * u + u + u + 1; }
              blockL[j] += s * gl;
              if (stereo) blockR[j] += s * gr;
            }
          } else if (w === 2) {
            for (let j = 0; j < len; j++) {
              phase += step;
              if (phase >= 1) phase -= 1;
              const s = 4 * (phase >= .5 ? phase - .5 : .5 - phase) - 1;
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
      for (let j = 0; j < len; j++) {
        let l = blockL[j] * scale;
        if (hasDrive) l = Math.tanh(l * driveGain) * driveNorm;
        const a = a0; a0 += aStep;
        f0.run(l);
        let x0 = filterMode === 1 ? f0.band : filterMode === 2 ? f0.high : f0.low;
        if (s0) { s0.run(x0); x0 = s0.low; }
        left[start + j] = x0 * a;
        if (stereo) {
          let r = blockR[j] * scale;
          if (hasDrive) r = Math.tanh(r * driveGain) * driveNorm;
          f1.run(r);
          let x1 = filterMode === 1 ? f1.band : filterMode === 2 ? f1.high : f1.low;
          if (s1) { s1.run(x1); x1 = s1.low; }
          right[start + j] = x1 * a;
        }
      }
      continue;
    }
    for (let i = start; i < end; i++) {
      if (hz !== target) hz = glideRate ? target + (hz - target) * glideRate : target;
      let bend = vibDepth ? 2 ** (vibDepth * sine(vibPhase) / 1200) : 1;
      if (p.bend) {
        const x = clamp(2 * i * invRate / note.dur - 1, 0, 1);
        bend *= 2 ** (p.bend * x * x * (3 - 2 * x) / 12);
      }
      if (hasPenv) { if (Math.abs(penvSemi) > 1e-6) bend *= 2 ** penvSemi; penvSemi *= penvMul; }
      vibPhase += vibStep;
      const baseHz = hz * bend;
      let l = 0, r = 0;
      for (let v = 0; v < unison; v++) {
        const voice = voices[v], voiceHz = baseHz * voice.ratio, phases = voice.phases;
        let sample = 0;
        for (let o = 0; o < oscCount; o++) {
          const osc = oscSpecs[o];
          let step = voiceHz * osc.stepScale;
          if (step > .45) step = .45;
          let phase = phases[o] + step;
          if (phase >= 1) phase -= 1;
          phases[o] = phase;
          const w = osc.wave;
          if (w === 0) sample += osc.level * sawWave(phase, step);
          else if (w === 1) sample += osc.level * pulseWave(phase, step, osc.width ?? width);
          else if (w === 2) sample += osc.level * triWave(phase);
          else sample += osc.level * sine(phase);
        }
        l += sample * voice.gl; r += sample * voice.gr;
      }
      if (subGain) {
        subPhase += hz * .5 * invRate;
        if (subPhase >= 1) subPhase -= 1;
        const sub = subGain * sine(subPhase) * 1.2 * .707;
        l += sub; r += sub;
      }
      if (noiseGain) { const n = noise() * noiseGain * .707; l += n; r += n; }
      l *= scale; r *= scale;
      if (!stereo) l = (l + r) * .707;
      if (warp) {
        // Taper the upper sidebands first as the pitch approaches Nyquist.
        const step = Math.min(.45, baseHz * invRate);
        carrier += step;
        modulator += step * (2 + .37 * warp * warp);
        const room = Math.max(0, (.45 / step - 1) / 2.37);
        const index = Math.min(.118 * (depth * 5.6 + warp), Math.max(0, room - 1) * .14);
        const mix = (.34 * warp + .53 * depth) * Math.min(1, room);
        const partial = sine(carrier + index * sine(modulator)) * (stereo ? .707 : 1);
        l += mix * (partial - l);
        if (stereo) r += mix * (partial - r);
        depth *= decay;
      }
      if (hasDrive) { l = Math.tanh(l * driveGain) * driveNorm; if (stereo) r = Math.tanh(r * driveGain) * driveNorm; }
      const a = a0; a0 += aStep;
      f0.run(l);
      let x0 = filterMode === 1 ? f0.band : filterMode === 2 ? f0.high : f0.low;
      if (s0) { s0.run(x0); x0 = s0.low; }
      left[i] = x0 * a;
      if (stereo) {
        f1.run(r);
        let x1 = filterMode === 1 ? f1.band : filterMode === 2 ? f1.high : f1.low;
        if (s1) { s1.run(x1); x1 = s1.low; }
        right[i] = x1 * a;
      }
    }
  }
  return stereo ? [left, right] : left;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {adsr, midiHz, pulseWave, sawWave, sine, svf, tau} from '../audio/dsp.mjs';
import {envelopeCurve, harmonics, oscilloscope, spectrum, svfResponse} from '../audio/analyze.mjs';

const RATE = 44100;

function synthWave(fn, hz, seconds = 0.5) {
  const n = Math.ceil(RATE * seconds);
  const out = new Float32Array(n);
  const step = hz / RATE;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    out[i] = fn(phase, step);
    phase += step;
    if (phase >= 1) phase -= 1;
  }
  return out;
}

test('oscilloscope rising-edge trigger phase-locks shifted sine waves', () => {
  const hz = 220;
  const a = synthWave((p) => sine(p), hz, 0.2);
  const b = synthWave((p) => sine(p + 0.37), hz, 0.2);
  const sa = oscilloscope(a, RATE, {fundamentalHz: hz, cycles: 2, count: 128});
  const sb = oscilloscope(b, RATE, {fundamentalHz: hz, cycles: 2, count: 128});

  assert.equal(sa.samples.length, 128);
  assert.ok(Math.abs(sa.samples[0]) < 0.05 && sa.samples[4] > sa.samples[0], 'starts on rising zero-crossing');
  let maxDiff = 0;
  for (let i = 0; i < 128; i++) maxDiff = Math.max(maxDiff, Math.abs(sa.samples[i] - sb.samples[i]));
  assert.ok(maxDiff < 0.08, `expected phase-locked scopes within 0.08, got ${maxDiff}`);
});

test('harmonics matches Fourier amplitudes for sine, PolyBLEP saw, and square waves', () => {
  const hz = 220;
  const sinBuf = synthWave((p) => sine(p), hz, 0.4);
  const sawBuf = synthWave((p, s) => sawWave(p, s), hz, 0.4);
  const sqrBuf = synthWave((p, s) => pulseWave(p, s, 0.5), hz, 0.4);

  const hSin = harmonics(sinBuf, RATE, hz, {count: 8});
  assert.ok(hSin.partials[0].amplitude > 0.99);
  for (let i = 1; i < 8; i++) {
    assert.ok(hSin.partials[i].amplitude < 0.015, `sine harmonic ${i + 1} should be ~0`);
  }

  const hSaw = harmonics(sawBuf, RATE, hz, {count: 8});
  for (let k = 1; k <= 6; k++) {
    const expected = 1 / k;
    assert.ok(
      Math.abs(hSaw.partials[k - 1].amplitude - expected) < 0.06,
      `saw harmonic ${k}: expected ~${expected.toFixed(3)}, got ${hSaw.partials[k - 1].amplitude.toFixed(3)}`,
    );
  }

  const hSqr = harmonics(sqrBuf, RATE, hz, {count: 8});
  assert.ok(hSqr.partials[0].amplitude > 0.99);
  assert.ok(hSqr.partials[1].amplitude < 0.02, 'square 2nd harmonic suppressed');
  assert.ok(Math.abs(hSqr.partials[2].amplitude - 1 / 3) < 0.05, 'square 3rd harmonic ~1/3');
  assert.ok(hSqr.partials[3].amplitude < 0.02, 'square 4th harmonic suppressed');
});

test('svfResponse matches measured attenuation of zero-delay TPT svf filter', () => {
  const cutoff = 1000;
  const res = 0.72;
  const curve = svfResponse(cutoff, res, RATE, {mode: 'low', points: 256, low: 50, high: 16000});

  function measureSvfGainDb(testHz) {
    const f = svf(RATE);
    f.set(cutoff, res);
    const warmup = Math.round(RATE * 0.15);
    const measureN = Math.round(RATE * 0.15);
    let inSq = 0, outSq = 0;
    for (let i = 0; i < warmup + measureN; i++) {
      const x = Math.sin((tau * testHz * i) / RATE);
      const y = f.run(x);
      if (i >= warmup) {
        inSq += x * x;
        outSq += y * y;
      }
    }
    return 10 * Math.log10(outSq / inSq);
  }

  for (const probeHz of [100, 1000, 4000]) {
    const measured = measureSvfGainDb(probeHz);
    let bestIdx = 0, bestErr = Infinity;
    for (let i = 0; i < curve.frequencies.length; i++) {
      const err = Math.abs(curve.frequencies[i] - probeHz);
      if (err < bestErr) { bestErr = err; bestIdx = i; }
    }
    const predicted = curve.magnitudesDb[bestIdx];
    assert.ok(
      Math.abs(measured - predicted) < 0.6,
      `svfResponse @ ${probeHz} Hz: predicted ${predicted.toFixed(2)} dB vs measured ${measured.toFixed(2)} dB`,
    );
  }
});

test('spectrum and envelopeCurve return finite bounded arrays', () => {
  const buf = synthWave((p, s) => sawWave(p, s), midiHz(60), 0.35);
  const spec = spectrum(buf, RATE, {bins: 64, low: 40, high: 12000});
  assert.equal(spec.frequencies.length, 64);
  assert.equal(spec.normalized.length, 64);
  for (let i = 0; i < 64; i++) {
    assert.ok(Number.isFinite(spec.magnitudesDb[i]));
    assert.ok(spec.normalized[i] >= 0 && spec.normalized[i] <= 1);
  }

  const specEnv = {a: 0.05, d: 0.2, s: 0.55, r: 0.25};
  const curve = envelopeCurve(specEnv, 0.5, {points: 100});
  const fn = adsr(specEnv, 0.5);
  assert.equal(curve.times.length, 100);
  assert.ok(Math.abs(curve.levels[0] - fn(curve.times[0])) < 1e-6);
  assert.ok(curve.levels[curve.levels.length - 1] < 0.05, 'envelope releases toward zero');
});

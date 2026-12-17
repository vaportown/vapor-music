#!/usr/bin/env node
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Code-enforced synthesis and DJ planner performance gate for vaportown/vapor-music.
import {appendFileSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {check, generate, styleNames} from '../index.mjs';
import {planTransition} from '../track/dj.mjs';
import {createRenderer} from '../audio/mixer.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(readFileSync(resolve(ROOT, 'budgets.json'), 'utf8'));
const budgets = config.budgets;
const ratchetRatio = config.ratchetHeadroomRatio ?? 0.2;
const rate = 44100;

function p99Of(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
}

function measureGenerateP99Ms() {
  for (let i = 0; i < 12; i++) check(generate({style: styleNames[i % styleNames.length], seed: i + 1}));
  let best = Infinity;
  for (let batch = 0; batch < 2; batch++) {
    const samples = [];
    for (let i = 0; i < Math.max(48, styleNames.length); i++) {
      const style = styleNames[i % styleNames.length];
      const t0 = performance.now();
      check(generate({style, seed: 200 + i}));
      samples.push(performance.now() - t0);
    }
    best = Math.min(best, p99Of(samples));
  }
  return {scores: styleNames.map((style, i) => check(generate({style, seed: 500 + i}))), value: Number(best.toFixed(2))};
}

function measurePlanOutroP99Us(checkedPool) {
  for (let i = 0; i < 20; i++) {
    planTransition(checkedPool[i % checkedPool.length].performance, checkedPool[(i + 1) % checkedPool.length].performance, {at: 2, leadSeconds: 1.5, mode: 'outro'});
  }
  let best = Infinity;
  for (let batch = 0; batch < 3; batch++) {
    const samples = [];
    for (let i = 0; i < 120; i++) {
      const out = checkedPool[i % checkedPool.length].performance;
      const inc = checkedPool[(i * 7 + 3) % checkedPool.length].performance;
      const t0 = performance.now();
      planTransition(out, inc, {at: Math.min(4, out.seconds * 0.15), leadSeconds: 1.5, mode: 'outro'});
      samples.push((performance.now() - t0) * 1000);
    }
    best = Math.min(best, p99Of(samples));
  }
  return Number(best.toFixed(1));
}

function measureSynthesis(checkedPool) {
  const firstSliceFrames = Math.round(0.35 * rate);
  const steadySliceFrames = Math.round(0.25 * rate);
  // Warm calibration and wavetable caches across the style pool once, matching an active DJ session.
  for (const entry of checkedPool) {
    createRenderer(entry.performance, {rate}).render(Math.round(0.05 * rate));
  }

  const warmFirstSamples = [];
  const sliceSamples = [];
  let renderedSeconds = 0;
  let totalRenderSeconds = 0;

  for (let i = 0; i < checkedPool.length; i++) {
    const perf = checkedPool[i].performance;
    const t0 = performance.now();
    const renderer = createRenderer(perf, {rate});
    renderer.render(firstSliceFrames);
    const firstMs = performance.now() - t0;
    warmFirstSamples.push(firstMs);
    renderedSeconds += firstSliceFrames / rate;
    totalRenderSeconds += firstMs / 1000;

    for (let slice = 0; slice < 8; slice++) {
      const s0 = performance.now();
      renderer.render(steadySliceFrames);
      const sliceMs = performance.now() - s0;
      sliceSamples.push(sliceMs);
      renderedSeconds += steadySliceFrames / rate;
      totalRenderSeconds += sliceMs / 1000;
    }
  }

  return {
    warmFirstP99Ms: Number(p99Of(warmFirstSamples).toFixed(2)),
    slice250P99Ms: Number(p99Of(sliceSamples).toFixed(2)),
    realtimeX: Number((renderedSeconds / totalRenderSeconds).toFixed(2)),
  };
}

const gen = measureGenerateP99Ms();
const planUs = measurePlanOutroP99Us(gen.scores);
const synth = measureSynthesis(gen.scores);

const actuals = {
  generate_p99_ms: gen.value,
  plan_transition_outro_p99_us: planUs,
  warm_first_slice_p99_ms: synth.warmFirstP99Ms,
  slice_250ms_p99_ms: synth.slice250P99Ms,
  synthesis_realtime_x: synth.realtimeX,
};

const rows = [];
const failures = [];
const ratchetHints = [];

for (const [key, spec] of Object.entries(budgets)) {
  const actual = actuals[key];
  const isFloor = typeof spec.min === 'number';
  const bound = isFloor ? spec.min : spec.max;
  const pass = actual !== null && (isFloor ? actual >= bound : actual <= bound);
  const headroom = actual === null ? 0 : isFloor ? (actual - bound) / bound : (bound - actual) / bound;
  const status = pass ? 'PASS' : 'FAIL';
  if (!pass) {
    failures.push(`${key}: actual ${actual} ${spec.unit} violated ${isFloor ? 'min' : 'max'} ${bound} ${spec.unit}`);
  } else if (headroom >= ratchetRatio) {
    const suggested = isFloor
      ? Number((actual / 1.15).toFixed(1))
      : Number((actual * 1.12).toFixed(spec.unit === 'us' ? 0 : 1));
    ratchetHints.push(`${key}: ${actual} ${spec.unit} vs ${isFloor ? 'min' : 'max'} ${bound} ${spec.unit} (${(headroom * 100).toFixed(1)}% headroom -> candidate: ${suggested} ${spec.unit})`);
  }
  rows.push({
    key,
    actual: `${actual} ${spec.unit}`,
    bound: `${isFloor ? '>=' : '<='} ${bound} ${spec.unit}`,
    headroom: `${(headroom * 100).toFixed(1)}%`,
    status,
    description: spec.description,
  });
}

const lines = [
  '### Vapor Music Performance Budgets',
  '',
  '| Metric | Measured | Budget | Headroom | Status | Description |',
  '| --- | ---: | ---: | ---: | :---: | --- |',
  ...rows.map(r => `| \`${r.key}\` | ${r.actual} | ${r.bound} | ${r.headroom} | **${r.status}** | ${r.description} |`),
  '',
];

if (ratchetHints.length > 0) {
  lines.push('**Ratchet opportunities (>20% headroom):**', ...ratchetHints.map(h => `- ${h}`), '');
}

const report = lines.join('\n');
console.log(report);

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
}

if (failures.length > 0) {
  console.error('Budget gate failed:\n' + failures.map(f => `  - ${f}`).join('\n'));
  process.exit(1);
}

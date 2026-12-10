// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Stage 3: render every candidate plan and score it without any model: does it compose cleanly, how does the
// critic rate it, and does it meet the prompt's machine checks?
// usage: node train/03-render.mjs [--in plans.jsonl] [--out rendered.jsonl]

import {readJsonl, append, doneIds, DATA} from './lib/claude.mjs';
import {composeFromPlan} from '../compose/compose.mjs';
import {normalizePlan, planKey} from '../compose/plan.mjs';
import {critique} from '../compose/critic.mjs';
import {perform} from '../track/perform.mjs';
import {parseTrack} from '../track/parse.mjs';
import {check} from '../index.mjs';
import {instrument} from '../track/catalog.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const input = arg('in', `${DATA}/plans.jsonl`), out = arg('out', `${DATA}/rendered.jsonl`);

const minorModes = new Set(['minor', 'dorian', 'phrygian', 'harmonic-minor', 'blues', 'hirajoshi']);
const modulating = new Set(['relative', 'dominant', 'subdominant', 'up-step', 'modal-drift']);
const hash = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** How well a plan meets the prompt's checks: a score from 0 to 1 and the names of the checks it missed. */
export function scoreChecks(plan, checks = {}, seconds = 0) {
  const results = [];
  const add = (name, pass) => results.push([name, pass]);
  const roles = new Set(plan.band.map(seat => seat.role));
  if (checks.tempo_min !== undefined) add('tempo_min', plan.tempo >= checks.tempo_min - 2);
  if (checks.tempo_max !== undefined) add('tempo_max', plan.tempo <= checks.tempo_max + 2);
  if (checks.mode) add('mode', (checks.mode === 'minor') === minorModes.has(plan.mode));
  if (checks.meter) add('meter', plan.meter === checks.meter);
  for (const name of checks.instruments ?? []) {
    // The same instrument, or one of its family (any kit for a kit, any pad for a pad): the prompt names a sound, the catalogue a preset.
    const wanted = instrument(name);
    add('instrument:' + name, plan.band.some(seat => {
      const have = instrument(seat.instrument);
      return seat.instrument === name || (wanted && have && (wanted.kind === 'kit' ? have.kind === 'kit' : have.family === wanted.family));
    }));
  }
  if (checks.no_drums) add('no_drums', !roles.has('drums') && !roles.has('perc') && !plan.band.some(seat => instrument(seat.instrument)?.kind === 'kit'));
  if (checks.key_change) add('key_change', plan.sections.some(section => modulating.has(section.harmony)));
  if (checks.texture) add('texture', plan.texture === checks.texture);
  if (checks.devices_any?.length) add('devices', plan.sections.some(section => section.devices.some(d => checks.devices_any.includes(d))));
  if (checks.long) add('long', seconds >= 200);
  if (checks.short) add('short', seconds <= 110);
  const failed = results.filter(([, pass]) => !pass).map(([name]) => name);
  return {score: results.length ? (results.length - failed.length) / results.length : 1, failed, total: results.length};
}

/** Render one plan and gather the facts a judge needs. */
export function renderPlan(raw, seed) {
  const plan = normalizePlan(raw);
  const dropped = [];
  if ((raw.band?.length ?? 0) !== plan.band.length) dropped.push('band');
  if ((raw.sections?.length ?? 0) !== plan.sections.length) dropped.push('sections');
  if ((raw.styles ?? []).some(s => !plan.styles.some(p => p.style === s.style))) dropped.push('styles');
  try {
    const piece = composeFromPlan(raw, {seed, drafts: 2});
    const performance = perform(parseTrack(piece.text));
    const warnings = check(piece.text).warnings ?? [];
    const review = critique(performance, {melodies: piece.plan.band?.filter?.(s => s.role === 'lead' || s.role === 'counter').map(s => s.id) ?? []});
    return {plan, ok: true, dropped, warnings: warnings.length, critic: Math.round(review.score * 1000) / 1000, seconds: Math.round(performance.seconds), key: planKey(plan), chars: piece.text.length};
  } catch (error) {
    return {plan, ok: false, dropped, error: String(error.message).slice(0, 200)};
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const done = doneIds(out);
  let n = 0;
  for (const batch of readJsonl(input)) {
    if (done.has(batch.batch)) continue;
    const items = batch.items.map(item => {
      const candidates = item.plans.map((raw, k) => {
        const facts = renderPlan(raw, hash(item.id) + k);
        return {...facts, checks: scoreChecks(facts.plan, item.checks, facts.seconds ?? 0)};
      });
      return {...item, plans: undefined, candidates};
    });
    append(out, {batch: batch.batch, items});
    n += items.length;
  }
  console.log(`rendered ${n} prompts`);
}

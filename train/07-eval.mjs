// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Stage 7: how well does each system follow held-out prompts?
// Systems: the word-list composer (baseline), a model served by mlx_lm.server (stock or fine-tuned), and the teacher plan.
// Each system's output is rendered, summarised from the score itself, auto-checked, and ranked by an Opus judge.
// usage: node train/07-eval.mjs --system words|teacher|model --name NAME [--url http://127.0.0.1:PORT] [--limit 200]
//        node train/07-eval.mjs --compare NAME1,NAME2,...   (judge ranks the systems prompt by prompt)

import {readJsonl, append, callClaude, pool, DATA} from './lib/claude.mjs';
import {compose} from '../compose/compose.mjs';
import {normalizePlan} from '../compose/plan.mjs';
import {renderPlan, scoreChecks} from './03-render.mjs';
import {studentSystem} from './06-assemble.mjs';
import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {writeFileSync, existsSync} from 'node:fs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const test = readJsonl(`${DATA}/test.jsonl`).slice(0, Number(arg('limit', 200)));
const dir = `${DATA}/eval`;

/** What a score actually contains, independent of how it was planned. */
export function summarizeScore(text) {
  const track = parseTrack(text), performance = perform(track);
  const playing = performance.sections.map(() => new Set());
  for (const e of performance.events) playing[e.section]?.add(e.part);
  return {
    seconds: Math.round(performance.seconds), tempo: track.tempo, key: performance.sections[0]?.keyLabel ?? '', meter: track.meter.join('/'),
    band: performance.parts.map(part => `${part.id}:${part.inst}`),
    sections: performance.sections.map((s, i) => ({name: s.name, bars: s.bars, key: s.keyLabel,
      chords: [...new Set(s.chords.map(c => c.symbol))].slice(0, 6).join(' '), playing: [...playing[i]].map(j => performance.parts[j].id)}))
  };
}

/** Plan facts in the same shape, for checks. */
const planFromScore = summary => ({
  tempo: summary.tempo, mode: /minor|Dorian|Phrygian|harmonic/i.test(summary.key) ? 'minor' : 'major', meter: summary.meter, texture: null,
  band: summary.band.map(x => ({role: x.split(':')[0], instrument: x.split(':')[1]})), sections: []
});

async function runModel(url, prompt) {
  const response = await fetch(`${url}/v1/chat/completions`, {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({messages: [{role: 'system', content: studentSystem}, {role: 'user', content: prompt}], temperature: 0, max_tokens: 1200})});
  const json = await response.json();
  return String(json.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

if (arg('system', null)) {
  const system = arg('system'), name = arg('name', system), url = arg('url', null);
  const file = `${dir}/${name}.jsonl`;
  const done = new Set(readJsonl(file).map(x => x.id));
  let valid = 0, n = 0;
  for (const item of test) {
    if (done.has(item.id)) continue;
    let text = null, plan = null, raw = null, error = null;
    try {
      if (system === 'words') { text = compose({prompt: item.prompt, seed: 11, drafts: 3}).text; }
      else {
        if (system === 'teacher') plan = item.plan;
        else { raw = await runModel(url, item.prompt); plan = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); }
        const facts = renderPlan(plan, 11);
        if (!facts.ok) throw new Error(facts.error);
        const {composeFromPlan} = await import('../compose/compose.mjs');
        text = composeFromPlan(plan, {seed: 11, drafts: 2}).text;
      }
    } catch (e) { error = String(e.message).slice(0, 200); }
    n++;
    const summary = text ? summarizeScore(text) : null;
    const checks = summary ? scoreChecks(plan ? normalizePlan(plan) : planFromScore(summary), plan ? item.checks : {...item.checks, texture: undefined, key_change: undefined, devices_any: undefined}, summary.seconds) : {score: 0, failed: ['no output']};
    if (text) valid++;
    append(file, {id: item.id, prompt: item.prompt, group: item.group, ok: !!text, error, raw: raw?.slice(0, 4000), summary, checks});
  }
  const rows = readJsonl(file);
  const mean = rows.reduce((a, x) => a + x.checks.score, 0) / rows.length;
  console.log(`${name}: ${rows.length} prompts, valid ${rows.filter(x => x.ok).length}, mean check score ${mean.toFixed(3)}`);
}

if (arg('compare', null)) {
  const names = arg('compare').split(',');
  const runs = names.map(name => new Map(readJsonl(`${dir}/${name}.jsonl`).map(x => [x.id, x])));
  const schema = {type: 'object', additionalProperties: false, required: ['items'], properties: {items: {type: 'array', items: {type: 'object', additionalProperties: false,
    required: ['id', 'scores'], properties: {id: {type: 'string'}, scores: {type: 'array', items: {type: 'integer', minimum: 1, maximum: 10}}}}}}};
  const system = `You judge how well several music systems answered the same prompt. For each prompt you see each system's result, summarised
from the score it produced (length, tempo, key, meter, band, sections), or a failure. Score every system 1 to 10 for how faithfully and
idiomatically it realises the prompt (10 = exactly what a skilled composer would do). Systems are shown in a shuffled order labelled A, B, C...;
return the scores in that shown order. Return every id.`;
  const ids = test.map(x => x.id).filter(id => runs.every(run => run.has(id)));
  const out = `${dir}/compare-${names.join('-')}.jsonl`;
  const jobs = [];
  for (let i = 0; i < ids.length; i += 10) jobs.push(ids.slice(i, i + 10));
  const totals = names.map(() => 0); let counted = 0;
  await pool(jobs.map((slice, k) => ({id: k, slice})), 4, async ({slice}) => {
    const shown = slice.map(id => {
      const order = names.map((_, j) => j).sort(() => Math.random() - .5);
      return {id, order, payload: {id, prompt: runs[0].get(id).prompt, systems: order.map((j, k) => ({label: String.fromCharCode(65 + k), result: runs[j].get(id).summary ?? 'failed'}))}};
    });
    const reply = await callClaude({label: 'eval-judge', model: 'opus', effort: 'medium', system, schema, user: JSON.stringify(shown.map(s => s.payload))});
    for (const v of reply.items ?? []) {
      const s = shown.find(x => x.id === v.id); if (!s || v.scores.length !== names.length) continue;
      s.order.forEach((j, k) => { totals[j] += v.scores[k]; });
      counted++;
      append(out, {id: v.id, scores: Object.fromEntries(s.order.map((j, k) => [names[j], v.scores[k]]))});
    }
  });
  console.log(`judged ${counted}:`, names.map((name, j) => `${name} ${(totals[j] / counted).toFixed(2)}`).join(', '));
}

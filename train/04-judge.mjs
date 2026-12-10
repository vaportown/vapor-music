// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Stage 4: an Opus judge compares each prompt's two rendered plans, picks the better one, and rates it.
// A small sample is judged again by Fable to measure how far the Opus judge can be trusted.
// usage: node train/04-judge.mjs [--in rendered.jsonl] [--out judged.jsonl] [--parallel 4] [--audit 0.03]

import {callClaude, pool, append, doneIds, readJsonl, seeded, DATA} from './lib/claude.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const input = arg('in', `${DATA}/rendered.jsonl`), out = arg('out', `${DATA}/judged.jsonl`);
const parallel = Number(arg('parallel', 4)), auditShare = Number(arg('audit', .03));
const BATCH = 10;

const schema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {items: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['id', 'best', 'faithful', 'idiomatic', 'taste'],
    properties: {id: {type: 'string'}, best: {enum: [1, 2]}, faithful: {type: 'integer', minimum: 1, maximum: 5},
      idiomatic: {type: 'integer', minimum: 1, maximum: 5}, taste: {type: 'integer', minimum: 1, maximum: 5}, note: {type: 'string', maxLength: 160}}}}}
};

const system = `You are a demanding music director judging plans that an engine turns into music. For each prompt you see two candidate plans
(JSON) with facts from rendering them: length in seconds, the critic's fault score (lower is better; under 1 is clean), and which of the
prompt's machine checks failed. Pick the better plan, then rate THAT plan from 1 to 5 on:
- faithful: does it honour everything the prompt asks, explicit and implied (style, mood, instruments, key, tempo, meter, structure, length)?
- idiomatic: would an expert in this genre or form recognise it as right (form, band, tempo, harmony, devices used where they belong)?
- taste: is it intricate and surprising in good ways, with a satisfying arc, and never jarring, random or monotonous?
5 means excellent, 4 good with small flaws, 3 acceptable but generic or partly off, 2 clearly flawed, 1 wrong. Be strict: reserve 5 for plans
a great composer would be proud of. For vague, odd or non-musical prompts, judge whether the reading is attractive and well reasoned.
"note" is one short sentence naming the main flaw (or the main strength when there is none). Return every id you were given, in order.`;

const compact = c => ({plan: c.plan, seconds: c.seconds, critic: c.critic, failed_checks: c.checks.failed, renders: c.ok});

const items = readJsonl(input).flatMap(batch => batch.items).filter(item => item.candidates.some(c => c.ok));
const r = seeded(7);
const jobs = [];
const done = doneIds(out);
for (let i = 0; i < items.length; i += BATCH) {
  const slice = items.slice(i, i + BATCH), id = `j-${slice[0].id}`;
  if (!done.has(id)) jobs.push({id, model: 'opus', items: slice});
  // The audit: the same batch, judged again by Fable, for a small random share.
  if (r() < auditShare * BATCH / 2 && !done.has('audit-' + id)) jobs.push({id: 'audit-' + id, model: 'fable', items: slice});
}
console.log(`${jobs.length} judge calls (${jobs.filter(j => j.model === 'fable').length} audits); ${done.size} done`);

const result = await pool(jobs, parallel, async job => {
  const user = JSON.stringify(job.items.map(item => ({id: item.id, prompt: item.prompt, candidates: item.candidates.map(compact)})));
  const reply = await callClaude({label: `judge-${job.model}`, model: job.model, effort: 'medium', system, schema, user, timeout: 1500000});
  const ids = new Set(job.items.map(item => item.id));
  append(out, {batch: job.id, model: job.model, verdicts: (reply.items ?? []).filter(v => ids.has(v.id))});
  console.log(`${job.id}: ${reply.items?.length ?? 0}/${job.items.length}`);
});
console.log('done', result);

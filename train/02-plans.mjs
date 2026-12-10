// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Stage 2: two plans per prompt. Fable takes the hardest strata (see axes.writerFor), Opus the rest.
// usage: node train/02-plans.mjs [--in prompts.jsonl] [--out plans.jsonl] [--parallel 4] [--limit N] [--model opus|fable] [--examples gold.jsonl]

import {callClaude, pool, append, doneIds, readJsonl, DATA} from './lib/claude.mjs';
import {writerFor} from './axes.mjs';
import {guide, writerSchema} from './guide.mjs';
import {existsSync} from 'node:fs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const input = arg('in', `${DATA}/prompts.jsonl`), out = arg('out', `${DATA}/plans.jsonl`);
const parallel = Number(arg('parallel', 4)), limit = Number(arg('limit', Infinity)), force = arg('model', null);
const examplesFile = arg('examples', `${DATA}/gold.jsonl`);
const BATCH = 8;

// A few gold plans show the standard. They sit in the system prompt, so they are cached across calls.
let examples = '';
if (existsSync(examplesFile)) {
  const gold = readJsonl(examplesFile).flatMap(batch => batch.items).filter(item => item.example);
  if (gold.length) examples = '\n\n## Examples of excellent plans\n\n' + gold.map(item => `Prompt: ${item.prompt}\nPlan: ${JSON.stringify(item.plans[0])}`).join('\n\n');
}
const system = guide + examples;
const schema = writerSchema();

// Prompts sorted by id (batches finish out of order) and with exact duplicates removed, keeping the first.
const seenPrompts = new Set();
const items = readJsonl(input).flatMap(batch => batch.items).sort((a, b) => a.id.localeCompare(b.id))
  .filter(item => { const k = item.prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() || item.prompt; if (seenPrompts.has(k)) return false; seenPrompts.add(k); return true; })
  .slice(0, limit);
const done = doneIds(out);
// Group by writer model so each batch goes to one model; batches are keyed by their first prompt id.
const byModel = new Map();
for (const item of items) {
  const model = force ?? writerFor(item);
  if (!byModel.has(model)) byModel.set(model, []);
  byModel.get(model).push(item);
}
const batches = [];
for (const [model, list] of byModel) for (let i = 0; i < list.length; i += BATCH) {
  const slice = list.slice(i, i + BATCH), id = `${model}-${slice[0].id}`;
  if (!done.has(id)) batches.push({id, model, items: slice});
}
console.log(`${batches.length} batches (${[...byModel].map(([m, l]) => `${m}: ${l.length} prompts`).join(', ')}); ${done.size} done`);

const result = await pool(batches, parallel, async batch => {
  const user = JSON.stringify(batch.items.map(item => ({id: item.id, prompt: item.prompt})), null, 1);
  const reply = await callClaude({label: `plans-${batch.model}`, model: batch.model, effort: 'high', system, schema, user, timeout: 1500000});
  const byId = new Map(batch.items.map(item => [item.id, item]));
  const records = (reply.items ?? []).filter(x => byId.has(x.id) && Array.isArray(x.plans) && x.plans.length === 2)
    .map(x => ({...byId.get(x.id), writer: batch.model, plans: x.plans}));
  append(out, {batch: batch.id, items: records});
  console.log(`${batch.id}: ${records.length}/${batch.items.length}`);
});
console.log('done', result);

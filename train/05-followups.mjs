// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Stage 5: requests made to a piece that already exists. Edits ("make it darker") revise a whole plan; continuations
// (Extend mode) add the next sections to a piece that has played to its end. Built from accepted compose plans.
// usage: node train/05-followups.mjs [--accepted accepted.jsonl] [--edits 1200] [--continues 500] [--parallel 4]

import {callClaude, pool, append, doneIds, readJsonl, seeded, DATA} from './lib/claude.mjs';
import {guide, writerSchema} from './guide.mjs';
import {continueSchema} from '../compose/plan-schema.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const accepted = readJsonl(arg('accepted', `${DATA}/accepted.jsonl`));
const editCount = Number(arg('edits', 1200)), continueCount = Number(arg('continues', 500)), parallel = Number(arg('parallel', 4));
const out = `${DATA}/followups.jsonl`;
const r = seeded(99);

export const editKinds = [
  ['darker or sadder', 8], ['brighter or happier', 8], ['faster', 6], ['slower', 6], ['calmer, more gentle', 6], ['more intense or energetic', 7],
  ['add a named instrument', 9], ['remove an instrument or the drums', 7], ['swap the lead instrument', 6], ['richer, jazzier harmony', 4],
  ['simpler, more minimal', 5], ['longer', 5], ['shorter', 4], ['add a key change', 4], ['a different ending (big finish, fade, sudden stop)', 4],
  ['more surprising', 5], ['blend in another named style', 7], ['make it more contrapuntal (a canon, fugue or imitation)', 4],
  ['make it danceable', 4], ['strip it back to one or two instruments', 3], ['change to a waltz or another meter', 2], ['more space and reverb, dreamier', 4],
  ['build to a bigger climax', 4], ['add a break and a drop', 3], ['more like a specific era or decade', 3]
];

const editSystem = guide.replace(/## Two plans per prompt[\s\S]*$/, '') + `
## Edits

Each item gives a piece's original prompt, its current plan, and the KIND of change a listener wants. First write the request the way a
listener would type it while the piece plays (vary wording: terse, casual, specific, sometimes naming an instrument or style). Then write
the revised plan: change what the request asks, keep everything else that still fits (title may stay), and keep the result excellent.
Return every id, in order.`;
const editSchema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {items: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['id', 'request', 'plan'],
    properties: {id: {type: 'string'}, request: {type: 'string'}, plan: writerSchema().properties.items.items.properties.plans.items}}}}
};

const continueSystem = guide.replace(/## Two plans per prompt[\s\S]*$/, '') + `
## Continuing a piece (Extend mode)

Each item gives a piece's prompt and its plan, which has now played to its end. The listener wants it to keep going. Write the next 1 to 3
sections, continuing naturally: bring back earlier material changed (a reprise, a variation, the tune inverted or in another key), or open
a fresh contrast that still belongs to the piece, and keep the band and style. Never just repeat the last section. "why" is one short
sentence saying what the new sections do. Return every id, in order.`;
const contSchema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {items: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['id', 'why', 'sections'],
    properties: {id: {type: 'string'}, ...continueSchema.properties}}}}
};

// Sample which accepted pieces get which follow-ups, reproducibly.
const pool1 = accepted.map((item, i) => ({item, i}));
const edits = Array.from({length: Math.min(editCount, pool1.length * 2)}, (_, k) => {
  const {item} = pool1[Math.floor(r() * pool1.length)];
  return {id: `e${String(k).padStart(5, '0')}`, source: item.id, prompt: item.prompt, plan: item.plan, kind: r.weighted(editKinds)};
});
const continues = Array.from({length: Math.min(continueCount, pool1.length)}, (_, k) => {
  const {item} = pool1[Math.floor(r() * pool1.length)];
  return {id: `c${String(k).padStart(5, '0')}`, source: item.id, prompt: item.prompt, plan: item.plan};
});

const done = doneIds(out);
const jobs = [];
for (let i = 0; i < edits.length; i += 8) jobs.push({id: `edit-${edits[i].id}`, type: 'edit', items: edits.slice(i, i + 8)});
for (let i = 0; i < continues.length; i += 10) jobs.push({id: `cont-${continues[i].id}`, type: 'continue', items: continues.slice(i, i + 10)});
const todo = jobs.filter(job => !done.has(job.id));
console.log(`${todo.length} calls (${edits.length} edits, ${continues.length} continuations); ${done.size} done`);

const result = await pool(todo, parallel, async job => {
  const isEdit = job.type === 'edit';
  const user = JSON.stringify(job.items.map(x => isEdit ? {id: x.id, prompt: x.prompt, plan: x.plan, kind: x.kind} : {id: x.id, prompt: x.prompt, plan: x.plan}));
  const reply = await callClaude({label: job.type, model: 'opus', effort: 'medium', system: isEdit ? editSystem : continueSystem,
    schema: isEdit ? editSchema : contSchema, user, timeout: 1500000});
  const byId = new Map(job.items.map(x => [x.id, x]));
  const records = (reply.items ?? []).filter(x => byId.has(x.id)).map(x => ({...byId.get(x.id), type: job.type, ...(isEdit ? {request: x.request, revised: x.plan} : {why: x.why, sections: x.sections})}));
  append(out, {batch: job.id, items: records});
  console.log(`${job.id}: ${records.length}/${job.items.length}`);
});
console.log('done', result);

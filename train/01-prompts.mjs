// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Stage 1: realistic prompts, written by Opus from combinations sampled here.
// usage: node train/01-prompts.mjs [count=3600] [parallel=4]

import {callClaude, pool, append, doneIds, seeded, DATA} from './lib/claude.mjs';
import {traditions, tasks, registers, constraints, hardKinds} from './axes.mjs';
import {planInstruments, devices, meters, textures} from '../compose/plan-schema.mjs';

const count = Number(process.argv[2] ?? 3600), parallel = Number(process.argv[3] ?? 4), BATCH = 40;
const out = `${DATA}/prompts.jsonl`;
const r = seeded(20261208);

// Sample every item up front from a fixed seed, so a resumed run asks for exactly the same batches.
const items = Array.from({length: count}, (_, i) => {
  const tradition = r.weighted(traditions.map(t => [t, t.weight]));
  const task = r.weighted(tasks);
  return {id: `p${String(i).padStart(5, '0')}`, task, tradition: tradition.name, group: tradition.group,
    register: r.weighted(registers), constraint: r.weighted(constraints), hard: task === 'hard' ? r.pick(hardKinds) : null};
});

const checks = {
  type: 'object', additionalProperties: false,
  properties: {
    tempo_min: {type: 'integer'}, tempo_max: {type: 'integer'},
    mode: {enum: ['major', 'minor']}, meter: {enum: meters},
    instruments: {type: 'array', items: {enum: planInstruments}},
    no_drums: {type: 'boolean'}, key_change: {type: 'boolean'},
    texture: {enum: textures}, devices_any: {type: 'array', items: {enum: devices}},
    long: {type: 'boolean'}, short: {type: 'boolean'}
  }
};
const schema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {items: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['id', 'prompt', 'checks'],
    properties: {id: {type: 'string'}, prompt: {type: 'string'}, checks}}}}
};

const system = `You write the prompts real people type into an AI music composer on a website. The composer writes instrumental music
(no sung lyrics) in any style, from fugues and string quartets to house, jazz, gamelan and game music.

For each spec you get, write ONE prompt a person might actually type. Follow the spec exactly:
- "tradition" is what the music should be. Name it the way that person would: sometimes precisely, sometimes loosely, sometimes only by mood,
  scene, era, composer or a reference. Don't copy the spec's wording.
- "register" is how it is written. "constraint" is an extra demand to include. "hard" (when present) is the awkward kind of request to write.
- Vary length, vocabulary, punctuation and voice across the batch. Real prompts are sometimes terse, sometimes rambling, sometimes misspelled.
- Never mention the spec, these instructions, or AI.

Then write "checks": expectations a machine can verify, ONLY for what the prompt explicitly asks or clearly implies. Leave a field out when the
prompt doesn't settle it. Use instrument names only from this list: ${planInstruments.join(', ')}.
Devices (for "devices_any", only when the prompt asks for that technique): ${devices.join(', ')}.
tempo_min/tempo_max: only for stated speeds or tempos (for example "slow" means tempo_max about 85; "128 bpm" means 124 to 132).
mode: only when the prompt says major/minor or is unmistakably bright or dark. key_change: only when it asks for a modulation or key change.
long/short: only when the prompt asks for length.

Return every id you were given, in order.`;

const done = doneIds(out);
const batches = [];
for (let i = 0; i < items.length; i += BATCH) {
  const id = `b${String(i / BATCH).padStart(4, '0')}`;
  if (!done.has(id)) batches.push({id, items: items.slice(i, i + BATCH)});
}
console.log(`${batches.length} batches to write (${done.size} done)`);

const result = await pool(batches, parallel, async batch => {
  const specs = batch.items.map(({id, tradition, register, constraint, hard}) => ({id, tradition, register, constraint, ...(hard ? {hard} : {})}));
  const reply = await callClaude({label: 'prompts', model: 'opus', effort: 'medium', system, schema, user: JSON.stringify(specs, null, 1)});
  const byId = new Map(batch.items.map(item => [item.id, item]));
  const records = (reply.items ?? []).filter(x => byId.has(x.id) && typeof x.prompt === 'string' && x.prompt.trim());
  append(out, {batch: batch.id, items: records.map(x => ({...byId.get(x.id), prompt: x.prompt.trim(), checks: x.checks ?? {}}))});
  console.log(`${batch.id}: ${records.length}/${batch.items.length}`);
});
console.log('done', result);

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Calls `claude -p` as a pure function: our system prompt, no tools, no settings, no MCP, structured output.
// Every call is logged with its usage so the run can be measured and paced.

import {spawn} from 'node:child_process';
import {appendFileSync, existsSync, readFileSync, mkdirSync} from 'node:fs';
import {dirname} from 'node:path';

export const DATA = process.env.SMART_DATA ?? `${process.env.HOME}/work/smart-data`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function once({model, system, user, schema, effort, timeout = 900000}) {
  return new Promise((resolve, reject) => {
    const args = ['-p', '--model', model, '--system-prompt', system, '--tools', '', '--strict-mcp-config', '--setting-sources', '',
      '--no-session-persistence', '--output-format', 'json'];
    if (schema) args.push('--json-schema', JSON.stringify(schema));
    if (effort) args.push('--effort', effort);
    const child = spawn('claude', args, {stdio: ['pipe', 'pipe', 'pipe']});
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('timeout')); }, timeout);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', reject);
    child.on('close', code => {
      clearTimeout(timer);
      let json = null;
      try { json = JSON.parse(out); } catch { /* fall through */ }
      if (!json) return reject(new Error(`exit ${code}: ${(err || out).slice(0, 400)}`));
      if (json.is_error || (schema && !json.structured_output)) return reject(Object.assign(new Error(`claude error: ${String(json.result ?? json.api_error_status ?? '').slice(0, 300)}`), {json}));
      resolve(json);
    });
    child.stdin.end(user);
  });
}

/** One call with retries. Rate limits back off for longer. Returns structured_output (or text). */
export async function callClaude(job) {
  const {label = 'call', tries = 6} = job;
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    try {
      const json = await once(job);
      const u = json.usage ?? {};
      log({t: new Date().toISOString(), label, model: job.model, ms: Date.now() - started, ok: true,
        in: u.input_tokens, cacheWrite: u.cache_creation_input_tokens, cacheRead: u.cache_read_input_tokens, out: u.output_tokens,
        thinking: u.output_tokens_details?.thinking_tokens, usd: json.total_cost_usd});
      return job.schema ? json.structured_output : json.result;
    } catch (error) {
      const text = String(error.message);
      const limited = /rate|limit|429|overloaded|529|usage/i.test(text);
      log({t: new Date().toISOString(), label, model: job.model, ms: Date.now() - started, ok: false, error: text.slice(0, 300)});
      if (attempt >= tries) throw error;
      // A usage limit can last hours: wait in long steps; transient errors retry quickly.
      await sleep(limited ? Math.min(30 * 60000, 60000 * 2 ** attempt) : 5000 * attempt);
    }
  }
}

function log(entry) {
  const file = `${DATA}/usage.jsonl`;
  mkdirSync(dirname(file), {recursive: true});
  appendFileSync(file, JSON.stringify(entry) + '\n');
}

/** Run jobs with a fixed number in flight. Jobs whose id is already in `done` are skipped. */
export async function pool(jobs, size, run) {
  let next = 0, failed = 0;
  const workers = Array.from({length: size}, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try { await run(job); } catch (error) { failed++; console.error(`[${job.id}] failed: ${error.message.slice(0, 200)}`); }
    }
  });
  await Promise.all(workers);
  return {failed};
}

/** JSONL helpers: read records, the set of finished ids, and append. */
export const readJsonl = file => existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
export const doneIds = (file, key = 'batch') => new Set(readJsonl(file).map(record => record[key]));
export const append = (file, record) => { mkdirSync(dirname(file), {recursive: true}); appendFileSync(file, JSON.stringify(record) + '\n'); };

/** A small seeded random generator, so sampling is reproducible. */
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  const r = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.pick = list => list[Math.floor(r() * list.length)];
  r.weighted = entries => { const total = entries.reduce((a, [, w]) => a + w, 0); let x = r() * total; for (const [v, w] of entries) { x -= w; if (x <= 0) return v; } return entries.at(-1)[0]; };
  return r;
}

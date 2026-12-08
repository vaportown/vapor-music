// Stage 6: keep the best plans, hold out a test set, and write the training files.
//   node train/06-assemble.mjs accept   -> accepted.jsonl (train pool), test.jsonl (held out), audit agreement
//   node train/06-assemble.mjs sft      -> sft/train.jsonl, sft/valid.jsonl (compose + edits + continuations)

import {readJsonl, seeded, DATA} from './lib/claude.mjs';
import {normalizePlan} from '../compose/plan.mjs';
import {renderPlan} from './03-render.mjs';
import {writeFileSync, mkdirSync} from 'node:fs';

/** The student's system prompt: short, because the schema does the rest at inference time. */
export const studentSystem = 'You write plans for the vapor-music engine. Answer with one JSON object only.';

/** A plan as the student should write it: canonical, no empty or null fields, no spaces. */
export function compactPlan(plan) {
  const clean = value => {
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (v === null || v === undefined || (Array.isArray(v) && !v.length) || (k === 'title' && v === '')) continue;
        out[k] = clean(v);
      }
      return out;
    }
    return typeof value === 'number' ? Math.round(value * 100) / 100 : value;
  };
  return clean(plan);
}
export const toJson = value => JSON.stringify(value);

/** What the student sees for each kind of request. */
export const userFor = {
  compose: prompt => prompt,
  edit: (plan, request) => `PLAN ${toJson(compactPlan(plan))}\nEDIT ${request}`,
  continue: (plan) => `PLAN ${toJson(compactPlan(plan))}\nCONTINUE`
};

const mode = process.argv[2];
const write = (file, rows) => { mkdirSync(file.replace(/\/[^/]+$/, ''), {recursive: true}); writeFileSync(file, rows.map(row => JSON.stringify(row)).join('\n') + '\n'); };

if (mode === 'accept') {
  const rendered = new Map(readJsonl(`${DATA}/rendered.jsonl`).flatMap(b => b.items).map(item => [item.id, item]));
  const judged = readJsonl(`${DATA}/judged.jsonl`);
  const verdicts = new Map(), audits = new Map();
  for (const batch of judged) for (const v of batch.verdicts) (batch.model === 'fable' ? audits : verdicts).set(v.id, v);

  // How far the Opus judge agrees with Fable on the audited share.
  let same = 0, n = 0, diff = 0;
  for (const [id, a] of audits) { const o = verdicts.get(id); if (!o) continue; n++; same += o.best === a.best; diff += Math.abs((o.faithful + o.idiomatic + o.taste) - (a.faithful + a.idiomatic + a.taste)); }
  if (n) console.log(`audit: ${n} items, best agreement ${(same / n * 100).toFixed(0)}%, mean score gap ${(diff / n).toFixed(2)} of 15`);

  const kept = [], reasons = {};
  for (const [id, item] of rendered) {
    const v = verdicts.get(id);
    const c = v && item.candidates[v.best - 1];
    const why = !v ? 'unjudged' : !c?.ok ? 'render' : c.warnings ? 'warnings' : c.checks.score < .75 ? 'checks'
      : v.faithful < 4 ? 'faithful' : v.idiomatic < 4 ? 'idiomatic' : v.taste < 3 ? 'taste' : null;
    if (why) { reasons[why] = (reasons[why] ?? 0) + 1; continue; }
    kept.push({id, prompt: item.prompt, group: item.group, task: item.task, writer: item.writer, checks: item.checks, plan: compactPlan(c.plan),
      score: v.faithful + v.idiomatic + v.taste});
  }
  console.log(`kept ${kept.length} of ${rendered.size}; dropped`, reasons);
  // Hold out 200 for testing, spread across groups in proportion; they never seed edits or continuations.
  const r = seeded(4242);
  const shuffled = kept.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const test = [], train = [];
  const quota = Math.min(200, Math.floor(kept.length * .08));
  for (const x of shuffled) (test.length < quota ? test : train).push(x);
  write(`${DATA}/accepted.jsonl`, train);
  write(`${DATA}/test.jsonl`, test);
  const groups = {}; for (const x of test) groups[x.group] = (groups[x.group] ?? 0) + 1;
  console.log(`train pool ${train.length}, test ${test.length}`, groups);
}

if (mode === 'sft') {
  const accepted = readJsonl(`${DATA}/accepted.jsonl`);
  const rows = accepted.map(x => ({kind: 'compose', messages: [
    {role: 'system', content: studentSystem}, {role: 'user', content: userFor.compose(x.prompt)}, {role: 'assistant', content: toJson(x.plan)}]}));
  let editsKept = 0, contKept = 0, dropped = 0;
  for (const x of readJsonl(`${DATA}/followups.jsonl`).flatMap(b => b.items)) {
    if (x.type === 'edit') {
      const facts = renderPlan(x.revised, 1);
      if (!facts.ok || facts.warnings || toJson(compactPlan(facts.plan)) === toJson(x.plan)) { dropped++; continue; }
      rows.push({kind: 'edit', messages: [{role: 'system', content: studentSystem}, {role: 'user', content: userFor.edit(x.plan, x.request)},
        {role: 'assistant', content: toJson(compactPlan(facts.plan))}]});
      editsKept++;
    } else {
      const sections = normalizePlan({...x.plan, sections: x.sections}).sections;
      if (!sections.length) { dropped++; continue; }
      rows.push({kind: 'continue', messages: [{role: 'system', content: studentSystem}, {role: 'user', content: userFor.continue(x.plan)},
        {role: 'assistant', content: toJson(compactPlan({why: x.why, sections}))}]});
      contKept++;
    }
  }
  const r = seeded(77);
  const shuffled = rows.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const valid = shuffled.slice(0, Math.max(50, Math.floor(shuffled.length * .04)));
  const train = shuffled.slice(valid.length);
  write(`${DATA}/sft/train.jsonl`, train.map(({messages}) => ({messages})));
  write(`${DATA}/sft/valid.jsonl`, valid.map(({messages}) => ({messages})));
  console.log(`sft: ${train.length} train, ${valid.length} valid (compose ${accepted.length}, edits ${editsKept}, continuations ${contKept}, dropped ${dropped})`);
}

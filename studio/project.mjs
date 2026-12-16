// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {listeningSet} from '../examples/listening.mjs';
import {parseTrack} from '../track/parse.mjs';
import {documentPath} from '../track/source.mjs';
import {clipFor, selectedClip, replaceClip, performanceFor} from './core.mjs';
export {performanceFor};

async function hash(score) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(score));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

// A clip edit retains the bus settings. Offer the associated production notes
// as a reference, without adding provenance to the score or sharing other clips.
const mixKey = ({space, echo, cloud, master}) => JSON.stringify([space, echo, cloud, master]);
let referenceMixes;
function mixReference(track) {
  referenceMixes ??= listeningSet.map(song => ({key: mixKey(parseTrack(song.a)), song}));
  const key = mixKey(track);
  const matches = referenceMixes.filter(m => m.key === key);
  if (matches.length !== 1) return;
  const {style, production} = matches[0].song;
  return {style, production};
}

export async function createBrief(score, scope, instruction) {
  if (typeof instruction !== 'string' || !instruction.trim() || instruction.length > 2000)
    throw new RangeError('Describe the edit in 1 to 2,000 characters');
  const p = performanceFor(score);
  const clip = selectedClip(p, scope);
  const {section, part, lane} = scope;
  const s = p.sections[section];
  const start = scope.start ?? s.startBar;
  const bars = scope.end === undefined ? s.bars : scope.end - start;
  const firstBar = start + 1;
  const left = (start - s.startBar) * s.beatsPerBar;
  const right = left + bars * s.beatsPerBar;
  const beat = time => (time - s.start) * s.tempo / 60;
  const chords = s.chords.filter(c => beat(c.end) > left + 1e-6 && beat(c.start) < right - 1e-6)
    .map(c => ({symbol:c.symbol, beat:Math.max(0, Math.round((beat(c.start) - left)*1000)/1000)}));
  const range = scope.start === undefined && !lane ? {} : {firstBar, bars, ...(lane && {lane})};
  const notes = lane ? 'Edit only the named drum lane. Use x for a hit, X for an accent, o for a ghost, and . for a rest.' :
    'Use . for rest and - for hold. Absolute notes include Eb4 and Fs5. Keep the pitch frame at the start. K makes digits scale degrees in the key. Prefix u raises a degree an octave, d lowers it, a accents it.';
  return {
    instruction,
    mixReference: mixReference(p.track),
    instrument: p.parts.find(v => v.id === part && !v.hidden).inst,
    bars, firstBar, tempo: s.tempo, meter: p.track.meter, key: s.keyLabel, chords,
    format: 'Return only the example JSON object. Replace clip with one changed v19 clip and set model to your model ID if known, or omit model. Keep all other fields. Write exactly ' + bars + ' bar(s) separated by commas. Steps divide a bar evenly. ' + notes + ' No score separators.',
    example:{version:range.bars ? 2 : 1, request:crypto.randomUUID(), base:await hash(score), section, part, ...range, clip, model:''}
  };
}

function modelName(model) {
  if (model === undefined || model === '') return null;
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._ /:+@-]{0,95}$/.test(model))
    throw new RangeError('Use a short model name or omit model');
  return model.trim();
}

// A request is ephemeral. Only an accepted score and its attribution enter a project.
export async function propose(score, brief, raw) {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 8192)
    throw new RangeError('Return one JSON object up to 8 KiB');
  const take = JSON.parse(raw);
  const expected = brief?.example;
  const fields = ['version','base','request','section','part'];
  const scoped = expected?.version === 2;
  if (scoped) fields.push('firstBar', 'bars');
  if (scoped && 'lane' in expected) fields.push('lane');
  if (!expected || (!scoped && expected.version !== 1) ||
      typeof expected.request !== 'string' || !expected.request ||
      !take || typeof take !== 'object' ||
      Object.keys(take).some(k => ![...fields,'clip','model'].includes(k)) ||
      fields.some(k => take[k] !== expected[k]) ||
      expected.base !== await hash(score)) throw new RangeError('Take does not match this request, score, part, and bar range');
  const {section, part, clip} = take;
  const scope = {section, part};
  if (scoped) {
    if (!Number.isInteger(take.firstBar) || !Number.isInteger(take.bars) ||
        take.firstBar !== brief.firstBar || take.bars !== brief.bars)
      throw new RangeError('Take does not match the requested bars');
    scope.start = take.firstBar - 1;
    scope.end = scope.start + take.bars;
    if ('lane' in take) scope.lane = take.lane;
  }
  const model = modelName(take.model);
  const current = clipFor(score, scope);
  if (current !== expected.clip || typeof clip !== 'string' || clip === current || clip.length > 4096)
    throw new RangeError('Return a changed clip up to 4,096 characters for the requested part');
  const next = replaceClip(score, {...scope, clip});
  if (scoped && clipFor(next,scope) === current)
    throw new RangeError('Return a changed clip for the requested bars');
  return {score: next, credit: model ? {...scope, model, source:'self-reported'} : null};
}

export function revise(project, result, target) {
  const credits = [];
  let scene;
  for (const c of project.credits) {
    if (c.part !== target.part || c.section !== target.section || c.lane !== target.lane) {
      credits.push(c);
      continue;
    }
    if (target.start === undefined) continue;
    scene ??= performanceFor(project.score).sections[target.section];
    const start = c.start ?? scene.startBar, end = c.end ?? scene.startBar + scene.bars;
    if (target.end <= start || target.start >= end) credits.push(c);
    else {
      if (start < target.start) credits.push({...c, start, end:target.start});
      if (target.end < end) credits.push({...c, start:target.end, end});
    }
  }
  if (result.credit) credits.push(result.credit);
  return openProject(JSON.stringify({version:1, score:result.score, credits}));
}

export function openProject(raw) {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 131072) throw new RangeError('Choose a project under 128 KiB');
  const project = raw.trimStart().startsWith('{') ? JSON.parse(raw) :
    {version:1, score:documentPath(raw).score, credits:[]};
  if (project?.version !== 1 || typeof project.score !== 'string' || !Array.isArray(project.credits))
    throw new RangeError('Use a version 1 Vapor Music project');
  const p = performanceFor(project.score);
  const credits = project.credits.map(c => {
    if (!c || typeof c !== 'object' || !Number.isInteger(c.section) || !p.sections[c.section] || !p.parts.some(v => v.id === c.part)
        || c.source !== 'self-reported' || !modelName(c.model))
      throw new RangeError('Invalid clip credit');
    const {section, part, start, end, lane} = c;
    const credit = {section, part, model:modelName(c.model), source:c.source};
    if ('start' in c || 'end' in c || 'lane' in c) {
      if (!Number.isInteger(start) || !Number.isInteger(end)) throw new RangeError('Invalid clip credit');
      Object.assign(credit, {start, end, ...(lane !== undefined && {lane})});
      try { selectedClip(p,credit); } catch { throw new RangeError('Invalid clip credit'); }
    }
    return credit;
  });
  const clean = {version:1, score:project.score, credits};
  if (new TextEncoder().encode(JSON.stringify(clean)).length > 131072)
    throw new RangeError('The saved project would exceed 128 KiB');
  return clean;
}

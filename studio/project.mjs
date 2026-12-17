// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {listeningSet} from '../examples/listening.mjs';
import {studies} from '../examples/studies.mjs';
import {lanes} from '../track/catalog.mjs';
import {withSound, proposeSound} from './sound-take.mjs';
import {beatAtBar, beatOffsets} from '../track/pulse.mjs';
import {parseTrack} from '../track/parse.mjs';
import {maxVoices, modelName, openProject} from './project-file.mjs';
export {maxVoices, modelName, openProject};
import {clipFor, selectedClip, selectedPedal, replaceClip, replaceClips, performanceFor} from './core.mjs';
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
  const {style, production, source, title} = matches[0].song;
  // The exercise prompts the musician. It isn't an instruction to the agent.
  const {writing, sound} = studies[source.style];
  return {style, production, example: {title, writing, sound}};
}

// The optional read-only parts follow the same bar edges as the requested
// clip, even when another part uses an idiom, a repeat, or a different kit.
function otherParts(p, scope) {
  const {section,start,end} = scope;
  const clips = [];
  for (const {id:part, inst:instrument, kind, hidden} of p.parts) {
    if (hidden) continue;
    for (const lane of kind === 'kit' ? Object.keys(lanes) : [undefined]) {
      if (part === scope.part && lane === scope.lane) continue;
      const clip = selectedClip(p,{section,start,end,part,lane});
      if (!/[^.,_]/.test(clip.replace(/^[KRV]/,''))) continue;
      clips.push({part,instrument,...(lane && {lane}),clip});
    }
  }
  return clips;
}

export function withAccompaniment(p, scope, brief) {
  const start = brief.firstBar - 1;
  const accompaniment = otherParts(p,{...scope,start,end:start+brief.bars});
  return {...brief, accompaniment, format:brief.format +
    ' Use accompaniment to place your notes against the other parts. Leave those parts unchanged.'};
}

const drumFormat = 'On a drum lane, use x for a hit, X for an accent, o for a ghost, and . for a rest. The marks in e08x and l12x play one hit 8 ms early or 12 ms late. Use v001 to v127 on x, r (double), t (triple), or f (flam), as in v094l12x.';
const noteFormat = 'Use . for rest and - for hold. Absolute notes include Eb4 and Fs5. Keep the pitch frame at the start. K makes digits scale degrees in the key. Prefix u raises a degree an octave, d lowers it, a accents it. Use v001 to v127 for velocity instead of an accent. Play a note early or late in ms with e12 or l08, as in v084e12Eb4.';

const sameVoice = (a, b) => a.part === b.part && a.lane === b.lane;

// Extra parts are an explicit grant for the original occurrence and
// bars. A read-only accompaniment never extends it.
function voiceRows(p, main, voices) {
  if (!Array.isArray(voices) || !voices.length || voices.length >= maxVoices)
    throw new RangeError('Choose two to eight parts or drum lanes.');
  const seen = [main];
  return voices.map(v => {
    if (!v || typeof v.part !== 'string' || Object.keys(v).some(k => k !== 'part' && k !== 'lane') ||
        ('lane' in v && typeof v.lane !== 'string') || seen.some(x => sameVoice(x,v)))
      throw new RangeError('Choose each part or drum lane once.');
    const {part, lane} = v;
    const scope = {section:main.section, start:main.firstBar - 1, end:main.firstBar - 1 + main.bars, part,
      ...(lane !== undefined && {lane})};
    const clip = selectedClip(p, scope);
    const instrument = p.parts.find(r => r.id === part && !r.hidden).inst;
    seen.push(scope);
    return {part, ...(lane && {lane}), instrument, clip};
  });
}

export function withVoices(p, brief, voices) {
  const main = brief.example;
  if (main.version !== 2) throw new RangeError('Select whole bars to edit multiple parts.');
  const rows = voiceRows(p, main, voices);
  const example = {...main, version:3, voices:rows};
  const next = {...brief, example};
  if (brief.accompaniment)
    next.accompaniment = brief.accompaniment.filter(r => !rows.some(v => sameVoice(v,r)));
  const targets = [main,...rows];
  next.format = [
    'Return only the example JSON object, up to 8 KiB. Edit clip or the clip fields in voices, or both.',
    'Keep their order. Keep at least one change. Set model to your model ID if known, or omit model.',
    'Keep all other fields. Each clip covers the same ' + main.bars + ' bar(s) separated by commas.',
    'Steps divide a bar evenly. No score separators. Each clip can use up to 4,096 characters.',
    targets.some(v => !v.lane) && noteFormat,
    targets.some(v => v.lane) && drumFormat,
    brief.pedal && 'The pedal belongs to the selected part. Leave it unchanged.',
    next.accompaniment && 'Use accompaniment for context. Leave those parts unchanged.',
  ].filter(Boolean).join(' ');
  return next;
}

export async function createBrief(score, scope, instruction, {withParts=false, voices, sound=false} = {}) {
  if (typeof instruction !== 'string' || !instruction.trim() || instruction.length > 2000)
    throw new RangeError('Describe the edit in 1 to 2,000 characters');
  const p = performanceFor(score);
  if (sound && voices !== undefined) throw new RangeError('Choose a sound or a note edit.');
  if ((sound || voices !== undefined) && scope.start === undefined && scope.end === undefined) {
    const s = p.sections[scope.section];
    if (!s) throw new RangeError('Choose a scene in the arrangement');
    scope = {...scope, start:s.startBar, end:s.startBar+s.bars};
  }
  const clip = selectedClip(p, scope);
  const {section, part, lane} = scope;
  const s = p.sections[section];
  const start = scope.start ?? s.startBar;
  const bars = scope.end === undefined ? s.bars : scope.end - start;
  const firstBar = start + 1;
  const left = beatAtBar(s, start), right = beatAtBar(s, start + bars);
  const chords = s.chords.filter(c => c.endBeat > left + 1e-6 && c.startBeat < right - 1e-6)
    .map(c => ({symbol:c.symbol, beat:Math.max(0, Math.round((c.startBeat - left)*1000)/1000)}));
  const range = scope.start === undefined && !lane ? {} : {firstBar, bars, ...(lane && {lane})};
  const pedal = selectedPedal(p, scope);
  const touch = pedal?.some(bar => /[1-9]/.test(bar))
    ? ' The pedal array describes each bar in equal steps from 0 (up) to 9 (down). Leave the pedal to the player.'
    : '';
  const notes = lane ? 'Edit only the named drum lane. ' + drumFormat : noteFormat;
  const reference = mixReference(p.track);
  const brief = {
    instruction,
    ...(reference && {mixReference:reference}),
    ...(touch && {pedal}),
    ...(s.rubato && {beatOffsetsMs: beatOffsets(s.rubato, start - s.startBar, bars)}),
    instrument: p.parts.find(v => v.id === part && !v.hidden).inst,
    bars, firstBar, tempo: s.tempo, meter: s.meter, key: s.keyLabel, chords,
    format: 'Return only the example JSON object, up to 8 KiB. Replace clip with one changed v19 clip up to 4,096 characters and set model to your model ID if known, or omit model. Keep all other fields. Write exactly ' + bars + ' bar(s) separated by commas. Steps divide a bar evenly. ' + notes + touch + ' No score separators.',
    example:{version:range.bars ? 2 : 1, request:crypto.randomUUID(), base:await hash(score), section, part, ...range, clip, model:''}
  };
  const request = withParts ? withAccompaniment(p,scope,brief) : brief;
  if (sound) return withSound(p,request);
  return voices === undefined ? request : withVoices(p,request,voices);
}

// Check the round trip before handing an example to an agent. The
// sound editor returns its source clip unchanged, so only its complete
// response and request need to fit the byte limits.
export function requestIssue({example}, text) {
  const size = value => new TextEncoder().encode(value).length;
  const sound = example?.version === 4;
  if (example && !sound && [example,...(example.voices ?? [])].some(v => v.clip?.length > 4096))
    return 'Each clip can use up to 4,096 characters. Select fewer bars.';
  if (example && size(JSON.stringify(example)) > 8192)
    return sound ? 'The sound reply would exceed 8 KiB. Choose a shorter scene.'
      : 'The reply would exceed 8 KiB. Select fewer parts or bars.';
  if (size(text) > 131072)
    return 'The request would exceed 128 KiB. Omit the other parts or choose a shorter selection.';
  return '';
}

// A request is ephemeral. Only an accepted score and its attribution enter a project.
export async function propose(score, brief, raw) {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 8192)
    throw new RangeError('Return one JSON object up to 8 KiB');
  let take;
  try { take = JSON.parse(raw); }
  catch { throw new RangeError('Return one valid JSON object for the selected part.'); }
  const expected = brief?.example;
  const fields = ['version','base','request','section','part'];
  const ensemble = expected?.version === 3;
  const sound = expected?.version === 4;
  const scoped = sound || ensemble || expected?.version === 2;
  if (ensemble) fields.push('voices');
  if (scoped) fields.push('firstBar', 'bars');
  if (scoped && 'lane' in expected) fields.push('lane');
  if (!expected || (!scoped && expected.version !== 1) ||
      typeof expected.request !== 'string' || !expected.request ||
      !take || typeof take !== 'object' ||
      Object.keys(take).some(k => ![...fields,'clip','model'].includes(k) && !(sound && k === 'sound')) ||
      fields.some(k => k !== 'voices' && take[k] !== expected[k]) ||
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
  if (sound) {
    if (take.clip !== expected.clip) throw new RangeError('Keep the requested clip unchanged.');
    return proposeSound(score,scope,take.sound,take.clip,model);
  }
  if (ensemble) return arrange(score, scope, expected, take, model);
  const current = clipFor(score, scope);
  if (current !== expected.clip || typeof clip !== 'string' || clip === current || clip.length > 4096)
    throw new RangeError('Return a changed clip up to 4,096 characters for the requested part');
  const next = replaceClip(score, {...scope, clip});
  if (scoped && clipFor(next,scope) === current)
    throw new RangeError('Return a changed clip for the requested bars');
  return {score: next, credit: model ? {...scope, model, source:'self-reported'} : null};
}

// Only the reviewed parts and lanes can change inside these bars.
// Validate the complete reply before offering it for comparison.
function arrange(score, scope, main, take, model) {
  const expected = main.voices, supplied = take.voices;
  const mismatch = () => new RangeError('Keep the requested parts, instruments, and lanes in order.');
  if (!Array.isArray(expected) || !Array.isArray(supplied) || supplied.length !== expected.length ||
      expected.length >= maxVoices || expected.some(v => !v)) throw mismatch();
  const p = performanceFor(score);
  const rows = voiceRows(p, main, expected.map(({part, lane}) => ({part, ...(lane !== undefined && {lane})})));
  const changes = [{scope, clip:take.clip, original:main.clip}];
  if (main.clip !== selectedClip(p,scope)) throw mismatch();
  rows.forEach((row,i) => {
    const original = expected[i], reply = supplied[i];
    if (!reply || Object.keys(reply).some(k => !Object.hasOwn(row,k)) ||
        Object.keys(row).some(k => row[k] !== original[k] || (k !== 'clip' && reply[k] !== row[k])))
      throw mismatch();
    const {part, lane} = row;
    changes.push({
      scope:{section:scope.section, start:scope.start, end:scope.end, part, ...(lane && {lane})},
      clip:reply.clip, original:row.clip,
    });
  });
  const proposed = changes.filter(r => r.clip !== r.original);
  if (proposed.some(r => typeof r.clip !== 'string' || r.clip.length > 4096))
    throw new RangeError('Return clips up to 4,096 characters for the requested parts.');
  if (!proposed.length) throw new RangeError('Change at least one requested clip.');
  const apply = rows => replaceClips(score,rows.map(({scope,clip}) => ({...scope,clip})));
  const next = apply(proposed);
  const edits = proposed.flatMap(({scope,original}) => {
    const clip = selectedClip(next.performance,scope);
    if (clip === original) return [];
    const credit = model ? {...scope,model,source:'self-reported'} : null;
    return [{scope,original,clip,credit}];
  });
  if (!edits.length) throw new RangeError('Change at least one requested clip.');
  return {score:edits.length === proposed.length ? next.score : apply(edits).score, edits};
}

export function revise(project, result, target) {
  if (result.sound) return openProject(JSON.stringify({...project,score:result.score}));
  return reviseBars(project, result, target, [target]);
}

// Only the bars taken from the proposal change hands. Each range is a
// disjoint, ordered interval in the same part, occurrence, and drum lane.
export function reviseBars(project, result, target, ranges) {
  return reviseTogether(project,result.score,[{...result,scope:target,ranges}]);
}

// The final score and its credits become one revision. An intermediate
// set of notes never enters the history or reaches the audio worker.
export function reviseTogether(project, score, steps) {
  let current = project;
  for (const step of steps)
    current = {score:project.score, credits:creditBars(current,step,step.scope,step.ranges)};
  return openProject(JSON.stringify({version:1,score,credits:current.credits}));
}

function creditBars(project, result, target, ranges) {
  const credits = [];
  let scene;
  for (const c of project.credits) {
    if (c.part !== target.part || c.section !== target.section || c.lane !== target.lane) {
      credits.push(c);
      continue;
    }
    if (target.start === undefined) continue;
    scene ??= performanceFor(project.score).sections[target.section];
    let start = c.start ?? scene.startBar;
    const end = c.end ?? scene.startBar + scene.bars;
    for (const range of ranges) {
      if (range.start >= end) break;
      if (range.end <= start) continue;
      if (start < range.start) credits.push({...c, start, end:range.start});
      start = range.end;
    }
    if (start < end) credits.push(start === (c.start ?? scene.startBar) ? c : {...c, start, end});
  }
  if (result.credit) {
    if (target.start === undefined) credits.push(result.credit);
    else for (const {start, end} of ranges) credits.push({...result.credit, start, end});
  }
  if (result.inherited) credits.push(...result.inherited);
  return credits;
}

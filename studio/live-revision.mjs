// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {lanes} from '../track/catalog.mjs';
import {readClip} from '../track/clips.mjs';
import {clipFor, performanceFor, replaceClip, replaceClips, selectedClip} from './core.mjs';
import {propose, reviseTogether} from './project.mjs';
import {rebuildSound, reviewSound, selectSound} from './sound-take.mjs';
import {addTake, sameScope} from './workspace.mjs';

// A tag follows this take through mix edits and Undo. Symbols never go
// into the saved workspace. A later session may use the same slot number.
const reply = Symbol('reply');
const differences = Symbol('changed bars');
export const changedBars = (take) => take?.[differences] ?? [];

export async function replyFor(job, raw) {
  const result = await propose(job.base, job.brief, raw);
  if (result.sound) {
    if (!sameScope(result.scope,job.scope)) throw new RangeError('The selection changed. Review it again.');
    return {scope:result.scope, sound:result.sound};
  }
  if (result.edits) return {edits: result.edits, verified:{base:job.base,score:result.score}};
  return {
    scope: job.scope,
    original: job.brief.example.clip,
    clip: clipFor(result.score, job.scope),
    credit: result.credit,
    verified: {base: job.base, score: result.score},
  };
}

function split(clip) {
  const frame = /^[KRV]/.test(clip) ? clip[0] : '';
  return {frame, bars: clip.slice(frame.length).split(',')};
}

function spans(scope, changed) {
  const ranges = [];
  for (const index of changed) {
    const last = ranges.at(-1);
    if (last?.end === index) last.end++;
    else ranges.push({...scope, start: index, end: index + 1});
  }
  return ranges;
}

// A manual edit or a partial acceptance may combine several authors.
// Copy only credited bars which actually came through from that take.
function inherit(prior, scope, right, changed, priorClip) {
  if (!prior?.credits.length) return [];
  const before = split(priorClip ?? clipFor(prior.score, scope));
  if (before.frame !== right.frame) return [];
  const kept = spans(scope, changed.filter((index) => {
    const i = index - scope.start;
    return before.bars[i] === right.bars[i];
  }));
  const credits = [];
  for (const c of prior.credits) {
    if (c.part !== scope.part || c.section !== scope.section || c.lane !== scope.lane) continue;
    for (const range of kept) {
      const start = Math.max(c.start ?? scope.start, range.start);
      const end = Math.min(c.end ?? scope.end, range.end);
      if (start < end) credits.push({...c, start, end});
    }
  }
  return credits;
}

function plan(source, current, clip, conflicts) {
  if (current === clip) return null;
  const {scope, credit} = source;
  const left = split(current), right = split(clip);
  const changed = right.bars.flatMap((bar, i) =>
    left.frame !== right.frame || bar !== left.bars[i] ? [scope.start + i] : [],
  );
  const ranges = spans(scope, changed);
  // Recheck every edge against the latest score. A tie, a glide, or a
  // voicing that spills into a bar we kept must fail before we offer B.
  const writes = current === source.original || left.frame !== right.frame
    ? [{...scope,clip}]
    : ranges.map(range => {
        const bars = right.bars.slice(range.start - scope.start, range.end - scope.start);
        return {...range,clip:right.frame + bars.join(',')};
      });
  const inherited = inherit(source.prior, scope, right, changed, source.priorClip);
  const pending = changed.filter((i) => conflicts.includes(i) || source.conflicts?.includes(i));
  if (left.frame !== right.frame && pending.length) pending.splice(0, pending.length, scope.start);
  return {scope, ranges, changed, writes, inherited, credit, conflicts:pending};
}

function apply(project, source, current, clip, conflicts) {
  const step = plan(source,current,clip,conflicts);
  return step && combine(project,[step],clip === source.clip && source.verified);
}

// Several independent voices can answer the same request. Resolve each
// against the latest score. Keep a single take and a single Undo step.
function combine(project, steps, verified, proposed) {
  if (!steps.length) return null;
  const score = verified?.base === project.score
    ? verified.score : replaceClips(project.score,steps.flatMap(s=>s.writes),proposed).score;
  const next = reviseTogether(project,score,steps);
  const union = lists => [...new Set(lists.flat())].sort((a,b)=>a-b);
  const conflicts = union(steps.map(step => step.conflicts));
  const edits = steps.map(({scope, conflicts}) => ({scope, ...(conflicts.length && {conflicts})}));
  return {
    scope: edits[0].scope, project:next,
    ...(edits.length > 1 && {edits}),
    [differences]: union(steps.map(step => step.changed)),
    ...(conflicts.length && {conflicts}),
  };
}

function manualSource(project, take) {
  const left = performanceFor(project.score), right = performanceFor(take.project.score);
  function source({scope, conflicts}) {
    return {
      scope, prior:take.project, conflicts,
      original:selectedClip(left,scope),
      priorClip:selectedClip(right,scope),
      clip:selectedClip(right,scope),
    };
  }
  return take.edits ? {edits:take.edits.map(source)} : source(take);
}

// Editing the audible proposal must not accept an unrelated disputed
// bar. Returning that bar to A removes it from the comparison.
export function manualTake(project, scope, clip, audible) {
  if (audible?.sound) throw new RangeError('Return to A or keep the sound before changing notes.');
  if (audible?.edits) {
    const source = manualSource(project,audible);
    const row = source.edits.find(v => sameScope(v.scope, scope));
    if (!row) throw new RangeError('Choose a part in this selection.');
    const score = replaceClip(audible.project.score,{...scope,clip});
    const expanded = clipFor(score,scope);
    if (expanded === row.clip) throw new RangeError('Change a note to try a new take.');
    row.clip = expanded;
    const option = reconcile(project, source);
    if (!option) throw new RangeError('Change a note to try a new take.');
    return {...option,manual:true};
  }
  const score = replaceClip(project.score, {...scope, clip});
  const expanded = clipFor(score, scope);
  const current = clipFor(project.score, scope);
  if (expanded === current || (audible && expanded === clipFor(audible.project.score, scope)))
    throw new RangeError('Change a note to try a new take.');
  const source = {
    scope,
    clip: expanded,
    verified: {base: project.score, score},
    prior: audible?.project,
    conflicts: audible?.conflicts,
  };
  return {...apply(project, source, current, expanded, []), manual: true};
}

// The sent clip, the current clip, and the reply all have expanded bars.
// B incorporates local edits where the agent left the original alone.
// A never changes while the two are compared.
export function reconcile(project, source) {
  if (source.sound) return rebuildSound(project,source);
  const p = performanceFor(project.score);
  const steps = (source.edits ?? [source]).map(edit => merge(p,edit)).filter(Boolean);
  return combine(project,steps,source.verified);
}

function merge(p, source) {
  const {scope, clip, original} = source;
  const current = selectedClip(p,scope);
  if (current === clip) return null;
  const base = split(original),
    a = split(current),
    b = split(clip);
  const conflicts = [];
  if (a.frame !== b.frame) {
    // A pitch frame belongs to the entire clip. Joining bars with
    // different frames would silently transpose the player's notes.
    if (current !== original) conflicts.push(scope.start);
    return plan(source,current,clip,conflicts);
  }
  const bars = b.bars.map((bar, i) => {
    if (bar === a.bars[i] || (a.frame === base.frame && bar === base.bars[i])) return a.bars[i];
    if (a.frame !== base.frame || a.bars[i] !== base.bars[i]) conflicts.push(scope.start + i);
    return bar;
  });
  return plan(source,current,a.frame + bars.join(','),conflicts);
}

// A tie belongs to the attack that started it. A glide can reach back
// across a rest for its pitch, or move the end of the preceding note.
// Cut only where both performances can be separated. A range never
// crosses the reviewed scope. replaceClips checks the performed result.
function linkedBars(a, b, scope, next) {
  const cuts = new Array(a.bars.length + 1).fill(true);
  // A bar that opens with a tie or a glide takes its pitch from whatever
  // sounds before it. In a mix that can be the other take's note, even
  // across bars that rest on this side.
  const opens = new Set(), reach = new Array(a.bars.length).fill(Infinity);
  // A tie at the start of a bar sustains a note only when one take is
  // sounding there. After a rest it holds nothing and links nothing.
  const ties = new Set(), sounding = new Set();
  let tail = Infinity;
  if (!scope.lane) for (const side of [a,b]) {
    // A note from before the range can still be sounding when it starts.
    let attack = -1, open = false, carry = true;
    const {bars} = readClip(side.frame + side.bars.join(','));
    for (let i = 0; i < bars.length; i++) {
      // Either take may supply the bars before this one.
      reach[i] = Math.min(reach[i], Math.max(0, attack));
      if (open || carry) sounding.add(i);
      let first = true, lead = true;
      for (const step of bars[i]) {
        if (step.rest) { open = lead = carry = false; continue; }
        if (step.hold) {
          if (open && attack < i) cuts[i] = false;
          if (first && (lead || side.frame) && i) ties.add(i);
          // A tie with nothing to hold is silent on this side. A glide
          // after it can still be the first note the bar sounds.
          if (!open && !carry && !side.frame) { lead = false; continue; }
        } else {
          const glide = step.notes.some(note => note.glide);
          if (attack >= 0 && attack < i && glide &&
              (open || a.bars[attack] !== b.bars[attack])) cuts.fill(false,attack + 1,i + 1);
          if (first && glide && i) opens.add(i);
          attack = i;
          open = true;
          carry = false;
        }
        first = lead = false;
      }
    }
    tail = Math.min(tail, Math.max(0, attack));
  }
  // A pitch frame voices each note from the ones before it, so keep
  // every leading tie linked there.
  for (const i of ties) if (a.frame || sounding.has(i)) opens.add(i);
  for (const i of opens) {
    const from = reach[i];
    for (let k = from; k < i; k++) if (a.bars[k] !== b.bars[k]) { cuts.fill(false,from + 1,i + 1); break; }
  }
  // The bar after the reviewed range can open the same way. Its tie or
  // glide belongs to the last note either take plays inside the range.
  if (next && tail < a.bars.length - 1 && a.bars.slice(tail).some((bar,k) => bar !== b.bars[tail + k]))
    cuts.fill(false,tail + 1,a.bars.length);
  const groups = [];
  for (let i = 0; i < a.bars.length;) {
    let j = i + 1;
    while (!cuts[j]) j++;
    const left = a.bars.slice(i,j).join(','), right = b.bars.slice(i,j).join(',');
    if (left !== right) groups.push({start:scope.start+i, end:scope.start+j, a:left, b:right});
    i = j;
  }
  return groups;
}

// Report whether the first step that sounds after the range is a tie or
// a glide. Rests in between do not stop a glide from reaching back.
function opensAfter(p, scope) {
  // Bar numbers in a scope count from the start of the arrangement.
  const scene = p.sections[scope.section], last = scene.startBar + scene.bars;
  if (scope.lane || scope.end >= last) return false;
  const clip = split(selectedClip(p,{...scope,start:scope.end,end:last}));
  for (const bar of readClip(clip.frame + clip.bars.join(',')).bars) for (const step of bar) {
    if (step.rest) continue;
    return !!step.hold || step.notes.some(note => note.glide);
  }
  return false;
}

// Single-part proposals and saved takes use the same expanded clips
// as an ensemble. Never infer bar numbers from a compressed repeat.
export function barChoices(left, right, scope) {
  if (scope.start == null || scope.end <= scope.start + 1) return [];
  const a = split(selectedClip(left,scope)), b = split(selectedClip(right,scope));
  return a.frame === b.frame ? linkedBars(a,b,scope,opensAfter(left,scope)) : [];
}

// Use distinct row identifiers when two instruments change the same
// beat. A changed pitch frame remains one indivisible choice.
function choices(option, left, right) {
  return (option.edits ?? [option]).map(({scope,conflicts}, i) => {
    const label = scope.part + (scope.lane ? '.' + scope.lane : '');
    const name = scope.lane ? lanes[scope.lane].name : left.parts.find(p => p.id === scope.part).name;
    const before = selectedClip(left, scope), after = selectedClip(right, scope);
    const a = split(before), b = split(after);
    const groups = a.frame !== b.frame
      ? [{start:scope.start,end:scope.end,a:before,b:after,frame:true}]
      : linkedBars(a,b,scope,opensAfter(left,scope));
    const bars = groups.map(group => ({
      ...group, key:i + '/' + group.start, ...(option.edits && {label,name}),
      conflict:!!conflicts?.some(at => at >= group.start && at < group.end),
    }));
    return {scope, a, b, before, after, bars};
  });
}

function selectVoices(project, option, proposed, voices, useB) {
  if (voices.every(v => v.bars.every(bar => useB.has(bar.key)))) return option;
  const steps = [];
  for (const {scope, a, b, before, after, bars} of voices) {
    const kept = bars.filter(bar => useB.has(bar.key));
    if (!kept.length) continue;
    const approved = [], selected = a.bars.slice();
    for (const {start,end} of kept) for (let i = start; i < end; i++) {
      selected[i-scope.start] = b.bars[i-scope.start];
      approved.push(i);
    }
    const clip = a.frame !== b.frame ? after : a.frame + selected.join(',');
    const step = plan({scope,prior:option.project,priorClip:after},before,clip,[]);
    if (!step) continue;
    // Validate the entire chosen gesture, including unchanged notation
    // such as the destination of a slide. Credit only changed notation.
    if (a.frame === b.frame) step.writes = spans(scope,approved).map(range => ({
      ...range, clip:b.frame + b.bars.slice(range.start-scope.start,range.end-scope.start).join(','),
    }));
    steps.push(step);
  }
  return combine(project,steps,null,proposed);
}

// Open once against the performances already on the roll. Selections
// do not mutate either take, even when another reply joins the queue.
export function prepareReview(project, option, left, right) {
  if (option.sound) return {
    rows:reviewSound(project,option),
    choose:keys => selectSound(project,option,keys),
  };
  const proposed = right ?? performanceFor(option.project.score);
  const voices = choices(option,left ?? performanceFor(project.score),proposed);
  const rows = voices.flatMap(v => v.bars);
  const choose = keys => selectVoices(project,option,proposed,voices,keys);
  if (!option.edits && option.conflicts) {
    // Preserve all uncontested changes. Only ask about shared phrases.
    return {
      rows:rows.filter(r=>r.conflict).map(({start,end,a,b})=>({start,end,a,b})),
      choose:selected => choose(new Set(rows.filter(r=>!r.conflict || selected.has(r.start)).map(r=>r.key))),
    };
  }
  return {rows,choose};
}

export const reviewBars = (project, option) => prepareReview(project,option).rows;
export const resolve = (project, option, useB) => prepareReview(project,option).choose(useB);

// A shared control gesture may erase part or all of a sound proposal.
// Keep slot identity across a collapse and retire the same settings on
// the original reply so accepting the other side cannot revive them.
export function moveTakes(takes, next, move, selected, queued = 0) {
  const alternatives = [];
  let take = 0;
  for (const [i, prior] of takes.entries()) {
    const project = move(prior.project);
    const result = prior.sound ? rebuildSound(next,prior,{edited:project}) : {project};
    if (!result) continue;
    const row = {...prior,...result};
    if (row.sound && row[reply]) row[reply] = {...row[reply],source:{scope:row.scope,sound:row.sound}};
    // A shared slider can erase the last difference between two replies.
    // Keep the selected author's settings, or the waiting one when A plays.
    const match = alternatives.findIndex(t => t.project.score === row.project.score);
    const slot = match < 0 ? alternatives.length : match;
    if (match < 0 || (selected || queued) === i + 1) alternatives[slot] = row;
    if (selected === i + 1) take = slot + 1;
  }
  return {alternatives,take};
}

export function sessionTakes(page, job) {
  return page.takes
    .flatMap((take, i) => (take[reply]?.tag === job.tag ? [i + 1] : []))
    .sort((a, b) => page.takes[b - 1][reply].order - page.takes[a - 1][reply].order);
}

// A reply can match the latest A or a local edit before a slot opens.
export function replyCandidate(book, job, source) {
  const {project, takes} = book.history.at(-1);
  const candidate = reconcile(project, source);
  if (!candidate) {
    // A local change can finish a pending request. Retire that exact
    // reply on retry, leaving it in place if a different reply fails.
    if (job.waiting === source) {
      job.waiting = null;
      throw new RangeError('The oldest reply matches A. Studio removed it from the queue.');
    }
    throw new RangeError('The reply matches A. Ask for another change.');
  }
  if (takes.some((t) => t.manual && t.project.score === candidate.project.score))
    throw new RangeError('The reply matches your own take.');
  return candidate;
}

// A player can have a manual take on one side and the previous reply
// playing on the other. Leave the new reply waiting for a free slot.
export function offerReply(book, job, source, selected, reviewing = 0, outgoing = 0) {
  const candidate = replyCandidate(book, job, source);
  const slot = addTake(book, candidate, selected, [reviewing, outgoing]);
  job.waiting = slot ? null : source;
  if (slot) candidate[reply] = {tag: job.tag, order: ++job.version, source};
  return slot;
}

export function keepWithAlternatives(page, job, take, queued, next = page.takes[take - 1].project) {
  const other = page.takes.find((_, i) => i + 1 !== take);
  if (!other) return [];
  const meta = other[reply];
  // A saved manual edit belongs to the project, even after its session ends.
  const live = job?.tag && meta?.tag === job.tag && (page.takes[take - 1].manual || queued);
  if (!other.manual && !live) return [];
  const source = other.manual ? manualSource(page.project,other) : meta.source;
  const option = reconcile(next, source);
  if (!option) return [];
  if (other.manual) option.manual = true;
  else option[reply] = meta;
  return [option];
}

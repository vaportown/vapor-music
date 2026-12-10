// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {Score} from './score.mjs';

const printed = new WeakMap();
const sustainedPrints = new WeakMap();
const observed = new WeakMap();
const answerPart = (v) => v === 1 || v === 4 || v === 8 || v === 12;
const drumAnchor = (n) => n.voice === 6 && [36, 37, 38, 39].includes(n.pitch) && n.velocity >= 54;

// A chord makes one attack at its played time. Keep swung sixteenths,
// anticipations and ghost notes off the grid when they were written there.
export const rowNames = ['Kit', 'Bass', 'Piano', 'Reply'];
export const sustainedRows = ['Pedal', 'Upper', 'Colour', 'Figure'];
const droneRows = {pedal: 0, fifth: 1, colour: 2};
export function phrasePrint(bar, sustained = bar.atmosphere >= 3) {
  const cache = sustained ? sustainedPrints : printed;
  if (cache.has(bar)) return cache.get(bar);
  const rows = rowNames.map(() => new Map());
  for (const n of bar.notes) {
    const row = sustained ? (droneRows[n.droneRole] ?? 3)
      : n.voice === 6
        ? 0
        : n.voice === 3 || n.voice === 13
          ? 1
          : n.voice === 7
            ? 2
            : answerPart(n.voice)
              ? 3
              : -1;
    if (row < 0) continue;
    const at = Math.round(n.at * 960);
    const strength = (n.velocity / 127) * (!sustained && row === 0 && !drumAnchor(n) ? 0.68 : 1);
    if ((rows[row].get(at)?.strength ?? 0) >= strength) continue;
    rows[row].set(at, {at: n.at / bar.beats, length: n.length / bar.beats, strength, pitch: n.pitch});
  }
  const print = rows.map((r) => Array.from(r.values()).sort((a, b) => a.at - b.at));
  cache.set(bar, print);
  return print;
}

export function observePhrase(bar, following) {
  const cached = observed.get(bar);
  if (cached && cached.following === following) return cached.result;
  const attacks = new Set(),
    anchors = bar.notes.filter(drumAnchor);
  for (const n of bar.notes) if ((answerPart(n.voice) || n.voice === 7) && n.velocity > 42) attacks.add(n.at);
  // Count a simultaneous response only within a short audible window. This
  // tolerates a rolled chord while distinguishing an answering sixteenth.
  const tolerance = Math.min(0.078, (bar.qpm / 60) * 0.039);
  let together = 0;
  for (const at of attacks) if (anchors.some((n) => Math.abs(n.at - at) <= tolerance)) together++;
  // A ghosted pickup into a backbeat and an answer just after it have
  // different functions. The cell's own response direction is stable for
  // sixteen bars. Use a pulse-relative window in simple and compound meter.
  const snares = anchors.filter((n) => n.pitch !== 36),
    step = bar.meter?.[1] === 8 ? 1.5 : 1;
  const answerAfter = bar.rhythm?.response !== 1;
  let replies = 0;
  for (const snare of snares) {
    const inside = Array.from(attacks).some((at) => {
      const delay = (answerAfter ? at - snare.at : snare.at - at) / step;
      return delay >= 0.13 && delay <= 0.59;
    });
    if (inside) replies++;
  }
  const upper = bar.notes.filter(
    (n) => (n.voice === 0 || n.voice === 1 || n.voice === 12) && n.length >= 0.28
  );
  const bed = bar.notes.filter((n) => n.voice >= 9 && n.voice <= 11);
  let rub = 0;
  for (const n of upper)
    for (const p of bed) {
      const gap = Math.abs(n.pitch - p.pitch);
      if (gap !== 1 && gap !== 13) continue;
      const overlap = Math.min(n.at + n.length, p.at + p.length) - Math.max(n.at, p.at);
      if (overlap <= (bar.qpm / 60) * 0.19) continue;
      // A written step out of a suspension can retain its time against the pad.
      const until = n.at + n.length + 0.24;
      let next,
        nextAt = Infinity;
      for (const source of [bar, following]) {
        if (!source) continue;
        const shift = source === bar ? 0 : bar.beats;
        for (const a of source.notes) {
          const at = shift + a.at;
          if (a.voice === n.voice && at > n.at && at <= until && at < nextAt) {
            next = a;
            nextAt = at;
          }
        }
        if (next || until < bar.beats) break;
      }
      if (next && Math.abs(next.pitch - n.pitch) <= 2 && ![1, 13].includes(Math.abs(next.pitch - p.pitch)))
        continue;
      if (!next && !following && until >= bar.beats) continue;
      rub = Math.max(rub, ((overlap / bar.beats) * Math.sqrt(n.velocity * p.velocity)) / 95);
    }
  const result = {
    attacks: attacks.size,
    together,
    anchors: anchors.length,
    snares: snares.length,
    replies,
    rub
  };
  observed.set(bar, {following, result});
  return result;
}

function pocketBounds(bar) {
  // An atmospheric break can let all four players land together. A breakbeat
  // allows more offsets; a ground can quite deliberately double the drummer.
  if (bar.rhythm.quiet || bar.rhythm.restraint) return [0.04, 0.91];
  return (
    {broken: [0.19, 0.62], motor: [0.2, 0.73], ribbon: [0.14, 0.66], reel: [0.23, 0.77], tide: [0.11, 0.72]}[
      bar.rhythm.style
    ] ?? [0.12, 0.75]
  );
}
function figures(profiles) {
  const total = profiles.reduce(
    (a, p) => ({
      attacks: a.attacks + p.attacks,
      together: a.together + p.together,
      anchors: a.anchors + p.anchors,
      rub: a.rub + p.rub,
      snares: a.snares + p.snares,
      replies: a.replies + p.replies
    }),
    {attacks: 0, together: 0, anchors: 0, rub: 0, snares: 0, replies: 0}
  );
  return {
    ...total,
    join: total.together / Math.max(1, total.attacks),
    rub: total.rub / Math.max(1, profiles.length)
  };
}

// The worker rehearses from the score about to be scheduled. History is only
// consulted to build a new movement. At a handoff that decision is reserved
// for the formal planner and this path is skipped altogether.
export function rehearsalContext(score, records, now) {
  const m = score.current;
  if (score.edition >= 17) {
    // Both the public composer and the live worker rehearse from the last
    // committed score. No simulated candidate may write into that movement.
    if (!m || !m.motifFeedback || score.nextMovement || score.requested ||
      score.atmosphere === 4 || m.bar + 2 >= m.design.total) return null;
    return {state: {...score, history: []}, heard: figures([]), motif: m.motifFeedback};
  }
  if (
    score.edition < 3 ||
    !m ||
    score.nextMovement ||
    score.requested ||
    m.bar % 4 !== 0 ||
    m.bar < 4 ||
    m.bar + 4 >= m.design.total
  )
    return null;
  const completed = records.filter((r) => r.bar.movement === m.index && r.end <= now).slice(-4);
  if (completed.length < 2) return null;
  return {
    state: {...score, history: []},
    heard: figures(completed.map((r, i) => observePhrase(r.bar, completed[i + 1]?.bar)))
  };
}

function evaluatePair(pair, heard) {
  const heardNow = figures(pair.map((bar, i) => observePhrase(bar, pair[i + 1]))),
    bounds = pocketBounds(pair[0]);
  const continuity = heard.attacks >= 4 ? 0.22 : 0;
  const joined = heardNow.join * (1 - continuity) + heard.join * continuity;
  const quiet = pair.some((b) => b.rhythm.quiet || b.ballad);
  const low = !pair[0].ballad && heardNow.anchors >= 3 && heardNow.attacks >= 4 ? Math.max(0, bounds[0] - joined) : 0;
  const high = heardNow.anchors >= 3 && heardNow.attacks >= 4 ? Math.max(0, joined - bounds[1]) : 0;
  const rub = Math.max(0, heardNow.rub - 0.13);
  const shape = (quiet ? 0.48 : 1) * (low + high);
  const poised =
    !quiet && !pair[0].rhythm.restraint && !['Phase', 'Cross rhythm', 'Reprise'].includes(pair[0].layer);
  const previousReply = heard.snares ? heard.replies / heard.snares : 0.5;
  const reply =
    poised && heardNow.snares >= 2 && heardNow.attacks >= 4
      ? Math.max(0, 0.5 - ((heardNow.replies / heardNow.snares) * 0.8 + previousReply * 0.2)) * 0.68
      : 0;
  // A second pluck can disappear behind a louder melody or chord attack in
  // its own register. Count those on the performed clock during rehearsal.
  let covered = 0, answering = 0;
  for (const bar of pair) if (bar.edition >= 15 && bar.atmosphere < 3) {
    const foreground = bar.notes.filter(n => [0, 1, 7, 8, 9, 10, 12].includes(n.voice));
    for (const n of bar.notes) if (n.arpHand === 'answer') {
      answering++;
      if (foreground.some(p => Math.abs(p.at - n.at) * 60 / bar.qpm < .085 &&
        Math.abs(p.pitch - n.pitch) < 6 && p.velocity > n.velocity + 7)) covered++;
    }
  }
  const masking = answering >= 3 ? .65 * Math.max(0, covered / answering - .28) : 0;
  const problem = masking > Math.max(shape, rub * .9, reply) ? 'mask' :
    reply > shape && reply > rub * 0.9
      ? 'reply'
      : rub * 0.9 > shape
        ? 'overlap'
        : high > low
          ? 'double'
          : 'apart';
  return {
    cost: shape + rub * 0.9 + reply + masking,
    problem,
    joined: heardNow.join,
    rub: heardNow.rub,
    answers: heardNow.attacks
  };
}
const readings = {
  head: 'Bring back the opening figure',
  vary: 'Develop the repeated figure',
  register: 'Join the phrase across the barline',
  mask: 'Make room for the answering pluck',
  overlap: 'Clear the sustained voices',
  double: 'Leave room for an answer',
  apart: 'Meet the drum accent',
  reply: 'Answer the backbeat'
};

// Inspect the written foreground at its actual attack times. A distant pad,
// a crossing in a different octave and an intentionally silent rest do not
// count as a buried theme. The slots distinguish a large melodic interval
// from a handoff to a new statement of the subject in another register.
export function inspectPhrase(bars) {
  let subjects = 0, answers = 0, masked = 0, leaps = 0;
  let clock = 0;
  const previous = new Map();
  for (const bar of bars) {
    const heads = bar.notes.filter(n => n.motifRole === 'subject' || n.motifRole === 'answer');
    const foreground = bar.notes.filter(n => n.voice !== 6 && n.voice !== 13 && n.voice !== 14 && !n.motifRole);
    for (const n of heads.sort((a, b) => a.at - b.at)) {
      if (n.motifRole === 'subject') subjects++; else answers++;
      if (foreground.some(p => p.voice !== n.voice && Math.abs(n.pitch - p.pitch) <= 5 &&
          Math.abs(p.at - n.at) * 60 / bar.qpm < .075 &&
          p.velocity * (p.mix ?? 1) > n.velocity * (n.mix ?? 1) + 8)) masked++;
      const part = n.motifRole + '/' + n.voice;
      const last = previous.get(part);
      const onset = clock + n.at * 60 / bar.qpm;
      if (last && n.motifIndex === last.index + 1 && onset - last.end < .42 &&
        Math.abs(n.pitch - last.pitch) > 12) leaps++;
      previous.set(part, {index: n.motifIndex, pitch: n.pitch, end: onset + n.length * 60 / bar.qpm});
    }
    clock += bar.beats * 60 / bar.qpm;
  }
  return {subjects, answers, masked, leaps};
}

function weighMotif(first, pair, previous, after) {
  if (!after) return first;
  const {subjects, answers, masked, leaps} = inspectPhrase(pair);
  const attacks = subjects + answers;
  const costs = {
    mask: Math.max(0, masked / Math.max(1, attacks) - .18) * .65,
    register: Math.min(.30, .12 * leaps),
    head: after.stage === 'return' && after.relation !== 'recalled' ? .21 : 0,
    vary: after.stage === 'development' && after.relation === 'recalled' &&
      previous.relation === 'recalled' ? .21 : 0
  };
  const aim = Object.keys(costs).reduce((a,b) => costs[a] >= costs[b] ? a : b);
  return {...first, cost: first.cost + Object.values(costs).reduce((sum, v) => sum + v, 0),
    problem: costs[aim] > first.cost ? aim : first.problem, motifAttacks: attacks};
}
export function rehearsePhrase(context, cue, plan, alternatives, hasTime = () => true) {
  if (!context || !alternatives || !hasTime()) return {plan};
  function audition(p) {
    const trial = Object.assign(Object.create(Score.prototype), structuredClone(context.state));
    const pair = trial.playEntry({mood: cue.mood, tuning: trial.tuning, skip: false, plan: p});
    const first = evaluatePair(pair, context.heard);
    return context.motif ? weighMotif(first, pair, context.motif, trial.current.motifFeedback) : first;
  }
  const first = audition(plan);
  if (first.cost < 0.052) return {plan};
  const primary = first.problem === 'mask' ? ['interplay', 'answer'] :
    first.problem === 'overlap' ? ['a', 'answer'] : ['figure', 'answer'];
  const secondary = first.problem === 'overlap' ? ['b', 'figure'] : ['a', 'figure'];
  let tried = 1,
    selected = plan,
    best = first;
  const options = context.motif ? [
    ['technique', ...(first.problem === 'mask' ? ['interplay'] : ['answer'])],
    ['cadential', ...(['head','vary','register'].includes(first.problem) ? ['technique'] : primary)]
  ] : [primary, secondary];
  for (const keys of options) {
    if (!hasTime()) break;
    const option = {...plan};
    for (const key of keys) if (alternatives[key]) option[key] = alternatives[key];
    if (context.motif && keys.every(k => option[k] === plan[k])) continue;
    const candidate = audition(option);
    tried++;
    // Keep the model's first reading for ties and tiny differences. A quieter
    // candidate still needs an answering voice and cannot introduce a new rub.
    if (
      candidate.cost < best.cost - 0.037 &&
      candidate.rub <= first.rub + 0.045 &&
      (!context.motif || candidate.motifAttacks >= Math.min(2, first.motifAttacks)) &&
      candidate.answers >= Math.min(3, first.answers)
    ) {
      best = candidate;
      selected = option;
    }
  }
  if (tried === 1) return {plan};
  return {
    plan: selected,
    rehearsal: {
      tried,
      changed: selected !== plan,
      aim: readings[first.problem],
      before: +first.cost.toFixed(4),
      after: +best.cost.toFixed(4)
    }
  };
}

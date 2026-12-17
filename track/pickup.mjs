// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A pickup quotes the incoming drummer over two outgoing measures.
// Neither pitched instruments nor a second kick can join the outgoing bass.
// Keep the actual hand accents, ghost notes, swing, and kit from the score.
const tops = new Set(['s','c','r','h','o','p','sh','tb','cl','sn','gu','rd','rb']);
const common = section => section?.meter?.[0] === 4 && section.meter[1] === 4;
const eps = 1e-6;

export function pickupLength(outgoing, incoming) {
  for (const bars of [2, 1, 4]) {
    if (Math.abs(outgoing * bars / (incoming * 2) - 1) <= .08 + eps) return bars;
  }
}

function firstAt(events, from) {
  let lo = 0, hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid].t < from) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function audiblePart(performance, e) {
  const part = performance.parts?.[e.part];
  if (!part || part.hidden) return false;
  const scene = performance.sections[e.section];
  const vol = scene?.params?.[part.id]?.vol ?? part.params?.get?.('vol');
  return !vol || String(vol[0]).split('~').some(n => Number(n) > -36);
}

function player(performance, e) {
  return performance.parts?.[e.part]?.kind === 'kit' && audiblePart(performance, e);
}

// Look for a played phrase, up to eight bars from the entry. A kit can
// enter later than the harmony. Never loop one isolated crash or fill.
export function pickupPhrase(performance, cue) {
  const {events, sections} = performance;
  const length = 240 / cue.incomingBpm;
  const after = cue.incomingAt;
  const before = after + length * 8;
  for (const section of sections) {
    if (section.end <= after + eps) continue;
    if (section.start >= before || !common(section) || section.tempo !== cue.incomingBpm) break;
    const from = Math.max(section.start, after), span = length * cue.pickupBars;
    for (let at = from; at + span <= Math.min(before, section.end) + eps; at += length) {
      const hits = [];
      let slots = 0, previous = -1;
      for (let i = firstAt(events, at - .025); i < events.length; i++) {
        const e = events[i];
        if (e.t >= at + span - .025) break;
        if (e.section !== section.index || !tops.has(e.lane) || !player(performance, e)) continue;
        const offset = Math.max(0, e.t - at);
        if (offset - previous > .025) { slots++; previous = offset; }
        hits.push(e);
        if (hits.length > 256) break;
      }
      if (hits.length > 256 || slots < 4 * cue.pickupBars || hits[0].t > at + .35 * length ||
          hits.at(-1).t < at + span - .36 * length) continue;
      return {section, hits, at, span};
    }
  }
}

export function drumPickup(outgoing, incoming, candidates, first, outro) {
  if (!common(first.section) || incoming.events[0].t > first.at + .14) return;
  const bpm = first.section.tempo;
  const events = outgoing.events;
  for (const {at, section} of candidates) {
    if (!common(section)) continue;
    const bar = 240 / section.tempo, duration = bar * 2;
    const pickupBars = pickupLength(section.tempo, bpm);
    if (!pickupBars || duration > 8 || at + duration > section.end + eps ||
        (outro && Math.abs(at + duration - outgoing.seconds) > eps) ||
        incoming.seconds - first.at < duration) continue;
    const ending = Math.abs(at + duration - section.end) < eps ? section.into : '';
    const previous = Math.abs(at - section.start) < eps ? outgoing.sections[section.index - 1]?.into : '';
    if (/(?:^|\.)(?:drop|stop|cut)\d*(?:\.|$)/.test(ending || '') ||
        /(?:^|\.)(?:drop|stop|cut)\d*(?:\.|$)/.test(previous || '')) continue;
    let strokes = 0;
    for (let i = firstAt(events, at - bar); i < events.length && events[i].t < at + duration; i++) {
      if (events[i].lane && player(outgoing, events[i]) && ++strokes >= 3) break;
    }
    if (strokes < 3) continue;
    const cue = {version:1, strategy:'pickup', at, incomingAt:first.at, duration, pickupBars,
      outgoingSeconds:outgoing.seconds, barSeconds:bar, outgoingBpm:section.tempo, incomingBpm:bpm,
      reason:'Bring in the next drums for two bars, then change bass and harmony on the downbeat'};
    if (pickupPhrase(incoming, cue)) return cue;
  }
}

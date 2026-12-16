// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {formatTrack} from '../track/parse.mjs';
import {excerpt, performanceFor} from './core.mjs';
import {noteChanges} from './arrangement.mjs';

export function pieces(p, start, end) {
  return p.sections
    .filter((s) => s.startBar < end && s.startBar + s.bars > start)
    .map((s) => ({
      section: s.index,
      start: Math.max(start, s.startBar),
      end: Math.min(end, s.startBar + s.bars),
    }));
}

export function barLabel({start, end}) {
  return start + 1 === end ? 'Bar ' + end : 'Bars ' + (start + 1) + '–' + end;
}

export function cueFor(a, b, scope) {
  const s = a.sections[scope.section],
    unit = 60 / s.tempo;
  const left = (scope.start - s.startBar) * s.beatsPerBar;
  const right = (scope.end - s.startBar) * s.beatsPerBar;
  const events = (p) =>
    p.events.filter(
      (e) =>
        e.section === scope.section &&
        !p.parts[e.part].hidden &&
        p.parts[e.part].id === scope.part &&
        (!scope.lane || scope.lane === e.lane) &&
        e.beat >= s.startBeat + left - 1e-6 &&
        e.beat < s.startBeat + right - 1e-6,
    );
  const {added, removed} = noteChanges(events(a), events(b), true);
  const start = s.start + left * unit;
  const first = Math.min(...[...added, ...removed].map((e) => e.t));
  return Number.isFinite(first) ? Math.max(start, first - unit) : start;
}

// Offer alternatives only if the ordinary excerpt check succeeds. Keep
// all edge choices explicit and preserve the sharing scope for every one.
export function nearby(text, {start, end, part = ''}) {
  const results = [];
  for (const [a, b] of [
    [start - 1, end],
    [start, end + 1],
    [start - 1, end + 1],
    [start, end - 1],
    [start + 1, end],
  ]) {
    if (a < 0 || a >= b) continue;
    const choice = {start: a, end: b, part};
    try {
      results.push({...choice, score: excerpt(text, choice)});
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return results;
}

export function gainFor(p, id) {
  return Number(p.parts.find((v) => v.id === id && !v.hidden)?.params.get('vol')?.[0] ?? 0);
}

export function adjustGain(text, id, delta) {
  const {track} = performanceFor(text);
  const part = track.parts.find((v) => v.id === id);
  if (!part || !Number.isInteger(delta)) throw new RangeError('Choose a part and a whole dB step');
  function move(value) {
    return value
      .split('~')
      .map((db) => {
        const next = Number(db) + delta;
        if (!Number.isFinite(next) || next < -60 || next > 18)
          throw new RangeError('Keep the gain between −60 and +18 dB in every scene');
        return next;
      })
      .join('~');
  }
  const setting = part.params.findLast((f) => f.name === 'vol');
  if (setting) setting.args[0] = move(setting.args[0]);
  else part.params.push({name: 'vol', args: [move('0')]});
  for (const scene of track.scenes) {
    for (const f of scene.fields)
      if (f.target === id && f.sub === 'vol' && f.value !== '.') f.value = move(f.value);
  }
  const score = formatTrack(track);
  performanceFor(score);
  return score;
}

export function monitor(score, p, mutes, solo) {
  const muted = p.parts
    .filter((v) => (solo ? v.hidden || v.id !== solo : !v.hidden && mutes.has(v.id)))
    .map((v) => v.index);
  return muted.length ? JSON.stringify({score, muted}) : score;
}

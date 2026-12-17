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

export function mixValue(p, id, word) {
  const part = p.parts.find((v) => v.id === id && !v.hidden);
  return Number(String(part?.params.get(word)?.[0] ?? 0).split('~')[0]);
}

export function gainFor(p, id) {
  return mixValue(p, id, 'vol');
}

// Include both ends of every ramp. One drag shifts the automation but
// must leave each point within the score format's range.
export function mixRange(p, id, word) {
  const setting = p.track.parts.find((v) => v.id === id)?.params.findLast((f) => f.name === word);
  const at = mixValue(p, id, word);
  const amounts = [setting?.args[0] ?? '0'];
  for (const scene of p.track.scenes) {
    for (const f of scene.fields)
      if (f.target === id && f.sub === word && f.value !== '.') amounts.push(f.value);
  }
  const points = amounts.flatMap((amount) => String(amount).split('~').map(Number));
  const [min, max] = word === 'vol' ? [-60, 18] : [-100, 100];
  return {at, min: at + min - Math.min(...points), max: at + max - Math.max(...points)};
}

export function adjustMix(text, id, word, delta) {
  const score = mixDraft(performanceFor(text), id, word, delta);
  performanceFor(score);
  return score;
}

// The editor already has a validated performance for each visible take.
// Copy its score before applying the trim. Project admission validates the
// draft and supplies the next performance in a single pass.
export function mixDraft(p, id, word, delta) {
  const track = structuredClone(p.track);
  const part = track.parts.find((v) => v.id === id);
  if (!part || !['vol', 'pan'].includes(word) || !Number.isInteger(delta))
    throw new RangeError('Choose a part and a whole mixer step');
  const {at, min, max} = mixRange(p, id, word);
  if (!(at + delta >= min && at + delta <= max))
    throw new RangeError(
      word === 'vol'
        ? 'Keep the gain between −60 and +18 dB in every scene'
        : 'Keep the pan between −100 and +100 in every scene',
    );
  const move = (value) =>
    String(value)
      .split('~')
      .map((n) => Number(n) + delta)
      .join('~');
  const setting = part.params.findLast((f) => f.name === word);
  if (setting) setting.args[0] = move(setting.args[0]);
  else part.params.push({name: word, args: [move('0')]});
  for (const scene of track.scenes) {
    for (const f of scene.fields)
      if (f.target === id && f.sub === word && f.value !== '.') f.value = move(f.value);
  }
  return formatTrack(track);
}

export function adjustGain(text, id, delta) {
  return adjustMix(text, id, 'vol', delta);
}

export function monitor(score, p, mutes, solo) {
  const muted = p.parts
    .filter((v) => (solo ? v.hidden || v.id !== solo : !v.hidden && mutes.has(v.id)))
    .map((v) => v.index);
  return muted.length ? JSON.stringify({score, muted}) : score;
}

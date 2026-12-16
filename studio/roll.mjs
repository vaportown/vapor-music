// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {instrument, lanes} from '../track/catalog.mjs';
import {readClip} from '../track/clips.mjs';
import {performanceFor, selectedClip} from './core.mjs';

const order = new WeakMap();
export const editorPerformance = (score) => performanceFor(score, (e, i) => order.set(e, i));

export const laneName = (id) => (id === 'h' ? 'Hat' : lanes[id].name);
const names = ['C', 'Cs', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B'];
export const pitchName = (n) => names[n % 12] + (Math.floor(n / 12) - 1);
function pitch(n) {
  if (!Number.isInteger(n) || n < 12 || n > 119) throw new RangeError('Choose a pitch from C0 to B8');
  return pitchName(n);
}

// The parser supplies the original spelling. Replace steps in reverse so
// multi-character pitches never move another step's character offsets.
export function stepsFor(clip) {
  const {frame, bars} = readClip(clip, 'pitched', undefined, true);
  let at = frame?.length ?? 0;
  const steps = [];
  for (const [bar, group] of bars.entries())
    for (const step of group) {
      while (clip[at] === '_' || clip[at] === ',') at++;
      const word = step.hold ? '-' : step.rest ? '.' : step.notes.map((n) => n.written).join('+');
      if (!clip.startsWith(word, at)) throw new RangeError('Write out empty steps as dots before editing');
      steps.push({...step, bar, word, offset: at});
      at += word.length;
    }
  return steps;
}
function replace(clip, steps, changes) {
  let next = clip;
  for (const [i, value] of [...changes].sort(([a], [b]) => b - a)) {
    const step = steps[i];
    next = next.slice(0, step.offset) + value + next.slice(step.offset + step.word.length);
  }
  return next;
}

export function roll(p, scope) {
  const s = p.sections[scope.section],
    id = p.parts.find((v) => v.id === scope.part && !v.hidden);
  const clip = selectedClip(p, scope);
  const steps = stepsFor(clip);
  const key = (at) => Math.round(at * 1e6);
  const byBeat = new Map(
    steps.map((step, i) => [key((scope.start + step.bar + step.at) * s.beatsPerBar), i]),
  );
  const groups = new Map();
  for (const e of p.events) {
    if (e.part !== id.index || e.section !== s.index) continue;
    const index = byBeat.get(key(e.beat));
    if (index === undefined) continue;
    if (!groups.has(index)) groups.set(index, []);
    groups.get(index).push(e);
  }
  const frame = /^[KRV]/.test(clip)
    ? clip[0]
    : (
        s.params[id.id]?.frame?.[0] ??
        id.params.get('frame')?.[0] ??
        instrument(id.inst).frame
      )?.toUpperCase();
  const notes = [];
  for (const [index, events] of groups) {
    const step = steps[index];
    events.sort((a, b) => order.get(a) - order.get(b));
    const hand = step.notes?.length === 1 && step.notes[0].all;
    const mapped =
      step.notes &&
      !(hand && (step.notes[0].strum < 0 || step.notes[0].next)) &&
      (hand || (!step.notes.some((n) => n.all) && step.notes.length === events.length)) &&
      (events.length === 1 || events.every((e, i) => order.get(e) === i));
    for (const [voice, event] of events.entries()) {
      notes.push({event, index, step: mapped ? step : null, steps, events, voice, hand, frame});
    }
  }
  return notes;
}

function chord(note) {
  const {step, events, frame} = note;
  if (!note.hand) return step.notes.map((n) => n.written);
  const n = step.notes[0];
  const prefix = (n.accent ? 'a' : '') + (n.ghost ? 'g' : '') + (n.glide ? 'p' : '') + (n.short ? 'q' : '');
  // Refer to the remaining fingers by degree so the next chord inherits
  // the same hand. The preview always goes through the outside-note check.
  return events.map((e, i) => prefix + (frame === 'V' && !n.alter && !n.octave ? i + 1 : pitch(e.pitch)));
}

export function stepEdit(clip, note, action, value) {
  const {index, step, steps, voice, events} = note;
  if (!step) throw new RangeError('Use Clip to change a tie across chords');
  const changes = new Map();
  let end = index;
  while (steps[end + 1]?.hold) end++;
  if (action === 'delete' && events.length === 1) {
    for (let i = index; i <= end; i++) changes.set(i, '.');
  } else if (action === 'pitch' || action === 'delete') {
    const words = chord(note);
    if (action === 'delete') words.splice(voice, 1);
    else words[voice] = words[voice].match(/^[udbsagpnq]*/)[0].replace(/[udbsn]/g, '') + pitch(value);
    changes.set(index, words.join('+'));
  } else if (action === 'length') {
    if (value === 1 && steps[end + 1]?.rest) changes.set(end + 1, '-');
    else if (value === -1 && end > index) changes.set(end, '.');
    else throw new RangeError('There is no room to resize this step');
  } else if (action === 'move') {
    if (!Number.isInteger(value) || index + value < 0 || end + value >= steps.length)
      throw new RangeError('Keep this note inside the selection');
    for (let i = index; i <= end; i++) changes.set(i, '.');
    for (let i = index; i <= end; i++) {
      const dest = i + value;
      if ((dest < index || dest > end) && !steps[dest].rest) throw new RangeError('Move to an empty step');
      changes.set(dest, steps[i].word);
    }
  } else throw new RangeError('Choose a note action');
  return replace(clip, steps, changes);
}

export function insertAt(clip, position, n) {
  const bar = Math.floor(position);
  const frame = /^[KRV]/.test(clip) ? clip[0] : '';
  const bars = clip.slice(frame.length).split(',');
  if (bars[bar] === '.') bars[bar] = '.'.repeat(16);
  const text = frame + bars.join(',');
  const steps = stepsFor(text);
  const i = steps.findIndex((s) => s.bar === bar && s.at <= position - bar && position - bar < s.at + s.span);
  if (!steps[i]?.rest) throw new RangeError('Choose an empty step to add a note');
  return replace(text, steps, new Map([[i, pitch(n)]]));
}

export function drumSteps(clip) {
  return clip.split(',').map((bar) => {
    const groups = (bar === '.' ? '.'.repeat(16) : bar).split('_');
    let offset = 0;
    return groups.flatMap((group, i) => {
      const hits = [...group].map((word, j) => ({
        word,
        offset: offset + j,
        at: (i + j / group.length) / groups.length,
        rest: word === '-' || word === '.',
        span: 1 / group.length / groups.length,
      }));
      offset += group.length + 1;
      return hits;
    });
  });
}

export function hitEdit(clip, bar, at, action, delta) {
  const bars = clip.split(','),
    steps = drumSteps(clip)[bar];
  if (!steps?.[at]) throw new RangeError('Choose a step in the drum lane');
  const chars = [...(bars[bar] === '.' ? '.'.repeat(16) : bars[bar])];
  const {word, offset, rest} = steps[at];
  if (action === 'toggle') chars[offset] = rest ? 'x' : '.';
  else if (action === 'accent') chars[offset] = word === 'x' ? 'X' : word === 'X' ? 'o' : 'x';
  else if (action === 'move') {
    const other = steps[at + delta];
    if (rest || !other?.rest) throw new RangeError('Move a hit to an empty step in this bar');
    chars[offset] = '.';
    chars[other.offset] = word;
  } else throw new RangeError('Choose a drum action');
  bars[bar] = chars.join('');
  return bars.join(',');
}

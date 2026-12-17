// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import {performanceFor, selectedClip} from './core.mjs';
import {manualTake} from './live-revision.mjs';
import {articulation} from '../track/clips.mjs';
import {numberArg} from '../track/parse.mjs';
import {beatAtBar, sceneTime} from '../track/pulse.mjs';
import {clamp, noteName} from '../track/theory.mjs';

// Place one line in a selected part. Multi-voice scores and exact MIDI
// remain available even when one clip cannot hold all the attacks.
export function recordedClip(p, scope, take, timing) {
  const original = selectedClip(p, scope);
  const part = p.parts.find(part => part.id === scope.part);
  const kit = part.kind === 'kit';
  if (kit !== (take.kind === 'drums') || (!kit && part.kind !== 'pitched'))
    throw new RangeError(kit ? 'Find drum hits to try them in a kit.' : 'Choose a pitched line and a pitched part.');
  const s = p.sections[scope.section];
  const {bpm, grid} = take.tempo;
  const width = s.beatsPerBar * grid;
  if (!Number.isInteger(width)) throw new RangeError('Choose an even number of steps per beat for this meter.');
  const notes = kit ? take.notes.filter(n => n.lane === scope.lane) : take.notes;
  if (!notes.length) throw new RangeError('No hits in this lane. Try kick, snare, closed hat, or open hat.');
  const offset = (scope.start - s.startBar) * s.beatsPerBar;
  const origin = sceneTime(offset, s, p.track);
  const lag = numberArg((s.params[part.id]?.lag ?? part.params.get('lag'))?.[0], 0);
  const row = Array(width * (scope.end - scope.start)).fill('.');
  const warnings = [];
  let shortened = false, clipped = false;
  for (const [i, note] of notes.entries()) {
    const {pitch, step, steps, velocity} = note;
    if (step >= row.length) throw new RangeError('Select more bars or shorten the recording range.');
    const next = notes[i + 1]?.step ?? row.length;
    if (next === step) throw new RangeError('Two attacks share a step. Try a finer grid or open a new project.');
    // Convert performed time to the destination tempo. Leave human
    // variation, dynamics, and gate in the hands of this part.
    const local = sceneTime(offset + step / grid, s, p.track) - origin;
    const shift = timing === 'played' ? Math.round(1000 * (note.start * bpm / s.tempo - local) - lag) : 0;
    const mark = clamp(shift, -99, 99);
    if (shift !== mark) clipped = true;
    const short = !kit && timing === 'played' && steps === 1 && note.lengthBeats * grid <= .7;
    row[step] = articulation({velocity, offset:mark, short}) + (kit ? 'x' : noteName(pitch));
    if (kit) continue;
    const end = Math.min(step + steps, next, row.length);
    if (end < step + steps) shortened = true;
    row.fill('-', step + 1, end);
  }
  if (shortened) warnings.push('Holds shortened at the next attack or the end of the selection.');
  if (clipped) warnings.push('Some timing shifts reached 99 ms. Try a finer grid.');
  const bars = [];
  for(let i = 0; i < row.length; i += width) bars.push(row.slice(i, i + width).join(''));
  const frame = /^[KRV]/.test(original) ? original[0] : '';
  return {clip:frame + bars.join(','), count:notes.length, warnings};
}

export function planRecording(project, p, scope, take, timing) {
  const {clip, count, warnings} = recordedClip(p,scope,take,timing);
  const candidate = manualTake(project,scope,clip);
  const scene = p.sections[scope.section];
  if (scene.into) {
    // Every transcribed attack carries a written velocity. A fill can replace
    // it with several generated hits, leaving a misleading total on the roll.
    const start = beatAtBar(scene,scope.start), end = beatAtBar(scene,scope.end);
    const part = p.parts.find(v => v.id === scope.part && !v.hidden).index;
    let removed = count, added = 0;
    for (const event of performanceFor(candidate.project.score).events) {
      if (event.section !== scope.section || event.part !== part || event.lane !== scope.lane ||
          event.beat < start - 1e-6 || event.beat >= end - 1e-6) continue;
      if (event.velocity === undefined) added++;
      else removed--;
    }
    const changes = [];
    if (removed) changes.push('removes ' + removed + (removed === 1 ? ' recorded attack' : ' recorded attacks'));
    if (added) changes.push('adds ' + added + (added === 1 ? ' hit' : ' hits'));
    if (changes.length) warnings.push('The scene transition ' + changes.join(' and ') + '.');
  }
  return {candidate, count, warnings};
}

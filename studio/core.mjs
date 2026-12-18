// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {performanceFor} from '../check.mjs';
export {performanceFor};
import {formatKey} from '../track/theory.mjs';
import {formatTrack, resolveScene} from '../track/parse.mjs';
import {instrument, lane} from '../track/catalog.mjs';
import {articulation, readClip, splitBars} from '../track/clips.mjs';
import {expandIdiom, idiomFrame} from '../track/idioms.mjs';
import {barAtBeat, beatAtBar, beatOffsets} from '../track/pulse.mjs';
import {hasDampers, readPedal} from '../track/pedal.mjs';
import {perform, readTiming} from '../track/perform.mjs';

// The CLI can name an entire occurrence. A drag in Studio always supplies
// both bar edges. Keep an invalid drag from falling back to a whole scene.
function selection(p, scope) {
  const {section, part, start, end} = scope;
  const scene = p.sections[section];
  if (!Number.isInteger(section) || !scene) throw new RangeError('Choose a scene in the arrangement');
  const seat = p.parts.find(v => v.id === part && !v.hidden);
  if (!seat) throw new RangeError('Choose a part in the arrangement');
  const kit = seat.kind === 'kit';
  if (kit ? !scope.lane || lane(scope.lane) !== scope.lane : scope.lane !== undefined)
    throw new RangeError('Choose a drum lane for a kit and a part for pitched notes');
  const bounded = 'start' in scope || 'end' in scope;
  if (bounded && (!Number.isInteger(start) || !Number.isInteger(end) || start < scene.startBar
      || start >= end || end > scene.startBar + scene.bars))
    throw new RangeError('Choose whole bars within one scene to edit');
  const from = bounded ? start - scene.startBar : 0;
  const length = bounded ? end - start : scene.bars;
  const fields = resolveScene(p.track, scene.name);
  let value = fields.get(part)?.value ?? '';
  const sub = scope.lane ?? null;
  if (bounded || kit) {
    if (value.startsWith('~')) value = expandIdiom(value.slice(1), idiomFrame(instrument(seat.inst)));
    if (kit) {
      value = typeof value === 'string' ? (sub === 'k' ? value : '') : value[sub] ?? '';
      for (const f of fields.values())
        if (f.target === part && lane(f.sub) === sub) value = f.value;
    }
  }
  // Drum lanes always use a version 2 brief. Expand a whole lane just as
  // an explicit selection of every bar so the reply sees the same clip.
  return {scene, seat, sub, bounded: bounded || kit, from, length, value};
}

const pitchFrame = value => /^[KRV]/.test(value) ? value[0] : '';

/** Read a clip from an already compiled score. Bar ranges include rests and expand repeats. */
export function selectedClip(p, scope) {
  const {scene, seat, bounded, from, length, value} = selection(p, scope);
  if (!bounded) return p.events.some(e => e.section === scene.index && e.part === seat.index) ? value : '';
  const frame = pitchFrame(value);
  // An empty group is one rest in readClip. Give it a written step so the
  // piano roll and drum grid can address that same position.
  return frame + sliceBars(value.slice(frame.length) || '.', from, length)
    .map(bar => bar.split('_').map(group => group || '.').join('_')).join(',');
}

export function clipFor(text, scope) {
  return selectedClip(performanceFor(text), scope);
}

const field = (target, value, sub = null) => ({target, sub, value});
const near = (a, b) => Math.abs(a - b) < 1e-6;
function sameNote(a, b, seconds = 0, beats = 0) {
  return near(a.t - seconds, b.t) && near(a.beat - beats, b.beat) && near(a.d, b.d)
    && near(a.vel, b.vel) && a.pitch === b.pitch && a.lane === b.lane
    && a.glideFrom === b.glideFrom && a.ring === b.ring && a.short === b.short;
}

function sameNotes(before, after, seconds, beats) {
  return before.length === after.length && before.every((a, i) => sameNote(a, after[i], seconds, beats));
}

function spliceClip({scene, value, bounded, from, length}, clip) {
  if (typeof clip !== 'string' || !clip || /[^a-zA-Z0-9+_.~,*-]/.test(clip))
    throw new RangeError('Use only letters, digits, and + _ . ~ , * - in a clip');
  if (!bounded) {
    if (splitBars(clip).length > scene.bars) throw new RangeError('The clip is longer than this scene');
    return clip;
  }
  const frame = pitchFrame(clip);
  const bars = splitBars(clip.slice(frame.length));
  if (bars.length !== length || bars.some(b => !b || b.includes('~')))
    throw new RangeError('Write exactly ' + length + (length === 1 ? ' bar' : ' bars') + ' of notes or rests');
  if (length === scene.bars) return clip;
  const prior = pitchFrame(value);
  if (frame !== prior && /[^.,_-]/.test(value.slice(prior.length)))
    throw new RangeError('Keep the same pitch frame for a partial edit');
  const all = sliceBars(value.slice(prior.length) || '.', 0, scene.bars);
  all.splice(from, length, ...bars);
  return frame + all.join(',');
}

// Use the written beat for membership. Human timing can put an attack just
// before the bar, and a held note or a glide can change across either edge.
function checkOutside(p, next, targets, writtenEnd, proposed) {
  const windows = new Map();
  for (const {scene, seat, sub, from, length} of targets) {
    const left = scene.startBeat + from * scene.beatsPerBar;
    const right = left + length * scene.beatsPerBar;
    if (!windows.has(seat.index)) windows.set(seat.index,[]);
    windows.get(seat.index).push({left,right,sub,bar:scene.startBar+from+length+1});
  }
  const section = targets[0].scene.index;
  function membership(e) {
    if (e.section !== section) return;
    const list = windows.get(e.part);
    if (!list) return;
    for (const row of list) {
      if ((!row.sub || row.sub === e.lane) && e.beat >= row.left - 1e-6 && e.beat < row.right - 1e-6)
        return row;
    }
  }
  const held = (e, row = e && membership(e)) =>
    row && !row.sub && writtenEnd.get(e) > row.right + 1e-6 ? row.bar : 0;
  function outside(e) {
    const row = membership(e);
    return !row || held(e,row);
  }
  const before = p.events.filter(outside), after = next.events.filter(outside);
  if (!near(p.seconds, next.seconds) || p.beats !== next.beats)
    throw new RangeError('This change affects the length of the arrangement');
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const a = before[i], b = after[i];
    if (a && b && a.part === b.part && a.section === b.section && a.word === b.word && a.beat === b.beat
        && a.t === b.t && a.vel === b.vel && a.d === b.d && a.pitch === b.pitch && a.lane === b.lane
        && a.glideFrom === b.glideFrom && a.ring === b.ring && a.short === b.short
        && writtenEnd.get(a) === writtenEnd.get(b)) continue;
    const crossing = held(a) || held(b);
    const note = crossing && !held(a) ? b : a ?? b;
    const seat = p.parts[note.part];
    const where = targets.length > 1 ? seat.id + (note.lane ? '.' + note.lane : '') + ' · ' : '';
    if (crossing && proposed)
      throw new RangeError(where + 'This combination changes a held note in bar ' + crossing +
        ' outside your picks. Try taking the phrase from one side.');
    if (crossing) {
      throw new RangeError(where + 'This edit changes a held note outside the selection in bar ' + crossing +
        '. Include that bar or try another phrase');
    }
    const bar = Math.floor(barAtBeat(p.sections[note.section], note.beat + 1e-6)) + 1;
    const reason = a?.glideFrom !== b?.glideFrom ? 'a glide' :
      a && b && !near(a.d, b.d) ? 'a held note' : 'notes or timing';
    if (proposed)
      throw new RangeError(where + 'This combination changes ' + reason + ' in bar ' + bar +
        ' outside your picks. Try taking the phrase from one side.');
    throw new RangeError(where + 'This edit changes ' + reason + ' outside the selection in bar ' + bar +
      '. Include that bar or try another phrase');
  }
  if (proposed) {
    const picked = proposed.events.filter(membership), result = next.events.filter(membership);
    if (!sameNotes(picked,result) || picked.some((e,i) => e.part !== result[i].part || e.word !== result[i].word))
      throw new RangeError('These bars depend on earlier notes. Include the preceding change or choose the whole take.');
  }
}

// Keep the human timing of each chosen take. A voice has a private
// stream of timing and velocity draws, indexed by the number of attacks.
// A rest consumes none. A chord consumes one pair per finger.
function alignTakes(scene, p, proposed, targets) {
  const parts = new Map();
  for (const {scene:s,seat,sub,from,length} of targets) {
    const params = s.params[seat.id];
    if (Number(params?.human?.[0] ?? seat.params.get('human')?.[0] ?? p.track.human) === 0) continue;
    if (!parts.has(seat)) parts.set(seat,new Map());
    const lanes = parts.get(seat), lane = sub ?? undefined;
    if (!lanes.has(lane)) lanes.set(lane,new Uint8Array(s.bars));
    lanes.get(lane).fill(1,from,from+length);
  }
  const s = targets[0].scene;
  for (const [seat,lanes] of parts) {
    const marks = performance => readTiming(performance.sections[s.index].params[seat.id]?.timing ?? [],seat.kind === 'kit');
    const left = marks(p), right = marks(proposed);
    for (const [lane,take] of lanes) {
      const counts = performance => {
        const hits = new Uint32Array(s.bars);
        for (const e of performance.events)
          if (e.section === s.index && e.part === seat.index && e.lane === lane)
            hits[Math.floor((e.beat - s.startBeat + 1e-6) / s.beatsPerBar)]++;
        return hits;
      };
      const anchors = side => new Map(side.get(lane)?.map(({bar,after})=>[bar,after]));
      const reset = [anchors(left),anchors(right)], hits = [counts(p),counts(proposed)];
      const cursor = [0,0], points = [];
      let total = 0;
      for (let i = 0; i < s.bars; i++) {
        const bar = i+1, side = take[i];
        for (let j = 0; j < 2; j++) cursor[j] = reset[j].get(bar) ?? cursor[j];
        if (total !== cursor[side] || reset[0].has(bar) || reset[side].has(bar))
          points.push({bar, after:cursor[side]});
        for (let j = 0; j < 2; j++) cursor[j] += hits[j][i];
        total = cursor[side];
      }
      left.set(lane,points);
    }
    if ([...left.values()].some(points => points.length)) writeTiming(scene,seat,left);
  }
}

// Add a mark only when the number of attacks before the right edge
// changed. Resolve earlier marks first, including overlapping edits.
function resumeTiming(scene, p, next, {scene: s, seat, sub, from, length, bounded}, corrections) {
  const bar = from + length + 1;
  if (!bounded || bar > s.bars) return false;
  const prior = s.params[seat.id]?.timing ?? [];
  const marks = corrections.get(seat) ?? readTiming(prior, seat.kind === 'kit');
  const lane = sub ?? undefined;
  const points = marks.get(lane) ?? [];
  if (points.some(point => point.bar === bar)) return false;
  const origin = points.findLast(point => point.bar < bar) ?? {bar:1, after:0};
  const left = s.startBeat + (origin.bar - 1) * s.beatsPerBar;
  const right = s.startBeat + (bar - 1) * s.beatsPerBar;
  const count = perf => origin.after + perf.events.filter(e => e.section === s.index && e.part === seat.index
    && e.lane === lane && e.beat >= left - 1e-6 && e.beat < right - 1e-6).length;
  const after = count(p);
  if (after === count(next)) return false;
  points.push({bar, after});
  marks.set(lane, points.sort((a,b) => a.bar-b.bar));
  corrections.set(seat,marks);
  writeTiming(scene,seat,marks);
  return true;
}

function writeTiming(scene,seat,marks) {
  const value = [...marks].flatMap(([id, group]) => group.map(point =>
    (id ? id + '.' : '') + point.bar + '.' + point.after)).join('_');
  const old = scene.fields.findLast(f => f.target === seat.id && f.sub === 'timing');
  if (old) old.value = value;
  else scene.fields.push(field(seat.id, value, 'timing'));
}

// Share the base material when changing one occurrence of a repeated scene.
export function editableScene(track, section) {
  const name = track.form[section];
  let scene = track.scenes.find(s => s.name === name);
  if (track.form.indexOf(name) !== track.form.lastIndexOf(name) || track.scenes.some(s => s.base === name)) {
    const names = new Set(track.scenes.map(s => s.name));
    let n = 1;
    while (names.has('Edit' + n)) n++;
    scene = {name: 'Edit' + n, base: name, fields: []};
    track.scenes.push(scene);
    track.form[section] = scene.name;
  }
  return scene;
}

function pedalRows(scene, seat) {
  return readPedal(scene.params[seat.id]?.pedal ?? seat.params.get('pedal')) ?? ['0'];
}

export function selectedPedal(p, scope) {
  const {scene, seat, from, length} = selection(p, scope);
  if (hasDampers(seat.inst)) return beatOffsets(pedalRows(scene, seat), from, length);
}

export function replacePedal(text, scope, row, link = false) {
  if (typeof row !== 'string' || readPedal([row])?.length !== 1)
    throw new RangeError('Write a pedal pattern with 1 to 24 digits for the bar');
  const p = performanceFor(text);
  const {scene, seat, from, length} = selection(p, scope);
  if (!hasDampers(seat.inst)) throw new RangeError('Choose a piano part to change the pedal');
  const change = editableScene(p.track, scope.section);
  let edited = false;
  for (const part of p.parts) {
    if (part.hidden || !hasDampers(part.inst) || (!link && part !== seat)) continue;
    const bars = beatOffsets(pedalRows(scene,part), 0, scene.bars);
    if (bars.slice(from, from + length).every(v => v === row)) continue;
    const value = compact(bars.fill(row, from, from + length).join(','));
    const old = change.fields.findLast(f => f.target === part.id && f.sub === 'pedal');
    if (old) old.value = value;
    else change.fields.push(field(part.id, value, 'pedal'));
    edited = true;
  }
  if (!edited) return text;
  const result = formatTrack(p.track);
  performanceFor(result);
  return result;
}

/** Change one occurrence, even when its scene is a base or repeats in the form. */
export function replaceClip(text, scope) {
  return replaceClips(text,[scope]).score;
}

// All players enter on the same edit. Validating an intermediate score
// could reject a handoff that briefly leaves every instrument silent.
export function replaceClips(text, scopes, proposed) {
  if (!scopes.length || scopes.some(row => row.section !== scopes[0].section))
    throw new RangeError('Choose edits within one scene.');
  const writtenEnd = new WeakMap();
  const compile = score => performanceFor(score, (event, order, end) => writtenEnd.set(event, end));
  const performance = compile(text), {track} = performance;
  const edits = scopes.map(scope => ({scope, target:selection(performance,scope)}))
    .sort((a,b) => a.target.from - b.target.from);
  const targets = edits.map(edit => edit.target);
  const scene = editableScene(track, scopes[0].section);
  const writes = new Map();
  for (const {scope,target} of edits) {
    const {part} = scope;
    const key = part + '/' + (target.sub ?? '');
    const previous = writes.get(key);
    if (previous) {
      if (previous.end > target.from) throw new RangeError('Choose nonoverlapping edits for each part.');
      target.value = previous.clip;
    }
    const clip = spliceClip(target, scope.clip);
    writes.set(key,{clip,end:target.from + target.length});
    const old = scene.fields.findLast(f => f.target === part &&
      (target.sub ? lane(f.sub) === target.sub : f.sub === null));
    if (old) old.value = clip;
    else scene.fields.push(field(part, clip, target.sub));
  }
  if (proposed) alignTakes(scene,performance,proposed,targets);
  let score = formatTrack(track);
  let next = compile(score);
  try {
    checkOutside(performance, next, targets, writtenEnd, proposed);
  } catch (error) {
    if (proposed) throw error;
    const corrections = new Map();
    for (const target of targets) resumeTiming(scene, performance, next, target, corrections);
    if (!corrections.size) throw error;
    score = formatTrack(track);
    next = compile(score);
    // Never let a timing correction hide a changed tie, glide, or voicing.
    checkOutside(performance, next, targets, writtenEnd);
  }
  return {score, performance:next};
}

// A player can lead a downbeat or let the previous note run late. Compare
// both scores on the written grid so clipping a negative lag at time zero
// does not turn that attack into a tie. The excerpt retains both controls.
function grid(performance) {
  const {track} = performance;
  const timing = name => name === 'human' || name === 'lag';
  const fixed = p => !timing(p.name);
  if (!track.human && !performance.events.some(e => e.offset) && track.parts.every(p => p.params.every(fixed))
      && track.scenes.every(s => s.fields.every(f => !timing(f.sub)))) return performance;
  return perform({...track, human: 0,
    parts: track.parts.map(p => ({...p, params: p.params.filter(fixed)})),
    scenes: track.scenes.map(s => ({...s, fields: s.fields.filter(f => !timing(f.sub))}))}, {writtenTiming: true});
}

function sliceBars(value, from, length) {
  const bars = splitBars(value);
  return Array.from({length}, (_, i) => bars[(from + i) % bars.length]);
}

// A short clip repeats through the scene. Preserve its phase at the new start.
function compact(clip) {
  const frame = /^[KRV]/.test(clip) ? clip[0] : '';
  const bars = clip.slice(frame.length).split(',');
  for (let n = 1; n < bars.length; n++) {
    if (bars.every((bar, i) => bar === bars[i % n])) return frame + bars.slice(0, n).join(',');
  }
  return clip;
}

function chordSlice(chords, section, from, length) {
  const bars = sliceBars(chords, from, length);
  // A tie at the cut needs the chord that sounded on that downbeat.
  if (/^-(?:\.|$)/.test(bars[0])) {
    const beat = beatAtBar(section, section.startBar + from);
    const held = section.chords.findLast(c => c.startBeat <= beat + 1e-6);
    bars[0] = held.symbol + bars[0].slice(1);
  }
  return bars.join(',');
}

/** Carry the selected harmony into a new score, even for a drum take. */
export function selectedHarmony(performance, scope) {
  const {scene, from, length} = selection(performance, scope);
  const chords = resolveScene(performance.track, scene.name).get('chords')?.value;
  const key = formatKey(scene.key);
  return chords && chords !== '.' ? {key, chords:chordSlice(chords, scene, from, length)} : {key};
}

function sliceScene(track, section, from, length, parts) {
  const source = resolveScene(track, section.name), fields = [];
  // The mixer edits the last beat or the second half of a fade. These
  // changes need a separate check because they can leave every note intact.
  const remaining = section.bars - from - length;
  for (const word of section.into?.split('.') ?? []) {
    if ((word === 'fade' && remaining * 2 < section.bars)
        || (/^(?:chop|brake|cut|stop|drop)\d*$/.test(word) && remaining * section.beatsPerBar < 1))
      throw new RangeError('Choose bars before the scene transition');
  }
  for (const word of ['key', 'tempo', 'energy', 'bars.meter']) if (source.has(word)) fields.push(source.get(word));
  if (section.rubato) {
    const bars = beatOffsets(section.rubato, from, Math.min(length, section.rubato.length));
    fields.push(field('tempo', bars.map(row => row.slice(1).join('_')).join(','), 'rubato'));
  }
  const chords = source.get('chords')?.value;
  if (chords && chords !== '.' && parts.some(p => instrument(p.inst).kind !== 'kit')) {
    fields.push(field('chords', chordSlice(chords, section, from, length)));
  } else fields.push(field('bars', String(length)));

  for (const {id, inst} of parts) {
    const entry = instrument(inst), kit = entry.kind === 'kit';
    let value = source.get(id)?.value;
    if (value?.startsWith('~')) value = expandIdiom(value.slice(1), idiomFrame(entry));
    // Freeze just the selected pedal bars, including a pattern on the part.
    const pedal = section.params[id]?.pedal ?? track.parts.find(p => p.id === id).params.findLast(a => a.name === 'pedal')?.args;
    if (pedal) {
      const bars = pedal[0].split(',');
      fields.push(field(id, beatOffsets(bars, from, Math.min(length, bars.length)).join(','), 'pedal'));
    }
    const clips = new Map();
    if (kit && value) {
      for (const [sub, notes] of Object.entries(typeof value === 'string' ? {k: value} : value)) clips.set(sub, notes);
    } else if (value) clips.set(null, value);
    for (const f of source.values()) {
      // Excerpts start a new form and regenerate their own human timing.
      // Original attack counts would disclose material before the cut.
      if (f.target !== id || !f.sub || f.sub === 'words' || f.sub === 'timing' || (!kit && f.sub === 'pedal')) continue;
      if (kit && lane(f.sub)) clips.set(lane(f.sub), f.value);
      else fields.push(f);
    }
    for (const [sub, body] of clips) {
      const frame = !kit && /^[KRV]/.test(body) ? body[0] : '';
      const notes = sliceBars(body.slice(frame.length), from, length).join(',');
      if (/[^.,_\-]/.test(notes)) fields.push(field(id, compact(frame + notes), sub));
    }
  }
  return fields;
}

const pitchNames = ['C', 'Cs', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B'];
function absolute(note, pitch) {
  return articulation(note)
    + pitchNames[pitch % 12] + (Math.floor(pitch / 12) - 1);
}

const unsupported = 'These notes depend on the surrounding bars. Extend the selection or choose another part';
// Removing preceding bars or another instrument can change the hand assigned to
// a chord. Keep step subdivisions and articulation, pinning only the pitches.
function freeze(bars, events) {
  let cursor = 0;
  const result = bars.map(bar => bar.split('_').map(group => {
    return readClip(group).bars[0].map(step => {
      if (step.hold) return '-';
      if (step.rest) return '.';
      const first = cursor;
      if (!events[first]) throw new RangeError(unsupported);
      while (events[cursor]?.beat === events[first].beat) cursor++;
      if (step.notes.length !== 1 && step.notes.length !== cursor - first) throw new RangeError(unsupported);
      return events.slice(first, cursor).map((e, i) => absolute(step.notes[i] ?? step.notes[0], e.pitch)).join('+');
    }).join('');
  }).join('_')).join(',');
  if (cursor !== events.length) throw new RangeError(unsupported);
  return result;
}

/** Share a zero-based half-open bar range as an independent playable v19 score. */
export function excerpt(text, {start, end, part = ''}) {
  const source = performanceFor(text), {track} = source;
  const p = grid(source), last = p.sections.at(-1);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end || end > last.startBar + last.bars)
    throw new RangeError('Choose one or more whole bars in the arrangement');
  if (part !== '' && !track.parts.some(r => r.id === part)) throw new RangeError('Choose a part in the arrangement');
  const sections = p.sections.filter(s => s.startBar < end && s.startBar + s.bars > start);
  const beats = beatAtBar(sections[0], start), right = beatAtBar(sections.at(-1), end);
  const seconds = sections[0].start + (beats - sections[0].startBeat) * 60 / sections[0].tempo;
  const events = new Map();
  for (const e of p.events) {
    const {id, hidden} = p.parts[e.part];
    // An effect can share the name of a written part. Never include it in
    // a solo. The note comparison below also checks fills on a written kit.
    if (e.beat >= right - 1e-6 || (part && (id !== part || hidden))) continue;
    if (hidden && e.t + e.d > seconds + 1e-6) throw new RangeError('Choose bars without a transition effect');
    if (e.beat < beats - 1e-6) {
      if (e.t + e.d > seconds + 1e-6) throw new RangeError(unsupported);
      continue;
    }
    if (!events.has(id)) events.set(id, []);
    events.get(id).push(e);
  }
  const parts = track.parts.filter(r => events.has(r.id)).map(r => ({...r, params: r.params.filter(a => a.name !== 'words' && a.name !== 'pedal')}));
  if (!parts.length) throw new RangeError('The selection is silent');
  const scenes = sections.map((s, i) => {
    const from = Math.max(0, start - s.startBar), length = Math.min(s.bars, end - s.startBar) - from;
    return {name: 'S' + (i + 1), base: null, fields: sliceScene(track, s, from, length, parts)};
  });
  const selection = {...track, title: 'Excerpt', by: '', auto: [{name: 'off', args: []}],
    parts, scenes, form: scenes.map(s => s.name)};
  // A frozen hand can affect the voicings of parts seated after it. Each pass
  // fixes at least one more part or refuses to export a different performance.
  const fixed = new Set();
  for (;;) {
    const result = formatTrack(selection), q = grid(performanceFor(result));
    let changed = false;
    for (const {id, index, kind} of q.parts) {
      const original = events.get(id), played = q.events.filter(e => e.part === index);
      if (sameNotes(original, played, seconds, beats)) continue;
      if (kind === 'kit' || fixed.has(id)) throw new RangeError(unsupported);
      scenes.forEach((scene, i) => {
        const clip = scene.fields.find(f => f.target === id && f.sub === null);
        if (!clip) return;
        const bars = sliceBars(clip.value.replace(/^[KRV]/, ''), 0, q.sections[i].bars);
        clip.value = compact(freeze(bars, original.filter(e => e.section === sections[i].index)));
      });
      changed = true;
      fixed.add(id);
    }
    if (!changed) return result;
  }
}

// Apply this limit to the canonical project, including attributions,
// before offering a version that could not be opened again.
export function sizedProject(project) {
  if (new TextEncoder().encode(JSON.stringify(project)).length > 131072)
    throw new RangeError('The saved project would exceed 128 KiB');
  return project;
}

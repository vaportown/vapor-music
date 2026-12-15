// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {check} from '../check.mjs';
import {formatTrack, resolveScene} from '../track/parse.mjs';
import {instrument, lane} from '../track/catalog.mjs';
import {readClip, splitBars} from '../track/clips.mjs';
import {expandIdiom, idiomFrame} from '../track/idioms.mjs';
import {perform} from '../track/perform.mjs';

export function performanceFor(score) {
  if (typeof score !== 'string' || score.length > 65536 || !/^v19[./]/.test(score) || /[%?#\s]/.test(score))
    throw new RangeError('Open a compact v19 score up to 64 KiB');
  const {performance: p, warnings} = check(score);
  if (warnings.length) throw new RangeError(warnings[0]);
  if (!p.events.length || p.seconds > 240 || p.events.length > 20000 || p.sections.length > 128)
    throw new RangeError('Use a score with music, up to four minutes, 128 scenes, and 20,000 notes');
  return p;
}

function target(track, section, part) {
  if (!Number.isInteger(section) || !track.form[section]) throw new RangeError('Choose a scene in the arrangement');
  const seat = track.parts.find(p => p.id === part);
  if (!seat || instrument(seat.inst).kind === 'kit') throw new RangeError('Choose a part other than a drum kit');
  return track.form[section];
}

/** Read an effective clip at a zero-based occurrence, including its pitch frame. */
export function clipFor(text, {section, part}) {
  const performance = performanceFor(text), {track} = performance;
  const name = target(track, section, part);
  if (!performance.events.some(e => e.section === section && performance.parts[e.part].id === part)) return '';
  return resolveScene(track, name).get(part)?.value ?? '';
}

const field = (target, value, sub = null) => ({target, sub, value});
const near = (a, b) => Math.abs(a - b) < 1e-6;
function sameNotes(before, after, seconds = 0, beats = 0) {
  return before.length === after.length && before.every((a, i) => {
    const b = after[i];
    return near(a.t - seconds, b.t) && near(a.beat - beats, b.beat) && near(a.d, b.d)
      && near(a.vel, b.vel) && a.pitch === b.pitch && a.lane === b.lane
      && a.glideFrom === b.glideFrom && a.ring === b.ring;
  });
}

/** Change one occurrence, even when its scene is a base or repeats in the form. */
export function replaceClip(text, {section, part, clip}) {
  const performance = performanceFor(text), {track} = performance;
  const name = target(track, section, part);
  if (typeof clip !== 'string' || !clip || /[^a-zA-Z0-9+_.~,*-]/.test(clip))
    throw new RangeError('Supply one clip without score separators');
  if (splitBars(clip).length > performance.sections[section].bars)
    throw new RangeError('The clip is longer than this scene');
  let scene = track.scenes.find(s => s.name === name);
  if (track.form.indexOf(name) !== track.form.lastIndexOf(name) || track.scenes.some(s => s.base === name)) {
    const names = new Set(track.scenes.map(s => s.name));
    let n = 1;
    while (names.has('Edit' + n)) n++;
    scene = {name: 'Edit' + n, base: name, fields: []};
    track.scenes.push(scene);
    track.form[section] = scene.name;
  }
  const old = scene.fields.findLast(f => f.target === part && f.sub === null);
  if (old) old.value = clip;
  else scene.fields.push(field(part, clip));
  const changed = formatTrack(track);
  const next = performanceFor(changed);
  const outside = p => p.events.filter(e => e.section !== section || p.parts[e.part].id !== part);
  const before = outside(performance), after = outside(next);
  if (!near(performance.seconds, next.seconds) || !sameNotes(before, after)
      || before.some((e, i) => e.part !== after[i].part || e.section !== after[i].section || e.word !== after[i].word))
    throw new RangeError('This change affects notes or timing outside the chosen clip');
  return changed;
}

// Humanization uses a random stream per occurrence. Compare the written performance
// on the grid, then let the excerpt regenerate that timing from its own form.
function grid(performance) {
  const {track} = performance;
  const fixed = p => p.name !== 'human';
  if (!track.human && track.parts.every(p => p.params.every(fixed))
      && track.scenes.every(s => s.fields.every(f => f.sub !== 'human'))) return performance;
  return perform({...track, human: 0,
    parts: track.parts.map(p => ({...p, params: p.params.filter(fixed)})),
    scenes: track.scenes.map(s => ({...s, fields: s.fields.filter(f => f.sub !== 'human')}))});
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
  for (const word of ['key', 'tempo', 'energy']) if (source.has(word)) fields.push(source.get(word));
  const chords = source.get('chords')?.value;
  if (chords && chords !== '.' && parts.some(p => instrument(p.inst).kind !== 'kit')) {
    const bars = sliceBars(chords, from, length);
    // A tie at the cut needs the harmony that sounded on that downbeat.
    if (from && /^-(?:\.|$)/.test(bars[0])) {
      const time = section.start + from * section.beatsPerBar * 60 / section.tempo;
      const held = section.chords.findLast(c => c.start <= time + 1e-6);
      bars[0] = held.symbol + bars[0].slice(1);
    }
    fields.push(field('chords', bars.join(',')));
  } else fields.push(field('bars', String(length)));

  for (const {id, inst} of parts) {
    const entry = instrument(inst), kit = entry.kind === 'kit';
    let value = source.get(id)?.value;
    if (value?.startsWith('~')) value = expandIdiom(value.slice(1), idiomFrame(entry));
    const clips = new Map();
    if (kit && value) {
      for (const [sub, notes] of Object.entries(typeof value === 'string' ? {k: value} : value)) clips.set(sub, notes);
    } else if (value) clips.set(null, value);
    for (const f of source.values()) {
      if (f.target !== id || !f.sub || f.sub === 'words') continue;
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
  return (note.accent ? 'a' : '') + (note.ghost ? 'g' : '') + (note.glide ? 'p' : '') + (note.short ? 'q' : '')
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
  const bq = last.beatsPerBar, beats = bq * start;
  const sections = p.sections.filter(s => s.startBar < end && s.startBar + s.bars > start);
  const seconds = sections[0].start + (beats - sections[0].startBeat) * 60 / sections[0].tempo;
  const events = new Map();
  for (const e of p.events) {
    const {id, hidden} = p.parts[e.part];
    // An effect can share the name of a written part. Never include it in
    // a solo. The note comparison below also checks fills on a written kit.
    if (e.beat >= end * bq - 1e-6 || (part && (id !== part || hidden))) continue;
    if (hidden && e.t + e.d > seconds + 1e-6) throw new RangeError('Choose bars without a transition effect');
    if (e.beat < beats - 1e-6) {
      if (e.t + e.d > seconds + 1e-6) throw new RangeError(unsupported);
      continue;
    }
    if (!events.has(id)) events.set(id, []);
    events.get(id).push(e);
  }
  const parts = track.parts.filter(r => events.has(r.id)).map(r => ({...r, params: r.params.filter(a => a.name !== 'words')}));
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

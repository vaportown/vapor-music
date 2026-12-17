// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {performanceFor, selectedClip, sizedProject} from './core.mjs';
import {applySettings, sceneSound} from './sound.mjs';

const same = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1]);

// There is one set of controls per instrument and occurrence. The
// selected lane of a kit supplies read-only musical context.
export function soundControls(p, scope) {
  const s = p.sections[scope.section];
  if (!s || scope.start !== s.startBar || scope.end !== s.startBar + s.bars)
    throw new RangeError('Choose the whole scene to ask for a sound.');
  const {room, controls} = sceneSound(p, scope);
  return {room, controls: controls.map(({word, label, min, max, start, end, sweep}) => ({
    word, label, min, max, sweep, current: start === end ? start : [start, end],
  }))};
}

export function withSound(p, brief) {
  const main = brief.example;
  if (main.version !== 2) throw new RangeError('Request a sound for one instrument in a whole scene.');
  const start = main.firstBar - 1;
  const state = soundControls(p, {...main, start, end:start + main.bars});
  const format = [
    'Return only the example JSON object, up to 8 KiB. Keep the clip and identifiers unchanged.',
    'Put one to eight changes in sound, keyed by word from controls. Use whole numbers within min and max.',
    'For sweep controls you can give a pair [start, end] for the scene. For example, {"rev":[16,38]}.',
    main.lane && 'Sound changes affect the entire kit. Leave every lane unchanged.',
    'Leave the notes, other instruments, and shared mix unchanged. Set model to your model ID if known, or omit model.',
  ].filter(Boolean).join(' ');
  return {...brief, ...state, format, example:{...main, version:4, sound:{}}};
}

function values(control, value) {
  const valid = n => Number.isInteger(n) && n >= control.min && n <= control.max;
  if (valid(value)) return value;
  if (control.sweep && Array.isArray(value) && value.length === 2 && valid(value[0]) && valid(value[1]))
    return value[0] === value[1] ? value[0] : value;
  throw new RangeError('Check the range and sweep for ' + control.label + '.');
}

function write(score, scope, changes, performance, saved) {
  const next = applySettings(score, scope, changes.map(({word, value}) => ({
    word, values: Array.isArray(value) ? value : [value],
  })), performance);
  // During restore the slot has already been validated as a project.
  // Only its exact score can use that result.
  if (saved) {
    if (saved.score !== next) throw new RangeError('Sound take contains other edits');
  } else performanceFor(next);
  return next;
}

// Recompute permissions from the sounding instrument. An edited brief
// cannot introduce a bus, a new part, or an unsupported parameter.
export function proposeSound(score, scope, input, clip, model) {
  const p = performanceFor(score);
  if (selectedClip(p,scope) !== clip) throw new RangeError('Keep the requested clip unchanged.');
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      !Object.keys(input).length || Object.keys(input).length > 8)
    throw new RangeError('Return one to eight sound controls.');
  const {controls} = soundControls(p,scope);
  const changes = [];
  for (const [word, raw] of Object.entries(input)) {
    const control = controls.find(c => c.word === word);
    if (!control) throw new RangeError('Choose controls from the instrument in the request.');
    const value = values(control,raw);
    if (!same(control.current,value)) changes.push({word, original:control.current, value});
  }
  if (!changes.length) throw new RangeError('Change at least one sound control.');
  return {scope, score:write(score,scope,changes,p), sound:{changes, ...(model && {model})}, credit:null};
}

// Rebuild the alternative from the latest A. This leaves local notes,
// shifts on the faders, and other settings in both versions. For a
// gesture applied to all takes, retire a setting that the player replaced.
export function rebuildSound(project, {scope, sound}, {edited, base, saved} = {}) {
  const p = base ?? performanceFor(project.score);
  const left = soundControls(p,scope).controls;
  const right = edited && soundControls(performanceFor(edited.score),scope).controls;
  const seen = new Set();
  if (!Array.isArray(sound?.changes) || !sound.changes.length || sound.changes.length > 8)
    throw new RangeError('Use one to eight changes to the instrument.');
  const changes = [];
  for (const row of sound.changes) {
    const {word, original, value} = row;
    const control = left.find(c=>c.word === word);
    if (!control || seen.has(word) || same(values(control,original),values(control,value)))
      throw new RangeError('Use distinct controls from this instrument.');
    seen.add(word);
    if (right && same(control.current,right.find(c=>c.word===word).current)) continue;
    if (!same(control.current,value)) changes.push({word, original, value});
  }
  if (!changes.length) return null;
  const score = write(project.score,scope,changes,p,saved);
  const next = sizedProject({...project,score});
  return {scope, project:next, sound:{changes,...(sound.model && {model:sound.model})}};
}

const display = value => Array.isArray(value) ? value.join(' → ') : String(value);

export function reviewSound(project, take) {
  const {changes} = take.sound;
  const {start,end} = take.scope;
  const {controls} = soundControls(performanceFor(project.score),take.scope);
  return changes.map(({word,original,value}) => {
    const {label,current} = controls.find(c=>c.word===word);
    return {name:label, key:word, start,end, a:display(current), b:display(value),
      conflict:!same(current,original)};
  });
}

export function selectSound(project, take, selected) {
  const changes = take.sound.changes.filter(row => selected.has(row.word));
  if (changes.length === take.sound.changes.length) return take;
  if (!changes.length) return null;
  return rebuildSound(project,{scope:take.scope,sound:{...take.sound,changes}});
}

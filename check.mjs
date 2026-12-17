// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseTrack, resolveScene, sceneWords, sceneParameter} from './track/parse.mjs';
import {editLimits, perform, performWords, readTiming, transitionWords} from './track/perform.mjs';
import {hasDampers, readPedal} from './track/pedal.mjs';
import {instrument, lane} from './track/catalog.mjs';
import {insertOrder, spaces, busWords, divisionBeats} from './audio/fx.mjs';
import {hasTake, sampleBindings} from './audio/sources.mjs';
import {shapers, shaperChanges} from './audio/patches.mjs';
import {readTuning} from './audio/acoustic-tuning.mjs';

// Checking a score: everything a writer who cannot hear it would want to be
// told. A score with mistakes still plays (unknown words are skipped), so the
// warnings are the feedback loop; each says where it is and what was meant.

const effectWords = insertOrder.map(e => e.name);
const partWords = [...effectWords, ...Object.keys(shapers), ...Object.keys(performWords)];

function distance(a, b) {
  const row = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1)); last = keep; }
  }
  return row[b.length];
}
/** The known word closest to a mistyped one, or '' when nothing is close. */
export function nearest(word, known) {
  let best = '', score = Infinity;
  for (const k of known) { const d = distance(word, k); if (d < score) { best = k; score = d; } }
  return score <= Math.max(1, Math.floor(word.length / 3)) ? best : '';
}
const meant = (word, known) => { const guess = nearest(word, known); return guess ? '; did you mean ' + guess + '?' : ''; };

// What to reach for when an instrument has no such control of its own.
const instead = word => word === 'cut' || word === 'res' || word === 'env' ? '; lp and hp filter any instrument'
  : word === 'det' || word === 'uni' ? '; cho thickens any instrument' : word === 'vib' ? '; wow bends any instrument' : '; that instrument has no such control';

/** Warnings about words a score uses that the language does not have. */
export function lint(track, options, performance) {
  if (typeof track === 'string') track = parseTrack(track, options);
  if (options?.samples !== undefined) performance ??= perform(track, options);
  const bindings = sampleBindings(performance, options?.samples);
  const warnings = [], warn = (message, where) => {
    if (!warnings.includes(message)) { warnings.push(message); options?.onWarning?.(message, where); }
  };
  const transitions = Object.keys(transitionWords);
  const checkPedal = (seat, args, where) => {
    if (!hasDampers(seat?.id)) warn('Use pedal with piano or upright', where);
    else if (!readPedal(args)) warn('Write 1 to 24 pedal digits per bar, up to 256 bars separated by commas', where);
  };
  const checkTuning = (args, label, where) => {
    if (!readTuning(args)) warn('Use 12 integer offsets in cents from -100 to 100, separated by underscores, for ' + label, where);
  };
  const checkWords = (seat, args, where) => {
    if (seat?.id !== 'emma') return warn('Use words with the emma instrument', where);
    const bound = bindings?.has(where.part ?? where.field?.target);
    const unknown = args.join('_').split(',').find(word =>
      !/^[a-z]{1,24}$/.test(word) || (!bound && options?.voiceBank && !options.voiceBank.words.includes(word)));
    if (!args.length || unknown !== undefined) {
      if (bound) return warn('Use 1 to 24 lowercase letters per word', where);
      warn('The sine guide plays for “' + (unknown ?? '') + '”. Use a lowercase label from the local bank', where);
    }
  };
  for (const [bus, words] of Object.entries(busWords)) for (const {name, args} of track[bus] ?? []) {
    if (words.includes(name)) {
      const head = args.length ? String(args[0]).split('~')[0] : '';
      if (!args.length && name !== 'ping') warn(`${bus}= ${name} needs a number; it stays at its default`);
      else if (args.length && (head === '' || !Number.isFinite(Number(head)))) warn(`${bus}= ${name} takes a number, not “${args[0]}”; it stays at its default`);
      else if (args.length && String(args[0]).includes('~')) warn(`${bus}= ${name} cannot ramp; it stays at ${head}`);
      continue;
    }
    if ((bus === 'space' && spaces[name]) || (bus === 'echo' && divisionBeats(name))) continue;
    warn(`${bus}= does not know “${name}”` + meant(name, bus === 'space' ? [...words, ...Object.keys(spaces)] : words));
  }
  if (!track.parts.length) warn('The score has no parts; write one as name:instrument, such as keys:piano');
  if (!track.scenes.length) warn('The score has no scenes; write one as Name=chords:…;part:…');
  const kits = new Set();
  for (const part of track.parts) {
    const entry = instrument(part.inst);
    if (entry?.kind === 'kit') kits.add(part.id);
    for (const {name, args} of part.params) {
      if (name === 'pedal') checkPedal(entry, args, {part: part.id, parameter: name});
      if (name === 'words') checkWords(entry, args, {part: part.id, parameter: name});
      if (name === 'tune') checkTuning(args, part.id + '.tune', {part: part.id, parameter: name});
      if (!partWords.includes(name)) warn(`${part.id}: “${name}” is not an effect or a setting` + meant(name, partWords), {part: part.id, parameter: name});
      else if (entry && shapers[name] && !shaperChanges(entry.id, name)) warn(`${part.id}: “${name}” does not change a ${entry.id}` + instead(name), {part: part.id, parameter: name});
    }
  }
  const ids = new Set(track.parts.map(part => part.id));
  for (const scene of track.scenes) {
    let fields;
    try { fields = resolveScene(track, scene.name); } catch (error) { warn(error.message); continue; }
    if (!fields.has('chords') && track.parts.some(part => !kits.has(part.id) && instrument(part.inst)?.kind === 'pitched' && fields.has(part.id)))
      warn(`Scene ${scene.name} has no chords; its parts play over the home chord`);
    for (const field of scene.fields) {
      if (field.sub === null) {
        if (field.target === 'into') for (const word of field.value.split('.')) {
          const stem = /^([a-z]+)\d*$/.exec(word)?.[1];
          if (stem === 'chop' && word !== stem && !(Number(word.slice(4)) >= 2 && Number(word.slice(4)) <= 32))
            warn(`Scene ${scene.name}: use chop or choose 2 to 32 slices`, {field});
          else if ((stem === 'brake' || stem === 'cut') && word !== stem)
            warn(`Scene ${scene.name}: write into:${stem} without a count`, {field});
          else if (word && word !== 'none' && (!stem || !transitions.includes(stem))) warn(`Scene ${scene.name}: into:${word} is not a transition` + meant(word, transitions), {field});
        }
        continue;
      }
      if (!ids.has(field.target)) continue;                       // perform already reports a part with no seat
      if (kits.has(field.target) && lane(field.sub)) continue;
      if (field.sub === 'timing') {
        if (field.value !== '.' && !readTiming(field.value.split('_'), kits.has(field.target)))
          warn('Invalid timing marks (' + scene.name + ', ' + field.target + ')', {field});
        continue;
      }
      const seat = instrument(track.parts.find(part => part.id === field.target).inst);
      if (field.sub === 'pedal' && field.value !== '.') checkPedal(seat, [field.value], {field});
      if (field.sub === 'words' && field.value !== '.') checkWords(seat, [field.value], {field});
      if (field.sub === 'tune' && field.value !== '.') checkTuning(field.value.split('_'), field.target + '.tune in ' + scene.name, {field});
      if (seat && shapers[field.sub] && field.value !== '.' && !shaperChanges(seat.id, field.sub)) warn(`Scene ${scene.name}: ${field.target}.${field.sub} does not change a ${seat.id}` + instead(field.sub), {field});
      if (!partWords.includes(sceneParameter(field.sub,kits.has(field.target))))
        warn(`Scene ${scene.name}: ${field.target}.${field.sub} is not ${kits.has(field.target) ? 'a drum lane, ' : ''}an effect or a setting` + meant(field.sub, partWords), {field});
    }
  }
  // When no words are written, the performed notes use the default label.
  // A scene may supply all labels itself, or leave the part silent.
  if (options?.voiceBank && !options.voiceBank.words.includes('oh')) {
    const take = performance ?? perform(track, options);
    const note = take.events.find(event => event.word === 'oh' && !bindings?.has(take.parts[event.part].id));
    if (note) checkWords({id: 'emma'}, ['oh'], {part: take.parts[note.part].id});
  }
  return warnings;
}

/** Read, perform and check a score. Returns {track, performance, warnings}. */
export function check(score, options) {
  const track = typeof score === 'string' ? parseTrack(score, options) : score, performance = perform(track, options);
  const warnings = [...performance.warnings];
  for (const warning of lint(track, options, performance)) if (!warnings.includes(warning)) warnings.push(warning);
  if (!performance.events.length && !hasTake(options?.samples)) warnings.push('Nothing plays: no scene gives any part notes');
  return {track, performance, warnings};
}
export {sceneWords};

export function compactScore(score) {
  return typeof score === 'string' && score.length <= 65536 && /^v19[./]/.test(score) && !/[%?#\s]/.test(score);
}

export function editablePerformance(p) {
  return p.events.length > 0 && p.seconds <= editLimits.seconds && p.events.length <= editLimits.notes && p.sections.length <= editLimits.scenes;
}

// Live edits and Studio share an admission limit. Validate a candidate
// in its worker before attaching any audio to the playing deck.
export function performanceFor(score, onAttack) {
  if (!compactScore(score))
    throw new RangeError('Open a compact v19 score up to 64 KiB');
  const {performance: p, warnings} = check(score, typeof onAttack === 'function' ? {onAttack} : undefined);
  if (warnings.length) throw new RangeError(warnings[0]);
  if (!editablePerformance(p))
    throw new RangeError('Use a score with music, up to four minutes, 128 scenes, and 20,000 notes');
  return p;
}

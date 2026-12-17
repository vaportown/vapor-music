// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {resolveScene, sceneWords} from './parse.mjs';
import {instrument, lane as laneId, lanes} from './catalog.mjs';
import {parseKey, keyLabel} from './theory.mjs';

// What changes from one scene to the next, in words. A player shows this at
// the boundary before it arrives; an editor shows it as the summary of an edit.

const silent = value => value === undefined || value === '.' || value === '';

/** The flat field map of a scene: `chords`, `bass`, `drums.k`, `pad.lp` → text. */
export function sceneFields(track, name) {
  const fields = new Map();
  for (const [key, field] of resolveScene(track, name)) fields.set(key, field.value);
  return fields;
}

/**
 * Differences between two scenes of a track (by name). Each entry is
 * {part, kind, text}: kind is enter | leave | notes | sound | harmony | key | tempo | meter | energy | into,
 * and `part` is the part id it concerns, or null for the whole band.
 */
export function sceneChanges(track, fromName, toName) {
  if (fromName === toName) return [];
  const from = fromName ? sceneFields(track, fromName) : new Map(), to = sceneFields(track, toName);
  const kits = new Set(track.parts.filter(p => instrument(p.inst)?.kind === 'kit').map(p => p.id));
  const kitPlays = (map, id) => !silent(map.get(id)) || [...map].some(([k, v]) => k.startsWith(id + '.') && laneId(k.slice(id.length + 1)) && !silent(v));
  const changes = [], whole = new Set(), wholeEntries = new Set(), keys = new Set([...from.keys(), ...to.keys()]);
  for (const key of keys) {
    const before = from.get(key), after = to.get(key);
    if (before === after || (silent(before) && silent(after))) continue;
    const [target, sub] = key.split('.');
    if (key === 'bars.meter') {
      const label = value => silent(value) ? track.meter.join('/') : value.replace('.', '/');
      if (label(before) !== label(after)) changes.push({part: null, kind: 'meter', text: 'meter ' + label(after)});
      continue;
    }
    if (key === 'tempo.rubato') {
      changes.push({part: null, kind: 'tempo', text: silent(after) ? 'return to the beat' : 'shape the beat'});
      continue;
    }
    if (sub === undefined && sceneWords.includes(target)) {
      if (target === 'chords') changes.push({part: null, kind: 'harmony', text: 'chords ' + (silent(after) ? '' : after).replace(/,/g, ' · ').replace(/\./g, ' ').trim()});
      else if (target === 'key') { let label = after; try { label = keyLabel(!silent(after) ? parseKey(after) : track.key); } catch { /* keep the text */ } changes.push({part: null, kind: 'key', text: 'key ' + label}); }
      else if (target === 'tempo') changes.push({part: null, kind: 'tempo', text: 'tempo ' + (silent(after) ? track.tempo : after)});
      else if (target === 'energy') {
        const a = silent(before) ? 100 : Number(before), b = silent(after) ? 100 : Number(after);
        if (a !== b && Number.isFinite(a) && Number.isFinite(b)) changes.push({part: null, kind: 'energy', text: b > a ? 'louder' : 'softer'});
      }
      else if (target === 'into' && !silent(after) && after !== 'none') changes.push({part: null, kind: 'into', text: 'ends with ' + after.replace(/\./g, ' + ')});
      continue;
    }
    if (sub === undefined) {
      const wasPlaying = kits.has(target) ? kitPlays(from, target) : !silent(before);
      const nowPlaying = kits.has(target) ? kitPlays(to, target) : !silent(after);
      if (!wasPlaying && nowPlaying) { const entry = {part: target, kind: 'enter', text: '+ ' + target}; whole.add(target); wholeEntries.add(entry); changes.push(entry); }
      else if (wasPlaying && !nowPlaying) { const entry = {part: target, kind: 'leave', text: '− ' + target}; whole.add(target); wholeEntries.add(entry); changes.push(entry); }
      else if (!silent(after)) changes.push({part: target, kind: 'notes', text: target + ' ' + (after.startsWith('~') ? after : 'new pattern')});
    } else if (kits.has(target) && laneId(sub)) {
      const name = lanes[laneId(sub)].name.toLowerCase();
      if (silent(before)) changes.push({part: target, kind: 'enter', text: '+ ' + name});
      else if (silent(after)) changes.push({part: target, kind: 'leave', text: '− ' + name});
      else changes.push({part: target, kind: 'notes', text: name + ' new pattern'});
    } else {
      const ramp = (after ?? '').split('~');
      changes.push({part: target, kind: 'sound', text: target + ' ' + sub + ' ' + (silent(after) ? 'resets' : ramp.length > 1 ? ramp[0] + '→' + ramp[1] : after)});
    }
  }
  // Enter and leave of a whole part subsume its lane and sound changes.
  return changes.filter(c => !whole.has(c.part) || wholeEntries.has(c));
}

/** The changes at each boundary of the form: entry i describes moving into form[i]. */
export function formChanges(track) {
  return track.form.map((name, i) => sceneChanges(track, i ? track.form[i - 1] : null, name));
}

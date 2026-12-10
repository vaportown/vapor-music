// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseParams} from '../track/parse.mjs';
import {patches} from './patches.mjs';
import {insertNames, spaces, divisionBeats} from './fx.mjs';

// What a part sounds like in each scene, as numbers: every effect word in
// force, with its value where the scene begins and where it ends. The mixer
// renders from these tables and a player draws from them, so what is seen is
// what is heard.

const numbers = args => args.map(a => { const parts = String(a).split('~').map(Number); return parts.every(Number.isFinite) ? parts : null; });

/** Per part, per section: Map(effect word → {ramp, scope}). `ramp[i]` is [value] or [from, to]; scope says whether a ramp spans the scene or the whole track. */
export function effectTables(performance) {
  return performance.parts.map(part => {
    const words = new Map(parseParams(patches[part.inst]?.fx ?? '').map(p => [p.name, p.args]));
    for (const [name, args] of part.params) words.set(name, args);
    return performance.sections.map(sec => {
      const table = new Map();
      for (const [name, args] of words) if (insertNames.has(name)) table.set(name, {ramp: numbers(args), scope: 'track'});
      for (const [name, args] of Object.entries(sec.params[part.id] ?? {})) if (insertNames.has(name)) table.set(name, {ramp: numbers(args), scope: 'scene'});
      return table;
    });
  });
}

/**
 * The same, flattened for drawing: result[part][section] is {word: [atStart, atEnd]} using each
 * word's first number (its amount). Words that are off (0) are left out.
 */
export function describeSound(performance) {
  const length = Math.max(1e-6, performance.seconds);
  return effectTables(performance).map(sections => sections.map((table, i) => {
    const sec = performance.sections[i], out = {};
    for (const [name, {ramp, scope}] of table) {
      const first = ramp[0];
      if (!first) continue;
      const at = x => first.length > 1 ? first[0] + (first[1] - first[0]) * x : first[0];
      const pair = scope === 'scene' ? [at(0), at(1)] : [at(sec.start / length), at(sec.end / length)];
      if (pair[0] || pair[1] || name === 'pan' || name === 'vol') out[name] = pair;
    }
    return out;
  }));
}

/** Bus settings as an object: `hall.size80` → {type: 'hall', size: 80}; `8d.fb42.ping` → {time: '8d', fb: 42, ping: true}. */
export function settings(params, types = {}) {
  const out = {};
  for (const {name, args} of params ?? []) {
    if (!args.length) { if (types[name]) out.type = name; else if (/^\d+[dt]?$/.test(name)) out.time = name; else if (name === 'ping') out.ping = true; }
    else {
      // A bus setting is a number; a ramp gives its first. Anything else is left at its default (and the check says so).
      const head = String(args[0]).split('~')[0], n = head === '' ? NaN : Number(head);
      if (Number.isFinite(n)) out[name] = n;
      else if (name === 'type' && types[args[0]]) out.type = args[0];
      else if (name === 'time' && /^\d+[dt]?$/.test(args[0])) out.time = args[0];
    }
  }
  return out;
}
/** The shared buses of a track in plain numbers: the room, the echo (with its time in beats) and the cloud. */
export function describeBuses(track) {
  const space = {type: 'hall', ...settings(track.space, spaces)}, echo = {time: '8d', fb: 42, ...settings(track.echo)};
  return {space: {...spaces[space.type], ...space}, echo: {...echo, beats: divisionBeats(echo.time) ?? .75},
    cloud: track.cloud?.length ? settings(track.cloud) : null, master: settings(track.master)};
}

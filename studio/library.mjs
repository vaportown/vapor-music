// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {legacyDemos} from './legacy-demos.mjs';
import {playerDemos} from './player-demos.mjs';
import {previousMixes} from './previous-mixes.mjs';
import {openProject} from './project.mjs';

// The first release used positions 0–2 for the demos and 3 for opened files.
// Continue reading those positions in place, even when the catalog changes.
export const sessionKey = 'vapor-music.projects.1';
export const custom = '3';

export function openingPart({parts, events}) {
  const visible = parts.filter((v) => !v.hidden);
  const instruments = visible.filter((v) => v.kind !== 'kit');
  const active = (v) => events.some((e) => e.section === 0 && e.part === v.index);
  return (instruments.find(active) ?? visible.find(active) ?? instruments[0] ?? visible[0]).id;
}

export function library(demos, read) {
  function restore(id) {
    try {
      const raw = JSON.parse(read(sessionKey + '.' + id));
      if (Array.isArray(raw) && raw.length && raw.length <= 12)
        return raw.map((v) => openProject(JSON.stringify(v)));
    } catch {}
    return null;
  }

  const slots = new Map(demos.map((demo) => [demo.published, {title: demo.title, demo}]));
  slots.set(custom, {title: 'My project'});
  const archived = [...playerDemos, ...previousMixes];
  const retired = [
    ...legacyDemos.map((demo, i) => [String(i), demo]),
    ...archived.map((demo) => [demo.published, demo]),
  ];
  for (const [id, old] of retired) {
    if (slots.has(id)) continue;
    const history = restore(id);
    if (!history) continue;
    // Even an untouched demo was autosaved on first launch. Keep every edit,
    // credit, and undo stack, without copying or deleting the original data.
    if (history.length === 1 && !history[0].credits.length && history[0].score === old.a) continue;
    slots.set(id, {title: old.title + ' · Saved'});
  }

  const previous = read(sessionKey);
  const oldIndex = legacyDemos.findIndex((_, i) => String(i) === previous);
  const prior = archived.find((demo) => demo.published === previous);
  const replacement = prior && demos.find((demo) => demo.title === prior.title);
  const initial = slots.has(previous) ? previous : (replacement ?? demos[oldIndex] ?? demos[0]).published;
  const published = new Map([
    ...legacyDemos.map((demo) => [demo.b, demo.published]),
    ...archived.map((demo) => [demo.a, demo.published]),
    ...demos.map((demo) => [demo.a, demo.published]),
  ]);
  return {slots, initial, restore, published};
}

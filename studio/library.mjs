// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {legacyDemos} from './legacy-demos.mjs';
import {playerDemos} from './player-demos.mjs';
import {previousMixes} from './previous-mixes.mjs';
import {compactScore} from '../check.mjs';
import {openProject} from './project.mjs';
import {parseTrack} from '../track/parse.mjs';

import {sessionKey} from './storage.mjs';
export {sessionKey, legacyKey} from './storage.mjs';
export const custom = '3';

export function openingPart({parts, events}) {
  const visible = parts.filter((v) => !v.hidden);
  const instruments = visible.filter((v) => v.kind !== 'kit');
  const active = (v) => events.some((e) => e.section === 0 && e.part === v.index);
  return (instruments.find(active) ?? visible.find(active) ?? instruments[0] ?? visible[0]).id;
}

export function library(demos, read, ids = []) {
  function historyFor(id, original) {
    try {
      const data = JSON.parse(read(sessionKey + '.' + id));
      // Previous releases autosaved untouched demos as one-element arrays.
      // A migrated project can have drafts or replies even after the last Undo.
      if (
        original &&
        Array.isArray(data) &&
        data.length === 1 &&
        data[0].score === original &&
        !data[0].credits?.length
      )
        return null;
      const raw = data?.version === 2 ? data.history.map((entry) => entry.project) : data;
      if (Array.isArray(raw) && raw.length && raw.length <= 12) return raw;
    } catch {}
    return null;
  }

  function restore(id, original) {
    const history = historyFor(id,original);
    try {
      return history && history.map(v => openProject(JSON.stringify(v)));
    } catch {
      return null;
    }
  }
  // The picker needs the active title. Compile and validate the whole
  // history, including the other takes, only when opening that project.
  function savedTitle(id, original) {
    const project = historyFor(id,original)?.at(-1);
    if (project?.version !== 1 || !Array.isArray(project.credits) || !compactScore(project.score)) return;
    const title = project.score.split('/',1)[0];
    return parseTrack(title).title || 'My project';
  }

  const slots = new Map(demos.map((demo) => [demo.published, {title: demo.title, demo}]));
  const locals = [custom, ...ids.filter((id) => /^local-[a-f0-9-]{36}$/.test(id))];
  for (const id of locals) {
    const savedName = savedTitle(id);
    if (savedName) slots.set(id,{savedName});
  }
  if (!slots.has(custom)) slots.set(custom, {title: 'My project'});
  const archived = [...playerDemos, ...previousMixes];
  const retired = [
    ...legacyDemos.map((demo, i) => [String(i), demo]),
    ...archived.map((demo) => [demo.published, demo]),
  ];
  for (const [id, old] of retired) {
    if (slots.has(id)) continue;
    const savedName = savedTitle(id,old.a);
    if (savedName) slots.set(id,{savedName});
  }

  // A score edit or Undo can change which saved titles need a suffix.
  function labelSaved() {
    const saved = [...slots].filter(([, entry]) => entry.savedName);
    for (const [id, entry] of saved) {
      const siblings = saved.filter(([key, other]) => key !== id && other.savedName === entry.savedName);
      let length = 8;
      while (siblings.some(([key]) => key.slice(0, length) === id.slice(0, length))) length++;
      entry.title = entry.savedName + ' · Saved' + (siblings.length ? ' ' + id.slice(0, length) : '');
    }
  }
  labelSaved();
  function create(name) {
    // Reserve the original file slot when a storage error prevents checking it.
    const id =
      slots.get(custom).savedName || read(sessionKey + '.' + custom) !== null
        ? 'local-' + crypto.randomUUID()
        : custom;
    slots.set(id, {savedName: name || 'My project'});
    labelSaved();
    return id;
  }

  function renameSaved(id, name) {
    const entry = slots.get(id);
    if ((!entry?.savedName && id !== custom) || entry.savedName === name) return false;
    entry.savedName = name;
    labelSaved();
    return true;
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
  return {slots, initial, restore, published, renameSaved, create};
}

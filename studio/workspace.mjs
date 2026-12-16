// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {openProject} from './project.mjs';
import {performanceFor, selectedClip} from './core.mjs';
import {sessionKey, legacyKey} from './library.mjs';

// Only project goes into a .vmusic file. Keep alternatives with the exact
// revision they came from. A draft belongs to its source clip and bar range.
const page = (project) => ({project, takes: []});
export const documentFor = (history) => ({version: 2, history: history.map(page), drafts: []});

export function commit(book, project) {
  book.history = [...book.history.slice(-11), page(project)];
}

// Return the one-based shortcut slot without moving the audible take.
export function addTake(book, option, audible = 0) {
  const {takes} = book.history.at(-1);
  const prior = takes.findIndex((t) => t.project.score === option.project.score);
  const current = takes[audible - 1];
  if (
    option.manual &&
    current?.manual &&
    sameScope(option.scope, current.scope) &&
    (prior < 0 || prior === audible - 1)
  ) {
    takes[audible - 1] = option;
    return audible;
  }
  if (prior < 0 && !audible && takes.length === 2) takes.shift();
  const at = prior >= 0 ? prior : takes.length < 2 ? takes.length : audible === 1 ? 1 : 0;
  takes[at] = option;
  return at + 1;
}

export const sameScope = (a, b) => ['part', 'section', 'lane', 'start', 'end'].every((k) => a[k] === b[k]);

export function draftFor(book, scope, source) {
  return book.drafts.find((d) => sameScope(d.scope, scope) && d.source === source);
}

export function editDraft(book, scope, source, text) {
  const old = draftFor(book, scope, source);
  if (old) book.drafts.splice(book.drafts.indexOf(old), 1);
  if (text !== source) book.drafts.push({scope, source, text});
}

function restore(raw, oldView) {
  const data = JSON.parse(raw);
  const legacy = Array.isArray(data);
  const history = legacy ? data.map(page) : data.version === 2 && data.history;
  if (!Array.isArray(history) || !history.length || history.length > 12) throw new Error('Invalid history');
  const validate = (project) => openProject(JSON.stringify(project));
  const book = documentFor(history.map((entry) => validate(entry.project)));
  if (legacy) {
    if (oldView)
      try {
        book.view = JSON.parse(oldView);
      } catch {}
    return book;
  }
  history.forEach((entry, i) => {
    if (!Array.isArray(entry.takes) || entry.takes.length > 2) throw new Error('Invalid takes');
    const base = entry.takes.length && performanceFor(book.history[i].project.score);
    book.history[i].takes = entry.takes.map(({scope, project, manual}) => {
      if (!Number.isInteger(scope?.start) || !Number.isInteger(scope.end)) throw new Error('Invalid take');
      selectedClip(base, scope);
      const other = validate(project);
      selectedClip(performanceFor(other.score), scope);
      return {scope, project: other, ...(manual === true && {manual: true})};
    });
  });
  if (
    !Array.isArray(data.drafts) ||
    data.drafts.some((d) => !d?.scope || typeof d.source !== 'string' || typeof d.text !== 'string')
  )
    throw new Error('Invalid drafts');
  book.drafts = data.drafts;
  if (data.view) book.view = data.view;
  if (typeof data.scoreDraft === 'string') book.scoreDraft = data.scoreDraft;
  if (typeof data.prompt === 'string') book.prompt = data.prompt;
  return book;
}

// Save the history, bar selection, and drafts in one write. A full disk or
// another window must not overwrite a newer copy or lose a session on switch.
export function shelf(storage) {
  const memory = new Map(),
    previous = new Map(),
    damaged = new Set();
  function stored(db, key) {
    return db.getItem(key) ?? db.getItem(legacyKey + key.slice(sessionKey.length));
  }
  const read = (key) => {
    try {
      return stored(storage(), key);
    } catch {
      return null;
    }
  };
  function ids() {
    try {
      const db = storage(),
        ids = [];
      const prefix = sessionKey + '.';
      for (let i = 0; i < db.length; i++) {
        const key = db.key(i);
        if (key?.startsWith(prefix)) ids.push(key.slice(prefix.length));
      }
      return ids;
    } catch {
      return [];
    }
  }
  function load(id) {
    if (memory.has(id)) return memory.get(id);
    const raw = read(sessionKey + '.' + id);
    previous.set(id, raw);
    if (raw === null) return null;
    try {
      const book = restore(raw, read(sessionKey + '.view.' + id));
      memory.set(id, book);
      return book;
    } catch {
      damaged.add(id);
      return null;
    }
  }
  function save(id, book) {
    memory.set(id, book);
    try {
      const key = sessionKey + '.' + id,
        db = storage();
      if (damaged.has(id) || stored(db, key) !== (previous.get(id) ?? null)) return false;
      const raw = JSON.stringify(book);
      if (raw !== previous.get(id) || db.getItem(key) === null) db.setItem(key, raw);
      previous.set(id, raw);
      if (db.getItem(sessionKey) !== id) db.setItem(sessionKey, id);
      return true;
    } catch {
      return false;
    }
  }
  return {read, ids, load, save};
}

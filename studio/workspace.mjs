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

function restore(raw, readView) {
  const data = JSON.parse(raw);
  const legacy = Array.isArray(data);
  const history = legacy ? data.map(page) : data.version === 2 && data.history;
  if (!Array.isArray(history) || !history.length || history.length > 12) throw new Error('Invalid history');
  const validate = (project) => openProject(JSON.stringify(project));
  const book = documentFor(history.map((entry) => validate(entry.project)));
  if (legacy) {
    const oldView = readView();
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

// Restoration can rebuild the same take or credit with a different key order.
// Keep the bytes stable so reopening it does not trip the other window's write check.
function serialize(book) {
  return JSON.stringify(book, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    );
  });
}

// Read the old workspace without modifying it. A smaller localStorage
// quota must never prevent saving an edit to the project database.
export function shelf(legacy, database) {
  const memory = new Map(),
    protectedRecords = new Set();
  const records = database?.records ?? new Map();
  function read(key) {
    if (records.has(key)) return records.get(key);
    try {
      const db = legacy();
      return db.getItem(key) ?? db.getItem(legacyKey + key.slice(sessionKey.length));
    } catch {
      // Only null means the key is free. A denied read may hide a previous project.
      return undefined;
    }
  }
  function ids() {
    const keys = new Set(records.keys());
    try {
      const db = legacy();
      for (let i = 0; i < db.length; i++) keys.add(db.key(i));
    } catch {}
    const prefix = sessionKey + '.';
    return [...keys]
      .filter((key) => typeof key === 'string' && key.startsWith(prefix))
      .map((key) => key.slice(prefix.length));
  }
  function load(id) {
    if (memory.has(id)) return memory.get(id);
    function readPart(key) {
      const raw = read(key);
      if (raw === undefined) protectedRecords.add(id);
      return raw;
    }
    const raw = readPart(sessionKey + '.' + id);
    if (raw == null) return null;
    try {
      const book = restore(raw, () => readPart(sessionKey + '.view.' + id));
      memory.set(id, book);
      return book;
    } catch {
      protectedRecords.add(id);
      return null;
    }
  }

  // Take a snapshot at the input event. Coalesce queued edits to the same
  // project and keep the latest project selection in input order.
  const pending = new Map(),
    failed = new Set();
  let queue = Promise.resolve();
  const canRetry = (id) => !!database && !protectedRecords.has(id);
  function save(id, book) {
    memory.set(id, book);
    const ticket = Symbol();
    pending.set(id, {ticket, raw: serialize(book)});
    queue = queue.then(async () => {
      const snapshot = pending.get(id);
      if (snapshot?.ticket !== ticket) return false;
      const key = sessionKey + '.' + id;
      try {
        if (!canRetry(id) || !(await database.write(key, records.get(key), snapshot.raw, id))) {
          // Malformed or newer data must survive retries from an older editor.
          protectedRecords.add(id);
          failed.add(id);
          return false;
        }
        records.set(key, snapshot.raw);
        records.set(sessionKey, id);
        failed.delete(id);
        return true;
      } catch {
        failed.add(id);
        return false;
      } finally {
        if (pending.get(id) === snapshot) pending.delete(id);
      }
    });
    return queue;
  }
  return {
    read,
    ids,
    load,
    save,
    canRetry,
    get unsaved() {
      return [...failed];
    },
    get saving() {
      return pending.size > 0;
    },
    get busy() {
      return pending.size > 0 || failed.size > 0;
    },
  };
}

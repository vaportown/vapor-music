// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {lanes} from '../track/catalog.mjs';
import {maxVoices, modelName, readProject} from './project-file.mjs';
import {rebuildSound} from './sound-take.mjs';
import {selectedClip} from './core.mjs';
import {sessionKey, legacyKey} from './storage.mjs';

// Only project goes into a .vmusic file. Keep alternatives with the exact
// revision they came from. A draft belongs to its source clip and bar range.
const page = (project) => ({project, takes: []});
// Undo names these edits. Any other change to the score is a score edit.
const named = ['tempo', 'instrument'];
export const documentFor = (history) => ({version: 2, history: history.map(page), drafts: []});

export function commit(book, project, edit) {
  book.history = [...book.history.slice(-11), {...page(project), ...(named.includes(edit) && {edit})}];
  delete book.redo;
}

// A take under review or playing through a switch keeps its shortcut.
export function addTake(book, option, selected = 0, held = []) {
  const {takes} = book.history.at(-1);
  const prior = takes.findIndex((t) => t.project.score === option.project.score);
  // Equal scores can name different authors, bar ranges, or instruments.
  if (prior >= 0 && (selected === prior + 1 || held.includes(prior + 1))) return 0;
  const current = takes[selected - 1];
  if (
    option.manual &&
    current?.manual &&
    includesScope(current,option.scope) &&
    (prior < 0 || prior === selected - 1)
  ) {
    takes[selected - 1] = option;
    return selected;
  }
  // Editing A may refine a free alternative, never another local edit.
  // A zero result leaves the caller's draft and both shortcut slots intact.
  const at = prior >= 0 ? prior : takes.length < 2 ? takes.length
    : takes.findIndex((take, i) => !take.manual && i + 1 !== selected && !held.includes(i + 1));
  if (at < 0 || takes[at]?.manual) return 0;
  takes[at] = option;
  return at + 1;
}

export const sameScope = (a, b) => ['part', 'section', 'lane', 'start', 'end'].every((k) => a[k] === b[k]);

export function includesScope(take, scope) {
  return (take?.edits ?? (take ? [take] : [])).some(row => sameScope(row.scope,scope));
}

export function draftFor(book, scope, source) {
  return book.drafts.find((d) => sameScope(d.scope, scope) && d.source === source);
}

export function editDraft(book, scope, source, text) {
  const old = draftFor(book, scope, source);
  if (old) book.drafts.splice(book.drafts.indexOf(old), 1);
  if (text !== source) book.drafts.push({scope, source, text});
}

function readEdits(edits, main, conflicts, base, next, validate) {
  const bad = () => { throw new Error('Invalid arrangement take'); };
  if (!Array.isArray(edits) || edits.length < 2 || edits.length > maxVoices ||
      !edits[0]?.scope || !sameScope(main,edits[0].scope)) bad();
  const seen = [], shared = new Set();
  for (const {scope,conflicts} of edits) {
    validate(scope,conflicts);
    if (scope.start !== main.start || scope.end !== main.end || scope.section !== main.section ||
        seen.some(s => sameScope(s,scope)) ||
        selectedClip(base,scope) === selectedClip(next,scope)) bad();
    seen.push(scope);
    for (const bar of conflicts ?? []) shared.add(bar);
  }
  if (shared.size !== (conflicts?.length ?? 0) || conflicts?.some(bar => !shared.has(bar))) bad();
  // A damaged list must never turn a multi-part reply into an apparent
  // one-part edit with hidden changes in the rest of the band.
  for (const part of base.parts) {
    if (part.hidden) continue;
    for (const lane of part.kind === 'kit' ? Object.keys(lanes) : [undefined]) {
      const scope = {...main, part:part.id, lane};
      if (seen.every(s => !sameScope(s,scope)) &&
          selectedClip(base,scope) !== selectedClip(next,scope)) bad();
    }
  }
  return edits;
}

export function restore(raw, readView = () => null) {
  const data = JSON.parse(raw);
  const legacy = Array.isArray(data);
  const past = legacy ? data.map(page) : data.version === 2 && data.history;
  const redo = legacy || data.redo === undefined ? [] : data.redo;
  if (!Array.isArray(past) || !past.length || !Array.isArray(redo) || past.length + redo.length > 12)
    throw new Error('Invalid history');
  // Validate every proposal in both directions before any write.
  const history = past.concat(redo);
  const validate = project => readProject(JSON.stringify(project));
  const book = documentFor([]);
  if (legacy) {
    book.history = past.map(({project}) => page(validate(project).project));
    const oldView = readView();
    if (oldView)
      try {
        book.view = JSON.parse(oldView);
      } catch {}
    return book;
  }
  history.forEach((entry, i) => {
    if (!Array.isArray(entry.takes) || entry.takes.length > 2) throw new Error('Invalid takes');
    const {project:active,performance:base} = validate(entry.project);
    book.history.push(page(active));
    if (named.includes(entry.edit)) book.history[i].edit = entry.edit;
    book.history[i].takes = entry.takes.map(({scope, project, manual, example, conflicts, edits, sound}) => {
      const {project:other,performance:next} = validate(project);
      function readScope(scope,conflicts) {
        if (!Number.isInteger(scope?.start) || !Number.isInteger(scope.end)) throw new Error('Invalid take');
        selectedClip(base, scope);
        selectedClip(next, scope);
        if (
          conflicts !== undefined &&
          (!Array.isArray(conflicts) ||
            !conflicts.length ||
            conflicts.some(
              (bar, i) =>
                !Number.isInteger(bar) ||
                bar < scope.start ||
                bar >= scope.end ||
                (i && conflicts[i - 1] >= bar),
            ))
        )
          throw new Error('Invalid shared bars');
      }
      readScope(scope,conflicts);
      if (sound !== undefined) {
        if (manual || example || edits !== undefined || conflicts !== undefined ||
            modelName(sound?.model) !== (sound?.model ?? null)) throw new Error('Invalid sound take');
        const actual = rebuildSound(active,{scope,sound},{base,saved:other});
        if (!actual || actual.sound.changes.length !== sound.changes.length ||
            JSON.stringify(actual.project) !== JSON.stringify(other)) throw new Error('Sound take contains other edits');
        return actual;
      }
      if (edits !== undefined) readEdits(edits,scope,conflicts,base,next,readScope);
      // A player or agent can write the same notes as a supplied demo.
      // Preserve unmarked alternatives from earlier saves.
      const origin = manual === true ? {manual: true} : example === true ? {example: true} : {};
      return {scope, project: other, ...origin, ...(conflicts && {conflicts}), ...(edits && {edits})};
    });
  });
  if (
    !Array.isArray(data.drafts) ||
    data.drafts.some((d) => !d?.scope || typeof d.source !== 'string' || typeof d.text !== 'string')
  )
    throw new Error('Invalid drafts');
  if (redo.length) book.redo = book.history.splice(past.length);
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
      memory.set(id,null);
      return null;
    }
  }

  // A rejected save and a new slot both lack a playable book. Only a
  // new slot may open as a blank project or a copy of a demo.
  function open(id, required = false) {
    const book = load(id);
    if (!book && (required || memory.has(id)))
      throw new Error('Could not read the saved project. Its history was left untouched.');
    return book;
  }

  // Leave small and legacy records on the immediate path. Only preflight
  // transactional snapshots with an embedded view. If the reader stops
  // early, load() will check the snapshot itself before it can be edited.
  function prepare(id, parse) {
    if (memory.has(id)) return;
    const key = sessionKey + '.' + id;
    const raw = records.get(key);
    if (typeof raw !== 'string' || raw.length < 16384 || raw[0] !== '{') return;
    return parse(raw).then(book => {
      if (book === undefined || memory.has(id) || records.get(key) !== raw) return;
      if (book === null) protectedRecords.add(id);
      memory.set(id,book);
    });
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
    prepare,
    open,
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

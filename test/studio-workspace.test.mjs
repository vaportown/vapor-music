// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProject} from '../studio/project.mjs';
import {library, sessionKey} from '../studio/library.mjs';
import {shelf, documentFor, addTake, commit, draftFor, editDraft} from '../studio/workspace.mjs';

const a = openProject('v19.River/p:piano/A=chords:C,F;p:C4,D4');
const b = openProject(a.score.replace('D4', 'E4'));
const c = openProject(a.score.replace('D4', 'F4'));
const scope = {section: 0, part: 'p', start: 1, end: 2};
const option = (project) => ({project, scope});
const demo = {a: a.score, b: b.score, title: 'River', published: 'a'.repeat(64)};

function disk() {
  const data = new Map();
  return {
    data,
    get length() {
      return data.size;
    },
    key: (n) => [...data.keys()][n],
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      if (this.full) throw Error('quota');
      data.set(key, value);
    },
  };
}

test('opening twice isolates history, view, drafts, and two unkept takes through a restart', () => {
  const storage = disk();
  const stores = () => {
    const files = shelf(() => storage);
    return {files, ...library([demo], files.read, files.ids())};
  };
  const first = stores();
  const id1 = first.create('River');
  const book = documentFor([a]);
  addTake(book, option(b));
  addTake(book, option(c));
  editDraft(book, scope, 'D4', 'incomplete?');
  book.view = {...scope, take: 2};
  assert.ok(first.files.save(id1, book));
  const id2 = first.create('River');
  assert.notEqual(id2, id1);
  const other = documentFor([b]);
  commit(other, c);
  assert.ok(first.files.save(id2, other));
  const after = stores();
  assert.equal(after.initial, id2);
  assert.notEqual(after.slots.get(id1).title, after.slots.get(id2).title);
  const back = after.files.load(id1);
  assert.equal(after.files.load(id2).history.length, 2);
  assert.equal(back.history.length, 1);
  assert.deepEqual(back.history[0].takes, [option(b), option(c)]);
  assert.equal(draftFor(back, scope, 'D4')?.text, 'incomplete?');
  assert.equal(draftFor(back, scope, 'E4'), undefined);
  assert.equal(draftFor(back, {...scope, start: 0}, 'D4'), undefined);
  assert.equal(back.view.take, 2);
  assert.doesNotMatch(JSON.stringify(back.history[0].project), /incomplete/);
  commit(back, b);
  assert.equal(back.history.at(-1).takes.length, 0);
  back.history.pop();
  assert.equal(back.history.at(-1).takes[1].project.score, c.score);
  assert.equal(draftFor(back, scope, 'D4').text, 'incomplete?');
});

test('a new reply preserves the audible alternative and Undo never consumes an empty stack', () => {
  const book = documentFor([a]);
  addTake(book, option(b));
  addTake(book, option(c));
  const next = openProject(a.score.replace('D4', 'G4'));
  const slot = addTake(book, option(next), 1);
  assert.equal(slot, 2);
  assert.deepEqual(book.history[0].takes, [option(b), option(next)]);
  assert.equal(addTake(book, option(b), 2), 1);
  assert.equal(book.history[0].takes.length, 2);
  for (let i = 0; i < 20; i++) commit(book, i % 2 ? b : c);
  assert.equal(book.history.length, 12);
});

test('keep unsaved changes in memory on quota failure and preserve unrecognized local data', () => {
  const storage = disk();
  const files = shelf(() => storage);
  storage.full = true;
  const book = documentFor([a]);
  editDraft(book, scope, 'D4', 'unfinished');
  assert.equal(files.save('3', book), false);
  assert.equal(files.load('3').drafts[0].text, 'unfinished');
  storage.full = false;
  assert.ok(files.save('3', book));
  const invalid = sessionKey + '.bad';
  storage.setItem(invalid, '{wrong');
  assert.equal(files.load('bad'), null);
  assert.equal(files.save('bad', book), false);
  assert.equal(storage.getItem(invalid), '{wrong');
  const blocked = shelf(() => {
    throw Error('blocked');
  });
  assert.equal(blocked.save('3', book), false);
  assert.equal(blocked.load('3').drafts[0].text, 'unfinished');
});

test('legacy history and view migrate together, without saving a request or terminal', () => {
  const storage = disk();
  storage.setItem(sessionKey + '.3', JSON.stringify([a, b]));
  storage.setItem(sessionKey + '.view.3', JSON.stringify(scope));
  const files = shelf(() => storage);
  const old = files.load('3');
  assert.deepEqual(
    old.history.map((x) => x.project),
    [a, b],
  );
  assert.deepEqual(old.view, scope);
  assert.ok(files.save('3', old));
  assert.deepEqual(shelf(() => storage).load('3'), old);
});

test('opening a project in the previous editor cannot replace new drafts or the active project', () => {
  const storage = disk();
  const legacy = 'vapor-music.projects.1';
  storage.setItem(legacy, '3');
  storage.setItem(legacy + '.3', JSON.stringify([a, b]));
  storage.setItem(legacy + '.view.3', JSON.stringify(scope));
  const files = shelf(() => storage);
  assert.equal(library([demo], files.read, files.ids()).initial, '3');
  const book = files.load('3');
  assert.deepEqual(book.view, scope);
  editDraft(book, scope, 'E4', 'unfinished');
  assert.ok(files.save('3', book));
  assert.equal(storage.getItem(legacy + '.3'), JSON.stringify([a, b]));
  storage.setItem(legacy + '.3', JSON.stringify([a]));
  storage.setItem(legacy, demo.published);
  const next = shelf(() => storage);
  assert.equal(library([demo], next.read, next.ids()).initial, '3');
  assert.deepEqual(next.load('3'), book);
  const other = shelf(() => storage);
  const second = other.load('3');
  editDraft(book, scope, 'E4', 'new edit');
  assert.ok(next.save('3', book));
  assert.equal(other.save('3', second), false);
  assert.deepEqual(shelf(() => storage).load('3'), book);
});

test('successive edits refine the same manual take, retaining a reply in the other slot', () => {
  const book = documentFor([a]);
  addTake(book, option(b));
  const one = addTake(book, {...option(c), manual: true}, 1);
  const next = openProject(a.score.replace('D4', 'G4'));
  const two = addTake(book, {...option(next), manual: true}, one);
  assert.equal(two, one);
  assert.deepEqual(book.history[0].takes, [option(b), {...option(next), manual: true}]);
  const storage = disk();
  assert.ok(shelf(() => storage).save('3', book));
  assert.deepEqual(shelf(() => storage).load('3'), book);
});

test('a draft on an archived project remains reachable after undoing to the original score', async () => {
  const {legacyDemos} = await import('../studio/legacy-demos.mjs');
  const {a, b} = legacyDemos[0];
  const storage = disk();
  storage.setItem('vapor-music.projects.1', '0');
  storage.setItem('vapor-music.projects.1.0', JSON.stringify([openProject(a), openProject(b)]));
  const files = shelf(() => storage);
  const book = files.load('0');
  book.history.pop();
  book.prompt = 'Unsent arrangement idea';
  book.scoreDraft = 'unfinished';
  assert.ok(files.save('0', book));
  const fresh = shelf(() => storage);
  const {slots, initial} = library([demo], fresh.read, fresh.ids());
  assert.ok(slots.has('0'));
  assert.equal(initial, '0');
  assert.deepEqual(fresh.load(initial), book);
});

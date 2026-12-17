// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProject} from '../studio/project.mjs';
import {legacyKey, library, sessionKey} from '../studio/library.mjs';
import {shelf, documentFor, addTake, commit, draftFor, editDraft} from '../studio/workspace.mjs';

const a = openProject('v19.River/p:piano/A=chords:C,F;p:C4,D4');
const b = openProject(a.score.replace('D4', 'E4'));
const c = openProject(a.score.replace('D4', 'F4'));
const scope = {section: 0, part: 'p', start: 1, end: 2};
const option = (project) => ({project, scope});
const demo = {a: a.score, b: b.score, title: 'River', published: 'a'.repeat(64)};

function disk() {
  const data = new Map();
  const rows = new Map();
  return {
    data,
    open() {
      return shelf(() => this, {
        records: new Map(rows),
        write: async (key, expected, raw, id) => {
          await this.beforeWrite?.();
          if (this.unwritable) throw Error('write failed');
          if (rows.get(key) !== expected) return false;
          rows.set(key, raw);
          rows.set(sessionKey, id);
          return true;
        },
      });
    },
    get length() {
      return data.size;
    },
    key: (n) => [...data.keys()][n],
    getItem(key) {
      if (this.denied?.(key)) throw new DOMException('Access denied', 'SecurityError');
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      if (this.full) throw Error('quota');
      data.set(key, value);
    },
  };
}

test('opening twice isolates history, view, drafts, and two unkept takes through a restart', async () => {
  const storage = disk();
  const stores = () => {
    const files = storage.open();
    return {files, ...library([demo], files.read, files.ids())};
  };
  const first = stores();
  const id1 = first.create('River');
  const book = documentFor([a]);
  addTake(book, option(b));
  addTake(book, option(c));
  editDraft(book, scope, 'D4', 'incomplete?');
  book.view = {...scope, take: 2};
  assert.ok(await first.files.save(id1, book));
  const id2 = first.create('River');
  assert.notEqual(id2, id1);
  const other = documentFor([b]);
  commit(other, c);
  assert.ok(await first.files.save(id2, other));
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

test('keep unsaved changes in memory on quota failure and preserve unrecognized local data', async () => {
  const storage = disk();
  const files = storage.open();
  storage.unwritable = true;
  const book = documentFor([a]);
  editDraft(book, scope, 'D4', 'unfinished');
  assert.equal(await files.save('3', book), false);
  assert.equal(files.load('3').drafts[0].text, 'unfinished');
  storage.unwritable = false;
  assert.ok(await files.save('3', book));
  const invalid = sessionKey + '.bad';
  storage.setItem(invalid, '{wrong');
  assert.equal(files.load('bad'), null);
  assert.equal(await files.save('bad', book), false);
  assert.equal(storage.getItem(invalid), '{wrong');
  assert.equal(files.canRetry('bad'), false);
  const blocked = shelf(() => {
    throw Error('blocked');
  });
  assert.equal(await blocked.save('3', book), false);
  assert.equal(blocked.canRetry('3'), false);
  assert.equal(blocked.load('3').drafts[0].text, 'unfinished');
});

test('legacy history and view migrate together, without saving a request or terminal', async () => {
  const storage = disk();
  storage.setItem(sessionKey + '.3', JSON.stringify([a, b]));
  storage.setItem(sessionKey + '.view.3', JSON.stringify(scope));
  const files = storage.open();
  const old = files.load('3');
  assert.deepEqual(
    old.history.map((x) => x.project),
    [a, b],
  );
  assert.deepEqual(old.view, scope);
  assert.ok(await files.save('3', old));
  assert.deepEqual(storage.open().load('3'), old);
});

test('opening a project in the previous editor cannot replace new drafts or the active project', async () => {
  const storage = disk();
  const legacy = 'vapor-music.projects.1';
  storage.setItem(legacy, '3');
  storage.setItem(legacy + '.3', JSON.stringify([a, b]));
  storage.setItem(legacy + '.view.3', JSON.stringify(scope));
  const files = storage.open();
  assert.equal(library([demo], files.read, files.ids()).initial, '3');
  const book = files.load('3');
  assert.deepEqual(book.view, scope);
  editDraft(book, scope, 'E4', 'unfinished');
  assert.ok(await files.save('3', book));
  assert.equal(storage.getItem(legacy + '.3'), JSON.stringify([a, b]));
  storage.setItem(legacy + '.3', JSON.stringify([a]));
  storage.setItem(legacy, demo.published);
  const next = storage.open();
  assert.equal(library([demo], next.read, next.ids()).initial, '3');
  assert.deepEqual(next.load('3'), book);
  const other = storage.open();
  const second = other.load('3');
  editDraft(book, scope, 'E4', 'new edit');
  assert.ok(await next.save('3', book));
  assert.equal(await other.save('3', second), false);
  assert.equal(other.canRetry('3'), false);
  assert.equal(await other.save('3', second), false);
  assert.deepEqual(storage.open().load('3'), book);
});

test('successive edits refine the same manual take, retaining a reply in the other slot', async () => {
  const book = documentFor([a]);
  addTake(book, option(b));
  const one = addTake(book, {...option(c), manual: true}, 1);
  const next = openProject(a.score.replace('D4', 'G4'));
  const two = addTake(book, {...option(next), manual: true}, one);
  assert.equal(two, one);
  assert.deepEqual(book.history[0].takes, [option(b), {...option(next), manual: true}]);
  const storage = disk();
  assert.ok(await storage.open().save('3', book));
  assert.deepEqual(storage.open().load('3'), book);
});

test('a draft on an archived project remains reachable after undoing to the original score', async () => {
  const {legacyDemos} = await import('../studio/legacy-demos.mjs');
  const {a, b} = legacyDemos[0];
  const storage = disk();
  storage.setItem('vapor-music.projects.1', '0');
  storage.setItem('vapor-music.projects.1.0', JSON.stringify([openProject(a), openProject(b)]));
  const files = storage.open();
  const book = files.load('0');
  book.history.pop();
  book.prompt = 'Unsent arrangement idea';
  book.scoreDraft = 'unfinished';
  assert.ok(await files.save('0', book));
  const fresh = storage.open();
  const {slots, initial} = library([demo], fresh.read, fresh.ids());
  assert.ok(slots.has('0'));
  assert.equal(initial, '0');
  assert.deepEqual(fresh.load(initial), book);
});

test('a denied legacy read cannot hide a draft behind the first demo or a new song', async () => {
  const storage = disk();
  const prior = {...documentFor([b]), prompt: 'previous local idea'};
  storage.setItem(sessionKey + '.' + demo.published, JSON.stringify(prior));
  storage.setItem(legacyKey + '.3', JSON.stringify([a, c]));
  storage.denied = () => true;
  const files = storage.open();
  const projects = library([demo], files.read, files.ids());
  assert.equal(projects.initial, demo.published);
  assert.equal(files.load(projects.initial), null);
  assert.equal(await files.save(projects.initial, documentFor([a])), false);
  assert.equal(files.canRetry(projects.initial), false);
  const id = projects.create('New song');
  assert.match(id, /^local-/);
  assert.ok(await files.save(id, documentFor([c])));
  assert.deepEqual(files.unsaved, [demo.published]);
  const migrated = storage.open();
  const fresh = migrated.load(id);
  fresh.prompt = 'another edit';
  assert.ok(await migrated.save(id, fresh));
  storage.denied = null;
  const reopened = storage.open();
  assert.deepEqual(reopened.load(demo.published), prior);
  assert.deepEqual(reopened.load('3'), documentFor([a, c]));
  assert.deepEqual(reopened.load(id), fresh);
});

test('an inaccessible legacy view can be restored after access returns', async () => {
  const storage = disk();
  storage.setItem(legacyKey + '.3', JSON.stringify([b]));
  storage.setItem(legacyKey + '.view.3', JSON.stringify(scope));
  storage.denied = (key) => key === legacyKey + '.view.3';
  const files = storage.open();
  const book = files.load('3');
  assert.deepEqual(book.history[0].project, b);
  assert.equal(await files.save('3', book), false);
  storage.denied = null;
  assert.deepEqual(storage.open().load('3').view, scope);
});

test('a full legacy store cannot hide a failed project behind a successful switch', async () => {
  const storage = disk();
  storage.full = true;
  const files = storage.open();
  const book = documentFor([a]);
  book.prompt = 'unfinished phrase';
  assert.equal(await files.save('3', book), true);
  assert.deepEqual(storage.open().load('3'), book);
  storage.unwritable = true;
  book.prompt = 'edited while offline';
  assert.equal(await files.save('3', book), false);
  storage.unwritable = false;
  assert.equal(await files.save(demo.published, documentFor([b])), true);
  assert.deepEqual(files.unsaved, ['3']);
  assert.equal(files.canRetry('3'), true);
  assert.equal(files.busy, true);
  assert.equal(storage.open().load('3').prompt, 'unfinished phrase');
  assert.equal(storage.open().read(sessionKey), demo.published);
  assert.equal(files.load('3').prompt, 'edited while offline');
  assert.equal(await files.save('3', book), true);
  assert.deepEqual(files.unsaved, []);
  assert.equal(files.busy, false);
  assert.equal(storage.open().load('3').prompt, 'edited while offline');
  assert.equal(storage.open().read(sessionKey), '3');
});

test('opening an unchanged demo in another window must not invalidate the first writer', async () => {
  const storage = disk();
  const files = storage.open();
  const book = documentFor([a]);
  addTake(book, option({...b, credits: [{part: 'p', section: 0, model: 'Demo', source: 'self-reported'}]}));
  book.prompt = 'draft';
  book.scoreDraft = 'unfinished';
  assert.ok(await files.save(demo.published, book));
  const other = storage.open();
  const reopened = other.load(demo.published);
  assert.deepEqual(reopened, book);
  assert.ok(await other.save(demo.published, reopened));
  book.prompt = 'edited in the first window';
  assert.ok(await files.save(demo.published, book));
  assert.deepEqual(storage.open().load(demo.published), book);
  assert.equal(await other.save(demo.published, reopened), false);
});

test('a late finish cannot mark a newer edit safe or change the last project', async () => {
  const storage = disk();
  const started = Promise.withResolvers(),
    release = Promise.withResolvers();
  let writes = 0;
  storage.beforeWrite = () => {
    if (++writes === 1) {
      started.resolve();
      return release.promise;
    }
  };
  const files = storage.open();
  const book = documentFor([a]);
  const one = files.save('3', book);
  assert.equal(files.busy, true);
  await started.promise;
  book.prompt = 'first';
  const two = files.save('3', book);
  book.prompt = 'last';
  const three = files.save('3', book);
  const four = files.save(demo.published, documentFor([b]));
  assert.equal(files.busy, true);
  assert.equal(storage.open().load('3'), null);
  release.resolve();
  await one;
  assert.equal(files.busy, true);
  await Promise.all([two, three, four]);
  assert.equal(files.busy, false);
  assert.equal(writes, 3);
  const fresh = storage.open();
  assert.equal(fresh.read(sessionKey), demo.published);
  assert.deepEqual(fresh.load('3'), book);
  assert.deepEqual(fresh.load(demo.published), documentFor([b]));
});

test('bar choices survive a restart while session state stays private to its request', async () => {
  const storage = disk();
  const files = storage.open();
  const book = documentFor([a]);
  const request = Symbol('active request');
  const shared = {...option(b), conflicts: [1]};
  addTake(book, {...shared, [request]: {tag: 42, raw: 'temporary reply'}});
  assert.ok(await files.save('3', book));
  assert.deepEqual(storage.open().load('3').history[0].takes, [shared]);
  assert.doesNotMatch(files.read(sessionKey + '.3'), /temporary reply/);
  for (const conflicts of [[], [0], [2], [1, 1], [1.125], '1']) {
    const bad = documentFor([a]);
    addTake(bad, {...option(b), conflicts});
    const id = 'bad-' + JSON.stringify(conflicts),
      key = sessionKey + '.' + id;
    const raw = JSON.stringify(bad);
    storage.setItem(key, raw);
    assert.equal(files.load(id), null);
    assert.equal(files.canRetry(id), false);
    assert.equal(await files.save(id, book), false);
    assert.equal(storage.getItem(key), raw);
  }
});

test('only a supplied example carries its replaceable status through a restart', async () => {
  const storage = disk();
  const files = storage.open();
  for (const [id, extra] of [['demo', {example: true}], ['reply', {}], ['local', {manual: true}]]) {
    const book = documentFor([a]);
    addTake(book, {...option(b), ...extra});
    assert.ok(await files.save(id, book));
    const [take] = storage.open().load(id).history[0].takes;
    assert.equal(take.example, extra.example);
    assert.equal(take.manual, extra.manual);
  }
});

test('an edit from A cannot replace a local alternative while the other one is playing', () => {
  const book = documentFor([a]);
  const manual = project => ({...option(project), manual: true});
  const next = openProject(a.score.replace('D4', 'G4'));
  addTake(book, manual(b));
  addTake(book, option(c));
  const takes = book.history[0].takes;
  assert.equal(addTake(book, manual(next), 2), 0);
  assert.deepEqual(takes, [manual(b), option(c)]);
  assert.equal(addTake(book, manual(next)), 2);
  assert.equal(addTake(book, option(c)), 0);
  assert.equal(addTake(book, manual(c)), 0);
  assert.deepEqual(takes, [manual(b), manual(next)]);
  assert.equal(addTake(book, manual(c), 1), 1);
  assert.deepEqual(takes, [manual(c), manual(next)]);
});

test('the picker reads the last title without accepting an unreadable earlier revision', async () => {
  const storage = disk();
  const earlier = {...a,score:a.score.replace('p:piano','p:missing')};
  const latest = openProject(c.score.replace('River','River-Bend'));
  const raw = JSON.stringify(documentFor([earlier,latest]));
  storage.setItem(sessionKey+'.3',raw);
  const files = storage.open();
  const projects = library([demo],files.read,files.ids());
  assert.match(projects.slots.get('3').title,/River Bend/);
  assert.equal(projects.restore('3'),null);
  assert.equal(files.load('3'),null);
  assert.throws(() => files.open('3'), /saved project/);
  assert.equal(files.open('new'),null);
  assert.equal(files.canRetry('3'),false);
  assert.equal(await files.save('3',documentFor([latest])),false);
  assert.equal(storage.getItem(sessionKey+'.3'),raw);
  assert.notEqual(projects.create('Other'),'3');
});

test('a background history read cannot replace a newer edit or authorize a write to a damaged project', async () => {
  const {restore} = await import('../studio/workspace.mjs');
  const storage = disk();
  const original = {...documentFor([a,b]),scoreDraft:'A'.repeat(65536)};
  for (const id of ['keep','read','bad','later']) assert.ok(await storage.open().save(id,original));
  const files = storage.open();
  const parse = async raw => restore(raw);
  assert.equal(files.prepare('missing',parse),undefined);
  const waiting = files.prepare('keep',parse);
  const next = documentFor([c]);
  assert.ok(await files.save('keep',next));
  await waiting;
  assert.equal(files.load('keep'),next);
  assert.equal(files.prepare('keep',parse),undefined);
  await files.prepare('read',parse);
  assert.deepEqual(files.load('read'),original);
  await files.prepare('later',async () => undefined); // interruption
  assert.deepEqual(files.load('later'),original);
  await files.prepare('bad',async () => null); // failed validation
  assert.equal(files.load('bad'),null);
  assert.throws(() => files.open('bad'), /saved project/);
  assert.equal(files.canRetry('bad'),false);
  assert.equal(await files.save('bad',next),false);
  assert.deepEqual(storage.open().load('bad'),original);
});

test('switching songs retires a pending reader and a worker crash returns to local validation', async () => {
  const {projectReader} = await import('../studio/project-reader.mjs');
  const sent = [], closed = [];
  const reader = projectReader(() => ({
    postMessage(data) { sent.push({worker:this,data}); },
    terminate() { closed.push(this); },
  }));
  const slow = reader.read('one'), current = reader.read('two');
  assert.equal(await slow,undefined);
  assert.deepEqual(sent.map(r=>r.data),[{type:'history',raw:'one'},{type:'history',raw:'two'}]);
  sent[0].worker.onmessage({data:{book:'late'}});
  sent[1].worker.onmessage({data:{book:'new'}});
  assert.equal(await current,'new');
  const interrupted = reader.read('three');
  sent[2].worker.onerror({});
  assert.equal(await interrupted,undefined);
  const cancel = reader.read('four');
  reader.cancel();
  assert.equal(await cancel,undefined);
  assert.deepEqual(closed,sent.map(r=>r.worker));
  assert.equal(await projectReader(()=>{ throw Error('no worker'); }).read('five'),undefined);
});

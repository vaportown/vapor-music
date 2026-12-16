// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {legacyDemos} from '../studio/legacy-demos.mjs';
import {performanceFor} from '../studio/core.mjs';
import {playerDemos as originals} from '../studio/player-demos.mjs';
import {library, custom, openingPart, sessionKey} from '../studio/library.mjs';

const hash = (score) => createHash('sha256').update(score).digest('hex');
const demos = ['River', 'Window', 'Dusk'].map((title) => {
  const a = 'v19.' + title + '/p:piano/A=chords:C;p:K1';
  return {title, a, b: a.replace('K1', 'K2'), published: hash(a)};
});
const project = (score, credits = []) => ({version: 1, score, credits});
function saved(active, histories, catalog = demos) {
  const data = new Map([[sessionKey, active]]);
  for (const [id, history] of Object.entries(histories))
    data.set(sessionKey + '.' + id, JSON.stringify(history));
  return library(catalog, (key) => data.get(key) ?? null);
}

test('fresh and untouched installations open the replacement A/B without reusing the old view', () => {
  assert.equal(saved(null, {}).initial, demos[0].published);
  const old = legacyDemos.map((d) => [project(d.a)]);
  for (const [i, demo] of demos.entries()) {
    const {initial, slots, restore} = saved(String(i), old);
    assert.equal(initial, demo.published);
    assert.equal(slots.size, 4);
    assert.equal(slots.get(initial).demo, demo);
    assert.equal(restore(initial), null);
    assert.deepEqual(restore(i), old[i]);
  }
});

test('keep edited originals, credited takes, full undo history, and the custom project in place', () => {
  const [first, second, third] = legacyDemos;
  const credit = {part: second.part, section: 1, model: 'Studio', source: 'self-reported'};
  const histories = [
    [project(first.b)],
    [project(second.a, [credit])],
    [project(third.a), project(third.b), project(third.a)],
    [project(first.a)],
  ];
  assert.equal(custom, '3');
  for (const [i, history] of histories.entries()) {
    const {initial, slots, restore} = saved(String(i), histories);
    assert.equal(initial, String(i));
    assert.equal(slots.size, demos.length + 4);
    assert.equal(slots.get(initial).demo, undefined);
    assert.deepEqual(restore(initial), history);
  }
});

test('reordering published demos keeps the current project and history attached to the same score', () => {
  const demo = demos[0];
  const history = [project(demo.a), project(demo.b)];
  const {initial, slots, restore} = saved(demo.published, {[demo.published]: history}, demos.toReversed());
  assert.equal(initial, demo.published);
  assert.equal(slots.get(initial).demo, demo);
  assert.deepEqual(restore(initial), history);
});

test('only exact published originals and the earlier published B takes get a short link', () => {
  const {published} = saved(null, {});
  for (const {a, b} of demos) {
    assert.equal(published.get(a), hash(a));
    assert.equal(published.has(b), false);
  }
  for (const {a, b} of legacyDemos) {
    assert.equal(published.get(b), hash(b));
    assert.equal(published.has(a), false);
  }
});

test('invalid storage never selects a missing project or replaces a valid neighbor', () => {
  const history = [project(legacyDemos[0].b)];
  const {initial, slots, restore} = saved('missing', {0: history, 1: [{score: 'invalid'}], 2: null});
  assert.equal(initial, demos[0].published);
  assert.deepEqual(restore('0'), history);
  assert.equal(slots.has('1'), false);
  assert.equal(slots.has('2'), false);
});

test('opening a score selects a visible instrument with notes in its first scene', () => {
  for (const {a} of originals) {
    const p = performanceFor(a);
    const selected = p.parts.find((v) => !v.hidden && v.id === openingPart(p));
    assert.notEqual(selected.kind, 'kit');
    assert.ok(p.events.some((e) => e.section === 0 && e.part === selected.index));
  }
  const drums = performanceFor('v19/d:k909/A=chords:C;d:~four');
  assert.equal(openingPart(drums), 'd');
});

test('eight current demos coexist with saved projects and previous player hashes', () => {
  const next = Array.from({length: 8}, (_, i) => {
    const a = 'v19.Song-' + i + '/p:piano/A=chords:C;p:K3';
    return {title: 'Song ' + i, a, published: hash(a)};
  });
  const [old, edited, untouched] = originals;
  const histories = {
    [old.published]: [project(old.a), project(old.b)],
    [edited.published]: [project(edited.b)],
    [untouched.published]: [project(untouched.a)],
    3: [project(next[2].a)],
  };
  const {slots, initial, restore, published} = saved(edited.published, histories, next);
  assert.equal(initial, edited.published);
  assert.equal(slots.size, 11);
  assert.deepEqual(restore('3'), histories[3]);
  assert.deepEqual(restore(old.published), histories[old.published]);
  assert.equal(slots.has(untouched.published), false);
  for (const d of originals) {
    assert.equal(published.get(d.a), hash(d.a));
    assert.equal(published.has(d.b), false);
  }
  assert.equal(saved(untouched.published, histories, next).initial, next[0].published);
});

test('replacing a mix keeps edits and credits under its old link without duplicating untouched scores', async () => {
  const {demos: catalog} = await import('../studio/demos.mjs');
  const {previousMixes} = await import('../studio/previous-mixes.mjs');
  for (const {title, published: id, a} of previousMixes) {
    assert.equal(hash(a), id);
    const next = catalog.find((d) => d.title === title);
    assert.notEqual(next.published, id);
    const untouched = saved(id, {[id]: [project(a)]}, catalog);
    assert.equal(untouched.slots.has(id), false);
    assert.equal(untouched.initial, next.published);
    const credit = {
      part: openingPart(performanceFor(a)),
      section: 0,
      model: 'Studio',
      source: 'self-reported',
    };
    const edited = [project(a), project(a.replace('v19.', 'v19.Mix-'))];
    for (const history of [edited, [project(a, [credit])]]) {
      const {slots, initial, restore, published} = saved(id, {[id]: history}, catalog);
      assert.equal(initial, id);
      assert.equal(slots.get(id).demo, undefined);
      assert.equal(slots.get(next.published).demo, next);
      assert.deepEqual(restore(id), history);
      assert.equal(published.get(a), id);
    }
  }
});

test('only saved projects with matching names show their source hash', async () => {
  const {previousMixes} = await import('../studio/previous-mixes.mjs');
  const [first, second] = previousMixes.filter((song) => song.title === 'Split Lip');
  const other = previousMixes.find((song) => song.title !== first.title);
  const history = (song) => [project(song.a), project(song.a)];
  const histories = {[first.published]: history(first), [other.published]: history(other)};
  const single = saved(first.published, histories);
  assert.equal(single.slots.get(first.published).title, 'Split Lip · Saved');
  histories[second.published] = history(second);
  const {slots, initial, restore, renameSaved} = saved(second.published, histories);
  assert.equal(initial, second.published);
  for (const {published: id} of [first, second]) {
    assert.equal(slots.get(id).title, 'Split Lip · Saved ' + id.slice(0, 8));
    assert.deepEqual(restore(id), histories[id]);
  }
  assert.equal(slots.get(other.published).title, other.title + ' · Saved');
  assert.ok(renameSaved(second.published, 'New title'));
  assert.equal(slots.get(first.published).title, 'Split Lip · Saved');
  assert.equal(slots.get(second.published).title, 'New title · Saved');
  assert.ok(renameSaved(second.published, first.title));
  assert.notEqual(slots.get(first.published).title, slots.get(second.published).title);
});

test('a blank project edited with unavailable storage keeps its slot when opening a file', () => {
  const {create, slots, renameSaved} = saved(null, {});
  renameSaved(custom, 'My draft');
  assert.notEqual(create('A file'), custom);
  assert.equal(slots.get(custom).savedName, 'My draft');
});

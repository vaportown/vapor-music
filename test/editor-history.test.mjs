// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {openProject} from '../studio/project.mjs';
import {documentFor, addTake, commit, shelf} from '../studio/workspace.mjs';
import {rememberTake, nextEdit, recall} from '../studio/history.mjs';

const project = pitch => openProject('v19.River/p:piano/A=chords:C,F;p:C4,' + pitch);
const scope = {section:0, part:'p', start:1, end:2};
const option = (pitch, props = {manual:true}) => ({scope, project:project(pitch), ...props});
const bookFor = () => documentFor([project('D4')]);
const current = book => book.history.at(-1);
const undo = (book, selected = 0, queued = 0) => recall(book,false,selected,queued);
const redo = (book, selected = 0, queued = 0) => recall(book,true,selected,queued);

function play(book, pitch, selected=0) {
  const finish = rememberTake(current(book),selected);
  const n = addTake(book,option(pitch),selected);
  assert.ok(n);
  finish(n);
  return n;
}

test('undo note gestures before touching the mix, then redo through Keep', () => {
  const book = bookFor(), initial = current(book);
  commit(book,project('E4'));
  const louder = current(book);
  play(book,'F4');
  const first = louder.takes[0];
  play(book,'G4',1);
  const second = louder.takes[0];
  commit(book,second.project);
  const kept = current(book);
  assert.equal(nextEdit(book,false),'score');
  assert.equal(undo(book).take,0);
  assert.equal(current(book),louder);
  assert.equal(nextEdit(book,false),'take');
  assert.equal(undo(book).take,1);
  assert.deepEqual(louder.takes,[first]);
  assert.equal(undo(book,1).take,0);
  assert.deepEqual(louder.takes,[]);
  undo(book);
  assert.equal(current(book),initial);
  assert.equal(undo(book),null);
  redo(book);
  assert.equal(current(book),louder);
  assert.equal(redo(book).take,1);
  assert.deepEqual(louder.takes,[first]);
  assert.equal(redo(book,1).take,1);
  assert.deepEqual(louder.takes,[second]);
  assert.equal(redo(book,1).take,0);
  assert.equal(current(book),kept);
  assert.equal(redo(book),null);
});

test('a background reply survives undo and redo, even when its slot number changes', () => {
  const book = bookFor(), p = current(book);
  const reply = option('A4',{});
  play(book,'F4');
  const mine = p.takes[0];
  assert.equal(addTake(book,reply,1),2);
  const before = undo(book,1,2);
  assert.equal(before.take,0);
  assert.equal(before.queued,1);
  assert.deepEqual(p.takes,[reply]);
  const after = redo(book,0,1);
  assert.equal(after.take,1);
  assert.equal(after.queued,2);
  assert.deepEqual(p.takes,[mine,reply]);
  const newer = option('B4',{});
  assert.equal(addTake(book,newer,1),2);
  undo(book,1,2);
  redo(book,0,1);
  assert.deepEqual(p.takes,[mine,newer]);
});

test('a late reply in the free slot blocks redo without consuming it or displacing either take', () => {
  const book = bookFor(), p = current(book);
  const first = option('E4',{}), second = option('A4',{});
  addTake(book,first);
  play(book,'F4');
  const mine = p.takes[1];
  undo(book,2);
  addTake(book,second,1);
  assert.throws(()=>redo(book),/slots/);
  assert.deepEqual(p.takes,[first,second]);
  assert.equal(nextEdit(book,true),'take');
  p.takes.shift();
  const restored = redo(book,1);
  assert.equal(p.takes[restored.take-1],mine);
  assert.ok(p.takes.includes(second));
});

test('restoring a discarded manual take and branching keeps the other side', () => {
  const book = bookFor(), p = current(book);
  play(book,'F4');
  play(book,'G4');
  const [f,g] = p.takes;
  const finish = rememberTake(p,1);
  p.takes.shift();
  finish(0);
  assert.equal(undo(book).take,1);
  assert.deepEqual(p.takes,[f,g]);
  play(book,'A4',1);
  assert.equal(redo(book),null);
  assert.equal(p.takes[1],g);
  undo(book,1);
  assert.deepEqual(p.takes,[f,g]);
});

test('navigation may be declined before changing the page or discarding a waiting reply', () => {
  const book = bookFor(), initial = current(book);
  commit(book,project('E4'));
  const latest = current(book);
  assert.equal(recall(book,false,0,0,p=>p!==initial),null);
  assert.equal(current(book),latest);
  undo(book);
  assert.equal(recall(book,true,0,0,p=>p!==latest),null);
  assert.equal(current(book),initial);
  assert.equal(nextEdit(book,true),'score');
});

test('committed redo shares the twelve-page bound, persists through restart, and forks on commit', async () => {
  const book = bookFor(), records = new Map();
  const db = () => shelf(()=>({getItem:()=>null}),{
    records, write(key,prev,value) { records.set(key,value); return true; },
  });
  for (let i=0; i<24; ++i) commit(book,project(i%2?'E4':'F4'));
  addTake(book,option('A4'));
  for (let i=0; i<8; ++i) undo(book);
  assert.equal(book.history.length,4);
  assert.equal(book.redo.length,8);
  await db().save('3',book);
  const back = db().load('3');
  for (let i=0; i<8; ++i) assert.ok(redo(back));
  assert.equal(redo(back),null);
  assert.deepEqual(current(back).takes,[option('A4')]);
  undo(back);
  commit(back,project('B4'));
  assert.equal(redo(back),null);
  assert.equal(back.history.length,12);
  assert.equal(current(back).project.score,project('B4').score);
  assert.ok(!JSON.stringify(current(back).project).includes('redo'));
});

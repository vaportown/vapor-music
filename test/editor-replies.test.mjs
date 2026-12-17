// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {clipFor} from '../studio/core.mjs';
import {createBrief, openProject} from '../studio/project.mjs';
import {keepWithAlternatives, manualTake, replyFor, reviewBars, sessionTakes} from '../studio/live-revision.mjs';
import {addTake, commit, documentFor} from '../studio/workspace.mjs';
import {admitReply, skipReply, waitingCount} from '../studio/editor-replies.mjs';

async function session(sound = false) {
  const base = 'v19.Ferry/tempo=120/p:violin/q:epiano/A=chords:C,F;p:C5---,D5---;q:G3,C3/form=A.A';
  const scope = {part:'p', section:1, start:2, end:4};
  const brief = await createBrief(base,scope,'Change the ending.',{sound});
  const job = {base,scope,brief,tag:Symbol(),version:0};
  const project = openProject(base), book = documentFor([project]);
  const page = () => book.history.at(-1);
  for (const clip of ['E5---,D5---', 'F5---,D5---']) addTake(book,manualTake(project,scope,clip));
  const reply = (value,model='Player') => replyFor(job,JSON.stringify({
    ...brief.example,model,...(sound ? {sound:value} : {clip:value}),
  }));
  const offer = (source,selected=0) => admitReply(book,job,source,selected);
  const hear = slot => clipFor(page().takes[slot-1].project.score,scope);
  return {job,book,page,reply,offer,hear,scope};
}

test('the oldest reply gets the next free slot only on Try, with conflicts against the latest A', async () => {
  const {job,book,page,reply,offer,hear,scope} = await session();
  const first = await reply('A5---,C5---');
  const second = await reply('C5---,F5---');
  assert.equal(offer(first),0);
  const other = keepWithAlternatives(page(),job,1,0);
  commit(book,page().takes[0].project);
  page().takes = other;
  assert.equal(offer(second),0);
  assert.equal(waitingCount(job),2);
  assert.equal(job.waiting,first);
  assert.equal(job.version,0);
  assert.equal(page().takes.length,1);
  assert.equal(offer(job.waiting),2);
  assert.equal(job.waiting,second);
  assert.equal(hear(2),'A5---,C5---');
  assert.deepEqual(reviewBars(page().project,page().takes[1]),[{start:2,end:3,a:'E5---',b:'A5---'}]);
  assert.equal(offer(job.waiting,2),0);
  assert.equal(waitingCount(job),1);
  page().takes.shift();
  assert.equal(offer(job.waiting,1),2);
  assert.equal(hear(2),'E5---,F5---');
  assert.equal(clipFor(page().project.score,scope),'E5---,D5---');
  assert.deepEqual(sessionTakes(page(),job),[2,1]);
  assert.equal(waitingCount(job),0);
  assert.equal(job.version,2);
});

test('duplicate, invalid, and excess replies cannot replace a waiting take or fill the project history', async () => {
  const {job,book,reply,offer,page} = await session();
  const saved = JSON.stringify(book);
  const pending = await Promise.all(['G','A','B','D'].map(n=>reply(n+'5---,C5---')));
  for (const source of pending) assert.equal(offer(source),0);
  const echo = await reply('A5---,C5---','Other');
  assert.throws(()=>offer(echo),/already waiting/);
  const own = await reply('E5---,D5---');
  assert.throws(()=>offer(own),/own take/);
  const extra = await reply('F5---,C5---');
  assert.throws(()=>offer(extra),/4 replies/);
  assert.equal(JSON.stringify(book),saved);
  assert.equal(waitingCount(job),4);
  assert.equal(job.version,0);
  for (const expected of pending) {
    assert.equal(job.waiting,expected);
    skipReply(job);
  }
  assert.equal(waitingCount(job),0);
  assert.equal(offer(extra),0);
  page().takes.pop();
  assert.equal(offer(job.waiting),2);
  assert.equal(job.version,1);
});

test('trying a reply that matches A reports it and advances exactly once', async () => {
  const {job,book,page,reply,offer,hear,scope} = await session();
  const first = await reply('G5---,D5---');
  const second = await reply('C5---,F5---');
  offer(first);
  offer(second);
  commit(book,manualTake(page().project,scope,first.clip).project);
  const stale = await reply(first.clip);
  assert.throws(()=>offer(stale),/matches A/);
  assert.equal(waitingCount(job),2);
  assert.throws(()=>offer(job.waiting),/matches A/);
  assert.equal(job.waiting,second);
  assert.equal(offer(job.waiting),1);
  assert.equal(hear(1),'G5---,F5---');
  assert.equal(waitingCount(job),0);
  assert.equal(job.version,1);
});

test('sound changes in a different key order occupy one waiting place', async () => {
  const {job,page,reply,offer} = await session(true);
  const first = await reply({rev:47,pressure:55});
  const echo = await reply({pressure:55,rev:47});
  const second = await reply({rev:46,pressure:54});
  offer(first);
  assert.throws(()=>offer(echo),/already waiting/);
  offer(second);
  skipReply(job);
  assert.equal(job.waiting,second);
  page().takes.pop();
  assert.equal(offer(job.waiting),2);
  assert.equal(waitingCount(job),0);
});

test('the same notes written out or repeated count as one waiting take', async () => {
  const {job,reply,offer} = await session();
  assert.equal(offer(await reply('G5---*2')), 0);
  const expanded = await reply('G5---,G5---', 'Another player');
  assert.throws(() => offer(expanded), /already waiting/);
  assert.equal(waitingCount(job), 1);
});

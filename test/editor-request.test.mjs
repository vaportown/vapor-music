// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {moveRequest, waitForRequest} from '../studio/editor-request.mjs';
import {offerReply, replyFor, sessionTakes} from '../studio/live-revision.mjs';
import {createBrief} from '../studio/project.mjs';

const base = 'v19.Moths/p:piano/q:epiano/d:k909/A=chords:C,F,C,G;p:C4,D4,E4,F4;q:G3,C3,E3,B2;d.k:x...,..x.;d.h:...X';
const active = () => true;
const response = (brief, clip) => JSON.stringify({...brief.example, clip, model:'Reader'});

async function selections() {
  const first = {section:0, part:'p', start:0, end:2};
  const second = {section:0, part:'q', start:2, end:4};
  const job = {id:'local', tag:Symbol(), version:0, pages:new WeakSet(), label:'Piano',
    base, scope:first, brief:await createBrief(base,first,'Play a fifth.',{withParts:true})};
  const next = {base, scope:second, label:'Electric piano', brief:await createBrief(base,second,'Answer on beat four.')};
  return {job, next};
}

test('move a session without sharing other parts again or replacing the take playing in B', async () => {
  const {job,next} = await selections();
  const first = {...job};
  const page = {project:{score:base, credits:[]}, takes:[]};
  job.pages.add(page);
  const book = {history:[page]};
  const old = response(job.brief, 'G4,D4');
  assert.ok(job.brief.accompaniment);
  assert.equal(offerReply(book,job,await replyFor(job,old),0),1);
  const prior = page.takes[0];
  const file = Promise.withResolvers();
  let wrote;
  const change = moveRequest(job,next,(id,text) => {
    assert.equal(id,'local');
    wrote = JSON.parse(text);
    return file.promise;
  },active);
  let ready = false;
  const reader = waitForRequest(job).then(() => { ready = true; });
  await assert.rejects(moveRequest(job,next,assert.fail,active),/waiting/);
  assert.equal(ready,false);
  assert.deepEqual(wrote,next.brief);
  assert.ok(!('accompaniment' in wrote));
  assert.equal(job.brief,first.brief);
  assert.deepEqual(sessionTakes(page,job),[1]);
  file.resolve('request-2.json');
  assert.equal(await change,'request-2.json');
  await reader;
  assert.equal(ready,true);
  assert.equal(job.id,'local');
  assert.ok(job.pages.has(page));
  assert.equal(job.brief,next.brief);
  assert.equal(job.label,next.label);
  assert.notEqual(job.tag,first.tag);
  assert.deepEqual(sessionTakes(page,job),[]);
  await assert.rejects(replyFor(job,old),/request|selection/i);
  const fresh = await replyFor(job,response(wrote,'F3,B2'));
  assert.equal(offerReply(book,job,fresh,1),2);
  assert.equal(page.takes[0],prior);
  assert.deepEqual(sessionTakes(page,job),[2]);
  assert.equal(job.version,2);
  assert.equal(page.project.score,base);
});

test('a failed write, closed session, or changed scope leaves the previous request intact', async () => {
  for (const outcome of ['cancel','write','filename','empty']) {
    const {job,next} = await selections();
    const original = {...job};
    let live = true;
    const fail = async () => {
      if (outcome === 'write') throw new Error('disk full');
      if (outcome === 'empty') return false;
      if (outcome === 'filename') return '../request-2.json';
      live = false;
      return 'request-2.json';
    };
    const change = moveRequest(job,next,fail,() => live);
    const arrived = waitForRequest(job);
    await assert.rejects(change,/disk full|changed|Retry/);
    await arrived;
    assert.deepEqual(job,original);
    const {clip} = await replyFor(job,response(original.brief,'D4,F4'));
    assert.equal(clip,'D4,F4');
    assert.equal(await moveRequest(job,next,() => 'request-3.json',active),'request-3.json');
  }
});

test('reject unreviewed, oversized, or competing requests before publishing a file', async () => {
  const {job,next} = await selections();
  const original = {...job};
  await assert.rejects(moveRequest(job,next,assert.fail,() => false),/selection changed/);
  job.waiting = {};
  await assert.rejects(moveRequest(job,next,assert.fail,active),/waiting/);
  delete job.waiting;
  for (const instruction of ['  ', 'a'.repeat(2001)]) {
    const brief = {...next.brief,instruction};
    await assert.rejects(moveRequest(job,{...next,brief},assert.fail,active),/Describe/);
  }
  const brief = {...next.brief, accompaniment:[{clip:'é'.repeat(65536)}]};
  await assert.rejects(moveRequest(job,{...next,brief},assert.fail,active),/shorter/);
  assert.deepEqual(job,original);
});

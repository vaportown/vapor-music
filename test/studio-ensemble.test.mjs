// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sessionKey} from '../studio/library.mjs';
import {clipFor, replaceClip} from '../studio/core.mjs';
import {createBrief, propose, openProject} from '../studio/project.mjs';
import {addTake, documentFor, shelf} from '../studio/workspace.mjs';
import {
  changedBars, keepWithAlternatives, manualTake, offerReply, reconcile, replyFor, resolve, reviewBars,
} from '../studio/live-revision.mjs';

const base = 'v19.Ferry/p:piano/q:epiano/b:pickbass/d:k909/A=chords:C,F,C,G;p:C4,D4,E4,F4;q:G3,C3,E3,B2;b:C2,F2,C2,G2;d.k:x...,..x.;d.h:...X';
const scope = {section:0, part:'p', start:1, end:3};
const bass = {...scope, part:'b'};
const kick = {...scope, part:'d', lane:'k'};
const hat = {...scope, part:'d', lane:'h'};
const voices = [{part:'b'}, {part:'d', lane:'k'}];
const instruction = 'Play the offbeat together';
async function setup() {
  const brief = await createBrief(base, scope, instruction, {voices, withParts:true});
  const take = structuredClone(brief.example);
  take.clip = 'F4,E4';
  take.voices[0].clip = 'G2,A2';
  take.voices[1].clip = '..x.,..x.';
  take.model = 'Player';
  const job = {base, brief, scope, version:0, tag:Symbol()};
  return {job, take, brief, raw:JSON.stringify(take)};
}

test('a single reviewed reply can coordinate piano, bass, and a kick without writing the rest of the kit', async () => {
  const {brief, raw} = await setup();
  assert.equal(brief.example.version, 3);
  assert.deepEqual(brief.example.voices, [
    {part:'b',instrument:'pickbass',clip:'F2,C2'},
    {part:'d',lane:'k',instrument:'k909',clip:'..x.,x...'},
  ]);
  assert.deepEqual(brief.accompaniment.map(r=>r.lane ?? r.part).sort(), ['h','q']);
  const next = await propose(base, brief, raw);
  assert.equal(clipFor(next.score, scope), 'F4,E4');
  assert.equal(clipFor(next.score, bass), 'G2,A2');
  assert.equal(clipFor(next.score, kick), '..x.,..x.');
  assert.equal(clipFor(next.score, hat), clipFor(base, hat));
  for (const t of [scope,bass,kick]) for (const start of [0,3]) {
    const outside = {...t,start,end:start+1};
    assert.equal(clipFor(next.score, outside), clipFor(base, outside));
  }
  assert.deepEqual(next.edits.map(e=>e.credit.part), ['p','b','d']);
});

test('the default edit grants one part and read-only accompaniment never grants write access', async () => {
  const {brief, take} = await setup();
  const single = await createBrief(base, scope, instruction, {withParts:true});
  assert.equal(single.example.version, 2);
  await assert.rejects(propose(base,single,JSON.stringify({...single.example,clip:'F4,E4',voices:take.voices})));
  for (const corrupt of [
    t=>t.voices.reverse(), t=>t.voices.pop(), t=>t.voices.push(t.voices[0]),
    t=>t.voices[0].part='q', t=>t.voices[0].instrument='q', t=>t.voices[0].lane='k',
    t=>t.voices[0].firstBar=1, t=>t.voices[1].lane='h', t=>delete t.voices[1].lane,
    t=>t.voices=null, t=>t.voices[0]=null, t=>t.voices[0].clip='X3',
    t=>t.voices[1].clip='x.,x.;d.h:....', t=>t.voices[0].clip=1, t=>t.version=2,
    t=>t.voices[0].clip='C4'.repeat(2049),t=>t.voices[1].clip='x'.repeat(8192),
  ]) {
    const copy = structuredClone(take);
    corrupt(copy);
    await assert.rejects(propose(base,brief,JSON.stringify(copy)), RangeError);
  }
  await assert.rejects(propose(base, brief, JSON.stringify(brief.example)), /change/i);
  await assert.rejects(propose(base.replace('G3','A3'), brief, JSON.stringify(take)), /score/i);
});

test('scope never comes from extra reply fields, duplicated targets, or another occurrence', async () => {
  for (const voices of [
    [{part:'p'}], [{part:'b'},{part:'b'}], [{part:'b',start:0}], [{part:'q',section:2}],
    [{part:'d'}], [{part:'q',lane:'k'}], [{part:'w'}], [{part:'d',lane:'nope'}],
    Array.from({length:8},()=>({part:'b'})), [null], 'q',
  ]) await assert.rejects(createBrief(base,scope,instruction,{voices}),RangeError);
  const brief = await createBrief(base, {part:'p',section:0},instruction,{voices:[{part:'q'}]});
  assert.equal(brief.example.firstBar,1);
  assert.equal(brief.example.bars,4);
  assert.equal(brief.example.version,3);
  assert.equal(brief.example.clip,'C4,D4,E4,F4');
  assert.equal(brief.accompaniment,undefined);
  assert.deepEqual(brief.example.voices,[{part:'q',instrument:'epiano',clip:'G3,C3,E3,B2'}]);
});

test('two changes on the same beat remain separate choices, including a clash with the player', async () => {
  const {job, raw} = await setup();
  const book = documentFor([openProject(replaceClip(base,{...bass,clip:'F2,D2'}))]);
  const page = book.history[0];
  const original = page.project.score;
  const source = await replyFor(job,raw);
  assert.equal(offerReply(book,job,source,0), 1);
  const b = page.takes[0];
  assert.equal(page.project.score, original);
  assert.equal(b.edits.length, 3);
  assert.deepEqual(changedBars(b),[1,2]);
  assert.deepEqual(b.conflicts,[2]);
  const bars = reviewBars(page.project,b);
  assert.deepEqual(bars.map(c=>[c.label,c.start,c.a,c.b,!!c.conflict]), [
    ['p',1,'D4','F4',false],['b',1,'F2','G2',false],['b',2,'D2','A2',true],['d.k',2,'x...','..x.',false],
  ]);
  const use = rows=>resolve(page.project,b,new Set(rows.map(r=>r.key)));
  assert.equal(use([]),null);
  assert.equal(use(bars),b);
  const selected = use([bars[0],bars[3]]).project;
  assert.equal(clipFor(selected.score,scope),'F4,E4');
  assert.equal(clipFor(selected.score,bass),'F2,D2');
  assert.equal(clipFor(selected.score,kick),'..x.,..x.');
  assert.deepEqual(selected.credits.map(c=>[c.model,c.part,c.start,c.end]),[['Player','p',1,2],['Player','d',2,3]]);
  assert.deepEqual(keepWithAlternatives(page,job,1,1,selected),[]);
  assert.equal(page.project.score, original);
});

test('a reply may leave the lead unchanged and decline each part the player has already written', async () => {
  const {job, take, brief} = await setup();
  take.clip = brief.example.clip;
  take.voices[1].clip = brief.example.voices[1].clip;
  take.voices[0].clip = 'G2,C2';
  const source = await replyFor(job, JSON.stringify(take));
  const project = openProject(replaceClip(base,{...bass,clip:'F2,B2'}));
  const b = reconcile(project, source);
  assert.deepEqual(b.scope,bass);
  assert.equal(b.edits, undefined);
  assert.equal(clipFor(b.project.score,bass),'G2,B2');
  assert.equal(reconcile(b.project,source), null);
});

test('pencil edits of one member keep the rest audible, preserve credit by bar, and survive keeping another take', async () => {
  const {job,raw} = await setup();
  const book = documentFor([openProject(base)]);
  const page = book.history[0];
  const project = page.project;
  const band = reconcile(project,await replyFor(job,raw));
  const edited = manualTake(project, bass, 'B2,A2', band);
  assert.equal(edited.manual,true);
  assert.equal(clipFor(edited.project.score,scope),'F4,E4');
  assert.equal(clipFor(edited.project.score,kick),'..x.,..x.');
  assert.equal(clipFor(edited.project.score,bass),'B2,A2');
  assert.deepEqual(edited.project.credits.filter(c=>c.part==='b').map(c=>[c.start,c.end]),[[2,3]]);
  const restored = manualTake(project, bass, 'F2,C2', edited);
  assert.equal(restored.edits.length,2);
  assert.equal(clipFor(restored.project.score,bass),'F2,C2');
  const single = manualTake(project, scope, 'G4,E4');
  page.takes.push(single,edited);
  const [rebased] = keepWithAlternatives(page,null,1,0);
  assert.equal(rebased.manual,true);
  assert.deepEqual(rebased.conflicts,[1]);
  assert.equal(clipFor(rebased.project.score,bass),'B2,A2');
  assert.throws(()=>manualTake(project,hat,'X...,..X.',edited),/selection/);
});

test('a restart preserves the review and rejects a saved group with overlapping or unrelated targets', async () => {
  const {job, raw} = await setup();
  const book = documentFor([openProject(replaceClip(base,{...bass,clip:'F2,D2'}))]);
  const page = book.history[0];
  offerReply(book,job,await replyFor(job,raw),0);
  const clone = () => JSON.parse(JSON.stringify(book));
  const read = book => shelf(()=>null,{records:new Map([[sessionKey+'.test',JSON.stringify(book)]])}).load('test');
  const again = read(book);
  assert.deepEqual(reviewBars(page.project,again.history[0].takes[0]),reviewBars(page.project,page.takes[0]));
  for (const corrupt of [
    t => t.edits.pop(), t => t.edits.push(t.edits[1]), t => t.edits[1].scope.start=0,
    t => t.edits[1].conflicts=[0], t => delete t.conflicts, t => t.scope.part='q',
    t => t.edits[0].scope.part='b', t => t.edits[0].scope.part='bad', t=>t.edits=[],
    t=>t.edits[1].scope.part='q',t => t.edits[1].scope.lane='s',t => t.edits[1].conflicts=[2,2],
  ]) {
    const broken = clone(), t = broken.history[0].takes[0];
    corrupt(t);
    assert.equal(read(broken),null, String(corrupt));
  }
});

test('dropping the first edited part in a manual group leaves the other shortcut available', async () => {
  const {job,raw} = await setup();
  const book = documentFor([openProject(base)]), page = book.history[0];
  const source = await replyFor(job,raw);
  const band = reconcile(page.project,source);
  const one = manualTake(page.project,scope,'G4,E4',band);
  const two = manualTake(page.project,scope,'D4,E4',one);
  assert.equal(addTake(book,one),1);
  assert.equal(addTake(book,two,1),1);
  assert.equal(page.takes.length,1);
  assert.equal(page.takes[0].scope.part,'b');
});

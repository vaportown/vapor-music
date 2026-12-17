// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBrief, openProject, propose, revise} from '../studio/project.mjs';
import {performanceFor, replaceClip} from '../studio/core.mjs';
import {applySound, sceneSound} from '../studio/sound.mjs';
import {offerReply, reconcile, replyFor, resolve, reviewBars} from '../studio/live-revision.mjs';
import {documentFor, shelf} from '../studio/workspace.mjs';

const score = 'v19.Orchard/tempo=94/human=0/space=hall.decay51/v:violin.pressure39.rev14/b:nylon.pan-36/d:k909.rev2' +
  '/A=chords:C,F;v:C5---,A4-G4-;b:C3,F3;d.k:x...;d.rev:..x./B=A;v:E5---,F5----/form=A.A.B';
const scope = {part:'v', section:1, start:2, end:4};
const ask = (target=scope,options={}) => createBrief(score, target, 'Lean into the bow, then move away.', {sound:true,...options});
const data = (brief,sound,other={}) => JSON.stringify({...brief.example, sound, model:'Player', ...other});
const play = text => performanceFor(text);
function setting(text, word, target=scope) {
  const c = sceneSound(play(text),target).controls.find(c=>c.word===word);
  return c.sweep && c.end!==c.start ? [c.start,c.end] : c.start;
}

test('a reviewed sound request changes one occurrence while the written notes and their credits stay put', async () => {
  const brief = await ask();
  assert.equal(brief.example.version,4);
  assert.equal(brief.room,'hall');
  assert.deepEqual(brief.example.sound,{});
  assert.equal(brief.accompaniment,undefined);
  assert.ok(brief.controls.some(c=>c.word==='pressure' && c.current===39 && !c.sweep));
  assert.ok(!brief.controls.some(c=>c.word==='pick'));
  assert.equal(brief.controls.find(c=>c.word==='rev').current,14);
  const result = await propose(score,brief,data(brief,{pressure:67,rev:[14,41]}));
  const a = play(score), b = play(result.score);
  assert.deepEqual(b.events,a.events);
  for (const section of [0,1,2]) {
    const part = {...scope, section};
    assert.equal(setting(result.score,'pressure',part),section===1?67:39);
    assert.deepEqual(setting(result.score,'rev',part),section===1?[14,41]:14);
  }
  assert.deepEqual(b.track.space,a.track.space);
  assert.equal(result.sound.model,'Player');
  const credit = {...scope,source:'self-reported',model:'Writer'};
  const project = openProject(JSON.stringify({version:1,score,credits:[credit]}));
  assert.deepEqual(revise(project,result,scope).credits,project.credits);
  const kit = await ask({...scope,part:'d',lane:'s'},{withParts:true});
  assert.ok(kit.accompaniment.some(r=>r.part==='b'));
  const changed = await propose(score,kit,data(kit,{rev:[12,60]}));
  assert.deepEqual(play(changed.score).events,a.events, 'kit send and reverse cymbal have separate fields');
  assert.deepEqual(setting(changed.score,'rev',{section:1,part:'d'}),[12,60]);
});

test('a reply cannot expand the scene, change clips, or reach a shared bus through a sound setting', async () => {
  const b = await ask();
  await assert.rejects(ask({...scope,end:3}),/whole scene/);
  await assert.rejects(ask(scope,{voices:[{part:'b'}]}),/sound/i);
  for (const invalid of [{},[],null,{rev:14},{pressure:3.2},{rev:[101,1]},{pressure:[20,50]},
    {rev:[12]}, {dly:[2,4,6]}, {tone:'45'}, {rev:null}, {pick:8},{pan:11},{ceil:0},{'master.gain':12},
    {rev:[12,'22']},{constructor:1}, {['__proto__']:[10,20]}]) {
    await assert.rejects(propose(score,b,data(b,invalid)), RangeError);
  }
  for (const bad of [{version:2},{part:'b'},{clip:'F4,C4'},{part:'v',lane:'s'},{voices:[]},
    {base:'changed'},{request:''},{bars:3},{changes:[]},{foo:'additional'}])
    await assert.rejects(propose(score,b,data(b,{pressure:57},bad)),RangeError);
  const forged = {...b,controls:[...b.controls,{word:'pan',min:-100,max:100}]};
  await assert.rejects(propose(score,forged,data(forged,{pan:-60})), RangeError);
  const notes = await ask(scope,{sound:false});
  await assert.rejects(propose(score,notes,data(notes,{pressure:67},{clip:'C5,F5'})),RangeError);
});

test('an instrument reply follows note edits and keeps a disputed slider on A in a partial mix', async () => {
  const brief = await ask();
  const job = {base:score, scope, brief, tag:Symbol(), version:0};
  const source = await replyFor(job, data(brief, {pressure:78,rev:[15,29]}));
  const notes = replaceClip(score,{...scope,clip:'D5---,E5-G5-'});
  const changed = applySound(applySound(notes,scope,'pressure',[44]),scope,'cho',[28]);
  const project = openProject(changed);
  const book = documentFor([project]);
  assert.equal(offerReply(book,job,source,0),1);
  const take = book.history[0].takes[0];
  assert.deepEqual(play(take.project.score).events,play(changed).events);
  assert.equal(setting(take.project.score,'cho'),28);
  const rows = reviewBars(project,take);
  assert.deepEqual(rows.map(r=>[r.key,r.conflict]),[['pressure',true],['rev',false]]);
  const active = new Set(rows.filter(r=>!r.conflict).map(r=>r.key));
  const mix = resolve(project,take,active).project;
  assert.equal(setting(mix.score,'pressure'),44);
  assert.deepEqual(setting(mix.score,'rev'),[15,29]);
  assert.equal(resolve(project,take,new Set()),null);
  assert.equal(resolve(project,take,new Set(['pressure','rev'])),take);
  assert.equal(reconcile(take.project,source),null);
  assert.equal(project.score,changed);
});

test('saved alternatives must replay exactly as the listed changes to sound',async () => {
  const brief = await ask();
  const project = openProject(score);
  const book = documentFor([project]);
  const job = {base:score, scope, brief, tag:Symbol(), version:0};
  const source = await replyFor(job, data(brief, {rev:[8,22],pressure:66}));
  offerReply(book,job,source,0);
  const load = (edit=()=>{}) => {
    const raw = JSON.parse(JSON.stringify(book));
    edit(raw.history[0].takes[0]);
    return shelf(()=>({getItem:()=>JSON.stringify(raw)})).load('song');
  };
  const take = load().history[0].takes[0];
  assert.deepEqual(reviewBars(project,take).map(b=>b.key),['rev','pressure']);
  for (const damage of [
    t=>t.project.score=t.project.score.replace('C5','D5'), t=>t.project.credits.push({...scope,model:'X',source:'self-reported'}),
    t=>t.scope.end--, t=>t.manual=true, t=>t.edits=[], t=>t.conflicts=[2],
    t=>t.sound.changes.pop(),t=>t.sound.changes.push(t.sound.changes[0]),t=>t.sound.changes[0].value=['A',2],
    t=>t.sound.changes[0].word='pan',t=>t.sound.changes[0].original={},t=>t.sound.model='?'
  ]) assert.equal(load(damage),null, String(damage));
});

test('brief --sound and propose preview an instrument with a fixed score',t=>{
  const root = mkdtempSync(join(tmpdir(),'sound-take-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const cli = (command,...args)=>spawnSync(process.execPath,['bin/vapor-music.mjs',command,'-',...args],
    {encoding:'utf8',input:score});
  const ask = ['--section','2','--part','v','--sound','--instruction','Open up the bow'];
  for (const flags of [['--also','b'],['--start','3','--end','3'],['--sound']])
    assert.notEqual(cli('brief',...ask,...flags).status,0);
  const result=cli('brief',...ask);
  assert.equal(result.status,0,result.stderr);
  const brief=JSON.parse(result.stdout);
  assert.equal(brief.example.version,4);
  const request=join(root,'request.json'), take=join(root,'take.json');
  writeFileSync(request,result.stdout);
  const testResponse = patch => {
    writeFileSync(take,data(brief,patch));
    return cli('propose','--context',request,'--response',take);
  };
  assert.notEqual(testResponse({pan:-100}).status,0);
  const next=testResponse({pressure:71});
  assert.equal(next.status,0,next.stderr);
  const project=openProject(next.stdout);
  assert.equal(setting(project.score,'pressure'),71);
  assert.deepEqual(play(project.score).events,play(score).events);
});

test('a reply belongs to the reviewed scene even while the player moves to another one', async () => {
  const brief = await ask();
  const job = {base:score, scope:{...scope,section:0,start:0,end:2}, brief};
  await assert.rejects(replyFor(job, data(brief,{rev:43})), /selection/);
});

test('touching a control across takes retires just that change and preserves the playing alternative', async () => {
  const {moveTakes, sessionTakes, keepWithAlternatives} = await import('../studio/live-revision.mjs');
  const job = {base:score, scope, brief:await ask(), tag:Symbol(), version:0};
  const project = openProject(score);
  const book = documentFor([project]), page = book.history[0];
  offerReply(book,job,await replyFor(job,data(job.brief,{rev:[14,29],pressure:66})),0);
  const manual = {manual:true, scope, project:openProject(replaceClip(score,{...scope,clip:'G4---,A4---'}))};
  page.takes.push(manual);
  const adjust = (word,v) => x => openProject(applySound(x.score,scope,word,[v]));
  const next = adjust('rev',21)(project);
  const step = moveTakes(page.takes, next, adjust('rev',21), 1);
  assert.equal(step.take,1);
  const changed = {project:next,takes:step.alternatives};
  assert.deepEqual(sessionTakes(changed,job),[1]);
  assert.deepEqual(reviewBars(next,changed.takes[0]).map(b=>b.key),['pressure']);
  const [again] = keepWithAlternatives(changed,job,2,1);
  assert.equal(setting(again.project.score,'rev'),21);
  assert.equal(setting(again.project.score,'pressure'),66);
  const restored = shelf(()=>({getItem:()=>JSON.stringify({...book,history:[changed]})})).load('song');
  assert.deepEqual(restored.history[0].takes[0].project,step.alternatives[0].project);
  const move = adjust('pressure',50);
  for (const [active,remaining] of [[0,0],[1,0],[2,1]]) {
    const last = moveTakes(changed.takes,move(next),move,active);
    assert.deepEqual(last,{take:remaining,alternatives:[{...manual,project:move(changed.takes[1].project)}]});
  }
});

test('retrying a waiting sound that now matches A frees the request without using either take slot', async () => {
  const job = {base:score, scope, brief:await ask(), tag:Symbol(), version:0};
  const project = openProject(score), book = documentFor([project]);
  const busy = ['B4---,C5---','G4---,A4---'].map(clip => ({
    scope,manual:true,project:openProject(replaceClip(score,{...scope,clip})),
  }));
  const page = book.history[0];
  page.takes = busy.slice();
  const pending = await replyFor(job,data(job.brief,{rev:55}));
  assert.equal(offerReply(book,job,pending,2),0);
  assert.equal(job.waiting,pending);
  page.project = openProject(applySound(score,scope,'rev',[55]));
  page.takes.pop();
  // A different rejected reply must leave the waiting one intact.
  assert.throws(()=>offerReply(book,job,{...pending},1),/matches A/);
  assert.equal(job.waiting,pending);
  assert.throws(()=>offerReply(book,job,pending,1),/matches A/);
  assert.equal(job.waiting,null);
  assert.equal(job.version,0);
  assert.deepEqual(page.takes,[busy[0]]);
  const next = await replyFor(job,data(job.brief,{pressure:51}));
  assert.equal(offerReply(book,job,next,1),2);
  assert.equal(job.waiting,null);
  assert.equal(job.version,1);
});

test('matching sound replies protect the audible take and a shared slider can unite two alternatives', async () => {
  const {moveTakes, sessionTakes} = await import('../studio/live-revision.mjs');
  const job = {base:score, scope, brief:await ask(), tag:Symbol(), version:0};
  const project = openProject(score), book = documentFor([project]);
  const reply = (model,rev) => replyFor(job,data(job.brief,{pressure:66,rev},{model}));
  const first = await reply('First',31), second = await reply('Second',71);
  assert.equal(offerReply(book,job,first,0),1);
  assert.equal(offerReply(book,job,await reply('Other',31),1),0);
  assert.equal(offerReply(book,job,second,1),2);
  const {takes} = book.history[0];
  const move = original => openProject(applySound(original.score,scope,'rev',[26]));
  const next = move(project);
  for (const [selected,queued,model] of [[1,2,'First'],[2,1,'Second'],[0,2,'Second']]) {
    const {alternatives,take} = moveTakes(takes,next,move,selected,queued);
    assert.equal(take,selected ? 1 : 0);
    assert.equal(alternatives.length,1);
    assert.deepEqual(sessionTakes({takes:alternatives},job),[1]);
    assert.equal(alternatives[0].sound.model,model);
    assert.deepEqual(reviewBars(next,alternatives[0]).map(b=>b.key),['pressure']);
    assert.equal(setting(alternatives[0].project.score,'rev'),26);
  }
  assert.deepEqual(takes.map(t=>t.sound.model),['First','Second']);
});

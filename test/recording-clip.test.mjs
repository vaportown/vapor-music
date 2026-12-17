// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor, replaceClip} from '../studio/core.mjs';
import {transcribe} from '../audio/media-notes.mjs';
import {planRecording, recordedClip} from '../studio/recording-clip.mjs';
import {openProject} from '../studio/project.mjs';

const scope = {section:0, part:'p', start:1, end:3};
const score = 'v19/human=0/tempo=120/p:piano.lag24/A=chords:C,F,G,C;p:K1...,2...,3...,4...;p.lag:-8';
function take(events, {bpm=120, grid=4, timing='played', kind='melody'}={}) {
  const drums = kind === 'drums';
  const notes = events.map(([pitch,start,end,lane],i) =>
    ({pitch,start,end,lane,velocity:80+i,confidence:1}));
  return {kind,...transcribe(notes,{bpm,grid,kind,timing,beats:4,minimum:0,duration:12,patch:drums ? 'kit' : 'piano'})};
}
function replace(raw, selection, detected, timing='played') {
  const p = performanceFor(raw);
  const result = recordedClip(p,selection,detected,timing);
  const next = performanceFor(replaceClip(raw,{...selection,clip:result.clip}));
  return {...result, p,next};
}
test('a partial take keeps the pitch frame, pads rests, and compensates for local lag', () => {
  const {clip,p,next,count} = replace(score,scope,take([[60,0,.25],[71,.243,.47]]));
  assert.equal(count,2);
  assert.ok(clip.startsWith('Kv080l08C4-v081l01B4'));
  assert.equal(clip.split(',').length,2);
  assert.deepEqual(next.events.map(n=>n.pitch),[p.events[0].pitch,60,71,p.events.at(-1).pitch]);
  for(const [i,start] of [2,2.243].entries()) assert.ok(Math.abs(next.events[1+i].t-start)<.0001);
  assert.deepEqual(next.events.at(-1),p.events.at(-1));
});
test('the project shapes the grid, playback follows swing, rubato, and tempo changes', () => {
  const raw = score.replace('human=0','human=0/swing=61').replace('p.lag:-8','p.lag:4;tempo.rubato:36_10_-4');
  for (const bpm of [100,120,148]) {
    const take1 = take([[65,.5*60/bpm,.9*60/bpm]],{bpm});
    const grid = replace(raw,scope,take1,'grid'), played = replace(raw,scope,take1);
    assert.equal(grid.next.events[1].beat,4.5);
    assert.ok(grid.next.events[1].t > 2.31);
    assert.ok(Math.abs(played.next.events[1].t-2.25)<.0006);
    assert.equal(played.next.events[1].pitch,65);
  }
});
test('odd meters use whole project bars and report shifts outside v19 timing', () => {
  const raw = score.replace('tempo=120','tempo=60/meter=7.8');
  const found = take([[61,.22,.55],[65,3.5,3.9]],{bpm:60,grid:2});
  const {clip, warnings,next} = replace(raw,scope,found);
  assert.ok(clip.startsWith('Kv080l99qDb4'));
  assert.match(warnings.join(' '),/99 ms/);
  assert.equal(next.events[2].beat,7);
  assert.throws(()=>replace(raw,scope,take([[61,0,.3]],{grid:3})),/even/);
});
test('drums change one selected lane, leaving the rest of the kit alone', () => {
  const raw = 'v19/human=0/tempo=120/d:kit/A=chords:C,F,G,C;d.k:x...;d.h:xxxx;d.s:.x.x';
  const selected = {...scope,part:'d',lane:'s'};
  const notes = take([[36,.1,.16,'k'],[38,.257,.32,'s'],[42,.9,.97,'h']],{kind:'drums'});
  const {next,p,count} = replace(raw,selected,notes);
  assert.equal(count,1);
  const hits = next.events.filter(e=>e.lane==='s' && e.beat>=4 && e.beat<12);
  assert.equal(hits.length,1);
  assert.ok(Math.abs(hits[0].t-2.257)<.0006);
  assert.deepEqual(next.events.filter(e=>e.lane!=='s'),p.events.filter(e=>e.lane!=='s'));
  for(const lane of ['c','p']) assert.throws(()=>replace(raw,{...selected,lane},notes),/lane/);
  assert.throws(()=>replace(raw,selected,take([[57,0,.2]])),/drum/i);
  assert.throws(()=>replace(score,scope,notes),/pitched/);
});
test('never silently throw away attacks that collide or fall outside the selected bars', () => {
  assert.throws(()=>replace(score,scope,take([[55,.002,.03],[60,.04,.1]])),/finer/);
  assert.throws(()=>replace(score,scope,take([[60,4,4.25]])),/more bars/);
  assert.throws(()=>replace(score,{...scope,end:8},take([[60,.2,.5]])),/one scene/);
  const {warnings} = replace(score,scope,take([[60,.12,.44],[63,.45,.57],[67,3.89,4.42]]));
  assert.match(warnings.join(' '),/shortened/i);
});

test('a recording plan reports written attacks lost to a transition and catches edits beyond the selection', () => {
  const base = 'v19/human=0/tempo=120/p:piano/A=chords:C,F;p:C4,F4';
  const selected = {part:'p',section:0,start:1,end:2};
  const notes = take([[55,0,.27],[62,1.5,1.87]]);
  const plan = (raw,scope=selected) => planRecording(openProject(raw),performanceFor(raw),scope,notes,'played');
  const original = plan(base);
  assert.deepEqual(original.warnings,[]);
  assert.equal(original.count,2);
  for (const transition of ['stop','drop']) {
    const result = plan(base+';into:'+transition);
    const played = performanceFor(result.candidate.project.score).events.filter(e=>e.part === 0 && e.beat >= 4);
    assert.equal(result.count,2);
    assert.deepEqual(played.map(e=>e.pitch),[55]);
    assert.match(result.warnings.join(' '),/transition.*1 recorded attack/i);
  }
  for (const tail of ['----','pF4']) {
    const raw = base.replace('C4,F4','C4---,' + tail);
    assert.throws(()=>plan(raw,{...selected,start:0,end:1}),/outside/);
  }
});

test('a kit plan distinguishes imported strikes from the fill in the destination', () => {
  const raw = 'v19/human=0/tempo=120/d:kit/A=chords:C,F;d.k:x...;d.s:.x.x;into:fill';
  const p = performanceFor(raw);
  const hits = [[38,0,.07,'s'],[38,1,1.07,'s'],[38,1.5,1.57,'s'],[36,1,1.07,'k']];
  const notes = take(hits,{kind:'drums'});
  const plan = lane => planRecording(openProject(raw),p,{part:'d',lane,section:0,start:1,end:2},notes,'played');
  const snare = plan('s');
  const played = performanceFor(snare.candidate.project.score).events.filter(e=>e.lane==='s' && e.beat>=4);
  assert.equal(snare.count,3);
  assert.equal(played.filter(e=>e.velocity!==undefined).length,1);
  assert.match(snare.warnings.join(' '),/transition.*2 recorded attacks/i);
  assert.ok(snare.warnings.join(' ').includes(String(played.length - 1)));
  const kick = plan('k');
  assert.equal(kick.count,1);
  assert.deepEqual(kick.warnings,[]);
});

test('an open hat can replace one lane without moving the closing strikes', () => {
  const raw = 'v19/human=0/tempo=120/d:kit/A=chords:C,F,G,C;d.k:x...;d.h:xxxx;d.s:.x.x';
  const notes = take([[46,.259,.5,'o'],[42,.5,.575,'h']],{kind:'drums'});
  const {next,p,count} = replace(raw,{...scope,part:'d',lane:'o'},notes);
  assert.equal(count,1);
  const [open] = next.events.filter(e => e.lane === 'o');
  assert.equal(open.pitch,46);
  assert.ok(Math.abs(open.t-2.259)<.0006);
  assert.deepEqual(next.events.filter(e => e.lane !== 'o'),p.events);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {planTransition} from '../track/dj.mjs';
import {isTransitionPlan} from '../track/dj-contract.mjs';
import {createStream} from '../audio/stream.mjs';

const band = 'v19/tempo=120/key=C/human=0/kit:k909/p:piano/A=bars:8;chords:C;p:x;kit:~house';
const clash = band.replace('tempo=120','tempo=124').replace('key=C','key=Db').replace('chords:C','chords:Db');
function play(text) {
  const result = check(text);
  assert.deepEqual(result.warnings, []);
  return result.performance;
}
const plan = (a=band,b=clash,options={}) =>
  planTransition(play(a),play(b),{at:0, drums:true, ...options});

test('drum pickups are optional and leave compatible mixes, stops, and distant tempi alone', () => {
  assert.equal(plan().strategy,'pickup');
  assert.equal(plan(band,clash,{drums:false}).strategy,'echo');
  assert.equal(plan(band,band).strategy,'blend');
  assert.equal(plan(band,clash.replace('124','162')).strategy,'echo');
  assert.equal(plan(band,clash.replace('key=Db','meter=3.4/key=Db')).strategy,'echo');
  assert.equal(plan(band,clash.replace('kit:~house','kit.k:x-x-')).strategy,'echo');
  assert.equal(plan(band.replace('kit:~house','kit.k:.'),clash).strategy,'echo');
  const drop = band.replace('bars:8','bars:2') + ';into:drop/B=A;into:none';
  assert.equal(plan(drop,clash,{at:3.8,leadSeconds:.1}).strategy,'cut');
  assert.equal(plan(band,clash,{at:15.9}).strategy,'cut');
});

test('the kit changes clocks at the correct downbeat, also at half and double time', () => {
  for (const [bpm, count] of [[124,2],[62,1],[248,4]]) {
    const cue=plan(band,clash.replace('124',String(bpm)),{mode:'outro'});
    assert.equal(cue.strategy,'pickup');
    assert.equal(cue.at,12);
    assert.equal(cue.duration,4);
    assert.equal(cue.pickupBars,count);
    assert.equal(cue.incomingAt,0);
    assert.equal(isTransitionPlan(cue),true);
    for (const invalid of [{duration:33},{duration:1},{barSeconds:0},{pickupBars:0},
      {pickupBars:3},{pickupBars:4.1},{incomingBpm:23},{outgoingBpm:0}])
      assert.equal(isTransitionPlan({...cue,...invalid}),false,JSON.stringify(invalid));
  }
});

function stream(text,pickup) {
  const messages=[], turns=[];
  const worker=createStream(m=>messages.push(m), {ahead:.3, defer:fn=>turns.push(fn)});
  worker.handle({type:'load',id:12,text,from:0,pickup});
  while(turns.length) turns.shift()();
  return messages;
}

test('the worker leads with a bounded percussion pickup and the score retains its clock and PCM', () => {
  const cue=plan(), dry=stream(clash);
  const [lead,...full]=stream(clash,cue);
  assert.equal(lead.type,'chunk',lead.message);
  assert.equal(lead.at,-4);
  assert.equal(lead.left.length,44100*4);
  assert.ok(lead.left.every(Number.isFinite) && lead.left.some(x=>Math.abs(x)>.02));
  assert.ok(Math.abs(lead.left.at(-1))<.001);
  assert.deepEqual(full,dry);
  // Neither a pitched replacement nor a different bass drum can bleed in.
  const other=clash.replace('p:piano','p:saw').replace('chords:Db','chords:Gb');
  assert.deepEqual(stream(other,cue)[0].left,lead.left);
  for (const [score,bad] of [[clash,{...cue,duration:1e9}], [clash.replace('kit:~house','kit.k:x-x-'),cue]]) {
    const messages=stream(score,bad);
    assert.equal(messages.length,1);
    assert.equal(messages[0].type,'error');
  }
});

test('a rejected replacement cannot label buffered audio from the prior score as a new cue', () => {
  const text = 'v19.Cue/space=booth/p:piano/A=chords:C;p:x';
  for (const rejected of [{text, pickup: {incomingAt: 2}}, {text: 'not a score'}, {text, from: NaN}]) {
    const jobs = [], messages = [];
    const stream = createStream(m => messages.push([m.id, m.type]), {
      rate: 16000, ahead: 0, slice: .25, defer: f => jobs.push(f),
    });
    const drain = () => { while (jobs.length) jobs.shift()(); };
    stream.handle({type: 'load', id: 5, text});
    assert.equal(jobs.length, 1);
    stream.handle({type: 'load', id: 6, ...rejected});
    drain();
    stream.handle({type: 'clock', time: 1});
    drain();
    assert.deepEqual(messages, [[6, 'error']]);
    stream.handle({type: 'load', id: 7, text});
    drain();
    assert.deepEqual(messages.at(-1), [7, 'chunk']);
  }
});

test('an invalid worker clock cannot render an entire song past the buffer limit', () => {
  const jobs = [], messages = [];
  const stream = createStream(m => messages.push(m.type), {
    rate: 16000, ahead: 0, slice: .25, defer: f => jobs.push(f),
  });
  const drain = () => { while (jobs.length) jobs.shift()(); };
  stream.handle({type: 'load', id: 1, text: 'v19.Cue/p:piano/A=chords:C;p:x'});
  drain();
  for (const time of [undefined, NaN, Infinity]) {
    stream.handle({type: 'clock', time});
    drain();
    assert.deepEqual(messages, ['chunk']);
  }
  stream.handle({type: 'clock', time: .25});
  drain();
  assert.deepEqual(messages, ['chunk', 'chunk']);
});

test('automatic outros let the incoming rhythm arrive before a long fade disappears', () => {
  const a = band + '/End=A;into:fade';
  const other = clash.replace('124','162');
  const mix = {mode:'outro',entryBar:3};
  for (const [b,strategy] of [[clash,'pickup'],[other,'echo']]) {
    const cue = plan(a,b,mix);
    assert.equal(cue.strategy,strategy);
    assert.equal(cue.at,24);
    assert.equal(cue.incomingAt,480 / cue.incomingBpm);
    assert.equal(plan(a,b,{...mix,at:26}).at,28);
  }
  assert.equal(plan(a,clash,{...mix,mix:'drums'}).at,28);
  assert.equal(plan(a,other,{...mix,mix:'echo'}).at,30);
  assert.equal(plan(a,other,{...mix,mix:'cut'}).at,30);
  assert.equal(plan(a,other,{mode:'soon'}).at,2);
  const shorter = band + '/End=A;bars:4;into:fade';
  assert.equal(plan(shorter,other,mix).at,22);
  const rest = 'v19/tempo=120/human=0/p:piano/A=bars:8;chords:C;p:x/B=A;into:fade;p:.,.,.,.,.,.,x,x';
  assert.equal(plan(rest,other,mix).at,30);
});

test('a sustained bass clash can leave the kit to make the change', () => {
  const a = band.replace('/p:piano','/b:sub/p:piano') + ';b:KC2---';
  const b = a.replace('KC2','KCs2');
  assert.equal(plan(a,b).strategy,'pickup');
  assert.equal(plan(a,b,{mix:'cut'}).strategy,'cut');
});

test('a bass clash cannot defer the blend until the outgoing beat has faded away', () => {
  const a = band.replace('/p:piano','/b:sub/p:piano') + ';b:KC2---';
  // Only the last bar has compatible basses. Its downbeat is 24 dB down.
  const end = a + '/End=A;into:fade;b:KC2---,C2---,C2---,C2---,C2---,C2---,C2---,F2---';
  const b = a.replace('KC2','KCs2');
  const options = {mode:'outro'};
  const result = plan(end, b, options);
  assert.equal(result.strategy,'pickup');
  assert.equal(result.at,24);
  assert.equal(plan(end,b,{...options,drums:false}).strategy,'echo');
  assert.equal(plan(end,b,{...options,mix:'cut'}).at,30);
  const compatible = plan(end, a, options);
  assert.equal(compatible.strategy,'blend');
  assert.ok(compatible.at <= 24);
  // If the request comes too late, never schedule into the past.
  assert.ok(plan(end,b,{...options,at:28}).at >= 29.25);
});

test('the midpoint of a blend competes with the outgoing score’s own fade', () => {
  const a = 'v19/tempo=120/key=A.dor/human=0/p:piano/A=bars:8;chords:Am9,D13;p:x/End=A;bars:4;into:fade';
  const b = 'v19/tempo=119/key=G/human=0/p:piano/A=bars:8;chords:G,G7,C6,D7;p:x';
  const cue = plan(a,b,{mode:'outro'});
  assert.equal(cue.strategy,'blend');
  assert.equal(cue.incomingAt,0);
  assert.equal(cue.at,18);
  assert.ok(cue.at + cue.duration / 2 <= 20);
  assert.equal(plan(a.replace(';into:fade',''),b,{mode:'outro'}).at,22);
});

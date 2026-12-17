// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check, createRenderer, noteCache, renderAll, renderStems, parseTrack, formatTrack} from 'vapor-music';
import {analyzeScore} from '../track/language.mjs';
import {createBrief} from '../studio/project.mjs';
import {excerpt, performanceFor, replaceClip, replacePedal, selectedPedal} from '../studio/core.mjs';

const base = 'v19.Pedal/tempo=120/human=0/meter=3.4/p:piano.gate50.pedal=960,60/low:upright.pedal9';
const a = '/A=chords:C,F,C;p:C4..,D4..,E4..;low:C2,..,F2';
const song = base + a + '/B=A;p.pedal:9;low.pedal:0;tempo.rubato:-25_15/C=B;p.pedal:.;low.pedal:909';
const moves = part => part.pedal.map(p => [+p.t.toFixed(5),p.depth]);

test('finger releases and independent pedal changes follow the performed beat across inherited scenes', () => {
  const p = performanceFor(song);
  assert.deepEqual(moves(p.parts[0]), [[0,9],[.5,6],[1,0],[1.5,6],[2.25,0],[3,9],[3.5,6],[4,0],
    [4.5,9],[9.475,6],[10.015,0],[10.5,6],[11.245,0],[12,9],[12.475,6],[13.015,0]]);
  assert.deepEqual(moves(p.parts[1]), [[0,9],[4.5,0],[9,9],[9.475,0],[10.015,9],
    [10.975,0],[11.515,9],[12.475,0],[13.015,9],[13.5,0]]);
  assert.equal(p.events.find(e => e.pitch === 60).d,.25);
  assert.deepEqual(performanceFor(formatTrack(parseTrack(song))).parts,p.parts);
  const edited = replaceClip(song, {part:'p',section:1,start:4,end:5,clip:'G4..'});
  assert.deepEqual(performanceFor(edited).parts,p.parts);
});

test('a standalone cut starts on the selected pedal bar and leaks no other patterns', () => {
  const score = base + a + '/B=A;p.pedal:543,990,898';
  const cut = excerpt(score,{part:'p',start:1,end:5});
  const p = performanceFor(cut);
  assert.deepEqual(moves(p.parts[0]), [[0,6],[.75,0],[1.5,9],[2,6],[2.5,0],[3,5],[3.5,4],[4,3],[4.5,9],[5.5,0]]);
  assert.equal(p.parts.length,1);
  assert.doesNotMatch(cut,/898/);
});

test('bad pedals have a local diagnostic and produce no motion', () => {
  for (const invalid of ['p:piano.pedal=9_0','p:harp.pedal8','p:piano.pedal=9,,0','p:piano.pedal=' + '1'.repeat(25)]) {
    const score = 'v19.Pedal/' + invalid + '/A=chords:C;p:C4';
    const result = analyzeScore(score);
    assert.equal(result.diagnostics.length,1,score);
    assert.match(result.diagnostics[0].message,/pedal/);
    assert.equal(check(score).performance.parts[0].pedal,undefined);
  }
  const source = 'v19.Pedal/p:piano/A=chords:C;p:C4;p.pedal:e';
  assert.ok(analyzeScore(source).diagnostics.some(d=>source.slice(d.from,d.to).includes('pedal:e')));
});

const keys = (pattern, body = 'C4.......', options = '') => performanceFor(
  'v19.Felt/tempo=120/human=0/auto=off/p:piano.gate100.rev0' + (pattern ? '.pedal=' + pattern : '') + options +
  '/A=chords:C;p:' + body);
const db = (x,rate,at,span=.12) => {
  let sum = 0;
  const a=Math.round(at*rate), b=Math.round((at+span)*rate);
  for(let i=a;i<b;i++) sum += x[i] * x[i];
  return 10*Math.log10(1e-18+sum/(b-a));
};

test('the pedal catches a released key, part-pedaling damps it, and lifting silences the register', () => {
  for (const rate of [12000,44100,48000]) {
    const cache = noteCache(16);
    const dry = pattern => renderStems(keys(pattern), {rate, cache, tail:.4}).stems.get('p').left;
    const up = dry('0'), half = dry('5550'), down = dry('9990');
    const level = x => db(x,rate,.76);
    assert.ok(level(half)>level(up)+8 && level(down)>level(half)+4, [rate,level(up),level(half),level(down)]);
    assert.ok(db(down,rate,2)<db(down,rate,1.34)-34);
    assert.deepEqual(dry('9'),dry('9999'));
    assert.deepEqual(dry('0'),up);
    assert.deepEqual(dry(''),up);
    assert.deepEqual(dry('5550'),half);
  }
});

test('catches after a release do not retrigger the hammer or put the next attack in the past', () => {
  const rate = 16000;
  const track = pattern => renderStems(keys(pattern,'C4......'), {rate, tail:0}).stems.get('p').left;
  const dry = track('0'), caught = track('099990');
  assert.deepEqual(caught.slice(0,5000),dry.slice(0,5000));
  assert.ok(db(caught,rate,.98) > db(dry,rate,.98) + 15);
  assert.ok(db(caught,rate,.98) < db(caught,rate,0) - 6);
  assert.deepEqual(track('0009').slice(0,21000),dry.slice(0,21000));
});

test('a sustained middle key also excites the undamped register and its stereo response fades', () => {
  const rate = 22050;
  const stem = pattern => renderStems(keys(pattern,'C4---'), {rate,tail:1}).stems.get('p');
  const down = stem('0990'), dry = stem('0');
  const diff = side => down[side].map((x,i)=>x-dry[side][i]);
  const left = diff('left'), right = diff('right');
  assert.ok(left.slice(0,rate/2).every(x=> x === 0));
  const effect = db(left,rate,1.1);
  const signal = db(dry.left,rate,1.1);
  assert.ok(effect < signal-7 && effect > signal-40, [effect,signal]);
  assert.ok(db(left,rate,1.89)<effect-32);
  assert.ok(db(left.map((x,i)=>x-right[i]),rate,1)>effect-20);
});

test('short reads, a seek into a free string and release at an exact block edge stay finite', () => {
  const rate = 16000, opts = {rate,tail:.4};
  const p=keys('9959','C3+E3+G3.....A4..');
  const full=renderAll(p,opts);
  const read=createRenderer(p,opts);
  let worst=0;
  while(read.position<read.length) {
    const at=read.position, [l,r]=read.render(113);
    for(let i=0;i<l.length;i++) worst=Math.max(worst,Math.abs(l[i]-full.left[i+at]),Math.abs(r[i]-full.right[i+at]));
  }
  assert.ok(worst < .000001, 'peak difference '+worst);
  const next=createRenderer(p,{...opts,from:.86});
  const [lead]=next.render(1937);
  assert.ok(db(lead,rate,0,.1)>-58);
  assert.deepEqual(renderStems(p,opts).left,full.left);
});

test('a pedal edit changes only the chosen occurrence and the brief shows its own bars', async () => {
  const text = base + a + '/B=A;low.pedal:0/form=A.B.A';
  const scope = {part:'p',section:0,start:1,end:3};
  const result = replacePedal(text,scope,'9990');
  const before = performanceFor(text);
  const p = performanceFor(result);
  assert.deepEqual(p.events,before.events);
  assert.deepEqual(p.parts[1],before.parts[1]);
  assert.deepEqual(selectedPedal(p,{...scope,start:0}),['960','9990','9990']);
  assert.deepEqual(selectedPedal(p,{...scope,section:1,start:3,end:6}),['960','60','960']);
  assert.deepEqual(selectedPedal(p,{...scope,section:2,start:6,end:9}),['960','60','960']);
  const brief = await createBrief(result,scope,'Play quieter over the sustained chord.');
  assert.deepEqual(brief.pedal,['9990','9990']);
  assert.ok(brief.format.includes('pedal'));
  assert.equal(replacePedal(result,scope,'9990'),result);
  assert.throws(()=>replacePedal(result,scope,'90,90'),/pedal/);
  assert.throws(()=>replacePedal(result,{...scope,end:4},'90'),/bars/);
  assert.throws(()=>replacePedal(text.replace('p:piano.gate50.pedal=960,60','p:flute'),scope,'90'),/piano/);
});

test('linking the piano staves preserves the other hand’s surrounding bars', () => {
  const scope = {part:'p',section:0,start:1,end:2};
  const next = performanceFor(replacePedal(base+a,scope,'0',true));
  assert.deepEqual(selectedPedal(next,{part:'low',section:0}),['9','0','9']);
  assert.deepEqual(selectedPedal(next,{part:'p',section:0}),['960','0','960']);
});

test('the piano action returns with the key, independently of pedal depth and shared strings', () => {
  const rate = 16000;
  for (const pitch of ['C4','F7']) {
    const score = (clip, action) => keys('9', pitch + clip, '.action' + action);
    const take = (clip, action) => {
      const p = score(clip, action);
      const r = createRenderer(p, {rate, tail:0});
      const x = r.parts[0].voices;
      assert.equal(x.length, action ? 2 : 1);
      if (action) assert.equal(x[1].start, Math.round(rate * (p.events[0].t + p.events[0].d)));
      // The automatic level estimate follows each written gate. Remove
      // that gain to compare the dry performances before mastering.
      const samples = renderStems(p,{rate,tail:0}).stems.get('p').left;
      return samples.map(v => v / r.parts[0].gain);
    };
    const early = take('.......', 90), late = take('-......', 90);
    // Only the sound of the key moving changes with a raised damper.
    const a = take('.......', 0), b = take('-......', 0);
    assert.ok(a.every((v,i) => Math.abs(v - b[i]) < 1e-6));
    assert.ok(early.subarray(0,rate/4).every((v,i) => Math.abs(v - late[i]) < 1e-6));
    const delta = early.map((v,i) => v - late[i]);
    assert.ok(db(delta,rate,.25) > -69 && db(delta,rate,.5) > -69);
    assert.ok(db(delta,rate,.81) < db(delta,rate,.25) - 20);
  }
});

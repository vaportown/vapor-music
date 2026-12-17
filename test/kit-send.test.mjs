// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {excerpt,performanceFor,replaceClip} from '../studio/core.mjs';
import {analyzeScore, completeScore} from 'vapor-music/language';
import {renderStems} from '../audio/mixer.mjs';
import {parseTrack, formatTrack} from '../track/parse.mjs';

const kit = 'v19/tempo=120/human=0/auto=off/d:k909.rev0/A=bars:2;d.k:x';

test('a reverse cymbal and the room send can move independently across the same scene',()=>{
  const source = kit+';d.rev:.4;d.fx.rev:12~30/B=A;d.fx.rev:./C=A;d.rev:.';
  const p = performanceFor(source);
  assert.deepEqual(p.events.filter(e=>e.lane==='rev').map(e=>[e.t,e.d]),[[1,1],[3,1],[5,1],[7,1]]);
  assert.deepEqual(p.sections.map(s=>s.params.d.rev),[['12~30'],undefined,['12~30']]);
  assert.deepEqual(analyzeScore(source).diagnostics,[]);
  const back = performanceFor(formatTrack(parseTrack(source)));
  assert.deepEqual(p.events,back.events);
  assert.deepEqual(p.sections.map(s=>s.params),back.sections.map(s=>s.params));
  const changed = replaceClip(source,{section:0,part:'d',lane:'rev',start:0,end:1,clip:'x.'});
  assert.equal(performanceFor(changed).sections[0].params.d.rev[0],'12~30');
  assert.equal(performanceFor(excerpt(source,{start:1,end:2})).sections[0].params.d.rev[0],'12~30');
  assert.equal(performanceFor(kit+';d.fx.rev:24').events.length,2);
});

test('the kit send reaches the wet stem without adding a cymbal attack', () => {
  const dry = kit.replace('.rev0', '.rev0.grain0.dly0');
  const wet = dry + ';d.fx.rev:45';
  assert.deepEqual(performanceFor(dry).events,performanceFor(wet).events);
  const energy = score => renderStems(performanceFor(score), {rate:16000, tail:1})
    .returns.left.reduce((sum,sample) => sum + sample * sample, 0);
  assert.equal(energy(dry),0);
  assert.ok(energy(wet) > .1);
});

test('historical numeric cymbals stay cymbals, including aliases, and a pedal hat survives a cut',()=>{
  for (const word of ['rev','reverse','reverb']) {
    const source = kit+';d.'+word+':24;d.pedal:.x';
    const p = performanceFor(source);
    assert.equal(p.events.filter(e=>e.lane==='rev').length,4);
    assert.equal(p.sections[0].params.d.rev,undefined);
    const cut = performanceFor(excerpt(source,{start:0,end:1}));
    assert.deepEqual(cut.events.map(e=>e.lane),['k','rev','p','rev']);
  }
});

test('competing names show their different roles as the writer types',()=>{
  const options = completeScore(kit+';d.',kit.length+3).options;
  assert.match(options.find(o=>o.label==='rev').detail,/reverse cymbal/i);
  assert.match(options.find(o=>o.label==='fx.rev').detail,/reverb|room/i);
  const melody = 'v19/p:piano/A=chords:C;p:C4;p.rev:24';
  const analysis = analyzeScore(melody);
  const token = word => analysis.tokens.find(t=>melody.slice(t.from,t.to)===word);
  assert.equal(token('rev').kind,'effect');
  assert.notEqual(token('24').kind,'pattern');
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sceneSound, applyRoom, applySound, rooms} from '../studio/sound.mjs';
import {performanceFor} from '../studio/core.mjs';
import {sectionPatch} from '../audio/patches.mjs';
import {describeBuses} from '../audio/describe.mjs';
import {listeningSet} from '../examples/listening.mjs';

const source = 'v19.Box/space=hall.decay73.mod20/echo=8d.fb60/p:piano.rev12~48/d:k909.rev0' +
  '/A=chords:C;p:E4;d.rev:.4/B=A;p:F4/form=A.A.B';
const keys = {part:'p',section:1};
const control = (score, scope, word) => sceneSound(performanceFor(score),scope).controls.find(c => c.word === word);

test('a scene ramp starts at the local point on a longer curve, even when the phrase repeats', () => {
  assert.deepEqual(control(source,keys,'rev'),{word:'rev',label:'Room send',group:'Sends',
    min:0,max:100,start:24,end:36,sweep:true,override:false});
  const mix = applySound(source,keys,'rev',[55,20]);
  assert.match(mix,/Edit1=A;p.rev:55~20/);
  const p = performanceFor(mix);
  const before = performanceFor(source);
  assert.deepEqual(p.events,before.events);
  assert.deepEqual(p.sections.map(s => s.params.p.rev),[undefined,['55~20'],undefined]);
  assert.equal(control(mix,keys,'rev').override,true);
  assert.equal(applySound(mix,keys,'rev',[55,20]),mix);
  const drier = applySound(mix,keys,'rev',[0]);
  assert.deepEqual(performanceFor(drier).track.form,p.track.form);
  assert.equal(control(drier,keys,'rev').start,0);
  const restored = applySound(drier,keys,'rev',null);
  assert.deepEqual(control(restored,keys,'rev'),control(source,keys,'rev'));
  assert.equal(applySound(source,keys,'rev',null),source);
});

test('inheriting a part setting again leaves the base scene and reverse cymbal lane intact', () => {
  const kit = {part:'d',section:1};
  const song = source.replace('d.rev:.4','d.rev:.4;d.fx.rev:42');
  const clear = applySound(song,kit,'rev',null);
  assert.equal(control(clear,kit,'rev').start,0);
  const wetter = applySound(clear,kit,'rev',[48,65]);
  assert.deepEqual(performanceFor(wetter).events,performanceFor(source).events);
  const sends = performanceFor(wetter).sections.map(s => s.params.d.rev);
  assert.deepEqual(sends,[['42'],['48~65'],['42']]);
  assert.equal(control(wetter,kit,'rev').end,65);
  assert.deepEqual(sends,performanceFor(applySound(wetter,kit,'tone',[-15])).sections.map(s => s.params.d.rev));
});

test('a melisma in one scene carries the selected vowel through a slur', () => {
  const choir = 'v19/tempo=76/p:choir.port34/A=chords:D;p:KD3-pE3-pFs3---/B=A;p.vowel:mo/form=A.B.B';
  assert.equal(control(choir, {...keys, section:0}, 'melisma'), undefined);
  const slur = control(choir, keys, 'melisma');
  assert.equal(slur.start, 0);
  assert.equal(slur.label, 'Vowel on slurs');
  assert.deepEqual(slur.vowels, ['m', 'o']);
  assert.equal(control(choir.replace('port34', 'port0'), keys, 'melisma'), undefined);
  const changed = applySound(choir, keys, 'melisma', [100]);
  const p = performanceFor(changed);
  assert.deepEqual(p.sections.map(scene => sectionPatch(p.parts[0], scene).melisma ?? 0), [0, 1, 0]);
  assert.equal(control(changed, keys, 'melisma').start, 100);
  assert.equal(control(applySound(changed, keys, 'melisma', null), keys, 'melisma').start, 0);
});

test('instrument controls vary with the synthesis model and only shape the requested occurrence', () => {
  for (const [inst,word] of [['violin','pressure'],['flute','pressure'],['fretless','palm'],['nylon','pick'],
    ['piano','action'],['steel','body'],['saw','warp'],['wurli','fmx']]) {
    const old = source.replace('p:piano','p:'+inst);
    const knob = control(old,keys,word);
    assert.equal(knob.sweep,false,inst);
    const mix = applySound(old,keys,word,[33]);
    const a = performanceFor(old), b = performanceFor(mix);
    for (let i=0; i<3; i++) {
      const compare = i===1 ? assert.notDeepEqual : assert.deepEqual;
      compare(sectionPatch(a.parts[0],a.sections[i]),sectionPatch(b.parts[0],b.sections[i]),inst);
    }
    assert.throws(() => applySound(old,keys,word,[0,30]),/whole steps/);
  }
  assert.equal(control(source,keys,'pressure'),undefined);
  assert.throws(() => applySound(source,keys,'pressure',[34]),/control/);
});

test('a room preset changes only the shared room, keeping the echo and part automation', () => {
  assert.equal(sceneSound(performanceFor(source),keys).custom,true);
  for (const id of rooms) {
    const changed = applyRoom(source,id);
    const a = performanceFor(source), b = performanceFor(changed);
    const {room,custom} = sceneSound(b,keys);
    assert.equal(room,id);
    assert.equal(custom,false);
    assert.deepEqual(a.events,b.events);
    assert.deepEqual(describeBuses(a.track).echo,describeBuses(b.track).echo);
    assert.deepEqual(a.track.parts,b.track.parts);
  }
  assert.throws(() => applyRoom(source,'constructor'),/room preset/);
});

test('sound controls reject a stale target or invalid value before changing the score', () => {
  for (const scope of [{part:'__proto__',section:0},{part:'p',section:-1},{part:'p',section:.5}])
    assert.throws(() => applySound(source,scope,'tone',[0]),/one scene/);
  for (const values of [[],[1,2,3],[-1],[101],[.5],['1'],[NaN],Array(1),0,undefined])
    assert.throws(() => applySound(source,keys,'rev',values),/whole steps/);
  for (const word of ['rev:44','__proto__','constructor','rev.fx','rev.d','fx.rev','pedal'])
    assert.throws(() => applySound(source,keys,word,[32]),/control/);
});

test('every published song can automate the room on its featured passage without moving the notes', () => {
  for (const {title,a,part,section} of listeningSet) {
    const scope = {part,section};
    const p = performanceFor(a);
    const changed = performanceFor(applySound(a,scope,'rev',[12,49]));
    assert.deepEqual(changed.events,p.events,title);
    assert.deepEqual(changed.sections[section].params[part].rev,['12~49'],title);
    for (const knob of sceneSound(changed,scope).controls) {
      assert.ok(knob.start >= knob.min && knob.end <= knob.max,title+' '+knob.word);
    }
  }
});

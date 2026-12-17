// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as edit from '../studio/core.mjs';

const p = {section:0,part:'p'}, b = {section:0,part:'b'}, d = {section:0,part:'d'};
const score = 'v19/human=65/p:tri/b:sub/d:k909/A=chords:C*8;p:C4,D4;b:A2..,B2;d.h:..x.;d.k:x.../form=A.A';
const at = (who,index,clip) => ({...who,start:index,end:index+1,clip});
const list = [
  at(p,3,'E4.F4.A4'), at(p,1,'G4..A4'), at(b,1,'F2-D2.'),
  at({...d,lane:'k'},4,'..x.X...'), at({...d,lane:'h'},1,'x.X.'),
  at({...d,lane:'k'},0,'x.x.'), at({...d,lane:'h'},6,'x.XX'),
];

test('coordinated changes preserve disjoint bar edges, human timing, the other kit lanes, and repeated scenes', () => {
  const serial = list.slice().sort((a,b)=>a.start-b.start).reduce(edit.replaceClip,score);
  const next = edit.replaceClips(score,list);
  assert.deepEqual(next.performance.events,edit.performanceFor(serial).events);
  assert.deepEqual(edit.performanceFor(next.score).events,next.performance.events);
  const from = edit.performanceFor(score);
  const keep = e => e.section === 1 || list.every(s=>s.part!==from.parts[e.part].id ||
    s.lane !== e.lane || e.beat < s.start*4 || e.beat >= s.end*4);
  assert.deepEqual(next.performance.events.filter(keep),from.events.filter(keep));
  assert.equal(next.performance.track.scenes.length,2);
  for (const change of list) assert.equal(edit.selectedClip(next.performance,change),change.clip);
});

test('a rejected member cannot hide a held note or widen the reviewed selection', () => {
  const held = 'v19/p:tri/b:sub/A=chords:C*3;p:C4,-,E4;b:A2,B2,C3';
  assert.throws(()=>edit.replaceClips(held,[at(p,0,'E4'),at(b,1,'G2')]),/held note.*bar 2/);
  for (const ranges of [
    [], [at(p,0,'G4'),at(p,0,'A4')], [{...p,start:0,end:3,clip:'A4*3'},at(p,2,'F4')],
    [at(p,0,'E4'),at({...b,section:1},9,'A2')],
    [at(p,0,'E4'),at({...d,lane:'master'},1,'x...')],
  ]) assert.throws(()=>edit.replaceClips(score,ranges),RangeError);
});

test('a coordinated rest leaves another band member playing even when a single intermediate score would be silent', () => {
  const solo = 'v19/p:tri/b:sub/A=chords:C;p:C4;b:.';
  const next = edit.replaceClips(solo,[at(p,0,'.'),at(b,0,'C3')]);
  assert.equal(next.performance.events.length,1);
  assert.equal(next.performance.events[0].pitch,48);
});

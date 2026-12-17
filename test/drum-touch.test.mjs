// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {readClip} from '../track/clips.mjs';
import {trackMidi} from '../track/midi.mjs';
import {performanceFor, selectedClip, replaceClip, excerpt} from '../studio/core.mjs';
import {drumSteps, hitEdit} from '../studio/roll.mjs';
import {createBrief, propose} from '../studio/project.mjs';

const score = 'v19.Pocket/tempo=120/human=0/d:chipkit/A=bars:3;d.k:x.x.;d.s:.x.x,.x.x,..xr';
const scope = {section: 0, part: 'd', lane: 's', start: 1, end: 2};
const tap = (text, clip) => replaceClip(text, {...scope, clip});
const inLane = e => e.lane === 's' && e.beat >= 4 && e.beat < 8;

test('a late backbeat keeps its velocity, bar, and neighboring voices through an early pickup', () => {
  const clip = 'e34v087x.l26x.v001x.l04v127x.';
  const next = tap(score, clip);
  const p = performanceFor(next);
  assert.deepEqual(p.events.filter(e => !inLane(e)), performanceFor(score).events.filter(e => !inLane(e)));
  assert.deepEqual(p.events.filter(inLane).map(e => [e.beat, Math.round(e.t * 1000), Math.round(e.vel * 127)]),
    [[4,1966,87],[5,2526,94],[6,3000,1],[7,3504,127]]);
  assert.equal(selectedClip(p, scope), clip);
  const cut = performanceFor(excerpt(next, {start: 1, end: 2, part: 'd'}));
  assert.equal(cut.events.find(e => e.lane === 's').t, 0);
  const late = tap(score, '.l26x.x');
  assert.notDeepEqual(trackMidi(performanceFor(score)), trackMidi(performanceFor(late)));
});

test('one mark moves an entire roll or flam and keeps the spacing and level contour', () => {
  for (const hit of ['r', 't', 'f']) {
    const hits = word => performanceFor(tap(score, '...' + word)).events.filter(inLane);
    const before = hits(hit), after = hits('v094e09' + hit);
    assert.equal(before.length, hit === 't' ? 3 : 2);
    assert.equal(after.length, before.length);
    for (const [i, e] of after.entries()) {
      assert.equal(e.beat, before[i].beat);
      assert.ok(Math.abs(e.t + .009 - before[i].t) < 1e-7);
      assert.ok(Math.abs(e.vel / after.at(-1).vel - before[i].vel / before.at(-1).vel) < 1e-7);
    }
    assert.equal(Math.round(after.at(-1).vel * 127), 94);
  }
});

test('accenting a roll or flam preserves every stroke, its timing, and its velocity contour', () => {
  for (const hit of ['r', 't', 'f']) {
    const clip = 'x.e09' + hit + '.';
    const hits = text => performanceFor(tap(score, text)).events.filter(inLane);
    const before = hits(clip);
    let last = clip;
    for (const v of [127, 46, null]) {
      last = hitEdit(last, 0, 2, 'accent');
      const after = hits(last);
      assert.deepEqual(after.map(e => [e.t, e.d]), before.map(e => [e.t, e.d]));
      assert.deepEqual(after[0], before[0]);
      if (v == null) assert.equal(last, clip);
      else assert.equal(Math.round(after.at(-1).vel * 127), v);
      assert.ok(Math.abs(after[1].vel / after.at(-1).vel - before[1].vel / before.at(-1).vel) < 1e-7);
    }
  }
});

test('rolling, accenting, moving, and deleting a timed hit preserve the neighboring token', () => {
  const clip = 'x.e03r_.v040l12x._.l09o.,.';
  const [group, rest] = drumSteps(clip);
  assert.equal(group.length, 9);
  assert.equal(rest.length, 16);
  assert.deepEqual(group.map(h => h.word), ['x','.','e03r','.','v040l12x','.','.','l09o','.']);
  assert.equal(group[4].offset, 8);
  assert.equal(group[7].at, 7 / 9);
  assert.equal(hitEdit(clip, 0, 4, 'move', -1), 'x.e03r_v040l12x.._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 2, 'move', 1), 'x.._e03rv040l12x._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 4, 'toggle'), 'x.e03r_..._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 4, 'accent'), 'x.e03r_.l12X._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 2, 'velocity', 91), 'x.v091e03r_.v040l12x._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 4, 'velocity', null), 'x.e03r_.l12x._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 4, 'offset', -9), 'x.e03r_.v040e09x._.l09o.,.');
  assert.equal(hitEdit(clip, 0, 7, 'offset', 0), 'x.e03r_.v040l12x._.o.,.');
  assert.throws(() => hitEdit(clip, 0, 2, 'velocity', 128), /velocity/);
  assert.throws(() => hitEdit(clip, 0, 2, 'offset', 100), /99 ms/);
  assert.throws(() => hitEdit(clip, 0, 1, 'velocity', 12), /hit/);
});

test('a drummer and an agent share the written hit and timing across a scoped reply', async () => {
  const original = tap(score.replace('human=0', 'human=87'), '.e11x.x');
  const brief = await createBrief(original, scope, 'Lay the snare back.');
  assert.equal(brief.example.clip, '.e11x.x');
  assert.match(brief.format, /l\d\dx/);
  const reply = JSON.stringify({...brief.example, clip: '.v094l19x.l14f'});
  const next = await propose(original, brief, reply);
  const others = text => performanceFor(text).events.filter(e => !inLane(e));
  assert.deepEqual(others(next.score), others(original));
  await assert.rejects(propose(next.score, brief, reply));
  for (const word of ['l8x','e34.','v000x','v128x','v99x','v094o','l17e18x','l17','v016v020x','v0608']) {
    assert.ok(check(score.replace('.x.x,', word + ',')).warnings.some(w => /velocity|timing/i.test(w)), word);
    await assert.rejects(propose(original, brief, JSON.stringify({...brief.example, clip: word})));
  }
  const h = readClip('e12v078t', 'drum').bars[0][0];
  assert.deepEqual([h.roll, h.offset, h.velocity], [3, -12, 78]);
});

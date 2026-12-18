// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {formatTrack, parseTrack} from '../track/parse.mjs';
import {clipFor, excerpt, replaceClip, selectedHarmony} from '../studio/core.mjs';
import {legacyDemos as demos} from '../studio/legacy-demos.mjs';

function events(p, start, end, part = '') {
  const seconds = p.seconds / 16;
  const rounded = x => Math.round(x * 1e6);
  return p.events.filter(e => e.t >= start * seconds - 1e-6 && e.t < end * seconds - 1e-6)
    .filter(e => !part || p.parts[e.part].id === part)
    .map(e => [p.parts[e.part].id, e.pitch, e.lane, rounded(e.t - start * seconds), rounded(e.d), rounded(e.vel), e.glideFrom]);
}

for (const demo of demos) {
  test(demo.title + ' edits one occurrence and exports the performed notes across scene cuts', () => {
    const target = {part: demo.part, section: 1};
    const clip = clipFor(demo.b, target);
    assert.equal(replaceClip(demo.a, {...target, clip}), formatTrack(parseTrack(demo.b)));
    for (const text of [demo.a, demo.b]) {
      const p = check(text).performance;
      for (const [start, end] of [[4, 8], [3, 6], [11, 15]]) for (const part of ['', demo.part]) {
        const slice = excerpt(text, {start, end, part});
        const {performance: q, warnings} = check(slice);
        assert.deepEqual(warnings, []);
        assert.ok(Math.abs(q.seconds - p.seconds * (end - start) / 16) < 1e-6);
        assert.deepEqual(events(q, 0, 16), events(p, start, end, part));
        if (part) assert.deepEqual(q.parts.map(r => r.id), [part]);
      }
    }
  });
}

test('selection expands inherited chords and kit lanes, preserving the phase at a cut and a tempo change', () => {
  const text = 'v19/p:piano/d:k909/A=chords:C*2,G,-;p:K1,3;d:~house/B=A;p:K5,7;tempo:120;d.h:./form=A.B.A';
  const slice = excerpt(text, {start: 3, end: 6});
  assert.match(slice, /chords:G;p:K3/);
  const {performance: p} = check(slice);
  assert.deepEqual(p.sections.map(s => [s.bars, s.tempo]), [[1, 100], [2, 120]]);
  assert.deepEqual([...new Set(p.events.filter(e => e.lane === 'h').map(e => e.section))], [0]);
  const kit = excerpt(text, {start: 3, end: 6, part: 'd'});
  assert.doesNotMatch(kit, /piano|chords|~house/);
  assert.equal(check(kit).performance.seconds, p.seconds);
});

test('links omit unselected notes, local vocal labels, names, and dormant parts', () => {
  const text = 'v19.Secret/by=Author/v:emma.words=hidden/other:piano/Take=chords:C,F,G;v:K1,3,7;v.words:private;other:x/Hidden=Take;v:K2';
  const slice = excerpt(text, {start: 1, end: 2, part: 'v'});
  assert.match(slice, /v:emma\/S1=chords:F;v:K3$/);
  assert.doesNotMatch(slice, /secret|author|words|hidden|private|take|other|piano|K1|K2/i);
  assert.equal(check(slice).performance.events[0].word, 'oh');
});

test('a silent part, repeated scene, and dependent scene use distinct edit targets', () => {
  const text = 'v19/p:piano/q:sine/A=chords:C;p:K1/Edit1=A;q:K7/form=A.A.Edit1';
  const selection = {section: 1, part: 'q'};
  assert.equal(clipFor(text, selection), '');
  const result = replaceClip(text, {...selection, clip: 'K3'});
  assert.deepEqual([0, 1, 2].map(section => clipFor(result, {...selection, section})), ['', 'K3', 'K7']);
  const base = replaceClip(text.replace('A.A.Edit1', 'A.Edit1'), {section: 0, part: 'p', clip: 'K5'});
  assert.equal(clipFor(base, {section: 1, part: 'p'}), 'K1');
});

test('edits reject score separators, bad targets, overlong clips, and changes to another hand', () => {
  const text = 'v19/p:piano/low:sub/d:k909/A=chords:C9;p:x';
  const target = {section: 0, part: 'low'};
  for (const clip of ['', 'K3;d:x', 'K3/tempo=90', 'K3%2f', 'K3\n', '1,1', 'invalid'])
    assert.throws(() => replaceClip(text, {...target, clip}), RangeError);
  // The message names what a clip may hold, for a person typing one.
  assert.throws(() => replaceClip(text, {...target, clip: 'zzz !!!'}), /^RangeError: Use only letters, digits, and \+ _ \. ~ , \* - in a clip$/);
  assert.throws(() => replaceClip(text, {...target, clip: '1'}), /outside/);
  for (const invalid of [{part: 'd'}, {part: 'missing'}, {section: 1}, {section: .5}, {section: -1}])
    assert.throws(() => clipFor(text, {...target, ...invalid}), RangeError);
});

test('empty selections, transitions, and partial held notes give a recoverable error', () => {
  const text = 'v19/p:piano/A=chords:C*2;p:K1,.';
  for (const [start, end] of [[-1, 1], [0, 0], [1, 2], [0, 3], [.5, 1], [0, NaN]])
    assert.throws(() => excerpt(text, {start, end}), RangeError);
  assert.throws(() => excerpt(text + ';into:fade', {start: 0, end: 2}), /transition/);
  const tied = text.replace('K1,.', 'K1---,----');
  for (const start of [0, 1]) assert.throws(() => excerpt(tied, {start, end: start + 1}), /surrounding/);
});

const scene = 'v19/human=0/tempo=132/fx:sine/drums:k909/A=chords:C,F,G,C;bars:8;fx:K1,3;drums:~house';

test('cuts before the transition omit its directive and preserve the selected notes', () => {
  for (const into of ['fill', 'build2', 'rise2', 'stop', 'drop', 'chop4', 'brake', 'cut', 'fade']) {
    const end = into === 'fade' ? 4 : 6;
    const text = scene + ';into:' + into + '/B=A';
    const slice = excerpt(text, {start: 1, end});
    assert.doesNotMatch(slice, /into:/);
    assert.deepEqual(events(check(slice).performance, 0, 16), events(check(text).performance, 1, end));
  }
});

test('one part can omit inherited drum transitions without importing the hidden kit named fx', () => {
  const plain = excerpt(scene + '/B=A', {start: 12, end: 16, part: 'fx'});
  for (const into of ['fill', 'build2', 'rise', 'crash', 'fall', 'rise.fill']) {
    const text = scene + ';into:' + into + '/B=A';
    const solo = excerpt(text, {start: 12, end: 16, part: 'fx'});
    assert.equal(solo, plain);
    assert.ok(check(solo).performance.events.every(e => !e.lane));
  }
  const kit = excerpt(scene + ';into:rise', {start: 4, end: 8, part: 'drums'});
  assert.doesNotMatch(kit, /into:|fx:|rise/);
});

test('cuts through a generated fill, hidden riser, or mix edit refuse to omit affected sounds', () => {
  for (const into of ['fill', 'build2', 'rise2', 'stop', 'drop', 'chop4', 'brake', 'cut', 'fade'])
    assert.throws(() => excerpt(scene + ';into:' + into, {start: 4, end: 8}), RangeError, into);
  assert.throws(() => excerpt(scene + ';into:rise2', {start: 6, end: 7}), RangeError);
  assert.throws(() => excerpt(scene + ';into:fill', {start: 7, end: 8, part: 'drums'}), RangeError);
  assert.throws(() => excerpt(scene + ';into:fade', {start: 4, end: 5, part: 'fx'}), /transition/);
  assert.throws(() => excerpt(scene + ';into:fall/B=A', {start: 8, end: 9}), RangeError);
});

test('a cut follows the written bar, keeps pushes and delays, and refuses a tie across the cut', () => {
  for (const human of [0, 24]) {
    const score = 'v19/human=' + human + '/a:banjo.lag-7/b:erhu.gate100/A=chords:C*3;a:K3,4,5;b:K1,2,3;b.lag:13';
    const cut = excerpt(score, {start: 1, end: 2});
    assert.match(cut, /banjo\.lag-7/);
    assert.match(cut, /b\.lag:13/);
    const played = check(cut).performance;
    assert.deepEqual(played.events.map(e => e.pitch), check(score).performance.events
      .filter(e => e.beat === 4).map(e => e.pitch));
    assert.equal(played.events[0].t, 0);
    assert.ok(played.events[1].t > .009);
    const held = score.replace('K1,2,3', 'K1,-,3');
    assert.throws(() => excerpt(held, {start: 1, end: 2}), /surrounding/);
  }
});

test('a package consumer can open a published track by URL', async () => {
  const {tracks, trackUrl} = await import('vapor-music/examples');
  assert.equal(trackUrl(tracks[0]), 'https://vapor.town/music/' + tracks[0].text);
});

test('the selection carries the scene key and chart through a held change and a repeat', () => {
  const {performance:p} = check('v19/p:piano/d:k909/A=chords:i7.IV7,-.bVII,VI,-;p:K1,2;d:~house/B=A;key:D.dor;bars:6');
  const harmony = selectedHarmony(p,{section:1,start:5,end:10,part:'d',lane:'k'});
  assert.deepEqual(harmony,{key:'D.dor',chords:'IV7.bVII,VI,-,i7.IV7,-.bVII'});
  const {performance:q} = check('v19/key=Gm/p:piano/A=bars:2;p:G3,C3');
  assert.deepEqual(selectedHarmony(q,{section:0,start:0,end:2,part:'p'}),{key:'Gm'});
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {formatTrack, parseTrack} from '../track/parse.mjs';
import {clipFor, excerpt, replaceClip} from '../studio/core.mjs';
import {demos} from '../studio/demos.mjs';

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
  assert.throws(() => replaceClip(text, {...target, clip: '1'}), /outside/);
  for (const invalid of [{part: 'd'}, {part: 'missing'}, {section: 1}, {section: .5}, {section: -1}])
    assert.throws(() => clipFor(text, {...target, ...invalid}), RangeError);
});

test('empty selections, transitions, and partial held notes give a recoverable error', () => {
  const text = 'v19/p:piano/A=chords:C*2;p:K1,.';
  for (const [start, end] of [[-1, 1], [0, 0], [1, 2], [0, 3], [.5, 1], [0, NaN]])
    assert.throws(() => excerpt(text, {start, end}), RangeError);
  assert.throws(() => excerpt(text + ';into:fade', {start: 0, end: 1}), /transition/);
  const tied = text.replace('K1,.', 'K1---,----');
  for (const start of [0, 1]) assert.throws(() => excerpt(tied, {start, end: start + 1}), /surrounding/);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {generate, styleNames, surprise} from '../compose/index.mjs';
import {composeScore, starter, styles} from '../studio/composer.mjs';
import {clipFor, excerpt, performanceFor, replaceClip} from '../studio/core.mjs';
import {demos} from '../studio/demos.mjs';
import {playerDemos} from '../studio/player-demos.mjs';

test('Surprise still reproduces the three original player scores', () => {
  for (const {a, seed} of playerDemos) {
    assert.equal(a, generate({...surprise(seed), instrumental: true}));
    assert.equal(a, composeScore({seed}));
  }
});

test('the nine arrangements cover distinct styles and starting points', () => {
  assert.equal(demos.length, 9);
  for (const key of ['title', 'style', 'published', 'cue']) assert.equal(new Set(demos.map(d => d[key])).size, demos.length);
  assert.equal(new Set(demos.map(d => d.source.style)).size, demos.length);
});

for (const {title, source, a, b, part, section} of demos) {
  test(title + ' separates production edits from the single phrase in B', () => {
    const sketch = generate({...source, instrumental: true});
    assert.notEqual(a, sketch);
    assert.equal(performanceFor(sketch).track.seed, performanceFor(a).track.seed);
    const scope = {part, section};
    const clip = clipFor(b, scope);
    assert.notEqual(clip, clipFor(a, scope));
    assert.equal(replaceClip(a, {...scope, clip}), b);
    for (const score of [a, b]) {
      const p = performanceFor(score);
      assert.ok(p.seconds > 90);
      assert.ok(p.sections.length > 4);
      assert.ok(!p.parts.some(v => v.inst === 'glasspluck' || v.inst === 'emma'));
      const {startBar: start, bars} = p.sections[section];
      const range = {start, end: start + bars};
      const mix = performanceFor(excerpt(score, range));
      assert.equal(mix.sections[0].bars, bars);
      const solo = performanceFor(excerpt(score, {...range, part}));
      assert.deepEqual(solo.parts.map(v => v.id), [part]);
      assert.equal(solo.sections[0].bars, bars);
    }
  });
}

test('New exposes the player styles, keeps the chosen seed, and offers a four-bar sketch', () => {
  assert.deepEqual(styles.map(s => s.id), styleNames);
  for (const style of ['lofi', 'chamber', 'club']) {
    const opts = {style, seed: 4};
    assert.equal(composeScore(opts), generate({...opts, instrumental: true}));
  }
  const p = performanceFor(starter);
  assert.deepEqual(p.sections.map(s => s.bars), [4]);
  assert.equal(p.parts.find(v => v.id === 'lead').inst, 'jazzgtr');
});

test('New rejects unusable inputs without substituting another seed or style', () => {
  for (const seed of [-1, 1.5, '4', NaN, Infinity, 2 ** 32]) assert.throws(() => composeScore({seed}), /seed/);
  assert.throws(() => composeScore({style: 'unknown'}), /style/);
});

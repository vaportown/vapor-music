// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {generate, styleNames, surprise} from '../compose/index.mjs';
import {composeScore, starter, styles} from '../studio/composer.mjs';
import {clipFor, excerpt, performanceFor, replaceClip} from '../studio/core.mjs';
import {demos} from '../studio/demos.mjs';

for (const {title, seed, a, b, part, section} of demos) {
  test(title + ' opens on the player arrangement and changes one phrase in B', () => {
    assert.equal(a, generate({...surprise(seed), instrumental: true}));
    assert.equal(a, composeScore({seed}));
    const scope = {part, section};
    const clip = clipFor(b, scope);
    assert.notEqual(clip, clipFor(a, scope));
    assert.equal(replaceClip(a, {...scope, clip}), b);
    for (const score of [a, b]) {
      const p = performanceFor(score);
      assert.ok(p.seconds > 120);
      assert.ok(p.sections.length > 4);
      assert.ok(!p.parts.some(v => v.inst === 'glasspluck' || v.inst === 'emma'));
      const {startBar: start, bars} = p.sections[section];
      const solo = performanceFor(excerpt(score, {start, end: start + bars, part}));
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

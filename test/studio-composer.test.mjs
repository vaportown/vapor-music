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

test('every composer style has one numbered arrangement and a production guide', () => {
  assert.deepEqual(demos.map(d => d.source.style).sort(), [...styleNames].sort());
  for (const d of demos) assert.ok(d.family && d.production);
  for (const key of ['title', 'style', 'published', 'cue', 'production']) assert.equal(new Set(demos.map(d => d[key])).size, demos.length);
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

test('each library mix makes a new instrumental without changing the seed or form', () => {
  for (const style of styleNames) {
    const opts = {style, seed: 4};
    const plain = composeScore(opts);
    const mixed = composeScore({...opts, mix: true});
    const p = performanceFor(mixed);
    const source = performanceFor(plain);
    assert.notEqual(mixed, plain, style);
    assert.notEqual(mixed, demos.find(d => d.source.style === style).a);
    assert.equal(p.track.seed, opts.seed);
    assert.equal(p.track.title, source.track.title);
    assert.deepEqual(p.track.form, source.track.form);
    assert.deepEqual(p.sections.map(s => s.bars), source.sections.map(s => s.bars));
    assert.ok(!p.parts.some(v => ['glasspluck', 'emma'].includes(v.inst)), style);
  }
});

test('the trap answer puts a single attack at a time across the three plucks', () => {
  const input = {style: 'trap', seed: 0, mix: true};
  const first = composeScore(input);
  assert.equal(first, composeScore(input));
  assert.notEqual(first, composeScore({...input, seed: 2}));
  const {parts, events} = performanceFor(first);
  const plucks = events.filter(e => ['pick', 'zip', 'pin'].includes(parts[e.part].id));
  assert.equal(new Set(plucks.map(e => e.part)).size, 3);
  assert.equal(new Set(plucks.map(e => e.beat)).size, plucks.length);
});

test('industrial drafts and both Shear Pin takes leave the upper percussion to noise', () => {
  const {a, b} = demos.find(d => d.source.style === 'industrial');
  for (const score of [a, b, ...[0, 4, 7].map(seed => composeScore({style: 'industrial', mix: true, seed}))]) {
    const {events} = performanceFor(score);
    assert.ok(!events.some(e => e.lane === 'cb' || e.lane === 'r'));
    assert.ok(events.some(e => e.lane === 'lt'));
    assert.ok(events.some(e => e.lane === 'o'));
  }
});

test('the library gives deep house and disco different rhythms over four kicks', () => {
  for (const style of ['club', 'disco']) {
    const {a} = demos.find(d => d.source.style === style);
    for (const score of [a, ...[0, 4].map(seed => composeScore({style, mix: true, seed}))]) {
      const {track, parts, events} = performanceFor(score);
      const section = events.find(e => e.lane === 'k' &&
        events.some(b => b.section === e.section && parts[b.part].id === 'bass'))?.section;
      const kicks = events.filter(e => e.section === section && e.lane === 'k').slice(0, 4);
      assert.deepEqual(kicks.map(e => e.beat - kicks[0].beat), [0, 1, 2, 3]);
      const plays = inst => events.some(e => e.section === section && parts[e.part].inst === inst);
      if (style === 'club') {
        assert.ok(track.swing.grid === 16 && track.swing.amount > 50);
        assert.ok(plays('wurli') && plays('contour'));
      } else {
        assert.ok(plays('clean') && plays('fingerbass'));
        assert.ok(!parts.some(p => ['strings', 'stringpad'].includes(p.inst)));
      }
    }
  }
});

test('city pop sustains a pad and roots reggae separates the guitar and organ', () => {
  for (const [style, voices] of [['citypop', ['pulse', 'stringpad', 'epiano', 'fretless']],
    ['reggae', ['sax', 'strings', 'clean', 'organ']]]) {
    const {a} = demos.find(d => d.source.style === style);
    for (const score of [a, ...[0, 4].map(seed => composeScore({style, mix: true, seed}))]) {
      const {parts, events} = performanceFor(score);
      const notes = inst => events.filter(e => parts[e.part].inst === inst);
      for (const inst of voices) assert.ok(notes(inst).length, inst);
      if (style === 'citypop') {
        assert.ok(notes('stringpad').some(e => e.d > 1));
      } else {
        const pan = inst => Number(parts.find(p => p.inst === inst).params.get('pan')[0]);
        assert.ok(pan('clean') * pan('organ') < 0);
      }
    }
  }
});

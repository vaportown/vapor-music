// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../compose/compose.mjs';
import {styles} from '../compose/styles.mjs';
import {dna} from '../compose/dna.mjs';
import {interpret} from '../compose/prompt.mjs';
import {kitIdioms} from '../track/idioms.mjs';
import {check} from '../check.mjs';

// Each band must write clean scores for every seed,
// play its own grooves, and answer to the words people use for it.
const world = ['latin', 'afro', 'highlife', 'amapiano', 'funk', 'rock', 'hiphop', 'reggae', 'celtic'];

test('every new style writes check-clean, deterministic scores for seeds 1 to 10', () => {
  for (const style of world) for (let seed = 1; seed <= 10; seed++) {
    const piece = compose({style, seed});
    assert.deepEqual(check(piece.text).warnings, [], style + ' ' + seed);
    assert.equal(compose({style, seed}).text, piece.text, style + ' ' + seed + ': same seed, same score');
    const [lo, hi] = styles[style].tempo;
    assert.ok(piece.plan.tempo >= lo && piece.plan.tempo <= hi, style + ' ' + seed + ' tempo ' + piece.plan.tempo);
  }
});

test('every feel of every new style writes clean scores in its own tempo range', () => {
  for (const style of world) for (const feel of dna[style].feels ?? []) for (const seed of [1, 2, 3]) {
    const piece = compose({style, seed, feel: feel.name});
    assert.equal(piece.plan.feel, feel.name);
    assert.deepEqual(check(piece.text).warnings, [], style + ' ' + feel.name + ' ' + seed);
    assert.ok(piece.plan.tempo >= feel.tempo[0] && piece.plan.tempo <= feel.tempo[1], style + ' ' + feel.name + ' tempo ' + piece.plan.tempo);
  }
});

test('the grooves and parts that make each style recognisable are in its scores', () => {
  const text = (style, feel, seed = 1) => compose({style, feel, seed}).text;
  const salsa = check(text('latin', 'salsa')).performance;
  assert.deepEqual(salsa.events.filter(e => e.lane === 'cl' && e.beat < 8).map(e => e.beat), [1, 2, 4, 5.5, 7]);
  assert.match(text('latin', 'cumbia'), /drums:~cumbia/);
  assert.match(text('afro', 'afrobeat'), /bari:barisax/);
  assert.match(text('afro', 'amapiano'), /bass:logdrum/);
  assert.match(text('afro', 'highlife'), /picking:nylon/);
  assert.match(text('funk', 'dorian'), /drums:~(funk|strut)/);
  assert.match(text('rock', 'anthem'), /drums:~(rock|anthem)/);
  assert.match(text('hiphop'), /drums:~(boombap|bap)/);
  assert.match(text('reggae', 'onedrop'), /drums:~onedrop/);
  assert.match(text('reggae', 'ska'), /drums:~ska/);
  assert.match(text('celtic', 'reel'), /drums:~bodhran/);
  for (const name of ['salsa', 'cascara', 'cumbia', 'merengue', 'afrobeat', 'amapiano', 'rockers', 'ska', 'bodhran', 'strut', 'bap', 'indie', 'anthem', 'postrock']) assert.ok(kitIdioms[name], name);
});

test('styles with feels leave the pieces of other styles as they were', () => {
  // Choosing a feel draws from the seed only for styles that have feels.
  assert.equal(compose({style: 'club', seed: 4, feel: 'salsa'}).text, compose({style: 'club', seed: 4}).text);
  assert.equal(compose({style: 'club', seed: 4}).plan.feel, null);
});

test('genre words reach the new styles and their feels', () => {
  const read = words => { const i = interpret(words); return [i.blend[0]?.style, i.feel]; };
  assert.deepEqual(read('salsa'), ['latin', 'salsa']);
  assert.deepEqual(read('cumbia'), ['latin', 'cumbia']);
  assert.deepEqual(read('afrobeat'), ['afro', null]);
  assert.deepEqual(read('amapiano'), ['amapiano', null]);
  assert.deepEqual(read('funk'), ['funk', null]);
  assert.deepEqual(read('indie rock'), ['rock', 'indie']);
  assert.deepEqual(read('post-rock'), ['rock', 'postrock']);
  assert.deepEqual(read('boom bap'), ['hiphop', null]);
  assert.deepEqual(read('hip hop'), ['hiphop', null]);
  assert.deepEqual(read('reggae'), ['reggae', null]);
  assert.deepEqual(read('ska'), ['reggae', 'ska']);
  assert.deepEqual(read('irish reel'), ['celtic', 'reel']);
  assert.deepEqual(read('celtic'), ['celtic', null]);
  const piece = compose({prompt: 'a cumbia for a summer evening', seed: 3});
  assert.equal(piece.plan.styles[0], 'latin');
  assert.equal(piece.plan.feel, 'cumbia');
});

test('a requested dizi can answer a busy lead over open fifths', () => {
  const {text} = compose({style:'sizhu', prompt:'with dizi and drums', seed:38});
  const {warnings, performance:p} = check(text);
  assert.deepEqual(warnings, []);
  const flute = p.parts.find(part => part.inst === 'dizi');
  assert.ok(flute);
  const line = p.events.filter(event => event.part === flute.index);
  assert.ok(line.length > 2, 'dizi needs a sounding part');
  assert.ok(new Set(line.map(note => note.pitch)).size > 1);
});

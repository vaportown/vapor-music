// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../compose/index.mjs';
import {composeScore} from '../studio/composer.mjs';
import {performanceFor} from '../check.mjs';
import {formatTrack} from '../track/parse.mjs';
import {parseChord} from '../track/theory.mjs';

function pulse(p) {
  const clave = p.events.filter(e => e.lane === 'cl');
  assert.equal(clave.length, p.beats / 8 * 5);
  assert.ok(clave.every((e, i) => e.beat % 8 === [1, 2, 4, 5.5, 7][i % 5]));
  assert.ok(!p.events.some(e => e.lane === 'k'));
  for (const lanes of [['cgh', 'cgl'], ['bgh', 'bgl', 'cb']]) {
    const strokes = p.events.filter(e => lanes.includes(e.lane));
    assert.equal(new Set(strokes.map(e => e.beat)).size, strokes.length);
  }
}

test('the salsa prompt and both Latin mixes keep the clave through the percussion break', () => {
  const piece = compose({prompt: 'salsa', seed: 4});
  assert.equal(piece.plan.feel, 'salsa');
  pulse(performanceFor(piece.text));
  for (const seed of [0, 3, 4, 252644793, 2105375601]) for (const mix of [false, true]) {
    const p = performanceFor(composeScore({style: 'latin', seed, mix}));
    pulse(p);
    const lanes = name => p.events.filter(e => p.sections[e.section].name === name).map(e => e.lane);
    assert.ok(lanes('Cuerpo').includes('bgh'));
    for (const name of ['Coro', 'Mambo']) {
      const hits = lanes(name);
      assert.ok(hits.includes('cb'));
      assert.ok(!hits.includes('bgl') && !hits.includes('bgh'));
    }
  }
});

test('the bass anticipates the root on four and the piano answers on four-and', () => {
  const melodies = new Set();
  for (const key of ['C', 'Cm']) for (let seed = 1; seed <= 6; seed++) {
    const {text, plan} = compose({style: 'latin', key, tempo: 176, seed});
    assert.equal(plan.feel, 'salsa');
    const p = performanceFor(text);
    const notes = id => p.events.filter(e => p.parts[e.part].id === id);
    const lead = notes('horn').filter(e => p.sections[e.section].name === 'Cuerpo');
    melodies.add(lead.map(e => e.beat + '/' + e.pitch).join(','));
    const montuno = p.sections.find(s => s.name === 'Montuno');
    const bass = notes('bass'), piano = notes('piano');
    for (const change of montuno.chords.slice(1)) {
      const hit = bass.find(e => e.beat === change.startBeat - 1);
      assert.equal(hit.pitch % 12, change.root);
      assert.ok(hit.t + hit.d > change.start);
      const keys = piano.filter(e => e.beat === change.startBeat - .5).map(e => e.pitch % 12);
      const {root, tones} = parseChord(change.symbol, p.track.key);
      assert.deepEqual(keys.sort(), [tones[3], tones[7] ?? tones[13]].map(t => (root + t) % 12).sort());
    }
  }
  assert.ok(melodies.size >= 8);
});

test('the guitar answers the lead in thirds and leaves the piano its own attacks', () => {
  for (const seed of [1, 3, 7]) {
    const p = performanceFor(composeScore({style: 'latin', seed, mix: true}));
    const notes = id => p.events.filter(e => p.parts[e.part].id === id);
    const piano = new Set(notes('piano').map(e => e.beat));
    const guitar = notes('guitar');
    assert.ok(guitar.length);
    let thirds = 0;
    for (const beat of new Set(guitar.map(e => e.beat))) {
      assert.ok(!piano.has(beat));
      const grip = guitar.filter(e => e.beat === beat).map(e => e.pitch);
      assert.ok(grip.length <= 2);
      if (grip.length === 2) {
        assert.ok([3, 4].includes(Math.abs(grip[0] - grip[1])));
        thirds++;
      }
    }
    assert.ok(thirds);
  }
});

test('a key edit transposes the piano and nylon answer with the horns', () => {
  const original = performanceFor(composeScore({style: 'latin', seed: 3, mix: true}));
  const key = {...original.track.key, tonic: (original.track.key.tonic + 1) % 12};
  const shifted = performanceFor(formatTrack({...original.track, key}));
  const chorus = p => p.events.filter(e => !e.lane && p.sections[e.section].name === 'Coro');
  assert.deepEqual(chorus(shifted).map(e => e.pitch % 12), chorus(original).map(e => (e.pitch + 1) % 12));
});

test('slower salsa requests keep a whole closing phrase inside the editor', () => {
  for (const tempo of [40, 90, 164]) for (const length of [.5, 1, 2.4]) {
    const {text} = compose({style: 'latin', feel: 'salsa', tempo, length});
    const p = performanceFor(text);
    assert.equal(p.track.tempo, tempo);
    assert.equal(p.sections.at(-1).name, 'Cierre');
    pulse(p);
  }
});

test('naming players keeps their salsa parts and leaves a changed band to the general writer', () => {
  for (const [prompt, instruments] of [
    ['salsa with piano and trumpet', ['piano', 'trumpet']],
    ['instrumental salsa with flute and trombone', ['flute', 'trombone']],
    ['salsa with upright bass and alto sax', ['ubass', 'altosax']],
    ['salsa with congas', ['perc']]
  ]) {
    const {text, plan} = compose({prompt, seed: 4});
    const p = performanceFor(text);
    pulse(p);
    assert.ok(plan.form.includes('Mambo'));
    for (const id of instruments) assert.ok(p.events.some(e => p.parts[e.part].inst === id));
  }
  const without = compose({prompt: 'salsa without drums', seed: 4});
  assert.ok(!without.plan.band.some(s => s.role === 'drums' || s.role === 'perc'));
  const changed = compose({prompt: 'salsa with flute and alto sax', seed: 4});
  for (const id of ['flute', 'altosax']) assert.ok(changed.plan.band.some(s => s.inst === id));
});

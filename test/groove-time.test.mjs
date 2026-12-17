// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../compose/compose.mjs';
import {performanceFor} from '../check.mjs';

function band(style, seed, feel) {
  return performanceFor(compose({style, seed, feel}).text.replace(/human=\d+/, 'human=0'));
}

test('the skip beat and brushed eighths land on the swing clock once', () => {
  const voices = new Set();
  for (const seed of [1, 2, 3, 4, 5]) {
    const p = band('jazz', seed);
    for (const e of p.events) {
      if (e.lane !== 's' && e.lane !== 'rd' || e.beat % 1 < .1) continue;
      const s = p.sections[e.section];
      const time = (e.t - s.start) * s.tempo / 60 - Math.floor(e.beat - s.startBeat);
      assert.ok(Math.abs(time - p.track.swing.amount / 100) < 1e-7, seed + ' played at ' + time);
      voices.add(e.lane);
    }
  }
  assert.deepEqual(voices, new Set(['rd', 's']));
  // An explicit triplet pattern stays on twelve steps for earlier scores.
  const old = performanceFor('v19.Kit/human=0/d:kit/A=bars:1;d:~swing');
  assert.ok(old.events.some(e => e.lane === 'rd' && Math.abs(e.beat - 5 / 3) < 1e-7));
});

test('one bodhrán player can make every stroke in the groove, pickup, and fill', () => {
  const rhythms = [];
  for (const feel of ['reel', 'hornpipe']) {
    for (let seed = 1; seed <= 6; seed++) {
      const p = band('celtic', seed, feel);
      const hits = p.events.filter(e => e.lane);
      assert.ok(hits.length > 65);
      assert.equal(new Set(hits.map(e => e.beat.toFixed(6))).size, hits.length, feel + ' ' + seed);
      for (const e of hits) {
        assert.equal(p.parts[e.part].inst, 'skins');
        assert.ok(['lt', 'mt', 'ht', 'p'].includes(e.lane));
      }
      if (seed === 1) rhythms.push(hits.filter(h => h.section === 1).slice(0, 8).map(e => [e.lane, e.beat]));
    }
  }
  assert.notDeepEqual(...rhythms);
});

test('the stick moves from rim to snare in the shuffle count and the parade breaks', () => {
  for (const style of ['secondline', 'blues']) for (const seed of [1, 47, 106]) {
    const p = band(style, seed);
    const strikes = lane => p.events.filter(e => e.lane === lane).map(e => e.part + '/' + e.beat);
    const head = new Set(strikes('s'));
    assert.ok(head.size);
    assert.deepEqual(strikes('r').filter(k => head.has(k)), [], style);
  }
});

test('concert tenor and trumpet ranges hold across keys, including the gospel lift', () => {
  for (const key of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B']) {
    for (const style of ['secondline', 'gospel']) {
      const p = performanceFor(compose({style, seed: 23, key}).text);
      for (const part of p.parts) {
        if (part.inst !== 'sax' && part.inst !== 'trumpet') continue;
        const notes = p.events.filter(e => e.part === part.index).map(e => e.pitch);
        const [bottom, top] = part.inst === 'sax' ? [44, 76] : [52, 82];
        assert.ok(notes.length && Math.min(...notes) >= bottom && Math.max(...notes) <= top,
          style + ' in ' + key + ' on ' + part.inst + ' from ' + Math.min(...notes) + ' to ' + Math.max(...notes));
      }
    }
  }
});

test('boom bap places the two backbeats on opposite sides of the pulse', () => {
  for (const seed of [14, 39, 55, 103]) {
    const p = band('hiphop', seed);
    const snares = p.events.filter(e => e.lane === 's' && e.beat % 2 === 1);
    assert.ok(snares.length >= 16);
    for (const hit of snares) assert.equal(hit.offset, hit.beat % 4 === 1 ? -11 : 16);
    const hats = p.events.filter(e => e.lane === 'h' && e.offset);
    assert.ok(hats.length >= 16);
    assert.ok(hats.every(e => e.beat % 1 === .5 && e.offset > 0));
    assert.ok(!p.events.some(e => e.lane === 'k' && e.offset));
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {performanceFor} from '../check.mjs';
import {rate} from '../audio/live-clock.mjs';
import {loopStream} from '../audio/live-loop.mjs';
import {noteCache} from '../audio/mixer.mjs';

// Start 560 ms before the join. The worker spends the entire queue
// on outgoing audio and has no idle turn to prepare the incoming room.
function run(song, cache, initial, duringJoin, word = 'vol') {
  const turns = [], blocks = [];
  let frame = Math.round(3.44 * rate);
  const send = loopStream((data, transfer) => {
    assert.equal(data.type, 'chunk');
    assert.equal(Math.round(data.at * rate), frame);
    frame += data.left.length;
    blocks.push(structuredClone(data, {transfer}));
  }, {cache, compile: () => song, defer: fn => turns.push(fn)});
  const step = () => {
    assert.equal(turns.length, 1);
    turns.shift()();
  };
  send({type:'load', id:1, from:3.44, loop:[2, 4], control:{part:0, word, delta:initial}});
  while (frame < Math.round(3.96 * rate)) step();
  let n = 0;
  while (frame < 4 * rate) {
    assert.ok(++n < 50, 'fader messages cannot postpone the join indefinitely');
    duringJoin?.(n, send);
    step();
  }
  assert.equal(blocks.at(-1).loopReady, true);
  const last = blocks.at(-1);
  send({type:'clock', id:1, time:4.4});
  while (frame < 4.5 * rate) step();
  send({type:'stop', id:1});
  while (turns.length) step();
  return {n, last, head:blocks.filter(b => b.at >= 4)};
}

for (const [name, effects, word, target] of [
  ['gain move reaches the next echo', 'rev0.dly100', 'vol', -60],
  ['gain move reaches the next room', 'rev100.dly0', 'vol', -60],
  ['pan reversal reaches both sends', 'rev60.dly60', 'pan', 85],
]) test('a late ' + name + ' during a cold loop join', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/echo=4.fb0.rev0/p:tri.' +
    effects + '.gate100/A=chords:C*4;p:C4---------------');
  const cache = noteCache(8);
  const steady = run(song, cache, target, null, word);
  // A pan reversal returns to the starting value. The excursion must
  // leave no trace in the sends even when both endpoints match.
  const moved = run(song, cache, word === 'pan' ? target : 0, (n, send) => {
    if (word === 'pan' && n === 2) send({type:'fader', id:1, delta:-85});
    if (n === steady.n) send({type:'fader', id:1, delta:target});
  }, word);
  assert.ok(steady.n > 2 && moved.n <= 2 * steady.n);
  assert.equal(moved.head.length, steady.head.length);
  for (const side of ['left', 'right']) {
    assert.equal(moved.last[side].at(-1), steady.last[side].at(-1));
    for (const [i, block] of moved.head.entries())
      assert.equal(block[side].findIndex((v, j) => v !== steady.head[i][side][j]), -1);
  }
});

test('a drag or a shrinking queue bounds the work at a cold join and leaves cached notes intact', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/p:tri.rev100.gate100/A=chords:C*4;p:C4---------------');
  const cache = noteCache(8);
  const steady = run(song, cache, 0);
  const notes = structuredClone([...cache.values()]);
  const drag = run(song, cache, 0, (n, send) => {
    for (let i = 0; i < 100; i++) send({type:'fader', id:1, delta:-(n + i) % 60});
  });
  assert.ok(drag.n <= steady.n + 1);
  for (const b of drag.head) assert.ok(b.left.every(Number.isFinite) && b.right.every(Number.isFinite));
  for (const tick of [steady.n, steady.n + 2]) {
    const slow = run(song, cache, 0, (n, send) => {
      if (n === 2) send({type:'fader', id:1, delta:-60});
      if (n === tick) send({type:'clock', id:1, time:3.9});
    });
    assert.equal(slow.n, tick, 'use the first pass while the deck has audio left');
  }
  assert.ok(notes.length);
  assert.deepEqual([...cache.values()], notes);
});

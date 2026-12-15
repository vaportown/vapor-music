// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {timeline} from '../studio/transport.mjs';
import {keyTime, timeAt, timestamp, viewport} from '../studio/minimap.mjs';

const grid = timeline({
  seconds: 24,
  track: {meter: [4, 4]},
  sections: [
    {bars: 4, start: 0, end: 8},
    {bars: 4, start: 8, end: 24},
  ],
});

test('pointer cues follow equally spaced bars even across a tempo change', () => {
  assert.equal(timeAt(grid, -1), 0);
  assert.equal(timeAt(grid, 0.5), 8);
  assert.equal(timeAt(grid, 0.625), 12);
  assert.equal(timeAt(grid, 3), 24);
  for (let frame = 0; frame <= 128; frame++) {
    const x = frame / 128;
    assert.equal(grid.barAt(timeAt(grid, x)), x * grid.bars);
  }
});

test('keyboard navigation seeks bar starts, clamps to the last playable bar, and leaves Space to playback', () => {
  assert.equal(keyTime(grid, 4.2, 'ArrowRight'), 6);
  assert.equal(keyTime(grid, 4.2, 'ArrowRight', true), 16);
  assert.equal(keyTime(grid, 16, 'ArrowLeft', true), 4);
  assert.equal(keyTime(grid, 23, 'ArrowRight'), 20);
  assert.equal(keyTime(grid, 0, 'ArrowLeft'), 0);
  assert.equal(keyTime(grid, 14, 'Home'), 0);
  assert.equal(keyTime(grid, 14, 'End'), 20);
  assert.equal(keyTime(grid, 14, ' '), undefined);
  assert.equal(timestamp(125.95), '2:05');
});

test('viewport omits the pinned instrument rail and clamps elastic scrolling', () => {
  assert.deepEqual(viewport(580, 80, 1000, 250), {from: 0.25, span: 0.5});
  assert.deepEqual(viewport(580, 80, 1000, 900), {from: 0.5, span: 0.5});
  assert.deepEqual(viewport(580, 80, 1000, -50), {from: 0, span: 0.5});
  assert.deepEqual(viewport(580, 80, 500, 0), {from: 0, span: 1});
});

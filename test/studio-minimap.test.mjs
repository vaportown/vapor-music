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

test('the overview follows display density, CSS resizing, and pointer cancellation', async (t) => {
  const {createMinimap} = await import('../studio/minimap.mjs');
  const notes = [],
    canvas = {
      width: 2048,
      height: 96,
      getContext: () => ({
        clearRect() {
          notes.length = 0;
        },
        fillRect(...rect) {
          notes.push(rect);
        },
      }),
    };
  let resize;
  const map = {
    width: 120,
    height: 24,
    setAttribute() {},
    setPointerCapture() {},
    focus() {},
    getBoundingClientRect() {
      return {left: 0, width: this.width, height: this.height};
    },
  };
  const nodes = {
    minimap: map,
    mapNotes: canvas,
    duration: {},
    mapView: {style: {}},
    scroll: {clientWidth: 160, scrollLeft: 20, addEventListener() {}},
    overlay: {offsetLeft: 80, clientWidth: 200},
  };
  const original = Object.getOwnPropertyDescriptors(globalThis);
  for (const id of ['document', 'ResizeObserver', 'devicePixelRatio']) {
    t.after(() =>
      original[id] ? Object.defineProperty(globalThis, id, original[id]) : delete globalThis[id],
    );
  }
  globalThis.document = {getElementById: (id) => nodes[id]};
  globalThis.devicePixelRatio = 2;
  globalThis.ResizeObserver = class {
    constructor(callback) {
      resize = callback;
    }
    observe() {}
  };
  let canceled, committed, previewed;
  const minimap = createMinimap({
    begin: () => 8,
    preview: (sec) => (previewed = sec),
    cancel: (offset) => (canceled = offset),
    commit: (sec) => (committed = sec),
    requested: () => committed,
  });
  minimap.draw(
    {
      seconds: 24,
      parts: [{index: 0}, {index: 1, hidden: true}],
      sections: [],
      events: [
        {part: 0, t: 4, d: 1, pitch: 64, vel: 1},
        {part: 0, t: 8, d: 1, pitch: 48, vel: 1},
        {part: 1, t: 6, d: 1, pitch: 72, vel: 1},
      ],
    },
    grid,
  );
  assert.deepEqual([canvas.width, canvas.height], [240, 48]);
  assert.deepEqual(
    notes.map((r) => r[0]),
    [60, 120],
  );
  assert.ok(notes[0][1] < notes[1][1]);
  map.width = 100;
  resize();
  assert.equal(canvas.width, 200);
  assert.deepEqual(
    notes.map((r) => r[0]),
    [50, 100],
  );
  const event = {pointerId: 3, button: 0, clientX: 50};
  map.onpointerdown(event);
  map.onpointercancel(event);
  map.onpointerup(event);
  assert.equal(canceled, 8);
  assert.equal(committed, undefined);
  map.onpointerdown(event);
  map.onpointerup(event);
  assert.equal(committed, 8);
  // Two key presses can arrive before the first cue reaches the speakers.
  const step = {key: 'ArrowRight', preventDefault() {}};
  map.onkeydown(step);
  assert.equal(committed, 12);
  map.onkeydown(step);
  assert.equal(committed, 16);

  // Switching takes can reuse the same compiled music. A stale release
  // must neither seek the new take nor resume the previous position.
  const score = {seconds: 24, parts: [{index: 0}], sections: [], events: []};
  const first = {}, second = {};
  minimap.draw(score, grid, first);
  canceled = committed = undefined;
  map.onpointerdown(event);
  minimap.draw(score, grid, second);
  const later = {...event, clientX: 75};
  map.onpointermove(later);
  map.onpointerup(later);
  assert.equal(previewed, 8);
  assert.equal(committed, undefined);
  map.onpointerdown(event);
  minimap.draw(score, grid, first);
  map.onlostpointercapture(event);
  assert.equal(canceled, undefined);
  map.onpointerdown(event);
  minimap.draw(score, grid, first);
  map.onpointerup(later);
  assert.equal(committed, 16);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {loopStream, readLoop} from '../audio/live-loop.mjs';
import {rate, overlap, loopTime, joinLoop} from '../audio/live-clock.mjs';
import {performanceFor} from '../studio/core.mjs';
import {noteCache} from '../audio/mixer.mjs';

const song = performanceFor('v19/tempo=140/human=0/p:tri/A=chords:C,F,G,C;p:C4,D4,E4,F4');
const start = song.sections[0].end / 4,
  end = 2 * start;
const frames = Math.round(end * rate) - Math.round(start * rate);
const cache = noteCache(4);

test('a loop join lands on the original attack and the loud tail cannot click at the seam', () => {
  const first = rate,
    last = rate + 1000;
  const samples = new Float32Array(1000).fill(1);
  const n = overlap(rate);
  joinLoop(samples, first, first, last, new Float32Array(n).fill(-1), rate);
  assert.equal(samples[0], 1);
  assert.equal(samples.at(-1), -1);
  assert.ok(samples.slice(1).every((v, i) => Math.abs(v - samples[i]) < 0.01));
  const head = new Float32Array(1000).fill(1);
  joinLoop(head, 0, 0, 1000, undefined, rate);
  assert.equal(head[0], 0);
  assert.equal(head.at(-1), 0);
  assert.equal(head[500], 1);
});

test('arbitrary slices wrap at the same frame for hours and survive transferred arrays', () => {
  const read = readLoop(song, cache, [start, end], start + (frames / rate) * 7 + 0.1);
  const head = read(frames);
  assert.equal(head[0].length, frames - Math.round(0.1 * rate));
  let offset = 0;
  const copy = [new Float32Array(frames), new Float32Array(frames)];
  while (offset < frames) {
    const chunk = read(4867);
    const trans = structuredClone(chunk, {transfer: chunk.map((x) => x.buffer)});
    for (let i = 0; i < copy.length; i++) copy[i].set(trans[i], offset);
    offset += trans[0].length;
  }
  assert.equal(offset, frames);
  assert.ok(copy[0].some((v) => Math.abs(v) > 0.001));
  assert.deepEqual(read(frames), copy);
  assert.deepEqual(read(frames), copy);
  assert.ok(Math.abs(loopTime(start + (frames / rate) * 10_000 + 0.025, start, end) - start - 0.025) < 1e-8);
});

test('a stopped, canceled, or older loop never schedules a fresh block', () => {
  const queue = [],
    chunks = [];
  const handle = loopStream((data, transfer) => chunks.push(structuredClone(data, {transfer})), {
    cache,
    compile: () => song,
    defer: (fn) => queue.push(fn),
  });
  const load = (id, from = start) => handle({type: 'load', id, from, text: 'score', loop: [start, end]});
  const flush = () => {
    let n = 0;
    while (queue.length) {
      assert.ok(++n < 32, 'limit buffering even for malformed clocks');
      queue.shift()();
    }
  };
  load(1);
  load(2);
  handle({type: 'stop', id: 1});
  flush();
  assert.ok(chunks.length > 1 && chunks.length < 13);
  assert.ok(chunks.every((v) => v.type === 'chunk' && v.id === 2));
  const n = chunks.length;
  handle({type: 'clock', id: 1, time: 100});
  flush();
  handle({type: 'clock', id: 2, time: Infinity});
  flush();
  assert.equal(chunks.length, n);
  handle({type: 'clock', id: 2, time: start + 0.5});
  flush();
  assert.ok(chunks.length > n);
  const count = chunks.length;
  handle({type: 'clock', id: 2, time: start + 0.8});
  handle({type: 'stop', id: 2});
  flush();
  assert.equal(chunks.length, count);
});

test('malformed clocks and out-of-bounds loop requests fail before rendering', () => {
  for (const [a, b, t] of [
    [0, 0, 0],
    [1, 0.5, 1],
    [0, 100, 0],
    [NaN, 1, 0.5],
    [0, 1, NaN],
    [0, 1, -1],
    ['0', 1, 0],
    [0, 1, 1e99],
  ]) {
    assert.throws(() => readLoop(song, cache, [a, b], t), /loop/);
  }
  const read = readLoop(song, cache, [start, end], start);
  for (const n of [-1, 0, NaN, Infinity, 1.1]) assert.throws(() => read(n), /frames/);
  assert.equal(read(1)[0].length, 1);
});

test('a new request can interrupt a long room warm-up before the first transferred slice', () => {
  for (const loop of [undefined, [start, end]]) {
    const queue = [],
      messages = [];
    const handle = loopStream((data) => messages.push(data), {
      cache,
      compile: () => song,
      defer: (fn) => queue.push(fn),
    });
    handle({type: 'load', id: 1, text: 'late', from: start + 0.1, loop});
    queue.shift()();
    queue.shift()();
    assert.equal(messages.length, 0);
    handle({type: 'load', id: 2, text: 'restart', from: 0});
    while (queue.length) queue.shift()();
    assert.ok(messages.length > 0);
    assert.ok(messages.every(({id}) => id === 2));
  }
});

test('the unlooped monitor ends at the same frame as the two-second WAV tail', () => {
  const queue = [],
    messages = [];
  const handle = loopStream((data) => messages.push(data), {
    cache,
    compile: () => song,
    defer: (fn) => queue.push(fn),
  });
  handle({type: 'load', id: 1, text: 'tail', from: song.seconds - 0.05});
  handle({type: 'clock', id: 1, time: song.seconds + 1});
  while (queue.length) queue.shift()();
  const done = messages.at(-1);
  assert.equal(done.type, 'end');
  assert.equal(Math.round(done.at * rate), Math.ceil((song.seconds + 2) * rate));
});

test('a repeat from bar one has no extra window of silence and keeps its first transient', () => {
  const p = performanceFor('v19/tempo=144/human=0/dr:k909/A=chords:C;dr.k:x...');
  const read = readLoop(p, cache, [0, p.seconds], 0);
  const first = read(Math.round(rate * p.seconds))[0];
  assert.ok(first.findIndex(x => Math.abs(x) > .00001) < rate * .001);
  assert.equal(Math.abs(first.at(-1)), 0);
  assert.deepEqual(read(1000)[0], first.slice(0, 1000));
  assert.throws(() => readLoop(p, cache, [0, 1 / rate], 0), /Choose a loop/);
});

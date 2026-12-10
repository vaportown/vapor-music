// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createTransport} from '../runtime/transport.mjs';

const bar = number => ({beats: 1, qpm: 120, notes: [], number});
function fixture() {
  const scheduled = [], retired = [];
  const context = {currentTime: 0, state: 'suspended', destination: {},
    async resume() { this.state = 'running'; }};
  function createInstrument() {
    const graph = {async prepare() {}, bar(bar, at) { scheduled.push([bar.number, at]); },
      close() { retired.push(graph); }};
    return graph;
  }
  return {context, createInstrument, scheduled, retired};
}
async function until(condition) {
  for (let i = 0; i < 100 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(condition());
}

test('transport uses musical durations, resumes the current measure, and releases its own voices', async () => {
  const t = fixture();
  const transport = createTransport(t.context, [bar(1), bar(2), bar(3)], {
    createInstrument: t.createInstrument, lookaheadSeconds: .75
  });
  try {
    await Promise.all([transport.play(), transport.play()]);
    await until(() => t.scheduled.length === 2);
    assert.deepEqual(t.scheduled, [[1,.025],[2,.525]]);
    t.context.currentTime = .6;
    transport.pause();
    assert.equal(t.context.state, 'running');
    assert.equal(transport.state, 'paused');
    assert.equal(t.retired.length, 1);
    await transport.play();
    await until(() => t.scheduled.length === 4);
    assert.deepEqual(t.scheduled.slice(2), [[2,.625],[3,1.125]]);
    t.context.currentTime = 2;
    await until(() => transport.state === 'ended');
  } finally { transport.close(); }
  transport.close();
  assert.equal(t.retired.length, 2);
  await assert.rejects(transport.play(), /closed/);
});

test('a pause during a slow async read preserves the pending bar for the next play', async () => {
  const t = fixture();
  let resolve, reads = 0, closed = 0;
  const source = {[Symbol.asyncIterator]() { return this; },
    next() {
      reads++;
      return reads === 1 ? new Promise(done => { resolve = done; }) : Promise.resolve({done: true});
    }, return() { closed++; return {done: true}; }};
  const transport = createTransport(t.context, source, {createInstrument: t.createInstrument});
  const first = transport.play();
  await until(() => !!resolve);
  transport.pause();
  await first;
  const second = transport.play();
  resolve({value: bar(9), done: false});
  await second;
  assert.deepEqual(t.scheduled, [[9,.025]]);
  transport.close();
  assert.equal(closed, 1);
  assert.ok(reads <= 2);
});

test('invalid data fails the opening promise and cannot restart a retired engine', async () => {
  const t = fixture(), errors = [];
  const transport = createTransport(t.context, [{beats:1,qpm:0,notes:[]}], {
    createInstrument:t.createInstrument, onError:error=>errors.push(error)
  });
  await assert.rejects(transport.play(), /positive/);
  assert.equal(transport.state, 'failed');
  await assert.rejects(transport.play(), /positive/);
  transport.close();
  assert.equal(t.retired.length, 1);
  assert.equal(errors.length, 1);
});

test('an unavailable output graph fails play and releases the source', async () => {
  let cancelled = 0;
  const input = {[Symbol.iterator]() { return {next() { return {done: true}; },
    return() { cancelled++; return {done: true}; }}; }};
  const t = fixture();
  const transport = createTransport(t.context, input, {createInstrument() { throw new Error('No output graph'); }});
  await assert.rejects(transport.play(), /No output graph/);
  assert.equal(transport.state, 'failed');
  transport.close();
  assert.equal(cancelled, 1);
});

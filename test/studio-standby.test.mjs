// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import test from 'node:test';
import assert from 'node:assert/strict';
import {liveWorker} from '../studio/live-worker.mjs';
import {rate} from '../audio/live-clock.mjs';

function bench() {
  const messages = [], received = [];
  const owner = {
    postMessage(data) { messages.push(data); },
    terminate() { this.closed = true; },
  };
  const pool = liveWorker(() => owner);
  function load(text, from, loop, control) {
    const port = pool.connect(loop, control);
    port.onmessage = ({data}) => received.push(data);
    port.postMessage({type:'load', id:17, from, text});
    return port;
  }
  function reply(id, at, type = 'chunk') {
    const left = Float32Array.from({length: rate / 4}, (_, i) => Math.round(at * rate) + i);
    owner.onmessage({data:{type, id, at, left, right:left.slice()}});
  }
  load('a', 3);
  return {pool, messages, received, owner, load, reply};
}

test('the other take tracks the sounding clock silently and transfers from the exact requested frame', async () => {
  const {pool, load, reply, messages, received} = bench();
  pool.prepare('b', 3, [2, 4]);
  const id = messages.at(-1).id;
  for (const at of [3, 3.25, 3.5, 3.75]) reply(id, at);
  pool.prepare('b', 3.37, [2, 4]);
  assert.deepEqual(received, []);
  const port = load('b', 3.43124, [2, 4]);
  assert.deepEqual(received, [], 'register the playback before sending its prefix');
  await Promise.resolve();
  reply(id, 4);
  assert.equal(messages.filter(m => m.type === 'load').length, 2);
  let cursor = Math.round(3.43124 * rate);
  for (const chunk of received) {
    assert.equal(chunk.id, 17);
    assert.equal(chunk.at, cursor / rate);
    assert.equal(chunk.left[0], cursor);
    assert.equal(chunk.right[0], cursor);
    cursor += chunk.left.length;
  }
  assert.equal(cursor, 4.25 * rate);
  port.terminate();
  reply(id, 4.25);
  assert.deepEqual(messages.at(-1), {type:'stop', id});
  assert.equal(received.length, 4);
});

test('a switch during warm-up keeps the renderer but skips any history still in flight', async () => {
  const {pool, load, reply, messages, received} = bench();
  pool.prepare('b', 3);
  const id = messages.at(-1).id;
  load('b', 3.326);
  await Promise.resolve();
  reply(id, 3);
  reply(id, 3.25);
  assert.equal(received.length, 1);
  assert.equal(received[0].left[0], Math.round(3.326 * rate));
  assert.equal(received[0].at, Math.round(3.326 * rate) / rate);
});

test('a different score, region, fader, or clock discards the prepared take', async () => {
  for (const args of [
    ['c', 3.1, [2, 4]], ['b', 3.1, [1, 4]], ['b', 3.1, [2, 5]],
    ['b', 3.1], ['b', 3.1, [2, 4], {word:'vol'}], ['b', 2.5, [2, 4]], ['b', 4.3, [2, 4]],
  ]) {
    const {pool, load, reply, messages, received} = bench();
    pool.prepare('b', 3, [2, 4]);
    const id = messages.at(-1).id;
    reply(id, 3);
    load(...args);
    reply(id, 3.25);
    await Promise.resolve();
    assert.deepEqual(received, []);
    assert.deepEqual(messages.at(-2), {type:'stop', id});
    assert.equal(messages.at(-1).type, 'load');
    assert.notEqual(messages.at(-1).id, id);
  }
});

test('closing or reversing a switch before the next microtask drops buffered and late replies', async () => {
  for (const close of [false, true]) {
    const {pool, load, reply, messages, received} = bench();
    pool.prepare('b', 3);
    const id = messages.at(-1).id;
    reply(id, 3);
    const port = load('b', 3.05);
    if (close) pool.close();
    else port.postMessage({type:'load', id:18, text:'c', from:3.06});
    await Promise.resolve();
    reply(id, 3.25);
    assert.deepEqual(received, []);
  }
});

test('a failed reserve cannot take down the live source or spin on the same request', () => {
  const {pool, load, reply, messages, received} = bench();
  pool.prepare('b', 3);
  const id = messages.at(-1).id;
  reply(id, 3, 'error');
  pool.prepare('b', 3.12);
  assert.equal(messages.filter(m => m.type === 'load').length, 2);
  assert.deepEqual(received, []);
  reply(messages[0].id, 3);
  assert.equal(received.length, 1);
  load('b', 3.2);
  assert.notEqual(messages.at(-1).id, id, 'a deliberate retry is a fresh request');
});

test('a sound preview can give the original renderer to a new port at the exact unwrapped sample', async () => {
  const {load, messages, reply, received} = bench();
  const old = load('dry', 3, [2, 4]);
  const id = messages.at(-1).id;
  for (const at of [3, 3.25, 3.5, 3.75, 4]) reply(id, at);
  received.length = 0;
  old.reserve(3.13);
  old.terminate();
  reply(id, 4.25);
  const port = load('dry', 4.20777, [2, 4]);
  old.terminate();
  assert.deepEqual(received, []);
  await Promise.resolve();
  reply(id, 4.5);
  let cursor = Math.round(4.20777 * rate);
  for (const chunk of received) {
    assert.equal(chunk.left[0], cursor);
    assert.equal(chunk.right[0], cursor);
    assert.equal(chunk.at, cursor / rate);
    cursor += chunk.left.length;
  }
  assert.equal(cursor, 4.75 * rate);
  assert.equal(messages.filter(m => m.type === 'load').length, 2);
  port.terminate();
  assert.deepEqual(messages.filter(m => m.type === 'stop'), [{type:'stop', id}]);
});

test('the render worker accepts only the numeric channel IDs issued by the monitor pool', async t => {
  const prior = globalThis.self;
  t.after(() => prior === undefined ? delete globalThis.self : (globalThis.self = prior));
  const replies = [];
  globalThis.self = {postMessage: data => replies.push(data)};
  await import('../studio/worker.mjs');
  // A bad playhead on a valid port reports an error before creating an audio renderer.
  const load = id => self.onmessage({data:{type:'load', id, from:-1}});
  for (const id of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', '__proto__', {}, null]) load(id);
  assert.deepEqual(replies, []);
  load(1);
  load(77);
  assert.deepEqual(replies.map(({id, type}) => [id, type]), [[1, 'error'], [77, 'error']]);
  for (const id of [1, 77]) self.onmessage({data:{type:'stop', id}});
});

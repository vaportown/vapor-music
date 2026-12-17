// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {exportWave, waveWriter} from '../studio/export.mjs';
import {encodeWav, wavEncoder} from '../audio/wav.mjs';
import {renderAll} from '../audio/mixer.mjs';
import {performanceFor} from '../studio/core.mjs';

const rate = 44100;
const score = 'v19.Spring/tempo=150/p:nylon.rev36/A=chords:F,G;p:C4-.A4,D4---';
function cached() {
  const left = Float32Array.from({length:96839}, (_,i) => Math.cos(i * .21) * 1.04);
  const right = Float32Array.from(left, (x,i) => x * (i % 3) / 2);
  return {
    left, right, sampleRate:rate, length:left.length,
    copyFromChannel(dest, ch, at) {
      dest.set([left,right][ch].subarray(at, at + dest.length));
    },
  };
}
function fakeWorker() {
  const requests = [];
  let stops = 0;
  return {
    get stops() { return stops; },
    terminate() { stops++; },
    postMessage(value, transfer) {
      assert.equal(requests.length, 0, 'one outstanding block');
      requests.push(structuredClone(value, {transfer}));
    },
    get next() { return requests.shift(); },
    send(data, transfer) { this.onmessage({data:structuredClone(data, {transfer})}); },
  };
}

test('WAV header and triangular dither match the original file across uneven chunks', () => {
  const {left, right} = cached();
  const encode = wavEncoder(left.length, rate), parts = [];
  for (let at = 0; at < left.length; at += 643)
    parts.push(encode(left.subarray(at, at + 643), right.subarray(at, at + 643)));
  const wav = encodeWav(left, right, rate);
  assert.equal(createHash('sha256').update(wav).digest('hex'), '0bd120190930ed4c9e6d42574c8dc6dc70a80b38c39fc9f6bf4e120190d27319');
  assert.deepEqual(Buffer.concat(parts), Buffer.from(wav));
});

test('cached exports never detach or replace the buffer when playback switches', async () => {
  const worker = fakeWorker(), buf = cached(), job = {text:score, buf};
  const progress = [];
  const file = exportWave(worker, job, new AbortController().signal, f => progress.push(f));
  const write = waveWriter(() => assert.fail('cached PCM must not be synthesized again'));
  job.buf = null;
  for (let data; (data = worker.next);) {
    assert.ok(data.left.length <= rate);
    const result = write(data);
    worker.send(result, [result.bytes.buffer]);
  }
  assert.equal(worker.stops, 1);
  assert.deepEqual(progress, [rate / buf.length, 2 * rate / buf.length]);
  assert.deepEqual(new Uint8Array(await (await file).arrayBuffer()), encodeWav(buf.left, buf.right, rate));
});

test('the Studio worker exports a snapshot through the end of the room tail as the user edits', async (t) => {
  const old = globalThis.self;
  t.after(() => old === undefined ? delete globalThis.self : globalThis.self = old);
  const worker = fakeWorker(), job = {text:score};
  globalThis.self = {postMessage:(...args) => worker.send(...args)};
  await import('../studio/worker.mjs');
  const file = exportWave(worker, job, new AbortController().signal, () => job.text = score.replace('C4','F5'));
  for (let data; (data = worker.next);) self.onmessage({data});
  assert.notEqual(job.text, score);
  const wav = await file;
  assert.equal(worker.stops, 1);
  assert.equal(wav.type, 'audio/wav');
  const {left, right} = renderAll(performanceFor(score), {rate, tail:2});
  assert.deepEqual(new Uint8Array(await wav.arrayBuffer()), encodeWav(left, right, rate));
});

test('cancel, encoder failure, and a late response leave no partial download', async () => {
  for (const reason of ['initial','cancel','encoder','worker','truncated']) {
    const worker = fakeWorker(), controller = new AbortController();
    if (reason === 'initial') controller.abort();
    const file = exportWave(worker, {text:score}, controller.signal, () => {});
    if (reason === 'initial') assert.equal(worker.next, undefined);
    else {
      assert.equal(worker.next.text, score);
      if (reason === 'cancel') controller.abort();
      if (reason === 'encoder') worker.send(waveWriter(() => { throw new Error('Invalid score'); })({text:score}));
      if (reason === 'worker') worker.onerror();
      if (reason === 'truncated') worker.send({position:10, length:10, bytes:new Uint8Array(48)});
      worker.send({position:10, length:10, bytes:new Uint8Array(84)});
    }
    if (controller.signal.aborted) assert.equal(await file, undefined);
    else await assert.rejects(file, /WAV|Invalid score/);
    assert.equal(worker.stops, 1);
    assert.equal(worker.next, undefined);
  }
});

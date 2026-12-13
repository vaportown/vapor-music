// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mirrorRelease} from '../tools/npm-mirror.mjs';

const version = '2.0.0';
const archive = Buffer.from('release bytes');
const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64');
const name = 'vapor-music';
const registry = 'https://registry.npmjs.org/' + name;
const tarball = registry + '/-/' + name + '-' + version + '.tgz';
const before = {name, versions: {'1.0.0': {}}};
const visible = (sri = integrity) => ({name, versions: {[version]: {dist: {integrity: sri, tarball}}}});

function fixture(...replies) {
  const requests = [], pauses = [], uploads = [];
  const options = {
    version, archive, integrity,
    get: async url => {
      requests.push(url);
      const value = replies.shift();
      if (value instanceof Error) throw value;
      if (typeof value === 'number') return new Response(null, {status: value});
      if (Buffer.isBuffer(value)) return new Response(value);
      return Response.json(value);
    },
    wait: async ms => { pauses.push(ms); },
    publish: async file => { uploads.push(file); },
  };
  return {requests, pauses, uploads, run: () => mirrorRelease(options), options};
}

test('a slow version listing and a cached tarball 404 only repeat public reads', async () => {
  const f = fixture(before, before, 404, visible(), 404, visible(), archive);
  await f.run();
  assert.deepEqual(f.requests, [registry, registry, registry, registry, tarball, registry, tarball]);
  assert.deepEqual(f.uploads, ['./vapor-music-2.0.0.tgz']);
  assert.ok(f.pauses.every(ms => ms > 0));
  assert.equal(f.pauses.length, 3);
});

test('a rerun verifies a published version without a second upload', async () => {
  const f = fixture(visible(), archive);
  await f.run();
  assert.deepEqual(f.requests, [registry, tarball]);
  assert.deepEqual(f.uploads, []);
  assert.deepEqual(f.pauses, []);
});

test('failure to read the package cannot authorize a publish', async () => {
  for (const reply of [401, 404, 503, null, new TypeError('offline'), {}, {name, versions: {}}, {...before, name: 'other'}]) {
    const f = fixture(reply);
    await assert.rejects(f.run);
    assert.deepEqual(f.uploads, []);
    assert.equal(f.requests.length, 1);
  }
});

test('a changed input, registry digest, or tarball stops the mirror', async () => {
  const input = fixture(before);
  input.options.archive = Buffer.from('wrong');
  await assert.rejects(input.run, /integrity/);
  assert.equal(input.requests.length, 0);
  for (const f of [fixture(visible('sha512-wrong')), fixture(visible(), Buffer.from('wrong'))]) {
    await assert.rejects(f.run, /integrity/);
    assert.deepEqual(f.pauses, []);
    assert.deepEqual(f.uploads, []);
  }
  const other = visible();
  other.versions[version].dist.tarball = 'https://example.org/other.tgz';
  const redirected = fixture(other);
  await assert.rejects(redirected.run, /URL/);
  assert.deepEqual(redirected.requests, [registry]);
  assert.deepEqual(redirected.uploads, []);
  const later = fixture(before, visible('sha512-wrong'));
  await assert.rejects(later.run, /integrity/);
  assert.equal(later.uploads.length, 1);
  assert.deepEqual(later.pauses, []);
});

test('temporary errors recover, denied reads and failed publishes stop', async () => {
  const f = fixture(before, 429, visible(), 502, new TypeError('offline'), visible(), archive);
  await f.run();
  assert.equal(f.uploads.length, 1);
  assert.equal(f.pauses.length, 3);
  const denied = fixture(before, 403);
  await assert.rejects(denied.run, /403/);
  assert.deepEqual(denied.pauses, []);
  const failed = fixture(before);
  failed.options.publish = () => { throw new Error('publisher rejected'); };
  await assert.rejects(failed.run, /publisher rejected/);
  assert.equal(failed.requests.length, 1);
});

test('readback covers a five-minute cache lifetime and has a deadline', async () => {
  const f = fixture(...Array(100).fill(before));
  await assert.rejects(f.run, /timed out/);
  const budget = f.pauses.reduce((a, b) => a + b, 0);
  assert.ok(budget > 300000 && budget <= 600000);
  assert.equal(f.uploads.length, 1);
});

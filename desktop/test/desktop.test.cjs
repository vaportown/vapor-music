// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {
  link,
  lstat,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  unlink,
  writeFile,
} = require('node:fs/promises');
const {join, dirname} = require('node:path');
const {tmpdir} = require('node:os');
const {createAgentBridge} = require('../agent.cjs');
const {projectLimit, takeLimit, readText, saveText, scoreExtension} = require('../files.cjs');

async function fixture(t, options = {}) {
  const temp = await mkdtemp(join(tmpdir(), "music '($var) "));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const vapor = join(temp, 'mock vapor');
  await writeFile(vapor, '#!/bin/sh\nprintf "%s\\n" "$@" > argv\n', {mode: 0o700});
  const state = {temp};
  const bridge = createAgentBridge({
    temp,
    confirm: () => true,
    platform: 'darwin',
    find: (name) =>
      name === 'vapor' ? vapor : name === 'x-terminal-emulator' ? '/fake/terminal' : undefined,
    start: (args) => {
      state.args = args.slice(0, -1);
      state.work = join(dirname(args.at(-1)), 'work');
      execFileSync('/bin/sh', [args.at(-1)]);
    },
    ...options,
  });
  return Object.assign(state, bridge);
}

const request = JSON.stringify({instruction: 'Quiet bass', example: {version: 1}});

test('open and save the chosen file with bounds and atomic replacement', async (t) => {
  const {temp} = await fixture(t);
  const path = join(temp, 'song.vmusic');
  assert.equal(scoreExtension('v19.A'), 'v19');
  assert.equal(scoreExtension(' { "score": "v19.A" }'), 'vmusic');
  await saveText(path, 'A'.repeat(projectLimit));
  assert.equal((await readText(path, projectLimit)).length, projectLimit);
  await assert.rejects(saveText(path, 'é'.repeat(projectLimit)));
  assert.equal((await readText(path, projectLimit)).length, projectLimit);
  await saveText(path, 'v19.B');
  assert.equal(await readText(path, projectLimit), 'v19.B');
  assert.equal((await lstat(path)).mode & 0o077, 0);
  await writeFile(path, Buffer.from([0xff]));
  await assert.rejects(readText(path, projectLimit));
  await assert.rejects(readText(temp, projectLimit));
});

test('a score request travels as data through the terminal and back to the studio', async (t) => {
  const {createBrief, propose} = await import('../../studio/project.mjs');
  const {clipFor} = await import('../../studio/core.mjs');
  const {demos} = await import('../../studio/demos.mjs');
  const {a, b, part, section} = demos[0];
  const target = {section, part};
  const brief = await createBrief(a, target, 'Change rhythm $(echo injected) "quotes"\nnext');
  const bridge = await fixture(t);
  const {id, ok} = await bridge.launch('codex', JSON.stringify(brief));
  assert.equal(ok, true);
  assert.deepEqual(bridge.args, ['/usr/bin/open', '-a', 'Terminal']);
  const path = (name) => join(bridge.work, name);
  assert.equal((await lstat(bridge.work)).mode & 0o077, 0);
  assert.deepEqual(JSON.parse(await readFile(path('request.json'))), brief);
  assert.match(await readFile(path('AGENTS.md'), 'utf8'), /take\.json/);
  const argv = (await readFile(path('argv'), 'utf8')).trimEnd().split('\n');
  assert.deepEqual(argv.slice(0, -1), ['codex', '--no-auto-approve', '--approvals', 'off']);
  assert.doesNotMatch(argv.at(-1), /injected/);
  await unlink(path('argv'));
  assert.equal(await bridge.readTake(id), null);
  assert.equal((await bridge.launch('codex', request)).ok, false);
  await writeFile(
    path('take.json'),
    JSON.stringify({...brief.example, clip: clipFor(b, target), model: 'demo'}),
  );
  assert.equal(await bridge.readTake('../take.json'), null);
  const result = await propose(a, brief, await bridge.readTake(id));
  assert.equal(result.credit.model, 'demo');
  assert.equal(clipFor(result.score, target), clipFor(b, target));
  await bridge.cancel(id);
  assert.equal(await bridge.readTake(id), null);
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
});

test('Linux passes one script argument and uses each interactive client prompt format', async (t) => {
  const bridge = await fixture(t, {platform: 'linux'});
  for (const provider of ['agy', 'claude']) {
    const {ok, id} = await bridge.launch(provider, request);
    assert.equal(ok, true);
    assert.deepEqual(bridge.args, ['/fake/terminal', '-e', '/bin/sh']);
    const argv = await readFile(join(bridge.work, 'argv'), 'utf8');
    assert.ok(argv.startsWith(provider + '\n--no-auto-approve\n--approvals\noff\n'));
    assert.ok(
      argv.includes(provider === 'agy' ? '--prompt-interactive=Read' : '--permission-mode\ndefault\nRead'),
    );
    await bridge.cancel(id);
  }
});

test('reject invalid requests, cancellations, missing Vapor, and failed terminal starts', async (t) => {
  let starts = 0;
  const bridge = await fixture(t, {confirm: () => false, start: () => starts++});
  for (const [provider, brief] of [
    ['__proto__', request],
    ['codex; echo', request],
    ['codex', '{}'],
    ['codex', 'x'.repeat(projectLimit + 1)],
    ['claude', request],
  ])
    assert.equal((await bridge.launch(provider, brief)).ok, false);
  assert.equal(starts, 0);
  const missing = await fixture(t, {find: () => undefined});
  assert.equal((await missing.launch('codex', request)).ok, false);
  const failed = await fixture(t, {
    start: () => {
      throw new Error('aborted');
    },
  });
  assert.equal((await failed.launch('codex', request)).ok, false);
  assert.deepEqual(await readdir(failed.temp), ['mock vapor']);
});

test('reject unsafe takes and leave unrelated files alone when the window closes', async (t) => {
  const bridge = await fixture(t);
  const {id} = await bridge.launch('codex', request);
  const path = join(bridge.work, 'take.json');
  const outside = join(bridge.temp, 'other');
  await writeFile(outside, 'unrelated');
  await symlink(outside, path);
  await assert.rejects(bridge.readTake(id));
  await unlink(path);
  await link(outside, path);
  await assert.rejects(bridge.readTake(id));
  await unlink(path);
  await writeFile(path, 'é'.repeat(takeLimit));
  await assert.rejects(bridge.readTake(id));
  await writeFile(path, 'x'.repeat(takeLimit));
  assert.equal((await bridge.readTake(id)).length, takeLimit);
  await symlink(outside, join(bridge.work, 'extra'));
  await bridge.close();
  assert.equal(await bridge.readTake(id), null);
  assert.equal(await readFile(outside, 'utf8'), 'unrelated');
  assert.equal((await lstat(join(bridge.work, 'extra'))).isSymbolicLink(), true);
  assert.equal((await bridge.launch('codex', request)).ok, false);
});

test('a replaced job folder cannot redirect file reads or cleanup', async (t) => {
  const bridge = await fixture(t);
  const {id} = await bridge.launch('codex', request);
  await rename(bridge.work, bridge.work + '-moved');
  await symlink(bridge.temp, bridge.work);
  const other = join(bridge.temp, 'take.json');
  await writeFile(other, 'unrelated');
  await assert.rejects(bridge.readTake(id));
  await bridge.cancel(id);
  assert.equal(await readFile(other, 'utf8'), 'unrelated');
});

test('quitting while a terminal starts retires the request', async (t) => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bridge = await fixture(t, {
    start() {
      started.resolve();
      return release.promise;
    },
  });
  const pending = bridge.launch('codex', request);
  await started.promise;
  const closing = bridge.close();
  release.resolve();
  await closing;
  assert.equal((await pending).ok, false);
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
});

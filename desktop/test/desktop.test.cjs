// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {startTerminal} = require('../pty.cjs');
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
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createAgentBridge} = require('../agent.cjs');
const {projectLimit, takeLimit, readText, saveText, scoreExtension} = require('../files.cjs');

async function fixture(t, options = {}, script = 'printf "%s\\n" "$@" > argv') {
  const temp = await mkdtemp(join(tmpdir(), "music '($var) "));
  const vapor = join(temp, 'mock vapor');
  await writeFile(vapor, '#!/bin/sh\nset -eu\n' + script + '\n', {mode: 0o700});
  const state = {temp};
  const bridge = createAgentBridge({
    temp,
    confirm: () => true,
    find: (name) => (name === 'vapor' ? vapor : undefined),
    start: (file, args, work, helper) => {
      state.work = work;
      return startTerminal(file, args, work, helper);
    },
    ...options,
  });
  t.after(async () => {
    await bridge.close();
    await rm(temp, {recursive: true, force: true});
  });
  return Object.assign(state, bridge);
}

const flags = ['--no-auto-approve', '--no-auto-continue', '--no-auto-followup', '--approvals', 'off'];

async function output(bridge, id, until) {
  let data = '';
  for (let i = 0; i < 1000; i++) {
    const frame = await bridge.readOutput(id);
    data += frame.data;
    if (until ? until.test(data) : frame.exited) return {data, code: frame.code};
    assert.ok(!frame.exited, 'Exited before expected output');
  }
  assert.fail('Exceeded the terminal frame limit');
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
  assert.equal((await output(bridge, id)).code, 0);
  const path = (name) => join(bridge.work, name);
  assert.equal((await lstat(bridge.work)).mode & 0o077, 0);
  assert.deepEqual(JSON.parse(await readFile(path('request.json'))), brief);
  assert.match(await readFile(path('AGENTS.md'), 'utf8'), /take\.json/);
  const argv = (await readFile(path('argv'), 'utf8')).trimEnd().split('\n');
  assert.deepEqual(argv.slice(0, -1), ['codex', ...flags]);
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

test('the other providers get fixed interactive arguments and manual approvals', async (t) => {
  const bridge = await fixture(t);
  for (const provider of ['agy', 'claude']) {
    const {ok, id} = await bridge.launch(provider, request);
    assert.equal(ok, true);
    assert.equal((await output(bridge, id)).code, 0);
    const argv = await readFile(join(bridge.work, 'argv'), 'utf8');
    assert.deepEqual(argv.split('\n').slice(0, flags.length + 1), [provider, ...flags]);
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
  assert.deepEqual(missing.availability(), {vapor: false});
  assert.equal((await missing.launch('codex', request)).ok, false);
  const noHelper = await fixture(t, {helper: join(bridge.temp, 'missing')});
  assert.equal((await noHelper.launch('codex', request)).ok, false);
  assert.deepEqual(await readdir(noHelper.temp), ['mock vapor']);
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
  await writeFile(path, Buffer.from([0xff]));
  await assert.rejects(bridge.readTake(id));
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

test(
  'a session can resize, answer a prompt, and revise a take without restarting',
  {timeout: 10000},
  async (t) => {
    const bridge = await fixture(
      t,
      {},
      `
    test -t 0 && test -t 1 && test -t 2 || exit 9
    stty -echo
    printf 'Permission?'
    IFS= read -r answer
    printf 'Received <%s>\\n' "$answer"
    stty size
    printf 'first' > take.tmp
    mv take.tmp take.json
    echo 'Ready'
    IFS= read -r answer
    printf '%s' "$answer" > take.tmp
    mv take.tmp take.json
    printf 'Revised'
    exit 7
  `,
    );
    assert.deepEqual(bridge.availability(), {vapor: true});
    const {id} = await bridge.launch('codex', request);
    assert.equal((await output(bridge, id, /Permission\?/)).data, 'Permission?');
    assert.equal(bridge.input('other', 'y'), false);
    assert.equal(bridge.input(id, {}), false);
    assert.equal(bridge.input(id, 'é'.repeat(65536)), false);
    assert.equal(bridge.resize(id, 0, 40), false);
    assert.equal(bridge.resize(id, 90, Infinity), false);
    assert.equal(bridge.resize('other', 120, 37), false);
    assert.equal(bridge.resize(id, 120, 37), true);
    assert.equal(bridge.input(id, 'yes 🎛\r'), true);
    assert.match((await output(bridge, id, /Ready\r?\n/)).data, /Received <yes 🎛>\r?\n37 120/);
    assert.equal(await bridge.readTake(id), 'first');
    assert.equal(bridge.input(id, 'second\r'), true);
    assert.deepEqual(await output(bridge, id), {data: 'Revised', code: 7});
    assert.equal(await bridge.readTake(id), 'second');
    assert.equal(bridge.input(id, 'y'), false);
    await bridge.cancel(id);
    assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
  },
);

test('terminal output drains in order with backpressure before exit', {timeout: 10000}, async (t) => {
  const bridge = await fixture(
    t,
    {},
    `
    dd if=/dev/zero bs=32768 count=16 2>/dev/null | tr '\\000' z
    printf 'fin'
  `,
  );
  const {id} = await bridge.launch('claude', request);
  assert.deepEqual(await output(bridge, id), {data: 'z'.repeat(524288) + 'fin', code: 0});
});

test(
  'cancel and reload close the PTY and invalidate pending reads and stale input',
  {timeout: 10000},
  async (t) => {
    const bridge = await fixture(
      t,
      {},
      `
    echo "pid=$$"
    read -r input
  `,
    );
    for (const action of ['reset', 'cancel']) {
      const {id} = await bridge.launch('agy', request);
      const {data} = await output(bridge, id, /pid=\d+\r?\n/);
      const pid = Number(data.split('=')[1].trim());
      process.kill(pid, 0);
      const read = bridge.readOutput(id);
      await bridge[action](id);
      assert.throws(() => process.kill(pid, 0), {code: 'ESRCH'});
      assert.equal((await read).exited, true);
      assert.equal((await bridge.readOutput(id)).exited, true);
      assert.equal(bridge.input(id, 'yes'), false);
      assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
    }
  },
);

test('reload while confirmation is open retires the old launch', async (t) => {
  const prompt = Promise.withResolvers();
  const bridge = await fixture(t, {confirm: () => prompt.promise});
  const launch = bridge.launch('codex', request);
  const reload = bridge.reset();
  prompt.resolve(true);
  assert.equal((await launch).ok, false);
  await reload;
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
  const {ok, id} = await bridge.launch('claude', request);
  assert.equal(ok, true);
  await bridge.cancel(id);
});

test(
  'Ctrl-C reaches the foreground program and stays distinct from closing a session',
  {timeout: 10000},
  async (t) => {
    const bridge = await fixture(
      t,
      {},
      `
    trap "exit 23" INT
    echo Ready
    read -r answer
  `,
    );
    const {id} = await bridge.launch('codex', request);
    await output(bridge, id, /Ready\r?\n/);
    assert.equal(bridge.input(id, '\x03'), true);
    assert.equal((await output(bridge, id)).code, 23);
  },
);

test('cancel reaps a session even if the editor stops reading output', {timeout: 10000}, async (t) => {
  const bridge = await fixture(
    t,
    {},
    `
    echo "pid=$$"
    exec yes X
  `,
  );
  const {id} = await bridge.launch('codex', request);
  const {data} = await output(bridge, id, /pid=\d+\r?\nX/);
  const pid = Number(data.match(/pid=(\d+)/)[1]);
  await bridge.cancel(id);
  assert.throws(() => process.kill(pid, 0), {code: 'ESRCH'});
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
});

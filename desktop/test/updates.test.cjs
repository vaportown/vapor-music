// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {
  lstat,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  readlink,
  rm,
  symlink,
  writeFile,
} = require('node:fs/promises');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {asset, linuxUpdate, newer} = require('../update-release.cjs');
const {linuxRoot, managedInstallation, stageLinuxUpdate} = require('../linux-update.cjs');

test('updates offer a newer stable desktop version and use the exact Linux asset', () => {
  const next = {
    currentRelease: '0.11.0',
    linux: asset('0.11.0', 'Vapor-Music-linux-x64.tar.gz', 'a'.repeat(64), 80),
  };
  assert.deepEqual(linuxUpdate(next, '0.9.4'), {version: '0.11.0', ...next.linux});
  assert.equal(linuxUpdate(next, '0.11.0'), null);
  assert.equal(linuxUpdate(next, '1.0.0'), null);
  assert.throws(() => newer('0.12.0-rc.1', '0.11.0'));
  assert.throws(() =>
    linuxUpdate({...next, linux: {...next.linux, url: next.linux.url + '?other=1'}}, '0.9.4'),
  );
  assert.throws(() => linuxUpdate({...next, linux: {...next.linux, sha256: 'invalid'}}, '0.9.4'));
  assert.throws(() => linuxUpdate({...next, linux: {...next.linux, size: 301 * 1024 * 1024}}, '0.9.4'));
});

test('a corrupt or interrupted download preserves the working Linux installation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'vapor-music-update-test-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const root = linuxRoot(dir, join(dir, 'data'));
  const previous = join(root, 'versions/0.1.1');
  await mkdir(previous, {recursive: true});
  const exe = join(previous, 'Vapor Music');
  await writeFile(exe, 'old');
  await symlink('versions/0.1.1', join(root, 'current'));
  assert.equal(await managedInstallation(root, exe, '0.1.1'), true);
  assert.equal(await managedInstallation(root, join(dir, 'portable/Vapor Music'), '0.1.1'), false);
  const fixture = join(dir, 'Vapor Music-linux-x64');
  await mkdir(join(fixture, 'resources'), {recursive: true});
  await writeFile(join(fixture, 'Vapor Music'), 'new', {mode: 0o755});
  await writeFile(join(fixture, 'resources/pty'), 'helper', {mode: 0o755});
  await writeFile(join(fixture, 'version'), '0.1.2\n');
  const path = join(dir, 'test.tar.gz');
  execFileSync('/usr/bin/tar', ['-czf', path, '-C', dir, 'Vapor Music-linux-x64']);
  const archive = await readFile(path);
  const update = {
    version: '0.1.2',
    sha256: createHash('sha256').update(archive).digest('hex'),
    size: archive.length,
  };
  for (const wrong of [
    archive.subarray(1),
    Buffer.alloc(archive.length),
    Buffer.concat([archive, archive]),
  ]) {
    await assert.rejects(
      stageLinuxUpdate(root, '0.1.1', update, async () => new Response(wrong)),
      /match|larger/,
    );
    assert.equal(await readlink(join(root, 'current')), 'versions/0.1.1');
    assert.deepEqual((await readdir(root)).sort(), ['current', 'versions']);
  }
  // Recover an interruption after creating the new version directory.
  await mkdir(join(root, 'versions/0.1.2'));
  await writeFile(join(root, 'versions/0.1.2/partial'), 'stale');
  assert.equal(await stageLinuxUpdate(root, '0.1.1', update, async () => new Response(archive)), true);
  assert.equal(await readlink(join(root, 'current')), 'versions/0.1.2');
  assert.equal(await readFile(join(root, 'current/Vapor Music'), 'utf8'), 'new');
  assert.ok((await lstat(join(root, 'current/resources/pty'))).isFile());
  assert.equal(await readFile(exe, 'utf8'), 'old');
});

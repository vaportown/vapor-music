// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {createHash} = require('node:crypto');
const {execFile} = require('node:child_process');
const {constants, createWriteStream} = require('node:fs');
const {access, lstat, mkdtemp, readFile, readlink, rename, rm, symlink} = require('node:fs/promises');
const {isAbsolute, join} = require('node:path');
const {Readable} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const {promisify} = require('node:util');
const {newer} = require('./update-release.cjs');

const execFileAsync = promisify(execFile);
const command = 'Vapor Music';

function linuxRoot(home, dataHome) {
  return join(dataHome && isAbsolute(dataHome) ? dataHome : join(home, '.local/share'), 'vapor-music');
}

async function managedInstallation(root, exe, version) {
  if (exe !== join(root, 'versions', version, command) && exe !== join(root, 'current', command))
    return false;
  try {
    return (await readlink(join(root, 'current'))) === 'versions/' + version;
  } catch {
    return false;
  }
}

async function download(update, file, fetchFile) {
  const response = await fetchFile(update.url, {signal: AbortSignal.timeout(15 * 60_000)});
  if (!response.ok || !response.body) throw new Error('The update could not be downloaded.');
  const hash = createHash('sha256');
  let received = 0;
  async function* verifiedBytes() {
    for await (const block of Readable.fromWeb(response.body)) {
      received += block.length;
      if (received > update.size) throw new Error('The update is larger than expected.');
      hash.update(block);
      yield block;
    }
    if (received !== update.size || hash.digest('hex') !== update.sha256) {
      throw new Error('The downloaded update did not match the release checksum.');
    }
  }
  await pipeline(verifiedBytes(), createWriteStream(file, {flags: 'wx', mode: 0o600}));
}

async function stageLinuxUpdate(root, installed, update, fetchFile = fetch) {
  if (!newer(update.version, installed)) throw new Error('Expected a newer desktop version.');
  const temp = await mkdtemp(join(root, '.update-'));
  try {
    const archive = join(temp, 'release.tar.gz');
    await download(update, archive, fetchFile);
    // The digest has been matched to the approved feed. Extract the released
    // archive into a private directory before switching the launcher.
    await execFileAsync(
      '/usr/bin/tar',
      ['-xzf', archive, '--no-same-owner', '--no-same-permissions', '-C', temp],
      {timeout: 120_000},
    );
    const bundle = join(temp, 'Vapor Music-linux-x64');
    if ((await readFile(join(bundle, 'version'), 'utf8')).trim() !== update.version) {
      throw new Error('The archive contains another desktop version.');
    }
    for (const name of [command, 'resources/pty']) {
      const path = join(bundle, name);
      if (!(await lstat(path)).isFile()) throw new Error('The update is missing an executable.');
      await access(path, constants.X_OK);
    }
    const versionDir = join(root, 'versions', update.version);
    // If the app quit between preparing a version and switching the launcher,
    // the old version remained current. Replace the unreferenced directory.
    if ((await readlink(join(root, 'current'))) !== 'versions/' + installed) return false;
    await rm(versionDir, {recursive: true, force: true});
    await rename(bundle, versionDir);
    try {
      const next = join(temp, 'current');
      await symlink('versions/' + update.version, next);
      await rename(next, join(root, 'current'));
    } catch (error) {
      await rm(versionDir, {recursive: true, force: true});
      throw error;
    }
    return true;
  } finally {
    await rm(temp, {recursive: true, force: true});
  }
}

module.exports = {linuxRoot, managedInstallation, stageLinuxUpdate};

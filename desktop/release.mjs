// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
//
// From the tagged checkout, run with Node 24 and an authenticated gh CLI.
// The Mac artifacts come from the manual signing workflow in vapor-mac.
// This script never uses local package output or receives signing credentials.

import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {hash} from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import pkg from './package.json' with {type: 'json'};

const music = 'vaportown/vapor-music';
const signer = 'vaportown/vapor-mac';
const linux = 'Vapor-Music-linux-x64';
const mac = 'Vapor-Music-darwin-arm64';
const usage =
  'node desktop/release.mjs --linux RUN_ID (--mac SIGNING_RUN_ID | --linux-only) [--publish] [--feed PATH]';

export function options(args) {
  const {values} = parseArgs({
    args,
    options: {
      linux: {type: 'string'},
      mac: {type: 'string'},
      'linux-only': {type: 'boolean'},
      publish: {type: 'boolean'},
      feed: {type: 'string'},
    },
  });
  assert(/^[1-9]\d*$/.test(values.linux), usage);
  assert(values['linux-only'] ? !('mac' in values) : /^[1-9]\d*$/.test(values.mac), usage);
  assert(
    !values.feed || (values.publish && values.mac),
    'Publish both platforms before producing a feed pin.',
  );
  const tag = (values.mac ? 'desktop-v' : 'desktop-linux-v') + pkg.version;
  return {...values, tag};
}

function run(command, ...args) {
  return execFileSync(command, args, {cwd: import.meta.dirname, encoding: 'utf8'}).trim();
}

function verifyMain(repo, sha) {
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.equal(
    run('gh', 'api', 'repos/' + repo + '/compare/' + sha + '...main', '--jq', '.merge_base_commit.sha'),
    sha,
  );
}

export function verifyRun(run, repo, tag, sha) {
  const signing = repo === signer;
  assert.equal(run.conclusion, 'success');
  assert.equal(run.head_repository?.full_name, repo);
  assert.equal(
    run.path,
    signing ? '.github/workflows/sign-vapor-music.yml' : '.github/workflows/desktop.yml',
  );
  assert.equal(run.event, signing ? 'workflow_dispatch' : 'push');
  assert.equal(run.head_branch, signing ? 'main' : tag);
  if (!signing) assert.equal(run.head_sha, sha);
}

function download(repo, id, name, files, dir, tag, sha) {
  const job = JSON.parse(run('gh', 'api', 'repos/' + repo + '/actions/runs/' + id));
  verifyRun(job, repo, tag, sha);
  if (repo === signer) verifyMain(signer, job.head_sha);
  const stage = join(dir, name);
  run('gh', 'run', 'download', id, '--repo', repo, '--name', name, '--dir', stage);
  for (const file of files) {
    assert(lstatSync(join(stage, file)).isFile());
    renameSync(join(stage, file), join(dir, file));
  }
}

export function verifyLinux(list) {
  const root = 'Vapor Music-linux-x64/';
  const paths = list.split('\n');
  assert(
    paths.every((file) => file.startsWith(root) && !file.split('/').includes('..')),
    'Invalid Linux archive.',
  );
  for (const file of [
    'Vapor Music',
    'resources/app.asar',
    'resources/pty',
    'install.sh',
    'version',
    'resources/AppIcon.png',
  ]) {
    assert(paths.includes(root + file), 'Missing ' + file);
  }
}

function verifyMac(dir, sha) {
  assert.equal(readFileSync(join(dir, 'source.txt'), 'utf8').trim(), sha);
  const dmg = join(dir, mac + '.dmg');
  const mount = join(dir, 'mounted');
  const app = join(dir, 'unpacked', 'Vapor Music.app');
  const requirement =
    '-R=anchor apple generic and certificate leaf[subject.OU] = "8AAP53VTW3"' +
    ' and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';
  run('codesign', '--verify', '--strict', requirement, dmg);
  run('xcrun', 'stapler', 'validate', dmg);
  run('ditto', '-x', '-k', join(dir, mac + '.zip'), join(dir, 'unpacked'));
  run(
    'codesign',
    '--verify',
    '--deep',
    '--strict',
    requirement + ' and identifier "town.vapor.music"',
    app,
  );
  const signature = spawnSync('codesign', ['-dvv', app], {encoding: 'utf8'});
  assert.match(signature.stderr, /flags=0x[0-9a-f]+\([^)]*\bruntime\b/);
  assert.equal(
    run('plutil', '-extract', 'CFBundleShortVersionString', 'raw', app + '/Contents/Info.plist'),
    pkg.version,
  );
  run('xcrun', 'stapler', 'validate', app);
  run('spctl', '--assess', '--type', 'execute', app);
  run('hdiutil', 'attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, dmg);
  try {
    const installed = join(mount, 'Vapor Music.app');
    run('xcrun', 'stapler', 'validate', installed);
    run('diff', '-qr', app, installed);
  } finally {
    run('hdiutil', 'detach', mount);
  }
}

function digest(path) {
  return hash('sha256', readFileSync(path));
}

export function missingAssets(draft, files) {
  assert(draft.isDraft, 'This release has already been published.');
  const names = draft.assets.map((asset) => asset.name);
  assert(
    names.every((name) => files.includes(name)),
    'Unexpected assets in the draft release.',
  );
  return files.filter((name) => !names.includes(name));
}

function publish(tag, dir, files, checkTag) {
  const release = (...args) => run('gh', 'release', ...args, '--repo', music);
  const view = () => JSON.parse(release('view', tag, '--json', 'assets,isDraft,isImmutable,url'));
  checkTag();
  const tags = JSON.parse(release('list', '--limit', '100', '--json', 'tagName'));
  if (!tags.some((item) => item.tagName === tag)) {
    const names = files.includes(mac + '.dmg') ? 'macOS (Apple silicon) and Linux x64' : 'Linux x64';
    const notes = [
      'See the [desktop guide](https://github.com/' + music + '/blob/' + tag + '/desktop/README.md).',
      'Linux needs a desktop that allows Chromium to use its user namespace sandbox. ' +
        'On [Ubuntu 24.04](https://documentation.ubuntu.com/release-notes/24.04/), ask your administrator ' +
        'about an AppArmor profile for Vapor Music if the sandbox cannot start.',
    ];
    release(
      'create',
      tag,
      '--draft',
      '--verify-tag',
      '--title',
      'Vapor Music ' + pkg.version + ' for ' + names,
      '--notes',
      notes.join('\n\n'),
    );
  }
  // Resume an interrupted upload without replacing any asset. Verify the draft
  // before publishing because this repository makes published releases immutable.
  for (const file of missingAssets(view(), files)) release('upload', tag, join(dir, file));
  const copy = join(dir, 'download');
  mkdirSync(copy);
  release('download', tag, '--dir', copy);
  for (const file of files) assert.equal(digest(join(copy, file)), digest(join(dir, file)), file);
  assert.deepEqual(missingAssets(view(), files), []);
  checkTag();
  release('edit', tag, '--verify-tag', '--draft=false', '--latest=false');
  const result = view();
  console.log(result.url);
  assert(!result.isDraft && result.isImmutable, 'Check release visibility and immutability on GitHub.');
}

function main({tag, linux: linuxId, mac: macId, publish: upload, feed}) {
  if (macId) assert.equal(process.platform, 'darwin', 'Verify the Mac release on macOS.');
  const sha = run('git', 'rev-parse', 'HEAD');
  const checkTag = () =>
    assert.equal(run('gh', 'api', 'repos/' + music + '/commits/refs/tags/' + tag, '--jq', '.sha'), sha);
  checkTag();
  verifyMain(music, sha);
  const dir = mkdtempSync(join(tmpdir(), 'music-release-'));
  try {
    const files = [linux + '.tar.gz'];
    download(music, linuxId, linux, files, dir, tag, sha);
    verifyLinux(run('tar', '-tzf', join(dir, files[0])));
    if (macId) {
      const signed = [mac + '.dmg', mac + '.zip'];
      download(signer, macId, mac + '-signed', [...signed, 'source.txt'], dir, tag, sha);
      verifyMac(dir, sha);
      files.push(...signed);
    }
    const sums = files.map((file) => digest(join(dir, file)) + '  ' + file + '\n').join('');
    console.log(tag, sha, '\n' + sums);
    writeFileSync(join(dir, 'SHA256SUMS'), sums);
    if (upload) publish(tag, dir, [...files, 'SHA256SUMS'], checkTag);
    else console.log('Verification passed. Add --publish to publish the release.');
    if (feed) {
      function describe(file) {
        const path = join(dir, file);
        return {sha256: digest(path), size: statSync(path).size};
      }
      const pin = {
        version: pkg.version,
        mac: describe(mac + '.zip'),
        linux: describe(linux + '.tar.gz'),
      };
      writeFileSync(feed, JSON.stringify(pin, null, 2) + '\n', {flag: 'wx'});
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

if (import.meta.main) {
  if (process.argv.includes('--help')) console.log(usage);
  else main(options(process.argv.slice(2)));
}

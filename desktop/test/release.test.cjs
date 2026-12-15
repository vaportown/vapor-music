// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {version} = require('../package.json');
const {missingAssets, options, verifyLinux, verifyRun} = require('../release.mjs');

test('publishing and Linux-only releases require separate explicit choices', () => {
  const both = options(['--linux', '11', '--mac', '12']);
  assert.equal(both.tag, 'desktop-v' + version);
  assert(!both.publish);
  const linux = options(['--linux', '11', '--linux-only', '--publish']);
  assert.equal(linux.tag, 'desktop-linux-v' + version);
  assert(linux.publish);
  for (const extra of [[], ['--mac', '0'], ['--mac', '12', '--linux-only']]) {
    assert.throws(() => options(['--linux', '11', ...extra]));
  }
});

test('rejects previews, failed jobs, forks, other tags, and unreviewed sources', () => {
  const repo = 'vaportown/vapor-music';
  const tag = 'desktop-v' + version;
  const run = {
    head_repository: {full_name: repo},
    event: 'push',
    path: '.github/workflows/desktop.yml',
    head_branch: tag,
    head_sha: 'merged',
    conclusion: 'success',
  };
  verifyRun(run, repo, tag, 'merged');
  for (const change of [
    {event: 'pull_request'},
    {head_branch: 'main'},
    {head_sha: 'other'},
    {head_repository: {full_name: 'other/repo'}},
    {conclusion: 'failure'},
  ]) {
    assert.throws(() => verifyRun({...run, ...change}, repo, tag, 'merged'));
  }
  const signer = 'vaportown/vapor-mac';
  const mac = {
    ...run,
    head_repository: {full_name: signer},
    event: 'workflow_dispatch',
    head_branch: 'main',
    path: '.github/workflows/sign-vapor-music.yml',
  };
  verifyRun(mac, signer, tag, 'merged');
  assert.throws(() => verifyRun({...mac, head_branch: 'test'}, signer, tag, 'merged'));
  assert.throws(() => verifyRun({...mac, path: run.path}, signer, tag, 'merged'));
});

test('a Linux package includes the agent terminal and stays under one directory', () => {
  const root = 'Vapor Music-linux-x64/';
  const app = [
    '',
    'Vapor Music',
    'resources/app.asar',
    'resources/pty',
    'install.sh',
    'version',
    'resources/AppIcon.png',
  ].map((name) => root + name);
  verifyLinux(app.join('\n'));
  assert.throws(() => verifyLinux(app.slice(0, -1).join('\n')));
  assert.throws(() => verifyLinux([...app, root + '../other'].join('\n')));
});

test('resume an interrupted draft without overwriting assets or publishing unexpected files', () => {
  const draft = {isDraft: true, assets: [{name: 'linux.tar.gz'}]};
  const names = ['linux.tar.gz', 'mac.dmg', 'SHA256SUMS'];
  assert.deepEqual(missingAssets(draft, names), names.slice(1));
  assert.throws(() => missingAssets(draft, ['mac.dmg']));
  assert.throws(() => missingAssets({...draft, isDraft: false}, names));
});

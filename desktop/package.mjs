// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {execFileSync} from 'node:child_process';
import {packager} from '@electron/packager';
import {copyFile, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import checksums from 'electron/checksums.json' with {type: 'json'};
import pkg from './package.json' with {type: 'json'};

if (!['darwin', 'linux'].includes(process.platform)) throw new Error('Package on macOS or Linux.');
const stage = await mkdtemp(join(tmpdir(), 'vapor-music-build-'));
try {
  await mkdir(join(stage, 'studio'));
  for (const name of [
    'package.json',
    'main.cjs',
    'preload.cjs',
    'agent.cjs',
    'files.cjs',
    'AppIcon.png',
    'LICENSE.icon',
  ]) {
    await copyFile(join(import.meta.dirname, name), join(stage, name));
  }
  await copyFile(join(import.meta.dirname, '../LICENSE'), join(stage, 'LICENSE'));
  for (const name of ['index.html', 'app.js', 'studio.css']) {
    await copyFile(join(import.meta.dirname, '../studio/dist', name), join(stage, 'studio', name));
  }
  const [dir] = await packager({
    dir: stage,
    name: pkg.productName,
    appBundleId: 'town.vapor.music',
    icon: process.platform === 'darwin' ? join(import.meta.dirname, 'AppIcon.icns') : undefined,
    electronVersion: pkg.devDependencies.electron,
    appVersion: pkg.version,
    asar: true,
    download: {checksums},
    prune: false,
    overwrite: true,
    out: join(import.meta.dirname, 'out'),
  });
  if (process.platform === 'darwin') {
    // Re-seal renamed Electron helpers with a local, ad hoc preview signature.
    const bundle = join(dir, pkg.productName + '.app');
    execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', bundle]);
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle]);
  }
  console.log(dir);
} finally {
  await rm(stage, {recursive: true, force: true});
}

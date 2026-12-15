// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {execFileSync} from 'node:child_process';
import {flipFuses, FuseV1Options, FuseVersion} from '@electron/fuses';
import {packager} from '@electron/packager';
import {copyFile, cp, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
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
    'updates.cjs',
    'update-release.cjs',
    'linux-update.cjs',
    'pty.cjs',
    'files.cjs',
    'AppIcon.png',
    'LICENSE.icon',
  ]) {
    await copyFile(join(import.meta.dirname, name), join(stage, name));
  }
  await copyFile(join(import.meta.dirname, '../LICENSE'), join(stage, 'LICENSE'));
  for (const name of [
    'index.html',
    'app.js',
    'studio.css',
    'OpenMono.woff2',
    'OpenMono-Bold.woff2',
    'licenses',
  ]) {
    await cp(join(import.meta.dirname, '../studio/dist', name), join(stage, 'studio', name), {
      recursive: true,
    });
  }
  const [dir] = await packager({
    dir: stage,
    name: pkg.productName,
    appBundleId: 'town.vapor.music',
    icon: process.platform === 'darwin' ? join(import.meta.dirname, 'AppIcon.icns') : undefined,
    electronVersion: pkg.devDependencies.electron,
    appVersion: pkg.version,
    asar: true,
    extraResource: [join(import.meta.dirname, 'out/pty')],
    download: {checksums},
    prune: false,
    overwrite: true,
    out: join(import.meta.dirname, 'out'),
  });
  const mac = process.platform === 'darwin';
  const bundle = join(dir, pkg.productName + (mac ? '.app' : ''));
  await flipFuses(bundle, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: mac,
  });
  if (mac) {
    // Re-seal renamed Electron helpers with a local, ad hoc preview signature.
    execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', bundle]);
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle]);
  }
  if (!mac) {
    await cp(join(import.meta.dirname, 'linux-install.sh'), join(dir, 'install.sh'));
    await copyFile(join(import.meta.dirname, 'AppIcon.png'), join(dir, 'resources/AppIcon.png'));
    await writeFile(join(dir, 'version'), pkg.version + '\n');
  }
  console.log(dir);
} finally {
  await rm(stage, {recursive: true, force: true});
}

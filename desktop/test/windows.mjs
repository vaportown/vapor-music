// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Exercise the packaged renderer and preload without publishing a Windows build.
// Only this disposable executable starts in the smoke test and omits the Unix PTY.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {flipFuses, FuseV1Options, FuseVersion} from '@electron/fuses';
import {packager} from '@electron/packager';
import checksums from 'electron/checksums.json' with {type: 'json'};
import pkg from '../package.json' with {type: 'json'};
import {starter} from '../../studio/composer.mjs';
import {clipFor, performanceFor} from '../../studio/core.mjs';
import {openProject} from '../../studio/project.mjs';
import {trackMidi} from '../../track/midi.mjs';

const desktop = join(import.meta.dirname, '..');
const root = await mkdtemp(join(tmpdir(), 'music-test-'));
try {
  const stage = join(root, 'source');
  const profile = join(root, 'Musique café 100%');
  await mkdir(profile);
  const copy = (path, dest = path) => cp(join(desktop, '..', path), join(stage, dest), {recursive: true});
  for (const file of await readdir(desktop)) {
    if (file.endsWith('.cjs') || file === 'AppIcon.png') await copy('desktop/' + file);
  }
  await copy('desktop/test/smoke.cjs');
  await copy('examples/listening.mjs');
  await copy('studio/dist', 'desktop/studio');
  await writeFile(join(stage, 'package.json'), JSON.stringify({...pkg, main: 'desktop/test/smoke.cjs'}));

  const [dir] = await packager({
    dir: stage,
    out: root,
    name: pkg.productName,
    appVersion: pkg.version,
    win32metadata: {CompanyName: 'XTE Industries LLC'},
    platform: 'win32',
    arch: 'x64',
    electronVersion: pkg.devDependencies.electron,
    download: {checksums},
    asar: true,
    prune: false,
  });
  const exe = join(dir, pkg.productName + '.exe');
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  });
  execFileSync(exe, ['--mute-audio', '--user-data-dir=' + profile], {
    stdio: 'inherit',
    timeout: 210_000,
  });
  // A window that exits before completing the test can also return status 0.
  const project = openProject(await readFile(join(profile, 'sample.vmusic'), 'utf8'));
  assert.equal(project.credits[0].model, 'Manual fixture');
  assert.equal(clipFor(project.score, project.credits[0]), 'D4,D4,D4,D4');
  const midi = await readFile(join(profile, 'Music.mid'));
  assert.deepEqual(midi, Buffer.from(trackMidi(performanceFor(starter))));
  const wav = await readFile(join(profile, 'Music.wav'));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  // A silent render can contain one least-significant bit of dither.
  assert.ok(
    new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2).some((v) => Math.abs(v) > 32),
  );
  console.log('Reopened the accepted take and verified MIDI and non-silent WAV exports after undo.');
} finally {
  // Chromium keeps profile files open until the browser process exits.
  await rm(root, {recursive: true, force: true, maxRetries: 8});
}

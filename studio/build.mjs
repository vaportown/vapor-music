// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {build} from 'esbuild';
import {createRenderer} from '../audio/mixer.mjs';
import {measureLevels} from '../audio/calibration.mjs';
import {demos} from './demos.mjs';
import {performanceFor} from './core.mjs';
import {mkdir, copyFile, cp, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const bundle = (entry, options) =>
  build({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    platform: 'browser',
    target: 'es2022',
    format: 'iife',
    ...options,
  });
await mkdir(root + 'dist', {recursive: true});
const worker = await bundle('worker.mjs', {write: false, minify: true});
const djWorker = await bundle('dj-worker.mjs', {write: false, minify: true});
// Calibrate both takes at the playback rate. Creating a renderer stops
// short of rendering the song. Neither the CLI nor custom embeds ship
// the Studio library.
for (const song of demos) {
  for (const text of [song.a, song.b]) createRenderer(performanceFor(text));
}
await bundle('app.mjs', {
  outfile: 'dist/app.js',
  define: {
    WORKER: JSON.stringify(worker.outputFiles[0].text),
    DJ_WORKER: JSON.stringify(djWorker.outputFiles[0].text),
    LIBRARY_LEVELS: JSON.stringify(measureLevels()),
  },
});
const html = await readFile(root + 'index.html', 'utf8');
const dj = await readFile(root + 'dj.html', 'utf8');
await writeFile(root + 'dist/index.html', html.replace('  </body>', () => dj + '  </body>'));
await cp(root + 'fonts', root + 'dist', {recursive: true});
const xterm = root + '../node_modules/@xterm/';
for (const name of ['xterm', 'addon-fit'])
  await copyFile(xterm + name + '/LICENSE', root + 'dist/licenses/' + name + '.txt');
// spec[impl ui.surfaces.shared]
const styles = await Promise.all(
  [root + 'vapor-tokens.css', xterm + 'xterm/css/xterm.css', root + 'studio.css', root + 'recording.css', root + 'dj.css'].map((path) => readFile(path, 'utf8')),
);
await writeFile(root + 'dist/studio.css', styles.join('\n'));

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {build} from 'esbuild';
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
const worker = await bundle('worker.mjs', {write: false});
await bundle('app.mjs', {
  outfile: 'dist/app.js',
  define: {WORKER: JSON.stringify(worker.outputFiles[0].text)},
});
await copyFile(root + 'index.html', root + 'dist/index.html');
await cp(root + 'fonts', root + 'dist', {recursive: true});
const xterm = root + '../node_modules/@xterm/';
for (const name of ['xterm', 'addon-fit'])
  await copyFile(xterm + name + '/LICENSE', root + 'dist/licenses/' + name + '.txt');
const styles = await Promise.all(
  [xterm + 'xterm/css/xterm.css', root + 'studio.css'].map((path) => readFile(path, 'utf8')),
);
await writeFile(root + 'dist/studio.css', styles.join('\n'));

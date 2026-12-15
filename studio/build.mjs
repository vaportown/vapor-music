// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {build} from 'esbuild';
import {mkdir, copyFile} from 'node:fs/promises';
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
await bundle('app.mjs', {outfile: 'dist/app.js', define: {WORKER: JSON.stringify(worker.outputFiles[0].text)}});
for (const name of ['index.html', 'studio.css']) await copyFile(root + name, root + 'dist/' + name);

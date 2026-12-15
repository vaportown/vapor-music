// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';

if (!['darwin', 'linux'].includes(process.platform)) throw new Error('Build on macOS or Linux.');
const target = process.platform === 'darwin' ? ['-mmacosx-version-min=13.0'] : [];
mkdirSync('out', {recursive: true});
execFileSync(
  'cc',
  [...target, '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', 'pty.c', '-lutil', '-o', 'out/pty'],
  {
    stdio: 'inherit',
  },
);

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const css = read('studio/studio.css'), tokens = read('studio/vapor-tokens.css');
const rule = (sheet, selector) => {
  const at = sheet.indexOf(selector + ' {');
  assert.ok(at >= 0, selector);
  return sheet.slice(at, sheet.indexOf('}', at));
};
const points = name => Number(tokens.match(new RegExp(name + ': (\\d+)px;'))[1]);

// Vapor, Vapor Browser, and Vapor Music share one dark surface and one
// Mac window header. vapor-ui defines both, and Studio carries a copy of
// its stylesheet. Change a value in vapor-ui, then pin the new commit
// with tools/vapor-ui.mjs.
// spec[verify ui.surfaces.shared]
test('the copy of the vapor-ui stylesheet is the pinned one, under the MIT License', () => {
  const pin = JSON.parse(read('studio/vapor-ui.json'));
  assert.match(pin.commit, /^[0-9a-f]{40}$/);
  assert.equal(createHash('sha256').update(readFileSync(new URL('../studio/vapor-tokens.css', import.meta.url))).digest('hex'), pin.sha256);
  assert.match(tokens.split('\n')[0], /SPDX-License-Identifier: MIT$/);
  const tool = fileURLToPath(new URL('../tools/vapor-ui.mjs', import.meta.url));
  assert.equal(spawnSync(process.execPath, [tool]).status, 0);
  assert.equal(spawnSync(process.execPath, [tool, 'main']).status, 2);
  // The tool fetches only this file from vapor-ui.
  assert.equal(pin.repository, 'https://github.com/vaportown/vapor-ui');
  assert.equal(pin.path, 'web/vapor-tokens.css');
  assert.match(read('tools/vapor-ui.mjs'), /pin\.repository !== source \|\| pin\.path !== file/);
});

test('Studio takes its surface and text colors from the shared dark appearance', () => {
  const root = rule(css, ':root');
  for (const [name, role] of [['--bg', 'surface-panel'], ['--field', 'surface-field'], ['--ink', 'ink-primary'], ['--quiet', 'ink-secondary']])
    assert.match(root, new RegExp(name + ': var\\(--vapor-' + role + '\\);'), name);
  // Studio is dark whatever the system appearance.
  assert.match(read('studio/index.html'), /<html lang="en" data-vapor-appearance="dark">/);
  assert.match(rule(tokens, '[data-vapor-appearance="dark"]'), /--vapor-surface-panel: #[0-9a-f]{6};/);
  // Studio reads the shared values and defines none of its own.
  assert.doesNotMatch(css, /--vapor-[\w-]+\s*:/);
  // The built stylesheet includes the shared one.
  assert.match(read('studio/build.mjs'), /\[root \+ 'vapor-tokens\.css', /);
});

test('the Mac top bar has the height and window button inset of the other Vapor windows', () => {
  const main = read('desktop/main.cjs');
  const height = points('--vapor-window-header-height'), inset = points('--vapor-window-buttons-inset');
  const bar = rule(css, "[data-chrome='mac'] header");
  assert.match(bar, /min-height: var\(--vapor-window-header-height\);/);
  assert.match(bar, /-webkit-app-region: drag;/);
  assert.match(rule(css, "[data-chrome='mac'] :is(.project, .actions, .player)"), /min-height: var\(--vapor-window-header-height\);/);
  const pad = Number(bar.match(/padding: 0 (\d+)px;/)[1]);
  assert.match(rule(css, "[data-chrome='mac'] .project"),
    new RegExp('padding-left: calc\\(var\\(--vapor-window-buttons-inset\\) - ' + pad + 'px\\);'));
  // Three 14 point buttons, centered in the row.
  const [, x, y] = main.match(/trafficLightPosition: \{x: (\d+), y: (\d+)\}/).map(Number);
  assert.equal(y, (height - 14) / 2);
  assert.ok(x + 3 * 14 + 2 * 6 + 12 <= inset + 1);
  assert.match(main, /process\.platform === 'darwin' && \{titleBarStyle: 'hidden'/);
});

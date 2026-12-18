// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// Vapor, Vapor Browser, and Vapor Music share one dark surface. These
// are the dark roles of vapor-ui 0.1.13 (tokens/vapor.tokens.json) and
// the window header its VaporWindowChrome measures. Change a value here
// only together with the vapor-ui release that changes it.
const shared = {
  '--bg': '#141414',      // surface.panel
  '--field': '#1c1c1c',   // surface.field
  '--ink': '#f2f2f0',     // ink.primary
  '--quiet': '#8c8c88',   // ink.secondary
};
const header = {height: 38, buttonsInset: 78};

test('Studio draws on the dark surface the other Vapor desktop apps use', () => {
  const css = read('studio/studio.css');
  const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
  for (const [name, value] of Object.entries(shared))
    assert.match(root, new RegExp(name + ': ' + value + ';'), name);
});

test('the Mac top bar has the height and window button inset of the other Vapor windows', () => {
  const css = read('studio/studio.css'), main = read('desktop/main.cjs');
  const rule = selector => {
    const at = css.indexOf(selector + ' {');
    assert.ok(at >= 0, selector);
    return css.slice(at, css.indexOf('}', at));
  };
  const bar = rule("[data-chrome='mac'] header");
  assert.match(bar, new RegExp('min-height: ' + header.height + 'px;'));
  assert.match(bar, /-webkit-app-region: drag;/);
  const pad = Number(bar.match(/padding: 0 (\d+)px;/)[1]);
  const lead = Number(rule("[data-chrome='mac'] .project").match(/padding-left: (\d+)px;/)[1]);
  assert.equal(pad + lead, header.buttonsInset);
  // Three 14 point buttons, centered in the row.
  const [, x, y] = main.match(/trafficLightPosition: \{x: (\d+), y: (\d+)\}/).map(Number);
  assert.equal(y, (header.height - 14) / 2);
  assert.ok(x + 3 * 14 + 2 * 6 + 12 <= header.buttonsInset + 1);
  assert.match(main, /process\.platform === 'darwin' && \{titleBarStyle: 'hidden'/);
});

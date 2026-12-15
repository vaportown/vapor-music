// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Run against the source window with a disposable profile, no subscriptions,
// and no system file dialogs. The packaging allowlist excludes this file.
const assert = require('node:assert/strict');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {app, dialog, shell} = require('electron');

const temp = mkdtempSync(join(tmpdir(), 'vapor-smoke-'));
const project = join(temp, 'sample.vmusic');
app.setPath('userData', temp);
app.on('quit', () => rmSync(temp, {recursive: true, force: true}));
const opened = [];
const saved = [];
shell.openExternal = async (url) => opened.push(url);
dialog.showOpenDialog = async () => ({canceled: false, filePaths: [project]});
dialog.showSaveDialog = async (_, options) => {
  saved.push(options.defaultPath);
  return {canceled: false, filePath: project};
};
dialog.showMessageBox = async () => ({response: 0});
dialog.showErrorBox = (_, message) => fail(new Error(message));

function fail(error) {
  console.error(error);
  app.exit(1);
}
const timer = setTimeout(() => fail(new Error('Editor did not finish rendering.')), 180000);

async function checkEditor(win) {
  const contents = win.webContents;
  contents.setBackgroundThrottling(false);
  const run = (fn) => contents.executeJavaScript('(' + fn.toString() + ')()', true);
  assert.equal(contents.getURL(), 'studio://local/index.html');
  const scrub = await run(() => {
    const el = (id) => document.getElementById(id);
    const map = el('minimap');
    const before = el('range').textContent;
    map.dispatchEvent(new KeyboardEvent('keydown', {key: 'End'}));
    const result = {
      before,
      after: el('range').textContent,
      cue: el('cue').textContent,
      bar: map.getAttribute('aria-valuenow'),
      total: map.getAttribute('aria-valuemax'),
      projects: el('tracks').options.length,
      playable: !el('play').disabled,
    };
    el('loop').click();
    return result;
  });
  assert.equal(scrub.before, scrub.after);
  assert.equal(scrub.bar, scrub.total);
  assert.ok(scrub.playable);
  assert.ok(scrub.cue);
  const {listeningSet} = await import('../../examples/listening.mjs');
  assert.equal(scrub.projects, listeningSet.length + 1);
  await run(async () => {
    while (document.getElementById('play').disabled || document.getElementById('b').disabled)
      await new Promise(requestAnimationFrame);
  });
  console.log('A and B rendered.');
  const original = await run(() => {
    const byId = (id) => document.getElementById(id);
    byId('share').click();
    byId('short').click();
    const link = byId('url').value;
    byId('go').click();
    byId('dialog').close();
    return {link, id: byId('tracks').value, byline: byId('meta').textContent};
  });
  assert.match(original.id, /^[a-f0-9]{64}$/);
  assert.equal(original.link, 'https://vapor.town/music/s/' + original.id);
  assert.match(original.byline, /Vapor Music · .+/);
  assert.doesNotMatch(original.byline, /Seed |undefined/);
  await run(() => document.getElementById('play').click());
  const state = await run(async () => {
    const byId = (id) => document.getElementById(id);
    const native = window.vaporStudio;
    const before = byId('clock').textContent;
    while (byId('clock').textContent === before) await new Promise(requestAnimationFrame);
    byId('b').click();
    const choseB = byId('b').getAttribute('aria-pressed');
    byId('play').click();
    byId('share').click();
    const separateLink = byId('short').hidden;
    byId('dialog').close();
    byId('send').click();
    const link = byId('url').value;
    byId('go').click();
    byId('dialog').close();
    const demo = 'https://vapor.town/music/s/' + 'a'.repeat(64);
    window.open(demo);
    window.open(demo + '0');
    window.open(demo + '?extra=1');
    window.open('https://invalid.example/');
    await native.saveScore('v19.A');
    const score = await native.openScore();
    await native.saveScore('{"version":1}');
    const project = await native.openScore();
    return {node: typeof require, secure: isSecureContext, choseB, separateLink, link, score, project};
  });
  assert.equal(state.node, 'undefined');
  assert.equal(state.secure, true);
  assert.equal(state.choseB, 'true');
  assert.equal(state.separateLink, true);
  assert.match(state.link, /^https:\/\/vapor\.town\/music\/v19[./]/);
  assert.deepEqual(opened, [original.link, state.link, 'https://vapor.town/music/s/' + 'a'.repeat(64)]);
  assert.deepEqual(saved, ['Vapor Music.v19', 'Vapor Music.vmusic']);
  assert.equal(state.score, 'v19.A');
  assert.equal(state.project, '{"version":1}');
  for (const width of [1200, 420]) {
    win.setContentSize(width, 720);
    const overflow = await run(async () => {
      await new Promise(requestAnimationFrame);
      return document.documentElement.scrollWidth - innerWidth;
    });
    assert.equal(overflow, 0);
  }
  const newSong = await run(() => {
    const byId = (id) => document.getElementById(id);
    byId('new').click();
    const surprise = byId('style').value;
    byId('seed').value = '4';
    byId('compose').click();
    const created = byId('tracks').value;
    const intro = byId('clip').value;
    byId('new').click();
    byId('starter').click();
    return {
      surprise,
      created,
      intro,
      starter: byId('meta').textContent,
      errors: byId('composeError').textContent,
    };
  });
  assert.equal(newSong.surprise, '');
  assert.equal(newSong.created, '3');
  assert.ok(newSong.intro);
  assert.match(newSong.starter, /4 bars/);
  assert.equal(newSong.errors, '');
  clearTimeout(timer);
  console.log('Playback, A/B, sharing, new songs, native files, and narrow and wide windows passed.');
  win.close();
}
app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', () => checkEditor(win).catch(fail));
});
require('../main.cjs');

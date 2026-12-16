// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Use a disposable profile, no subscriptions, and no system file dialogs.
// Release packages exclude this file. The Windows test packages it as the entry point.
const assert = require('node:assert/strict');
const {accessSync, constants, mkdtempSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {app, dialog, shell} = require('electron');

const temp = app.isPackaged
  ? app.commandLine.getSwitchValue('user-data-dir')
  : mkdtempSync(join(tmpdir(), 'vapor-smoke-'));
assert.ok(temp);
const project = join(temp, 'sample.vmusic');
if (app.isPackaged) {
  // Keep the manual workflow independent of programs on the runner's PATH.
  require('../pty.cjs').searchPath = () => [];
} else {
  const fake = join(temp, 'vapor');
  writeFileSync(fake, '#!/usr/bin/env node\n(' + fakeVapor.toString() + ')();\n', {mode: 0o700});
  accessSync(fake, constants.X_OK);
  process.env.PATH = temp + ':' + process.env.PATH;
  assert.equal(require('../pty.cjs').searchPath()[0], temp);
  app.on('quit', () => rmSync(temp, {recursive: true, force: true}));
}
app.setPath('userData', temp);
const opened = [];
const saved = [];
shell.openExternal = async (url) => opened.push(url);
dialog.showOpenDialog = async () => ({canceled: false, filePaths: [project]});
dialog.showSaveDialog = async (_, options) => {
  saved.push(options.defaultPath);
  return {canceled: false, filePath: project};
};
dialog.showMessageBox = async (_, options) => {
  assert.ok(!app.isPackaged, 'The manual workflow must not launch a session.');
  assert.equal(options.defaultId, 0);
  assert.equal(options.cancelId, 0);
  assert.match(options.message, /Codex/);
  return {response: 1};
};
dialog.showErrorBox = (_, message) => fail(new Error(message));

function fail(error) {
  console.error(error);
  app.exit(1);
}
const timer = setTimeout(() => fail(new Error('Editor did not finish rendering.')), 180000);

// Keep the interactive program local. It deliberately emits an invalid take
// before waiting for two follow-up lines from the terminal.
function fakeVapor() {
  const {readFileSync, renameSync, writeFileSync} = require('node:fs');
  const {createInterface} = require('node:readline');
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv[2] !== 'codex') process.exit(8);
  const {example, bars} = JSON.parse(readFileSync('request.json', 'utf8'));
  writeFileSync('take.json', '{}');
  console.log('Ready for edits');
  createInterface({input: process.stdin, terminal: false}).on('line', (line) => {
    if (line !== 'C4' && line !== 'D4') process.exit(9);
    const clip = Array(bars).fill(line).join(',');
    writeFileSync('take.tmp', JSON.stringify({...example, clip, model: 'Fixture ' + line}));
    renameSync('take.tmp', 'take.json');
    console.log('Wrote ' + line);
  });
}

async function checkSession(win, run) {
  win.setContentSize(1200, 760);
  const result = await run(async () => {
    const el = (id) => document.getElementById(id);
    const text = (id) => el(id).textContent;
    const terminal = () => document.querySelector('#terminal .xterm-rows')?.textContent ?? '';
    const wait = async (name, ready) => {
      const limit = performance.now() + 15000;
      while (!ready()) {
        if (performance.now() > limit)
          throw new Error(
            [name, text('sessionStatus'), text('briefError'), text('error'), terminal().trim()].join(' | '),
          );
        await new Promise(requestAnimationFrame);
      }
    };
    const send = (note) => {
      el('focusAgent').click();
      const input = document.activeElement;
      if (!input.matches('#terminal textarea')) throw new Error('Terminal did not receive focus');
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', note + '\n');
      input.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles: true}));
    };
    const original = el('clip').value;
    const workingScore = () => {
      el('source').click();
      const score = el('score').value;
      el('editor').close();
      return score;
    };
    const score = workingScore();
    el('provider').value = 'codex';
    el('ask').value = 'Try a new voicing';
    el('ask').dispatchEvent(new Event('input'));
    el('request').click();
    const selected = document.querySelector('.track[aria-pressed="true"]');
    document.querySelector('.track[aria-pressed="false"]').click();
    await wait('Changed scope', () => text('error').includes('Review it again') && !el('brief').open);
    selected.click();
    el('request').click();
    await wait('Review', () => el('brief').open && !el('launch').disabled);
    el('launch').click();
    await wait(
      'Reject the bad take',
      () => text('sessionStatus').startsWith('Rejected') && terminal().includes('Ready'),
    );
    const rejected = el('inspectTake').hidden && el('b').disabled;
    const focused = document.activeElement.matches('#terminal textarea');
    el('syntax').click();
    const draft = (el('clip').value = 'F4,F4,F4,F4');
    el('clip').dispatchEvent(new Event('input'));
    send('C4');
    el('hideSession').click();
    await wait('Background take', () => !el('inspectTake').hidden && !el('b').disabled);
    const hidden = el('sessionPane').hidden && !el('liveDot').hidden;
    el('agentToggle').click();
    await wait('Reopen', () => !el('sessionPane').hidden && terminal().includes('Wrote C4'));
    window.confirm = () => false;
    el('inspectTake').click();
    const preservedDraft = el('clip').value === draft;
    window.confirm = () => true;
    el('inspectTake').click();
    // The editor displays the notes before the worker finishes the first loop.
    await wait('Hear B', () => el('clip').value === 'C4,C4,C4,C4' && el('play').hasAttribute('data-playing'));
    const beat = text('clock');
    await wait('B is advancing', () => text('clock') !== beat);
    if (el('sessionPane').hidden) el('agentToggle').click();
    send('D4');
    await wait(
      'Second take',
      () => terminal().includes('Wrote D4') && text('sessionStatus').startsWith('Take 2'),
    );
    const didNotInterrupt =
      !el('c').hidden &&
      !el('otherTake').hidden &&
      text('otherTake') === 'Hear B1' &&
      text('inspectTake') === 'Hear B2' &&
      text('keep') === 'Keep B1' &&
      el('clip').value === 'C4,C4,C4,C4' &&
      el('play').hasAttribute('data-playing');
    el('inspectTake').click();
    await wait(
      'Hear revision',
      () => !el('keep').disabled && !el('a').disabled && el('clip').value === 'D4,D4,D4,D4',
    );
    el('otherTake').click();
    await wait('Hear the earlier revision', () => !el('keep').disabled && el('clip').value === 'C4,C4,C4,C4');
    el('inspectTake').click();
    await wait('Hear the latest revision', () => !el('keep').disabled && el('clip').value === 'D4,D4,D4,D4');
    let prompted = false;
    window.confirm = () => {
      prompted = true;
      return false;
    };
    el('keep').click();
    const stayedOpen = prompted && !el('sessionPane').hidden && !el('liveDot').hidden;
    const credit = text('credit');
    el('a').click();
    await wait('Return to A', () => el('a').getAttribute('aria-pressed') === 'true');
    const unchanged = el('clip').value === draft && el('clip').defaultValue === original;
    window.confirm = () => true;
    el('stop').click();
    await wait('Stop', () => el('sessionPane').hidden && !el('request').disabled && el('liveDot').hidden);
    return {
      focused,
      preservedDraft,
      rejected,
      hidden,
      didNotInterrupt,
      stayedOpen,
      unchanged,
      credit,
      safe: workingScore() === score && !!score,
    };
  });
  assert.deepEqual(result, {
    focused: true,
    preservedDraft: true,
    rejected: true,
    hidden: true,
    didNotInterrupt: true,
    stayedOpen: true,
    unchanged: true,
    credit: 'Fixture D4 · Bars 1–4 · self-reported',
    safe: true,
  });
  console.log(
    'Embedded Vapor session, rejected take, hidden terminal, follow-up edits, A/B, and stop passed.',
  );
}

async function checkManualTake(run) {
  const result = await run(async () => {
    const el = (id) => document.getElementById(id);
    const wait = async (step, ready) => {
      const end = performance.now() + 15_000;
      while (!ready()) {
        if (performance.now() > end)
          throw new Error([step, el('briefError').textContent, el('error').textContent].join(' | '));
        await new Promise(requestAnimationFrame);
      }
    };
    const original = el('clip').value;
    el('ask').value = 'Try a new voicing';
    el('ask').dispatchEvent(new Event('input'));
    const request = async () => {
      el('request').click();
      await wait('Review', () => el('brief').open && el('launch').disabled && el('manual').open);
      let copied;
      navigator.clipboard.writeText = (text) => (copied = text);
      el('copyBrief').click();
      await wait('Copy request', () => copied);
      const {example, bars} = JSON.parse(copied);
      return {...example, clip: Array(bars).fill('D4').join(','), model: 'Manual fixture'};
    };
    const stale = await request();
    await new Promise((resolve) => {
      el('brief').addEventListener('close', resolve, {once: true});
      el('brief').close();
    });
    const current = await request();
    el('reply').value = JSON.stringify(stale);
    el('import').click();
    await wait('Reject stale reply', () => el('briefError').textContent);
    const rejected = el('brief').open && el('b').disabled && el('clip').value === original;
    el('reply').value = JSON.stringify(current);
    el('import').click();
    await wait('Offer B', () => !el('brief').open && !el('keep').disabled);
    const proposed = el('clip').value === current.clip && el('b').getAttribute('aria-pressed') === 'true';
    el('keep').click();
    const kept = el('clip').value === current.clip && el('b').disabled;
    el('saveProject').click();
    await wait('Save project', () => el('storage').textContent === 'Saved project A');
    el('undo').click();
    const undone = el('clip').value === original && original !== current.clip;
    await wait('Render after undo', () => !el('wav').disabled);
    return {rejected, proposed, kept, undone};
  });
  assert.deepEqual(result, {rejected: true, proposed: true, kept: true, undone: true});
  console.log('Canceled request, stale reply, pasted take, Keep B, save, and undo passed.');
}

async function checkExports(win, run) {
  for (const [click, name] of [
    [() => document.getElementById('midi').click(), 'Music.mid'],
    [() => document.getElementById('wav').click(), 'Music.wav'],
  ]) {
    const path = join(temp, name);
    const done = new Promise((resolve) => {
      win.webContents.session.once('will-download', (_, item) => {
        item.setSavePath(path);
        item.once('done', (_, state) => resolve(state));
      });
    });
    await run(click);
    assert.equal(await done, 'completed');
  }
}

async function checkPhrase(run) {
  const result = await run(async () => {
    const el = (id) => document.getElementById(id);
    const wait = async (ready) => {
      const limit = performance.now() + 45000;
      while (!ready()) {
        if (performance.now() > limit)
          throw new Error(
            [el('status'), el('briefError'), el('error')].map((n) => n.textContent).join(' | '),
          );
        await new Promise(requestAnimationFrame);
      }
    };
    const select = (first, last) => {
      const bars = document.querySelectorAll('.time button');
      bars[first - 1].click();
      for (let i = first - 1; i < last - 1; i++)
        bars[i].dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', shiftKey: true}));
    };
    const lead = document.querySelector('[data-part="lead"]');
    if (lead.getAttribute('aria-pressed') !== 'true') lead.click();
    select(9, 12);
    const original = el('clip').value;
    el('syntax').click();
    el('clip').value = 'unfinished';
    el('clip').dispatchEvent(new Event('input'));
    el('mix').click();
    const protectedDraft = el('clip').value === 'unfinished';
    el('clearDraft').click();
    el('syntax').click();
    el('ask').value = 'Try another ending.';
    el('request').click();
    await wait(() => el('brief').open);
    const {example} = JSON.parse(el('payload').value);
    const paste = (clip) => {
      el('reply').value = JSON.stringify({...example, clip});
      el('import').click();
    };
    paste('K1,2,3,4,5,6,7,1');
    await wait(() => el('briefError').textContent);
    const rejected = el('brief').open && el('clip').value === original;
    const bars = example.clip.split(',');
    bars[2] = '3-------..2-1---';
    paste(bars.join(','));
    await wait(() => !el('brief').open && !el('keep').disabled);
    const named = el('saveLabel').textContent.includes(' B') && el('send').textContent.endsWith('B');
    el('difference').click();
    await wait(() => el('play').hasAttribute('data-playing'));
    const cue = el('clock').textContent;
    el('keep').click();
    const kept = el('clip').value === bars.join(',') && el('play').hasAttribute('data-playing');
    el('undo').click();
    const undone =
      el('clip').value === original &&
      el('play').hasAttribute('data-playing') &&
      el('loop').getAttribute('aria-pressed') === 'true' &&
      el('range').textContent.includes('9–12');
    el('play').click();
    select(7, 10);
    el('mix').click();
    el('send').click();
    const offered = el('recover').open && el('alternatives').textContent.includes('6–10');
    el('alternatives').querySelector('button:last-child').click();
    const recovered = el('scope').textContent.includes('6–10') && el('range').textContent.includes('7–10');
    el('dialog').close();
    select(11, 14);
    const split = el('request').disabled && el('split').querySelectorAll('button').length === 2;
    el('split').querySelector('button').click();
    document.querySelector('[data-part="drums"]').click();
    const snare = '[data-lane="s"][data-step="0"]';
    const prior = document.querySelector(snare).getAttribute('aria-pressed');
    document.querySelector(snare).click();
    const toggled = document.querySelector(snare).getAttribute('aria-pressed') !== prior;
    return {
      first: example.firstBar,
      bars: example.bars,
      protectedDraft,
      rejected,
      named,
      cue,
      kept,
      undone,
      offered,
      recovered,
      split,
      toggled,
      error: el('error').textContent,
    };
  });
  const {cue, ...rest} = result;
  assert.match(cue, /^1[01]\./);
  assert.deepEqual(rest, {
    first: 9,
    bars: 4,
    protectedDraft: true,
    rejected: true,
    named: true,
    kept: true,
    undone: true,
    offered: true,
    recovered: true,
    split: true,
    toggled: true,
    error: '',
  });
  console.log('Exact edit, rejected reply, comparison, Undo, playable cut, and drum step passed.');
}

async function checkSaveRecovery(win, run) {
  const current = await run(async () => {
    const el = (id) => document.getElementById(id);
    const wait = async (ready) => {
      const end = performance.now() + 15_000;
      while (!ready()) {
        if (performance.now() > end) throw new Error('Saving failed at ' + el('storage').textContent);
        await new Promise(requestAnimationFrame);
      }
    };
    const edit = (text) => {
      el('ask').value = text;
      el('ask').dispatchEvent(new Event('input'));
    };
    const id = el('tracks').value;
    const put = IDBObjectStore.prototype.put;
    const set = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = () => {
        throw new DOMException('Fixture', 'QuotaExceededError');
      };
      edit('Original draft');
      await wait(() => el('storage').textContent === 'Saved locally');
      // Abort the entire transaction after queuing the project and its pointer.
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        if (args[1] === 'vapor-music.projects.2') this.transaction.abort();
        return request;
      };
      edit('Keep this draft');
      await wait(() => !el('reviewSaves').hidden);
    } finally {
      IDBObjectStore.prototype.put = put;
      Storage.prototype.setItem = set;
    }
    const tracks = el('tracks');
    tracks.selectedIndex = tracks.selectedIndex === 0 ? 1 : 0;
    tracks.dispatchEvent(new Event('change'));
    await wait(() => el('storage').textContent === '1 unsaved');
    return id;
  });

  const canceled = Promise.withResolvers();
  const prompt = dialog.showMessageBoxSync;
  dialog.showMessageBoxSync = (parent, options) => {
    canceled.resolve({sameWindow: parent === win, default: options.defaultId, cancel: options.cancelId});
    return 0;
  };
  try {
    win.close();
    assert.deepEqual(await canceled.promise, {sameWindow: true, default: 0, cancel: 0});
    assert.ok(!win.isDestroyed());
  } finally {
    dialog.showMessageBoxSync = prompt;
  }

  await run(async () => {
    const el = (id) => document.getElementById(id);
    el('reviewSaves').click();
    el('saveRows').querySelector('button').click();
    while (el('storage').textContent !== 'Saved locally') await new Promise(requestAnimationFrame);
  });
  const loaded = require('node:events').once(win.webContents, 'did-finish-load');
  win.webContents.reload();
  await loaded;
  const restored = await run(async () => {
    const el = (id) => document.getElementById(id);
    while (el('storage').textContent !== 'Saved locally') await new Promise(requestAnimationFrame);
    return [el('tracks').value, el('ask').value];
  });
  assert.deepEqual(restored, [current, 'Keep this draft']);
  console.log('Interrupted save, project switch, canceled close, recovery, and reload passed.');
}

async function checkEditor(win) {
  const contents = win.webContents;
  contents.setBackgroundThrottling(false);
  const run = (fn) => contents.executeJavaScript('(' + fn.toString() + ')()', true);
  assert.equal(contents.getURL(), 'studio://local/index.html');
  assert.equal(win.getTitle(), 'Vapor Music');
  const weights = await run(async () => {
    while (!document.querySelector('.track') || document.body.inert) await new Promise(requestAnimationFrame);
    const loaded = await Promise.all(
      ['400', '700'].map((weight) => document.fonts.load(weight + ' 13px OpenMono')),
    );
    return loaded.map((faces) => faces.find((face) => face.status === 'loaded')?.weight);
  });
  assert.deepEqual(weights, ['400', '700']);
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
    const install = document.querySelector('#install a').href;
    window.open(install);
    window.open(install + '?extra=1');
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
  assert.deepEqual(opened, [
    original.link,
    state.link,
    'https://vapor.town/music/s/' + 'a'.repeat(64),
    'https://vapor.town/docs/getting-started',
  ]);
  assert.deepEqual(saved, ['Vapor Music.v19', 'Vapor Music.vmusic']);
  assert.equal(state.score, 'v19.A');
  assert.equal(state.project, '{"version":1}');
  for (const width of [1200, 420]) {
    win.setContentSize(width, 720);
    const sidebar = await run(async () => {
      const el = (id) => document.getElementById(id);
      const rect = (id) => el(id).getBoundingClientRect();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const toggle = el('liveToggle');
      const open = toggle.getAttribute('aria-expanded') === 'true';
      if (!open) toggle.click();
      const range = el('range').textContent;
      const map = el('minimap');
      map.dispatchEvent(new KeyboardEvent('keydown', {key: 'Home'}));
      for (let i = 0; i < 3; i++)
        map.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', shiftKey: true}));
      const score = rect('liveScore');
      const result = {
        open,
        beside: score.right <= rect('inspector').left + 1,
        below: score.top >= rect('scroll').bottom && score.height > 0,
        aligned: Math.abs(score.right - document.querySelector('.track').getBoundingClientRect().right) < 1,
        scene: el('liveScene').textContent,
        chord: el('liveChord').textContent,
        cursor: !!el('liveLines').querySelector('mark')?.textContent,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
      toggle.click();
      return {...result, closed: el('liveScore').hidden, preserved: el('range').textContent === range};
    });
    assert.deepEqual(sidebar, {
      open: width === 1200,
      beside: width === 1200,
      below: true,
      aligned: width === 1200,
      scene: 'Pre',
      chord: 'i7 → Dm7',
      cursor: true,
      overflow: 0,
      closed: true,
      preserved: true,
    });
  }
  const library = await run(async () => {
    const el = (id) => document.getElementById(id);
    const tracks = el('tracks');
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: (text) => copied.push(text)}});
    el('copyCue').click();
    el('a').click();
    el('copyCue').click();
    const entries = [...tracks.options].map((option) => ({id: option.value, label: option.text}));
    el('minimap').dispatchEvent(new KeyboardEvent('keydown', {key: 'Home'}));
    el('playCue').click();
    const range = el('range').textContent;
    el('prevDemo').click();
    const last = tracks.value;
    // Listen across the break before the horns enter, with a different
    // bar selected for the next edit.
    document.querySelector('[aria-label="Select bar 2"]').click();
    const selected = el('range').textContent;
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'h'}));
    const cueBar = Number(el('minimap').getAttribute('aria-valuenow'));
    const afterCue = el('range').textContent;
    const clock = el('clock').textContent;
    while (el('clock').textContent === clock) await new Promise(requestAnimationFrame);
    document.dispatchEvent(new KeyboardEvent('keydown', {key: ']'}));
    const first = tracks.value;
    const loop = el('loop').getAttribute('aria-pressed');
    el('play').click();
    return {entries, first, last, loop, range, copied, selected, cueBar, afterCue};
  });
  assert.equal(library.first, listeningSet[0].published);
  assert.equal(library.last, listeningSet.at(-1).published);
  assert.equal(library.cueBar, listeningSet.at(-1).highlightBar);
  assert.match(library.selected, /^Bar 2 /);
  assert.equal(library.afterCue, library.selected);
  assert.equal(library.loop, 'false');
  assert.equal(library.range, scrub.before);
  assert.ok(!library.copied[0].includes('https://'));
  assert.ok(library.copied[1].endsWith(original.link));
  listeningSet.forEach(({published, title, style}, i) => {
    const {id, label} = library.entries[i];
    assert.equal(id, published);
    assert.ok(label.startsWith(i + 1 + '. ') && label.includes(title) && label.includes(style));
  });
  await checkPhrase(run);
  const newSong = await run(() => {
    const byId = (id) => document.getElementById(id);
    byId('new').click();
    const select = byId('style');
    const surprise = select.value;
    const styles = [...select.options].slice(1).map((option) => option.value);
    const mixHidden = byId('mixChoice').hidden;
    select.value = styles[0];
    select.dispatchEvent(new Event('change'));
    const mix = !byId('mixChoice').hidden && byId('libraryMix').checked;
    select.value = surprise;
    select.dispatchEvent(new Event('change'));
    byId('seed').value = '4';
    byId('compose').click();
    const created = byId('tracks').value;
    const intro = byId('clip').value;
    byId('new').click();
    byId('starter').click();
    return {
      surprise,
      styles,
      mixHidden,
      mix,
      created,
      separate: byId('tracks').value !== created && byId('undo').disabled,
      intro,
      starter: byId('meta').textContent,
      errors: byId('composeError').textContent,
    };
  });
  assert.equal(newSong.surprise, '');
  assert.deepEqual(newSong.styles.sort(), listeningSet.map((song) => song.source.style).sort());
  assert.ok(newSong.mixHidden && newSong.mix);
  assert.equal(newSong.created, '3');
  assert.ok(newSong.separate);
  assert.ok(newSong.intro);
  assert.match(newSong.starter, /4 bars/);
  assert.equal(newSong.errors, '');
  if (app.isPackaged) {
    await checkManualTake(run);
    await checkExports(win, run);
  } else await checkSession(win, run);
  await checkSaveRecovery(win, run);
  clearTimeout(timer);
  console.log('Playback, A/B, sharing, new songs, native files, and narrow and wide windows passed.');
  win.close();
}
app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', () => checkEditor(win).catch(fail));
});
require('../main.cjs');

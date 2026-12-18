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
// before waiting for instructions from the terminal.
function fakeVapor() {
  const {readFileSync, renameSync, writeFileSync} = require('node:fs');
  const {createInterface} = require('node:readline');
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv[2] !== 'codex') process.exit(8);
  const {kind, example, bars} = JSON.parse(readFileSync('request.json', 'utf8'));
  writeFileSync('take.json', '{}');
  console.log('Ready for edits');
  createInterface({input: process.stdin, terminal: false}).on('line', async (line) => {
    if (kind === 'dj-set') {
      const deck = () => JSON.parse(readFileSync('deck.json', 'utf8'));
      let state = deck();
      const until = Date.now() + 5000;
      while (line === 'next' && !state.skipped.includes('jazz') && Date.now() < until) {
        await new Promise(resolve => setTimeout(resolve, 20));
        state = deck();
      }
      if (state.setId !== example.setId || !state.pinned.includes('garage')) process.exit(10);
      if (line === 'queue') {
        writeFileSync('take.tmp', JSON.stringify({...example, tracks: [{style: 'jazz'}, {style: 'dub'}]}));
      } else if (line === 'next' && state.revision === 1 && !state.queue.includes('jazz') && state.skipped.includes('jazz')) {
        const tracks = [{style: 'jazz'}, {style: 'ambient'}];
        writeFileSync('take.tmp', JSON.stringify({...example, revision: 2, tracks}));
      } else process.exit(11);
      renameSync('take.tmp', 'take.json');
      console.log('Sent ' + line);
      return;
    }
    if (line === 'finish') process.exit(0);
    const followUp = line === 'Read request-2.json and write the next take.json.';
    if (!followUp && line !== 'C4' && line !== 'D4') process.exit(9);
    const ask = followUp && JSON.parse(readFileSync('request-2.json','utf8'));
    if (followUp && (ask.instruction !== 'Try D4 again.' || ask.example.request === example.request ||
      ask.accompaniment || ask.bars !== bars || ask.example.version !== 3 ||
      ask.example.voices.length !== 1 || ask.example.voices[0].part !== 'low')) process.exit(12);
    if (followUp) ask.example.voices[0].clip = 'C2,A1,D2,G2';
    const pitch = followUp ? 'D4' : line;
    const clip = Array(bars).fill(pitch).join(',');
    writeFileSync('take.tmp', JSON.stringify({...(followUp ? ask.example : example), clip, model: 'Fixture ' + pitch}));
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
    if ('accompaniment' in JSON.parse(el('payload').value)) throw new Error('Shared other parts without consent');
    el('withParts').click();
    if (!JSON.parse(el('payload').value).accompaniment?.length) throw new Error('Missing accompaniment');
    el('launch').click();
    await wait(
      'Reject the bad take',
      () => text('sessionStatus').startsWith('Rejected') && terminal().includes('Ready'),
    );
    const rejected = el('inspectTake').hidden && el('b').disabled;
    const focused = document.activeElement.matches('#terminal textarea');
    const scoreBox = el('liveScore').getBoundingClientRect();
    const rail = document.querySelector('.track').getBoundingClientRect();
    const sidebar = !el('liveScore').hidden && Math.abs(scoreBox.right - rail.right) < 1 &&
      scoreBox.top >= el('scroll').getBoundingClientRect().bottom && el('liveLines').childElementCount > 0;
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
    const onA = () => el('a').getAttribute('aria-pressed') === 'true';
    const playing = () => el('play').hasAttribute('data-playing');
    const priorGain = text('gain');
    el('lower').click();
    await wait('Live gain', () => text('gain') !== priorGain && !el('keep').disabled);
    el('keep').click();
    await wait('Keep with session', () => onA() && el('clip').defaultValue === 'D4,D4,D4,D4');
    const stayedOpen = !prompted && !el('sessionPane').hidden && !el('liveDot').hidden && playing();
    const credit = text('credit');
    send('C4');
    await wait('Reply to original request', () => text('sessionStatus').startsWith('Take 3'));
    const protectedA = onA() && el('clip').defaultValue === 'D4,D4,D4,D4' && playing();
    el('inspectTake').click();
    await wait('Audition overlap', () => !el('keep').disabled && text('keep') === 'Review B');
    el('keep').click();
    await wait('Choose shared bars', () => el('overlap').open);
    const choices = document.querySelectorAll('#reviewBars button[aria-pressed]');
    if (choices.length !== 8) throw new Error('Expected four shared bars');
    choices[3].click();
    el('mergeTake').click();
    await wait('Choose one bar', () => onA() && el('clip').defaultValue === 'D4,C4,D4,D4');
    const blended = !prompted && playing() && text('credit').includes('Fixture C4 · Bar 2');
    el('undo').click();
    await wait('Undo selection', () => el('clip').defaultValue === 'D4,D4,D4,D4' && !el('inspectTake').hidden);
    el('undo').click();
    await wait('Undo take', () => !el('otherTake').hidden && text('inspectTake') === 'Hear B2');
    el('undo').click();
    await wait('Undo mix', () => onA() && text('gain') === priorGain && playing());
    const unchanged = el('clip').value === draft && el('clip').defaultValue === original;
    el('redo').click();
    await wait('Redo live mix', () => text('gain') !== priorGain && playing());
    el('undo').click();
    await wait('Return to live mix', () => onA() && text('gain') === priorGain && playing());
    window.confirm = () => true;
    // The agent can receive another request without restarting the PTY.
    el('newSelection').click();
    await wait('Review next request', () => el('brief').open && !el('placeRequest').hidden);
    if (el('withParts').checked || !el('placeRequest').disabled || el('nextText').value)
      throw new Error('Follow-up inherited private context');
    el('arrange').open = true;
    document.querySelector('#voices input[value="low"]').click();
    el('nextText').value = 'Try D4 again.';
    el('nextText').dispatchEvent(new Event('input'));
    el('placeRequest').click();
    await wait('Fresh prompt', () => !el('brief').open && !el('nextNotice').hidden);
    const prompt = el('nextPrompt').value;
    if (prompt !== 'Read request-2.json and write the next take.json.' ||
        !el('inspectTake').hidden || !playing()) throw new Error('Unexpected request');
    send('D4');
    await wait('Reject late reply', () => text('sessionStatus').startsWith('Rejected'));
    if (el('nextNotice').hidden || !el('inspectTake').hidden || !playing()) throw new Error('Lost the new request');
    // Fill both slots with local takes before the final agent reply.
    for (const pitch of ['F4', 'G4']) {
      el('clip').value = Array(4).fill(pitch).join(',');
      el('clip').dispatchEvent(new Event('input'));
      el('stage').click();
      await wait('Local take', () => !onA() && !el('keep').disabled);
      el('a').click();
      await wait('Return to A', onA);
    }
    send(prompt);
    await wait('Reply waiting', () => !el('retryTake').hidden);
    if (!el('newSelection').disabled || !el('nextNotice').hidden || el('skipReply').hidden)
      throw new Error('Lost the waiting reply');
    send('finish');
    await wait('Session ended', () => text('stop') === 'Close');
    await wait('Local takes saved', () => text('storage') === 'Saved locally');
    if (window.dispatchEvent(new Event('beforeunload', {cancelable: true})))
      throw new Error('Closing would discard a waiting reply without confirmation.');
    window.confirm = () => false;
    el('stop').click();
    if (el('sessionPane').hidden || !text('sessionStatus').includes('waiting'))
      throw new Error('Lost the waiting reply');
    window.confirm = () => true;
    el('discard').click();
    el('retryTake').click();
    await wait('Free slot', () => el('retryTake').hidden && el('skipReply').hidden && !el('inspectTake').hidden);
    const ended = text('sessionStatus');
    el('inspectTake').click();
    await wait('Hear after exit', () => !onA() && !el('keep').disabled);
    el('keep').click();
    await wait('Review band after exit', () => el('overlap').open && playing());
    const bass = [...el('reviewBars').children].filter(row => row.querySelector('b').textContent.includes('low'));
    if (!bass.length || !text('reviewBars').includes('C2')) throw new Error('Missing bass proposal');
    for (const row of bass) row.querySelector('button[aria-pressed]').click();
    el('listenSelection').click();
    await wait('Hear keys with original bass', () => playing() && el('reviewListen').getAttribute('aria-busy') !== 'true');
    el('mergeTake').click();
    await wait('Keep after exit', () => onA() && !el('overlap').open);
    if (!workingScore().includes('low:1-------5-------')) throw new Error('The bass edit escaped the review');
    const closed = ended.includes('Close') && text('sessionStatus') === ended && playing();
    el('undo').click();
    await wait('Undo after exit', () => el('clip').defaultValue === original);
    el('stop').click();
    await wait('Stop', () => el('sessionPane').hidden && !el('request').disabled && el('liveDot').hidden);
    return {
      focused,
      sidebar,
      preservedDraft,
      rejected,
      hidden,
      didNotInterrupt,
      stayedOpen,
      protectedA,
      blended,
      unchanged,
      closed,
      credit,
      safe: workingScore() === score && !!score,
    };
  });
  assert.deepEqual(result, {
    focused: true,
    sidebar: true,
    preservedDraft: true,
    rejected: true,
    hidden: true,
    didNotInterrupt: true,
    stayedOpen: true,
    protectedA: true,
    blended: true,
    unchanged: true,
    closed: true,
    credit: 'Fixture D4 · Bars 1–4 · self-reported',
    safe: true,
  });
  console.log(
    'Vapor session, shared bars, Undo, fresh request, late reply, and stop passed.',
  );
}

async function checkDJ(win, run, count) {
  win.setContentSize(1200, 760);
  const result = await run(async () => {
    const el = (id) => document.getElementById('dj' + id);
    const status = () => el('Status').textContent;
    const tracks = () => [...el('Queue').children].map(item => item.dataset.style).join(',');
    async function wait(step, ready) {
      const limit = performance.now() + 20000;
      while (!ready()) {
        if (performance.now() > limit)
          throw new Error([step, status(), tracks(), el('Notice').textContent].join(' | '));
        await new Promise(requestAnimationFrame);
      }
    }
    function send(text) {
      const input = el('Terminal').querySelector('textarea');
      if (!input) throw new Error('DJ terminal has no input');
      input.focus();
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text + '\n');
      input.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles: true}));
    }
    const editor = document.getElementById('tracks').value;
    el('Set').click();
    await wait('Open set', () => el('').open && el('Library').options.length > 0);
    const count = el('Library').options.length;
    el('Auto').click();
    el('More').click();
    el('Less').click();
    el('UndoMark').click();
    el('Ask').value = 'Let the bass take a break after this.';
    el('Provider').value = 'codex';
    el('Review').click();
    await wait('Preview empty order', () => !el('ReviewBox').hidden);
    el('Library').value = 'garage';
    el('Add').click();
    await wait('Pin garage', () => tracks() === 'garage');
    if (!el('ReviewBox').hidden || !status().includes('Review'))
      throw new Error('The old request survived a change to the queue');
    el('Review').click();
    await wait('Review DJ request', () => !el('ReviewBox').hidden);
    const brief = JSON.parse(el('Payload').value);
    if (brief.kind !== 'dj-set' || brief.pinned.join(',') !== 'garage' || el('Payload').value.includes('v19.'))
      throw new Error('Expected a DJ brief with a pin and without the score');
    if (!brief.grooveGuide || !brief.library.every(track => track.groove) ||
        brief.feedback.length !== 1 || brief.feedback[0].track !== 1 ||
        !Number.isInteger(brief.feedback[0].groove?.offbeat) ||
        brief.feedback[0].bar !== 1 || brief.feedback[0].preference !== 'more')
      throw new Error('Expected the mark and undo to describe the first bar');
    const manual = el('Launch').hidden;
    function paste(revision, setId, styles) {
      el('Reply').value = JSON.stringify({revision, setId, tracks: styles.map(style => ({style}))});
      el('Apply').click();
    }
    const id = brief.example.setId;
    if (manual) {
      paste(1, 'wrong', ['dub']);
      await wait('Reject unrelated set', () => status().includes('different set'));
      paste(1, id, ['jazz', 'dub']);
    } else {
      el('Launch').click();
      await wait('Reject invalid set', () => status().startsWith('Rejected set') && !el('Live').hidden);
      send('queue');
    }
    await wait('Hear the proposed order', () => tracks() === 'garage,jazz,dub');
    el('Queue').children[1].lastElementChild.click();
    await wait('Skip jazz', () => tracks() === 'garage,dub');
    if (manual) {
      paste(1, id, ['jazz']);
      await wait('Reject stale revision', () => status().includes('newer'));
      paste(2, id, ['jazz', 'ambient']);
    } else send('next');
    await wait('Keep pins and skips', () => tracks() === 'garage,ambient' && status().startsWith('Accepted revision 2'));
    if (!manual) el('End').click();
    el('Mix').click();
    await wait('Cue next', () => el('Title').textContent === 'Return Ticket' && tracks() === 'ambient');
    el('Play').click();
    await wait('Play set', () => el('Play').textContent === 'Pause' && !el('Elapsed').textContent.startsWith('0:00'));
    // Leaving a playing set takes a second press.
    el('Back').click();
    if (!el('').open || !el('Notice').textContent.includes('Press again'))
      throw new Error('Left a playing set without a notice');
    el('Back').click();
    await wait('Return from set', () => !el('').open);
    return {manual, count, same: document.getElementById('tracks').value === editor};
  });
  assert.deepEqual(result, {manual: app.isPackaged, count, same: true});
  console.log('DJ request, two queue revisions, skip, pin, cue, playback, and return passed.');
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
    const checking = el('request').onclick();
    el('source').click();
    el('editor').close();
    await checking;
    if (el('brief').open) throw new Error('An earlier review replaced the dismissed score editor.');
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
    const reading = el('import').onclick();
    el('reply').value = '';
    await reading;
    if (!el('brief').open || !el('b').disabled || el('clip').value !== original)
      throw new Error('Heard a reply after clearing the pasted text.');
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
    // The Blue Atlas proposal belongs to the library. It has no live
    // request to supply the changed bars after the project reopens.
    el('b').click();
    await wait(() => !el('pickBars').disabled && el('play').hasAttribute('data-playing'));
    const full = el('clip').defaultValue;
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'r'}));
    await wait(() => el('overlap').open);
    const rows = [...el('reviewBars').children];
    if (rows.map(row => row.querySelector('b').textContent).join('/') !== 'Bars 6–7/Bar 8/Bars 11–12' ||
        el('reviewBars').querySelectorAll('.reviewRoll svg').length !== 6)
      throw new Error('The glide or its note preview was separated from the phrase');
    el('reviewText').click();
    if (!rows[2].querySelector('.reviewNotation').offsetHeight)
      throw new Error('Score text did not open');
    el('useAllA').click();
    rows[2].querySelectorAll('button[aria-pressed]')[1].click();
    el('listenSelection').click();
    await wait(() => el('reviewListen').getAttribute('aria-busy') === 'false');
    rows[2].querySelector('.hearBar').click();
    await wait(() => el('reviewClock').textContent.startsWith('11.'));
    el('mergeTake').click();
    await wait(() => el('a').getAttribute('aria-pressed') === 'true');
    const mix = el('clip').defaultValue;
    if (mix === full || mix.split(',').slice(6).join(',') !== full.split(',').slice(6).join(',') ||
        !el('play').hasAttribute('data-playing'))
      throw new Error('Pick bars did not keep the selected phrase during playback');
    el('undo').click();
    await wait(() => !el('b').disabled && !el('a').disabled);
    el('a').click();
    await wait(() => el('a').getAttribute('aria-pressed') === 'true' && el('play').hasAttribute('data-playing'));
    if (mix.split(',').slice(0, 6).join(',') !== el('clip').defaultValue.split(',').slice(0, 6).join(','))
      throw new Error('Pick bars changed an earlier phrase');
    el('play').click();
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
    const note = document.querySelector('.piano .edit');
    note.click();
    for (const [id, value] of [['velocity', '58'], ['offset', '-16']]) {
      el(id).value = value;
      el(id).dispatchEvent(new Event('change'));
    }
    const touched = el('clip').defaultValue;
    el('undo').click();
    const velocityOnly = el('clip').defaultValue;
    if (!velocityOnly.includes('v058') || velocityOnly.includes('v058e16'))
      throw new Error('Undo must remove only the timing adjustment.');
    el('redo').click();
    if (el('clip').defaultValue !== touched) throw new Error('Redo the note timing.');
    if (!document.querySelector('.piano .edit[aria-pressed="true"]')) document.querySelector('.piano .edit').click();
    const edited = document.querySelector('.piano .edit[aria-pressed="true"]');
    edited.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', altKey: true}));
    const timing = el('clip').value.includes('v058e15') && el('play').hasAttribute('data-playing');
    el('discard').click();
    const restored = el('clip').value === original && el('play').hasAttribute('data-playing');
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
      timing,
      restored,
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
    timing: true,
    restored: true,
    offered: true,
    recovered: true,
    split: true,
    toggled: true,
    error: '',
  });
  console.log('Exact edit, reply, comparison, Undo, note touch, playable cut, and drum step passed.');
}

async function checkPedal(run) {
  const result = await run(() => {
    const el = (name) => document.getElementById(name);
    const choose = (key) => {
      el('tracks').value = key;
      el('tracks').dispatchEvent(new Event('change'));
    };
    const origin = el('tracks').value;
    choose([...el('tracks').options].find((v) => v.textContent.includes('Three Flights')).value);
    const title = () => el('pedalBars').firstElementChild.title;
    const before = title();
    el('editPedal').click();
    el('pedalSteps').value = '9640';
    el('linkPianos').checked = true;
    el('setPedal').click();
    const changed = title().endsWith('9640') && !el('pedalEditor').matches(':popover-open');
    el('undo').click();
    const restored = title() === before;
    choose(origin);
    return {changed, restored, error: el('error').textContent};
  });
  assert.deepEqual(result, {changed: true, restored: true, error: ''});
}

async function checkSound(run) {
  const result = await run(async () => {
    const el = id => document.getElementById(id);
    const set = (id, value) => {
      const input = el(id);
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles:true}));
      input.dispatchEvent(new Event('change', {bubbles:true}));
    };
    const prior = el('tracks').value;
    set('tracks',[...el('tracks').options].find(o => o.textContent.includes('Three Flights')).value);
    el('toneToggle').click();
    set('soundWord','body');
    const start = el('soundFrom').value;
    if (el('soundWord').value !== 'body' || !el('sweep').hidden) throw new Error('Missing piano controls');
    const amount = start === '75' ? '42' : '75';
    set('soundFrom',amount);
    const edited = el('soundFrom').value === amount && !el('inheritSound').disabled;
    el('undo').click();
    const restored = start === el('soundFrom').value;
    set('soundWord','rev');
    if (el('endFader').hidden) el('sweep').click();
    const end = el('soundTo').value;
    const change = end === '88' ? '43' : '88';
    set('soundTo',change);
    const ramp = el('soundTo').value === change;
    const room = el('roomPreset').value;
    const preset = room === 'chamber' ? 'scoring' : 'chamber';
    set('roomPreset',preset);
    const heard = el('roomPreset').value === preset && el('soundTo').value === change;
    el('undo').click();
    const original = el('roomPreset').value === room;
    el('soundMix').click();
    set('soundWord','space.decay');
    const decay = el('soundFrom').value;
    const nextDecay = decay === '17' ? '21' : '17';
    set('soundFrom',nextDecay);
    if (el('soundFromValue').textContent !== (Number(nextDecay)/10).toFixed(1) + ' s')
      throw new Error('Unexpected decay time');
    set('soundWord','echo.time');
    const clock = el('echoTime').value, nextTime = clock === '16' ? '8d' : '16';
    set('echoTime',nextTime);
    if (el('echoClock').hidden || el('echoTime').value !== nextTime) throw new Error('Echo time did not stick');
    el('undo').click();
    if (el('echoTime').value !== clock) throw new Error('Undo did not restore the echo time');
    el('undo').click();
    set('soundWord','space.decay');
    if (el('soundFrom').value !== decay) throw new Error('Undo did not restore the room');
    el('soundScene').click();
    if (el('soundWord').value !== 'rev' || el('soundTo').value !== change) throw new Error('Lost the scene sweep');
    el('undo').click();
    const wait = async (label, ready) => {
      const end = performance.now() + 15_000;
      while (!ready()) {
        if (performance.now() > end)
          throw new Error([label, el('briefError').textContent, el('error').textContent].join(' | '));
        await new Promise(requestAnimationFrame);
      }
    };
    const clip = el('clip').value;
    set('ask','Push the piano further into the room.');
    el('request').click();
    await wait('Request', () => el('brief').open);
    el('askSound').click();
    const {example} = JSON.parse(el('payload').value);
    if (example.version !== 4 || !example.sound) throw new Error('Missing sound request');
    el('manual').open = true;
    el('reply').value = JSON.stringify({...example,sound:{body:Number(amount),rev:[12,43]}});
    el('import').click();
    await wait('Sound reply', () => !el('brief').open && !el('keep').disabled);
    el('keep').click();
    await wait('Sound comparison', () => el('overlap').open);
    const [body,send] = el('reviewBars').children;
    if (!send || !body.textContent.includes(amount)) throw new Error('Missing sound setting');
    body.querySelector('button').click();
    el('mergeTake').click();
    await wait('Keep sound', () => !el('overlap').open);
    if (el('clip').value !== clip || el('soundFrom').value !== '12' || el('soundTo').value !== '43')
      throw new Error('Could not keep the sweep and the notes together');
    set('soundWord','body');
    if (el('soundFrom').value !== start) throw new Error('Kept an unselected sound');
    el('undo').click();
    el('toneToggle').click();
    set('tracks',prior);
    return {edited, restored, ramp, heard, original, error:el('error').textContent};
  });
  assert.deepEqual(result, {edited:true, restored:true, ramp:true, heard:true, original:true, error:''});
}

async function checkRecording(run) {
  const result = await run(async () => {
    const el = (id) => document.getElementById(id);
    const wait = async (ready) => {
      const deadline = performance.now() + 20_000;
      while (!ready()) {
        if (performance.now() >= deadline || el('recError').textContent)
          throw new Error(el('recError').textContent || el('recStatus').textContent || 'Recording timed out');
        await new Promise(requestAnimationFrame);
      }
    };
    el('new').click();
    el('starter').click();
    document.querySelector('[data-part="lead"]').click();
    const before = el('clip').value;
    el('play').click();
    await wait(() => el('play').hasAttribute('data-playing'));
    // Two seconds of signed 16-bit PCM. No microphone or file chooser.
    const rate = 16000;
    const pcm = new Int16Array(rate * 2);
    for (let i = 0; i < pcm.length; i++) {
      const pitch = [55, 59, 62, 66][Math.floor(i * 2 / rate)];
      if ((i % (rate / 2)) < rate * .36)
        pcm[i] = Math.round(15000 * Math.sin(2 * Math.PI * i / rate * 440 * 2 ** ((pitch - 69) / 12)));
    }
    const header = new Uint32Array([0x46464952, pcm.byteLength + 36, 0x45564157, 0x20746d66,
      16, 0x10001, rate, 2 * rate, 0x100002, 0x61746164, pcm.byteLength]);
    async function tryRecording() {
      el('importRecording').click();
      const data = new DataTransfer();
      data.items.add(new File([header, pcm], 'Take.wav', {type: 'audio/wav'}));
      el('recInput').files = data.files;
      el('recInput').dispatchEvent(new Event('change'));
      await wait(() => !el('recTools').hidden);
      el('recBpm').value = '120';
      el('recSplit').click();
      el('recCancel').click();
      el('recSplit').click();
      await wait(() => el('recSource').value === 'harmonic');
      el('recFind').click();
      await wait(() => !el('recResult').hidden);
      const notes = el('recSummary').textContent;
      el('recTry').click();
      await wait(() => !el('recording').open && !el('keep').disabled);
      return notes;
    }
    const notes = await tryRecording();
    const playing = el('play').hasAttribute('data-playing');
    const proposal = el('clip').value;
    el('a').click();
    await wait(() => el('clip').value === before);
    if (el('play').hasAttribute('data-playing')) el('play').click();
    el('discard').click();
    // Trying a recording must preserve even a draft that spells the same notes.
    const draft = ' ' + proposal + ' ';
    el('clip').value = draft;
    el('clip').dispatchEvent(new Event('input'));
    const confirm = window.confirm;
    try {
      window.confirm = () => true;
      await tryRecording();
    } finally {
      window.confirm = confirm;
    }
    el('discard').click();
    const preserved = el('clip').value === draft && !el('clearDraft').hidden;
    el('clearDraft').click();
    return {notes, proposal, playing, preserved, error: el('error').textContent};
  });
  assert.match(result.notes, /^4 notes · 120 BPM · G3 B3 D4 Gb4/);
  assert.match(result.proposal, /G3.*B3.*D4.*Gb4/);
  assert.ok(result.playing);
  assert.ok(result.preserved);
  assert.equal(result.error, '');
}

async function checkSlowFile(run) {
  await run(async () => {
    const el = id => document.getElementById(id);
    const id = el('tracks').value, picker = el('pick');
    const body = 'v19.Late/p:piano/A=chords:C;p:C4';
    try {
      for (const action of ['escape','edit','failure','editor','dismiss']) {
        const pending = Promise.withResolvers();
        Object.defineProperty(picker, 'files', {
          configurable:true, value:[{size:body.length, text:() => pending.promise}],
        });
        const loading = picker.onchange();
        if (action === 'escape') document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true}));
        else if (action === 'editor' || action === 'dismiss') {
          el('source').click();
          if (action === 'dismiss') el('editor').close();
        } else {
          el('ask').value = 'Hold this note';
          el('ask').dispatchEvent(new Event('input'));
        }
        if (action === 'failure') pending.reject(new Error('Late read failed'));
        else pending.resolve(body);
        await loading;
        if (action === 'editor') el('editor').close();
        if (el('tracks').value !== id || el('error').textContent || el('tracks').hasAttribute('aria-busy'))
          throw new Error('A late file read replaced the current selection.');
      }
    } finally {
      delete picker.files;
    }
  });

  const choose = dialog.showSaveDialog;
  const pending = Promise.withResolvers(), started = Promise.withResolvers();
  dialog.showSaveDialog = () => {
    started.resolve();
    return pending.promise;
  };
  try {
    await run(async () => {
      while (document.getElementById('storage').textContent !== 'Saved locally')
        await new Promise(requestAnimationFrame);
      document.getElementById('saveProject').click();
    });
    await started.promise;
    assert.equal(await run(() => window.dispatchEvent(new Event('beforeunload', {cancelable:true}))), false);
  } finally {
    pending.resolve({canceled:true});
    dialog.showSaveDialog = choose;
  }
  assert.equal(await run(async () => {
    while (document.getElementById('saveProject').disabled) await new Promise(requestAnimationFrame);
    return window.dispatchEvent(new Event('beforeunload', {cancelable:true}));
  }), true);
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
  const run = (fn, ...args) => contents.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', true);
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
  // On Mac the top bar is the title bar. The project menu starts past
  // the window buttons, and empty space in the bar moves the window.
  const bar = await run(() => {
    const header = document.querySelector('header');
    return {
      chrome: document.documentElement.dataset.chrome ?? '',
      height: header.getBoundingClientRect().height,
      left: document.getElementById('files').getBoundingClientRect().left,
      drag: getComputedStyle(header).getPropertyValue('-webkit-app-region'),
      button: getComputedStyle(document.getElementById('files')).getPropertyValue('-webkit-app-region'),
    };
  });
  if (process.platform === 'darwin') {
    assert.equal(bar.chrome, 'mac');
    assert.ok(bar.height <= 40, 'The Mac top bar is one compact row.');
    assert.ok(bar.left >= 78, 'The project menu clears the window buttons.');
    assert.deepEqual([bar.drag, bar.button], ['drag', 'no-drag']);
  } else {
    assert.equal(bar.chrome, '');
    assert.ok(bar.left < 40);
  }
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
    const scoreLink = 'https://vapor.town/music/play/#/v19.Loop/p:piano/A=chords:C;p:C4';
    window.open(scoreLink);
    window.open(scoreLink.replace('/#/v19.', '/#/other.'));
    window.open(scoreLink.replace('vapor.town','invalid.example'));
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
    'https://vapor.town/music/play/#/v19.Loop/p:piano/A=chords:C;p:C4',
    'https://vapor.town/docs/getting-started',
  ]);
  assert.deepEqual(saved, ['Vapor Music.v19', 'Vapor Music.vmusic']);
  assert.equal(state.score, 'v19.A');
  assert.equal(state.project, '{"version":1}');
  // Wide and compact layouts remember their own visibility. Close the wide
  // panel, use the compact layout, then return and reopen it for the session.
  for (const [width, initiallyOpen] of [[1200, true], [420, false], [1200, false]]) {
    win.setContentSize(width, 720);
    const sidebar = await run(async (target) => {
      const el = (id) => document.getElementById(id);
      const rect = (id) => el(id).getBoundingClientRect();
      const desk = el('desk');
      const limit = performance.now() + 5000;
      while (innerWidth !== target || desk.classList.contains('scoreDocked') !== (target === 1200)) {
        if (performance.now() > limit)
          throw new Error('Waiting for ' + target + 'px, got ' + [innerWidth, desk.clientWidth, desk.className].join(' '));
        await new Promise(requestAnimationFrame);
      }
      const toggle = el('liveToggle');
      const open = toggle.getAttribute('aria-expanded') === 'true';
      if (!open) toggle.click();
      const range = el('range').textContent;
      const map = el('minimap');
      map.dispatchEvent(new KeyboardEvent('keydown', {key: 'Home'}));
      for (let i = 0; i < 3; i++)
        map.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', shiftKey: true}));
      const score = rect('liveScore');
      const inspector = rect('inspector');
      const result = {
        open,
        beside: score.right <= inspector.left + 1 && Math.abs(score.top - inspector.top) < 1,
        stacked: score.bottom <= inspector.top + 1 && score.width >= el('review').clientWidth - 1,
        below: score.top >= rect('scroll').bottom && score.height > 0,
        aligned: Math.abs(score.right - document.querySelector('.track').getBoundingClientRect().right) < 1,
        scene: el('liveScene').textContent,
        chord: el('liveChord').textContent,
        cursor: !!el('liveLines').querySelector('mark')?.textContent,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
      if (open || target === 420) toggle.click();
      return {...result, closed: el('liveScore').hidden, preserved: el('range').textContent === range};
    }, width);
    assert.deepEqual(sidebar, {
      open: initiallyOpen,
      beside: width === 1200,
      stacked: width === 420,
      below: true,
      aligned: width === 1200,
      scene: 'Pre',
      chord: 'i7 → Dm7',
      cursor: true,
      overflow: 0,
      closed: initiallyOpen || width === 420,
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
    el('lessonToggle').click();
    const read = el('lessonText').textContent;
    document.querySelector('[data-topic=sound]').click();
    const sound = el('lessonText').textContent;
    el('lessonScene').selectedIndex = 3;
    el('lessonHear').click();
    const bar = Number(el('minimap').getAttribute('aria-valuenow'));
    el('lessonCopy').click();
    await new Promise(requestAnimationFrame);
    el('lessonClose').click();
    if (!el('lesson').hidden || !read || read === sound || !copied[2]?.includes(sound) ||
        !copied[2]?.includes('https://') || bar !== 17)
      throw new Error('Could not follow the listening guide to the first chorus');
    el('minimap').dispatchEvent(new KeyboardEvent('keydown', {key: 'Home'}));
    el('playCue').click();
    const range = el('range').textContent;
    el('prevDemo').click();
    const last = tracks.value;
    // Hear Grid in Heel Turn with a different bar selected for the next edit.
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
  await checkPedal(run);
  await checkSound(run);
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
  await checkDJ(win, run, listeningSet.length);
  await checkRecording(run);
  await checkSlowFile(run);
  await checkSaveRecovery(win, run);
  clearTimeout(timer);
  console.log('Playback, A/B, sharing, new songs, native files, and narrow and wide windows passed.');
  win.close();
}
app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', () => checkEditor(win).catch(fail));
});
require('../main.cjs');

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {keep, selectedScore, projectFile} from '../bin/session-takes.mjs';

const score = 'v19.Spring/tempo=165/keys:ep/A=chords:Am;keys:1-3-5-3-';
const credit = {section: 0, part: 'keys', model: 'Composer', source: 'self-reported'};
const input = JSON.stringify({version: 1, score, credits: [credit], draft: 'private', alternatives: ['private draft']});
const project = 'f_' + '1'.repeat(26), wav = 'f_' + '2'.repeat(26);
const panel = {host_id: 'home', id: 'session', kind: 'session', revision: 6,
  tabs: [{app: 'forum', id: 'status', title: 'Work', pinned: true}]};

function fixture() {
  const files = new Map();
  let current = structuredClone(panel);
  function run(args, body) {
    const [tool, action, path] = args;
    if (tool === 'files') {
      if (action === 'cat') return files.get(path).toString();
      assert.equal(action, 'add');
      assert.equal(realpathSync(path), path);
      const key = path.endsWith('.vmusic') ? project : wav;
      files.set(key, readFileSync(path));
      return key;
    }
    assert.equal(tool, 'panel');
    if (action === 'set') {
      assert.equal(body.revision, current.revision);
      current = {...body, revision: current.revision + 1};
    }
    return JSON.stringify(current);
  }
  return {run, files, current: () => current};
}

// spec[verify app.music.project]
test('one selected project and its rendered WAV open in the session without sharing drafts', async () => {
  const {run, files, current} = fixture();
  const saved = await keep(input, run);
  assert.deepEqual(saved, {project, wav});
  const restored = projectFile(project, run);
  assert.deepEqual(JSON.parse(restored), {version: 1, score, credits: [credit]});
  assert.equal(selectedScore(project, run), score);
  assert.equal(files.get(wav).subarray(0, 4).toString(), 'RIFF');
  const result = current();
  assert.equal(result.tabs.length, 2);
  assert.deepEqual(result.tabs[0], panel.tabs[0]);
  assert.equal(result.tabs[1].app, 'music');
  assert.equal(result.tabs[1].target, project + ':' + wav);
  assert.equal(result.tabs[1].id, result.focus);
  assert.equal(JSON.stringify(result).includes(score), false);
  assert.deepEqual(await keep(input, run), saved);
  assert.equal(current().tabs.length, 2);
  result.tabs[1].title = 'Renamed';
  while (result.tabs.length < 32) result.tabs.push({id: 'note-' + result.tabs.length, title: 'Notes', app:'notes'});
  assert.deepEqual(await keep(input, run), saved);
  assert.equal(current().tabs.length, 32);
  assert.equal(current().tabs[1].title, 'Renamed');
});

test('bad scores, unrelated file handles and a full panel fail before upload', async () => {
  const never = () => assert.fail('unexpected host call');
  await assert.rejects(keep('{"score":"bad"}', never), RangeError);
  assert.throws(() => projectFile('../song', never), RangeError);
  assert.throws(() => projectFile(project, () => '{"version":1,"score":"bad","credits":[]}'));
  const tabs = Array.from({length: 32}, (_, i) => ({id: String(i), title: 'Notes', app: 'notes'}));
  await assert.rejects(keep(score, args => {
    assert.deepEqual(args, ['panel','read']);
    return JSON.stringify({...panel, tabs});
  }), /close a tab/i);
});

test('a competing panel edit retains the project and reports the recoverable file IDs', async () => {
  const {run, files, current} = fixture();
  await assert.rejects(keep(input, (args, body) => {
    if (args[1] === 'set') throw new Error('conflict');
    return run(args, body);
  }), error => error.message.includes(project) && error.message.includes(wav));
  assert.equal(files.size, 2);
  assert.deepEqual(current(), panel);
});

test('an aliased temporary directory is resolved before handing files to the host', {skip:process.platform === 'win32'}, async t => {
  const original = process.env.TMPDIR;
  const root = mkdtempSync(join(tmpdir(), 'take-symlink-'));
  t.after(() => {
    if (original === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = original;
    rmSync(root, {force:true, recursive:true});
  });
  const alias = join(root, 'alias');
  symlinkSync(root, alias, 'dir');
  process.env.TMPDIR = alias;
  assert.deepEqual(await keep(input, fixture().run), {project, wav});
});

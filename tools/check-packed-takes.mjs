// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Pass the directory where npm installed the release tarball.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {openProject, revise} from '../studio/project.mjs';

assert.equal(process.argv.length, 3, 'Run node tools/check-packed-takes.mjs <consumer directory>');
const cli = resolve(process.argv[2], 'node_modules/.bin/vapor-music');
const root = mkdtempSync(join(realpathSync(tmpdir()), 'packed-music-'));
const panel = {host_id: 'local', id: 'session', kind: 'session', revision: 0, tabs: []};
const read = name => readFileSync(join(root, name));
function run(args, input, reject = false) {
  // Never inherit a running session or fall back to a Vapor installation on PATH.
  const env = {HOME: root, TMPDIR: root, PATH: root, VAPOR_SESSION_ID: panel.id};
  if (reject) env.REJECT_PIN = '1';
  const result = spawnSync(cli, args, {cwd: root, env, input, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL'});
  assert.ifError(result.error);
  assert.equal(result.status, reject ? 1 : 0, result.stderr);
  return (reject ? result.stderr : result.stdout).trim();
}

// spec[verify app.music.project]
try {
  symlinkSync(process.execPath, join(root, 'node'));
  writeFileSync(join(root, 'vapor'), readFileSync(new URL('./fixtures/vapor.cjs', import.meta.url)), {mode: 0o700});
  writeFileSync(join(root, 'panel.json'), JSON.stringify(panel));
  const score = 'v19.Spring/tempo=165/keys:ep/A=chords:Am;keys:1-3-5-3-';
  const credits = [{section: 0, part: 'keys', model: 'Composer', source: 'self-reported'}];
  const selected = {version: 1, score, credits};
  const input = JSON.stringify({...selected, draft: 'private', alternatives: ['unselected']});
  const failure = run(['keep', '-'], input, true);
  assert.match(failure, /f_[a-f0-9]{26}.*f_[a-f0-9]{26}/);
  assert.deepEqual(JSON.parse(read('panel.json')), panel);
  const {project, wav} = JSON.parse(run(['keep', '-'], input));
  assert.match(project, /^f_[a-f0-9]{26}$/);
  assert.match(wav, /^f_[a-f0-9]{26}$/);
  assert.ok(failure.includes(project) && failure.includes(wav), failure);
  const bytes = read(project);
  assert.deepEqual(JSON.parse(bytes), selected);
  assert.equal(read(wav).subarray(0, 4).toString(), 'RIFF');
  const {tabs, focus} = JSON.parse(read('panel.json'));
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].app, 'music');
  assert.equal(tabs[0].target, project + ':' + wav);
  assert.equal(tabs[0].id, 'take-' + createHash('sha256').update(bytes).digest('hex'));
  assert.equal(focus, tabs[0].id);
  assert.equal(tabs[0].pinned, true);
  run(['project', project, '--out', 'song.vmusic']);
  assert.deepEqual(read('song.vmusic'), bytes);
  assert.equal(run(['link', project]), 'https://vapor.town/music/' + score);

  // Edit the exported project in Studio. A manual change clears the credit on
  // this part. The original tab must keep its own project, credits and audio.
  const first = openProject(read('song.vmusic').toString());
  const changed = revise(first, {score: score.replace('1-3-5-3-', '1-5-3-5-')}, {section: 0, part: 'keys'});
  assert.deepEqual(changed.credits, []);
  const second = JSON.parse(run(['keep', '-'], JSON.stringify(changed)));
  assert.notEqual(second.project, project);
  assert.notEqual(second.wav, wav);
  const after = JSON.parse(read('panel.json'));
  assert.equal(after.tabs.length, 2);
  assert.deepEqual(after.tabs[0], tabs[0]);
  assert.equal(after.tabs[1].target, second.project + ':' + second.wav);
  assert.equal(after.tabs[1].pinned, true);
  assert.equal(after.focus, after.tabs[1].id);
  assert.notEqual(after.focus, focus);
  assert.deepEqual(openProject(read(second.project).toString()), changed);

  // Open each public score independently, including the take outside focus.
  // Neither the project file nor any local credits belong in the player URL.
  for (const [take, saved] of [[{project, wav}, selected], [second, changed]]) {
    const link = run(['link', take.project]);
    assert.equal(link, 'https://vapor.town/music/' + saved.score);
    assert.deepEqual(openProject(link), {...saved, credits: []});
    const file = take.project + '.wav';
    run(['render', link, '--rate', '44100', '--out', file]);
    assert.ok(read(file).equals(read(take.wav)), 'The player score must reproduce this take');
  }
  assert.deepEqual(JSON.parse(read('panel.json')), after);
  assert.deepEqual(read(project), bytes);
  assert.deepEqual(first, selected);

  // Large takes must use the same fragment link as the score library.
  const longURL = run(['demo', 'gospel', 'a']);
  const longScore = new URL(longURL).hash.slice(2);
  assert.ok(longScore.startsWith('v19.') && longScore.length > 6144);
  const longBytes = JSON.stringify({version: 1, score: longScore, credits: []});
  const id = 'f_' + createHash('sha256').update(longBytes).digest('hex').slice(0, 26);
  writeFileSync(join(root, id), longBytes, {flag: 'wx'});
  const link = run(['link', id]);
  assert.equal(new URL(link).pathname, '/music/play/');
  assert.equal(link, longURL);
  console.log('Recovered the first take, kept a Studio edit separately, reproduced both previews, and linked a long score.');
} finally {
  rmSync(root, {force: true, recursive: true});
}

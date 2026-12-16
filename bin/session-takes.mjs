// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openProject, performanceFor} from '../studio/project.mjs';
import {renderAll, encodeWav} from '../audio/index.mjs';

function vapor(args, body) {
  const result = spawnSync('vapor', args, {
    encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL', windowsHide: true,
    input: body && JSON.stringify(body), maxBuffer: 256 * 1024
  });
  if (result.status !== 0 || result.error) {
    throw new Error('Could not confirm the local Vapor ' + args[0] + ' operation. Check the host and session.');
  }
  return result.stdout.trim();
}

function fileID(id) {
  if (typeof id !== 'string' || !/^f_[0123456789abcdefghjkmnpqrstvwxyz]{26}$/.test(id))
    throw new RangeError('Choose the project file ID printed by keep.');
  return id;
}

export function projectFile(id, run = vapor) {
  return JSON.stringify(openProject(run(['files', 'cat', fileID(id)])));
}

export function selectedScore(id, run = vapor) {
  return JSON.parse(projectFile(id, run)).score;
}

function read(run) {
  const panel = JSON.parse(run(['panel', 'read']));
  if (panel.kind !== 'session' || !panel.host_id || !panel.id || !Number.isSafeInteger(panel.revision) ||
      !Array.isArray(panel.tabs) || panel.tabs.length > 32) throw new Error('Open the destination session first.');
  return panel;
}

// Retain the same tab identity when the write succeeded but the client lost its receipt.
function pin(run, before, project, wav, hash) {
  const id = 'take-' + hash;
  const target = project + ':' + wav;
  const same = p => p.kind === before.kind && p.id === before.id && p.host_id === before.host_id;
  const found = p => p.tabs.find(t => t.id === id);
  const existing = found(before);
  if (existing && (existing.app !== 'music' || existing.target !== target))
    throw new Error('The selected tab already has another take.');
  if (existing?.pinned && before.focus === id) return;
  const next = {...before, focus: id, tabs: [...before.tabs]};
  if (existing) next.tabs[before.tabs.indexOf(existing)] = {...existing, pinned: true};
  else next.tabs.push({id, app: 'music', target, pinned: true, title: 'Music · ' + hash.slice(0, 12)});
  const matches = p => same(p) && found(p)?.app === 'music' && found(p).target === target && found(p).pinned;
  try {
    const after = JSON.parse(run(['panel', 'set', '--json-stdin'], next));
    if (!matches(after)) throw new Error('Could not confirm this tab.');
  } catch {
    // A concurrent edit wins. Never replace the other writer's order or focus.
    if (!matches(read(run))) throw new Error('The tab could not be confirmed.');
  }
}

export async function keep(raw, run = vapor) {
  if (run === vapor && !process.env.VAPOR_SESSION_ID) throw new Error('Run keep inside a Vapor session.');
  const project = openProject(raw);
  const text = JSON.stringify(project);
  const hash = createHash('sha256').update(text).digest('hex');
  const panel = read(run);
  if (panel.tabs.length === 32 && !panel.tabs.some(t => t.app === 'music' && t.id === 'take-' + hash))
    throw new Error('Close a tab before keeping another take.');
  const mix = renderAll(performanceFor(project.score), {rate: 44100});
  const folder = await mkdtemp(join(await realpath(tmpdir()), 'vapor-take-'));
  const base = join(folder, 'Take-' + hash.slice(0, 12));
  const files = {};
  try {
    await writeFile(base + '.vmusic', text, {flag:'wx', mode:0o600});
    await writeFile(base + '.wav', encodeWav(mix.left, mix.right, mix.rate), {flag:'wx', mode:0o600});
    files.project = fileID(run(['files', 'add', base + '.vmusic']));
    files.wav = fileID(run(['files', 'add', base + '.wav']));
    pin(run, panel, files.project, files.wav, hash);
    return files;
  } catch (error) {
    if (!files.project) throw error;
    throw new Error('Check the session before retrying. Saved project ' + files.project +
      (files.wav ? ', WAV ' + files.wav : '') + '.');
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
}

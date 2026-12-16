// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {check} from '../check.mjs';
import {clipFor} from '../studio/core.mjs';
import {legacyDemos as demos} from '../studio/legacy-demos.mjs';

const cli = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
const {a, b, part} = demos[0];
const brief = ['brief', '-', '--section', '2', '--part', part, '--instruction', 'Lift the answer'];
const propose = ['propose', '-', '--context', 'request.json', '--response', 'take.json'];
const excerpt = ['excerpt', '-', '--start', '5', '--end', '8', '--part', part];
const run = (input, args, cwd) => spawnSync(process.execPath, [cli, ...args], {input, encoding: 'utf8', cwd});

test('the skill proposes an edit against a multiline score and shares four bars from its URL', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'music-edit-'));
  t.after(() => rmSync(cwd, {force: true, recursive: true}));
  const source = a.replaceAll('/', '\n').replaceAll(';', '\n  ');
  const request = run(source, brief, cwd);
  assert.equal(request.status, 0, request.stderr);
  const {example, firstBar, bars} = JSON.parse(request.stdout);
  assert.deepEqual([firstBar, bars, example.section, example.part], [5, 4, 1, part]);
  assert.equal(example.clip, clipFor(a, example));
  assert.doesNotMatch(request.stdout, /drums|tone|Stairs|Landing/);
  writeFileSync(join(cwd, 'request.json'), request.stdout);
  const response = {...example, clip: clipFor(b, example), model: 'example/model-1'};
  const submit = (raw, text = source) => {
    writeFileSync(join(cwd, 'take.json'), raw);
    return run(text, propose, cwd);
  };
  const result = submit(JSON.stringify(response));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^https:\/\/vapor\.town\/music\/v19\./);
  assert.deepEqual(check(result.stdout).performance.events, check(b).performance.events);
  const selected = run(result.stdout, excerpt, cwd);
  assert.equal(selected.status, 0, selected.stderr);
  const {performance: p, warnings} = check(selected.stdout);
  assert.deepEqual(warnings, []);
  assert.deepEqual(p.parts.map(r => r.id), [part]);
  assert.deepEqual(p.sections.map(s => s.bars), [4]);
  assert.equal(p.events.length, check(b).performance.events.filter(e => e.section === 1 && e.part === 0).length);
  assert.equal(submit(JSON.stringify({...response, model: undefined})).stdout, result.stdout);
  for (const invalid of [submit('{'), submit(JSON.stringify(response), b),
    submit(JSON.stringify({...response, part: 'tone'})), submit(JSON.stringify({...response, clip: 'K3;tempo:60'}))]) {
    assert.equal(invalid.status, 1);
    assert.equal(invalid.stdout, '');
  }
  assert.equal(readFileSync(join(cwd, 'request.json'), 'utf8'), request.stdout);
});

test('section and bar numbers are one-based, and bad options cannot broaden a selection', () => {
  const url = 'https://vapor.town/music/v19/p:sine/d:k909/A=chords:C,F;p:K1,3;d:~four/form=A.A';
  const line = run('', ['excerpt', url, '--start', '4', '--end', '4']);
  assert.equal(line.status, 0, line.stderr);
  assert.match(line.stdout, /chords:F;p:K3;d.k:/);
  for (const args of [
    [...brief.slice(0, 3), '0', ...brief.slice(4)], [...brief.slice(0, 3), '5', ...brief.slice(4)],
    [...excerpt, '--part', 'tone'], [...excerpt, '--section', '1'], excerpt.slice(0, 4),
    ['excerpt', '-', '--start', '1.1', '--end', '3'], ['excerpt', '-', '--start', '1', '--end', '3', '--part', ''],
  ]) {
    const error = run(a, args);
    assert.equal(error.status, 1);
    assert.equal(error.stdout, '');
  }
});

test('brief constrains an exact bar range and drum lane, including malformed edges', () => {
  const text='v19/p:tri/d:k909/A=chords:C,F,G,C;p:K1,3;d:~house/form=A.A';
  const args=['brief','-','--section','2','--part','p','--instruction','Hold the last note'];
  const range=['--start','6','--end','7'];
  const req=run(text,[...args,...range]);
  assert.equal(req.status,0,req.stderr);
  const {example}=JSON.parse(req.stdout);
  assert.deepEqual([example.firstBar,example.bars,example.clip],[6,2,'K3,1']);
  const kit=args.with(5,'d');
  const hits=run(text,[...kit,...range,'--lane','s']);
  assert.equal(hits.status,0,hits.stderr);
  assert.equal(JSON.parse(hits.stdout).example.lane,'s');
  for (const invalid of [[...args,'--start','6'],[...args,'--end','7'],[...kit,'--lane','vol'],
    [...args,...range,'--lane','s'],[...args,'--start','4','--end','6'],[...args,...range,...range]]) {
    assert.equal(run(text,invalid).status,1);
  }
});

test('demo lists the listening cues and prints the sketch, published score, or one-clip edit', async () => {
  const {demos: songs} = await import('../studio/demos.mjs');
  const {generate} = await import('../compose/index.mjs');
  const listed = run('', ['demo']);
  assert.equal(listed.status, 0, listed.stderr);
  const entries = JSON.parse(listed.stdout);
  assert.equal(entries.length, songs.length);
  const site = 'https://vapor.town/music/';
  for (const [i, item] of entries.entries()) {
    const song = songs[i];
    assert.equal(item.number, i + 1);
    assert.equal(item.title, song.title);
    assert.equal(item.style, song.style);
    assert.equal(item.cue, song.cue);
    assert.equal(item.url, site + 's/' + song.published);
    assert.equal(item.proposal.section, song.section + 1);
    assert.equal(item.proposal.part, song.part);
  }
  const first = songs[0];
  for (const [args, score] of [
    [['01'], first.a],
    [['1', 'source'], generate({...first.source, instrumental: true})],
    [['1', 'a'], first.a],
    [['1', 'b'], first.b],
    [[String(songs.length), 'b'], songs.at(-1).b],
  ]) {
    const result = run('', ['demo', ...args]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), site + score);
  }
  for (const args of [['0'], [String(songs.length + 1)], ['1.0'], ['2', 'c'], ['--style', 'lofi'], ['1', 'a', 'b']]) {
    const invalid = run('', ['demo', ...args]);
    assert.notEqual(invalid.status, 0);
    assert.equal(invalid.stdout, '');
  }
});

test('a style ID retrieves its listening notes, the matching passage, and a fresh library mix', async () => {
  const {demos} = await import('../studio/demos.mjs');
  const {composeScore} = await import('../studio/composer.mjs');
  const trap = demos.find(d => d.source.style === 'trap');
  const site = 'https://vapor.town/music/';
  const notes = JSON.parse(run('', ['demo', 'trap', 'notes']).stdout);
  const passage = check(trap.a).performance.sections[trap.section];
  assert.equal(notes.production, trap.production);
  assert.equal(notes.url, site + 's/' + trap.published);
  assert.deepEqual(notes.passage, {name: passage.name, seconds: passage.start,
    start: passage.startBar + 1, end: passage.startBar + passage.bars});
  assert.equal(run('', ['demo', 'trap', 'b']).stdout.trim(), site + trap.b);
  const fresh = run('', ['produce', '--style', 'trap', '--seed', '7']);
  assert.equal(fresh.stdout.trim(), site + composeScore({style: 'trap', seed: 7, mix: true}));
  for (const args of [[], ['--style', 'unknown'], ['--style', 'trap', '--seed', ' '],
    ['--style', 'trap', '--seed', '-2'], ['--style', 'trap', '--with', 'ambient'],
    ['--style', 'trap', '--style', 'jazz'], ['--style', 'trap', '7']]) {
    const invalid = run('', ['produce', ...args]);
    assert.notEqual(invalid.status, 0);
    assert.equal(invalid.stdout, '');
  }
});

test('the listening highlight can lead into the editable phrase across a tempo change', () => {
  const notes = JSON.parse(run('', ['demo', 'cinematic', 'notes']).stdout);
  const score = run('', ['demo', 'cinematic']).stdout.trim();
  const {sections} = check(score).performance;
  const shelf = sections.find(s => s.name === 'Shelf');
  const seconds = shelf.end - 2 * shelf.beatsPerBar * 60 / shelf.tempo;
  assert.equal(notes.highlight.bar, 35);
  assert.ok(Math.abs(notes.highlight.seconds - seconds) < 1e-6);
  assert.equal(notes.passage.name, 'Summit');
  assert.equal(notes.passage.start, 37);
  assert.equal(notes.proposal.part, 'horn');
});

test('a whole snare lane includes every repetition and accepts its full-length reply', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'drum-edit-'));
  t.after(() => rmSync(cwd, {force: true, recursive: true}));
  const score = 'v19/d:k909/A=bars:4;d:~rock/form=A.A';
  const request = run(score, ['brief','-','--section','2','--part','d','--lane','s','--instruction','Less snare'], cwd);
  assert.equal(request.status, 0, request.stderr);
  const {example} = JSON.parse(request.stdout);
  assert.deepEqual([example.version,example.firstBar,example.bars,example.clip.split(',').length],[2,5,4,4]);
  writeFileSync(join(cwd, 'request.json'), request.stdout);
  writeFileSync(join(cwd, 'take.json'), JSON.stringify({...example,clip:'x,x,x,x'}));
  const reply = run(score, propose, cwd);
  assert.equal(reply.status, 0, reply.stderr);
  const snare = {part:'d',section:1,lane:'s'};
  assert.equal(clipFor(reply.stdout.trim().slice('https://vapor.town/music/'.length),snare),'x,x,x,x');
});

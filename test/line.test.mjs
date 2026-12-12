// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {perform, parseTrack} from '../track/index.mjs';

function line(input, part = 'lead') {
  return spawnSync(process.execPath, [fileURLToPath(new URL('../voice/line.mjs', import.meta.url)), part],
    {input, encoding: 'utf8'});
}

test('the offline singer reads the performed times, words, and sound settings', () => {
  const score = 'v19.Night/tempo=156/swing=56/lead:emma.words=moon,beam.port70.formant2/A=chords:F;lead:1p2...13./B=A;lead.words:day;lead.bend:-3;tempo:130/form=B.A';
  const {stdout, stderr, status} = line(score.replaceAll('/', '\n'));
  assert.equal(status, 0, stderr);
  const {seconds, notes} = JSON.parse(stdout), p = perform(parseTrack(score));
  assert.equal(seconds, p.seconds);
  assert.deepEqual(notes.map(n => n.word), ['day', 'day', 'day', 'day', 'moon', 'beam', 'moon', 'beam']);
  assert.deepEqual(notes.map(n => n.t), p.events.map(e => e.t));
  assert.equal(notes[1].glideFrom, notes[0].pitch);
  assert.equal(notes[1].glide, .07);
  assert.equal(notes[0].formant, 2);
  assert.equal(notes[0].bend, -3);
  assert.equal(notes.at(-1).bend, 0);
});

test('the phrase singer asks for a monophonic part and leaves reverse chops to the bank', () => {
  for (const [text, message] of [['piano/A=lead:x', /emma/], ['emma/A=lead:1+3', /harmony/],
    ['emma.strum84/A=lead:1+3---', /harmony/],
    ['emma/A=lead:.', /no notes/], ['emma.flip100/A=lead:1', /reversed/]]) {
    const result = line('v19.Text/lead:' + text);
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
  }
});

test('the command line lists the stock words and reads a multiline vocal score over stdin', () => {
  const cli = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
  const words = spawnSync(process.execPath, [cli, 'list', 'words'], {encoding: 'utf8'});
  assert.equal(words.status, 0, words.stderr);
  assert.ok(words.stdout.trim().split(' ').includes('night'));
  const input = 'v19.Night\nlead:emma.words=night\nA=chords:C\n  lead:1---\n';
  const result = spawnSync(process.execPath, [cli, 'check', '-'], {input, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /lead=emma/);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {localPath, recording, stageOutput, writeNew} from '../bin/media-io.mjs';
import {floatWav} from '../bin/stems.mjs';
import {readRecording} from '../samples/files.mjs';

const signal = new AbortController().signal;

async function workspace(t) {
  const directory = await mkdtemp(join(tmpdir(), 'recording-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  return directory;
}

test('a LAME gapless tag trims the last MP3 frame on the same clock as a WAV', async t => {
  const dir = await workspace(t);
  const run = (...args) => spawnSync('ffmpeg', ['-hide_banner','-nostdin','-v','error',...args],
    {cwd:dir,encoding:'utf8',timeout:10000});
  if (!run('-encoders').stdout?.includes('libmp3lame')) return t.skip('Requires FFmpeg with libmp3lame');
  const rate = 44100;
  const left = Float32Array.from({length: 2*rate}, (_,i) => .3*Math.sin(2*Math.PI*440*i/rate));
  await writeNew(join(dir,'line.wav'),floatWav({rate,left,right:left}));
  const encoded = run('-i','line.wav','-c:a','libmp3lame','line.mp3');
  assert.equal(encoded.status,0,encoded.stderr);
  const {input} = await recording(join(dir,'line.mp3'),dir,signal,0);
  assert.equal(input.frames,left.length);
  assert.deepEqual((await readdir(dir)).sort(), ['line.mp3','line.wav']);
  // Raw MPEG-1, MPEG-2, and MPEG-2.5 Layer III, without an ID3 header.
  for (const hz of [44100,22050,11025]) {
    const name = hz + '.mp3';
    const raw = run('-i','line.wav','-ar',String(hz),'-map_metadata','-1',
      '-id3v2_version','0','-write_id3v1','0','-c:a','libmp3lame',name);
    assert.equal(raw.status,0,raw.stderr);
    const file = join(dir,name);
    assert.equal((await readFile(file))[0],0xff);
    const {input: decoded} = await recording(file,dir,signal,0);
    assert.equal(decoded.format,'mp3');
    assert.equal(decoded.frames,left.length);
  }
});

test('local recordings reject remote paths, links, directories, excess bytes, and malformed samples', async t => {
  const dir = await workspace(t);
  for (const value of [' ', '//host/take', '\\\\host\\take', 'http://host', 'file:/take', 'song\n.wav', 'a'.repeat(4097)])
    assert.throws(() => localPath(value), /local/);
  const path = join(dir, 'bad.wav'), left = Float32Array.from([0, NaN, 1]);
  const wav = floatWav({left, right: left, rate: 8000});
  await writeNew(path, wav);
  await assert.rejects(readRecording(dir), /regular/);
  await assert.rejects(readRecording(path, wav.length - 1), /smaller/);
  await assert.rejects(recording(path, dir, signal, 0), /finite/);
  const list = join(dir, 'music.m3u8');
  await writeNew(list, '#EXTM3U\nhttps://example.org/music.wav\n');
  await assert.rejects(recording(list, dir, signal, 0), /Use WAV/);
  if (process.platform !== 'win32') {
    const link = join(dir, 'linked.wav');
    await symlink(path, link);
    await assert.rejects(readRecording(link), /symbolic link/);
    await assert.rejects(stageOutput(link, signal, assert.fail), /in use/);
    assert.deepEqual(await readFile(path), wav);
  }
});

test('a concurrent output directory wins and interrupted analysis leaves no partial take', async t => {
  const dir = await workspace(t);
  const out = join(dir, 'result');
  await assert.rejects(stageOutput(out, signal, async stage => {
    await writeNew(join(stage, 'notes.json'), 'generated');
    await mkdir(out);
    await writeFile(join(out, 'notes.json'), 'other take', {flag: 'wx'});
    return {files: ['notes.json']};
  }), {code: 'EEXIST'});
  assert.equal(await readFile(join(out, 'notes.json'), 'utf8'), 'other take');
  const stop = new AbortController();
  await assert.rejects(stageOutput(join(dir, 'stopped'), stop.signal, async stage => {
    await writeNew(join(stage, 'notes.mid'), 'partial');
    stop.abort();
    return {files: ['notes.mid']};
  }), {name: 'AbortError'});
  await assert.rejects(stageOutput(join(dir, 'missing'), signal, async stage => {
    await writeNew(join(stage, 'part.wav'), 'unused');
    return {files: ['part.wav', 'absent.json']};
  }), {code: 'ENOENT'});
  assert.deepEqual(await readdir(dir), ['result']);
});

test('only declared files reach a private take directory', async t => {
  const dir = await workspace(t), out = join(dir, 'take');
  await stageOutput(out, signal, async stage => {
    await writeFile(join(stage, 'input.wav'), 'working copy');
    await writeFile(join(stage, 'notes.mid'), 'output');
    return {files: ['notes.mid']};
  });
  assert.deepEqual(await readdir(dir), ['take']);
  assert.deepEqual(await readdir(out), ['notes.mid']);
  if (process.platform !== 'win32') {
    assert.equal((await lstat(out)).mode & 0o777, 0o700);
    assert.equal((await lstat(join(out, 'notes.mid'))).mode & 0o777, 0o600);
  }
});

test('cancelling while the final index is being linked withdraws the incomplete output', async t => {
  const dir = await workspace(t), stop = new AbortController();
  // Queue cancellation on entry to the last asynchronous copy.
  let calls = 0;
  const signal = {throwIfAborted() {
    stop.signal.throwIfAborted();
    if (++calls === 3) queueMicrotask(() => stop.abort());
  }};
  await assert.rejects(stageOutput(join(dir,'result'),signal,async stage => {
    await writeNew(join(stage,'notes.mid'),'take');
    await writeNew(join(stage,'notes.json'),'index');
    return {files:['notes.mid','notes.json']};
  }),{name:'AbortError'});
  assert.deepEqual(await readdir(dir),[]);
});

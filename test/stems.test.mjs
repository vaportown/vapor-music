// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {check, createVoiceBank, renderAll, renderStems} from 'vapor-music';
import {bank} from './voice-fixture.mjs';
import {createMaster} from '../audio/fx.mjs';
import {settings} from '../audio/describe.mjs';
import {stemDestination, writeStems} from '../bin/stems.mjs';

test('unity stems and shared returns reconstruct the input to the master through scene edits', () => {
  const score = 'v19.Parts/tempo=165/human=0/master=glue60.sat35.pump75.gain5/space=plate/echo=8.fb60/cloud=size90' +
    '/d:kimpact/fx:filament.pan-50.duck85.dly45.grain20/vox:emma.words=mine,you.rev50.pan30' +
    '/A=chords:Gm;d:~four;fx:1-3-p51--7;vox:5---3---;into:chop6' +
    '/B=A;fx.vol:-8~0;into:rise.brake/C=A;into:cut/D=A;into:fade';
  const voiceBank = createVoiceBank({...bank, samples: {mine: bank.samples.stay, you: bank.samples.light}});
  const {performance, warnings} = check(score, {voiceBank});
  assert.deepEqual(warnings, []);
  const options = {rate: 16000, tail: .3, voiceBank};
  const mix = renderStems(performance, options), reference = renderAll(performance, options);
  assert.deepEqual(mix.left, reference.left);
  assert.deepEqual(mix.right, reference.right);
  assert.deepEqual([...mix.stems.keys()], ['d', 'fx', 'vox', '@fx']);
  const left = new Float32Array(mix.left.length), right = new Float32Array(mix.right.length);
  const silence = Math.round((performance.sections[2].end - .1) * mix.rate);
  for (const stem of [...mix.stems.values(), mix.returns]) {
    assert.equal(stem.rate, options.rate);
    assert.equal(stem.left.length, left.length);
    assert.equal(stem.right.length, right.length);
    assert.ok(stem.left.some(x => Math.abs(x) > .001));
    assert.equal(Math.abs(stem.left[silence]), 0);
    assert.equal(Math.abs(stem.right.at(-1)), 0);
    for (let i = 0; i < left.length; i++) { left[i] += stem.left[i]; right[i] += stem.right[i]; }
  }
  const kicks = performance.events.filter(e => e.lane === 'k').map(e => e.t);
  const master = createMaster(mix.rate, settings(performance.track.master));
  const flush = channel => {
    const padded = new Float32Array(channel.length + master.latency);
    padded.set(channel);
    return padded;
  };
  const l = flush(left), r = flush(right);
  master.process(l, r, l.length, {time: 0, kicks, secondsPerBeat: 60 / 165});
  let error = 0;
  for (let i = 0; i < left.length; i++)
    error = Math.max(error, Math.abs(l[i + master.latency] - mix.left[i]), Math.abs(r[i + master.latency] - mix.right[i]));
  assert.ok(error < 1e-5, 'maximum difference after mastering ' + error);
});

test('part inserts, pan, and kick ducking print to the dry tracks with silent returns and unused parts', () => {
  const text = 'v19.Dry/human=0/tempo=120/d:kimpact.rev0/tone:sub.pan-100.duck90.rev0/idle:sub/A=chords:C;d.k:..x.;tone:1';
  const {performance} = check(text);
  const {stems, returns} = renderStems(performance, {rate: 16000, tail: 0});
  const {left, right} = stems.get('tone');
  const peak = from => Math.max(...left.subarray(from, from + 800));
  assert.ok(peak(16800) < .35 * peak(14400));
  for (const channel of [right, returns.left, returns.right, stems.get('idle').left])
    assert.ok(channel.every(x => Math.abs(x) < 1e-6));
});

test('reject partial mixes and oversized buffers before allocating stems', () => {
  const {performance} = check('v19.Cap/b:sub/A=chords:G;b:1');
  for (const options of [{solo: 0}, {from: .1}, {rate: 0}, {rate: 48000.5}, {tail: -1}, {tail: NaN}])
    assert.throws(() => renderStems(performance, options), RangeError);
  assert.throws(() => renderStems(performance, {rate: 96000, tail: 1800}), /1 GiB/);
});

test('a second WAV or MIDI export leaves the first take intact', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vapor-takes-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const bin = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
  const score = 'v19.Test/tempo=240/meter=1.16/a:sub/A=chords:C;a:1';
  for (const [file, ...args] of [
    ['music.wav','render',score],
    ['music.mid','midi',score],
    ['first.mid','midi','--seed','17','--out','first.mid'],
  ]) {
    const full = join(dir,file);
    await writeFile(full,'first take');
    const result = spawnSync(process.execPath,[bin,...args],{cwd:dir,encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/unused/);
    assert.equal(await readFile(full,'utf8'),'first take');
  }
});

test('CLI exports stereo float WAVs with distinct names and refuses to overwrite a take', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vapor-stems-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const bin = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
  const score = 'v19.Stem/tempo=300/meter=1.16/aa:sub/aA:saw/A=chords:C;aa:1;aA:3';
  const cli = (...args) => spawnSync(process.execPath, [bin, 'render', score, '--stems', 'take', ...args], {cwd: dir, encoding: 'utf8'});
  assert.equal(cli('--rate', '45000').status, 1);
  assert.deepEqual(await readdir(dir), []);
  const result = cli('--rate', '48000');
  assert.equal(result.status, 0, result.stderr);
  const take = join(dir, 'take');
  assert.deepEqual((await readdir(take)).sort(), ['00-returns.wav', '01-aa.wav', '02-aA.wav', 'mix.wav']);
  const mix = await readFile(join(take, 'mix.wav'));
  assert.equal(mix.readUInt32LE(24), 48000);
  assert.equal(mix.readUInt16LE(34), 16);
  const wav = await readFile(join(take, '01-aa.wav'));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.readUInt16LE(20), 3);
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 48000);
  assert.equal(wav.readUInt16LE(34), 32);
  const data = wav.indexOf('data') + 8;
  assert.equal(wav.length - data, (mix.length - 44) * 2);
  const dry = renderStems(check(score).performance, {rate: 48000}).stems.get('aa');
  for (let i = 0; i < dry.left.length; i += 113) {
    assert.equal(wav.readFloatLE(data + 8 * i), dry.left[i]);
    assert.equal(wav.readFloatLE(data + 8 * i + 4), dry.right[i]);
  }
  await writeFile(join(take, 'mix.wav'), 'preserve');
  assert.equal(cli().status, 1);
  assert.equal(await readFile(join(take, 'mix.wav'), 'utf8'), 'preserve');
});

test('float tracks preserve headroom and every stem export uses exclusive writes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vapor-headroom-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const audio = {left: Float32Array.of(1.5), right: Float32Array.of(-1.25), rate: 96000};
  const mix = {...audio, stems: new Map([['lead', audio]]), returns: audio};
  const target = join(dir, 'take'), reference = join(dir, 'mix.wav');
  const collision = await stemDestination(target, join(target, '01-LEAD.wav'));
  await assert.rejects(writeStems(mix, collision), /--out/);
  const destination = await stemDestination(target, reference);
  await writeStems(mix, destination);
  const wav = await readFile(join(target, '01-lead.wav'));
  assert.equal(wav.readFloatLE(wav.length - 8), 1.5);
  assert.equal(wav.readFloatLE(wav.length - 4), -1.25);
  const next = join(dir, 'new');
  await assert.rejects(stemDestination(next, reference), /already exists/);
  const race = await stemDestination(next, join(dir, 'new.wav'));
  await writeFile(race.out, 'preserve');
  await assert.rejects(writeStems(mix, race), {code: 'EEXIST'});
  assert.equal(await readFile(race.out, 'utf8'), 'preserve');
});

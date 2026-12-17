// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {check, renderAll} from '../index.mjs';
import {createSamplePack, pinSamplePack, readSamplePack, takeHash} from '../samples/index.mjs';
import {readManifest} from '../samples/files.mjs';
import {checkSize, decodeWav, maxBytes} from '../samples/wav.mjs';

const rate = 8000;
const name = 'Dry 01.wav';
const pack = binding => ({version: 1, parts: {vox: binding}});
const cut = params => pack({slices: {go: {file: name, ...params}}});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function chunk(id, bytes, pad = true) {
  const data = Buffer.alloc(8 + bytes.length + (pad ? bytes.length % 2 : 0));
  data.write(id);
  data.writeUInt32LE(bytes.length, 4);
  bytes.copy(data, 8);
  return data;
}

function wave(...chunks) {
  return chunk('RIFF', Buffer.concat([Buffer.from('WAVE'), ...chunks]), false);
}

function wav(left, {right, float = false, bits = 16, ext = false, pad = true} = {}) {
  const bytes = bits / 8, channels = right ? 2 : 1, stride = bytes * channels;
  const data = Buffer.alloc(left.length * stride), fmt = Buffer.alloc(ext ? 40 : float ? 18 : 16);
  const tag = float ? 3 : 1;
  fmt.writeUInt16LE(ext ? 0xfffe : tag);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE(rate * stride, 8);
  fmt.writeUInt16LE(stride, 12);
  fmt.writeUInt16LE(bits, 14);
  if (ext) {
    fmt.writeUInt16LE(22, 16);
    fmt.writeUInt16LE(bits, 18);
    fmt.writeUInt32LE(right ? 3 : 4, 20);
    fmt.writeUInt32LE(tag, 24);
    fmt.write('00001000800000aa00389b71', 28, 'hex');
  }
  for (let i = 0; i < left.length; i++) {
    for (let c = 0; c < channels; c++) {
      const at = i * stride + c * bytes, v = (c ? right : left)[i];
      if (float) data.writeFloatLE(v, at);
      else data.writeIntLE(v * 2 ** (bits - 1), at, bytes);
    }
  }
  return wave(chunk('fmt ', fmt), chunk('JUNK', Buffer.of(1, 2, 3)), chunk('data', data, pad));
}

async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'vapor-samples-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  return dir;
}

test('WAV decoding preserves stereo, odd 24-bit Python takes, and float headroom', () => {
  const left = Float32Array.of(-1, -.5, 0, .875, .25);
  for (const bits of [16, 24, 32]) for (const ext of [false, true]) {
    for (const right of [undefined, left.slice().reverse()]) {
      assert.deepEqual(decodeWav(wav(left, {right, ext, bits, pad: false})), {left, right, rate});
    }
  }
  const high = Float32Array.of(1.25, -.25, -1.5, 0);
  for (const ext of [false, true])
    assert.deepEqual(decodeWav(wav(high, {float: true, bits: 32, ext})).left, high);
});

test('reject partial, ambiguous, oversized, and non-finite WAV data before rendering', () => {
  const source = wav([.25, -.5, .125, 0]);
  for (let i = 0; i < source.length; i++) {
    const partial = Buffer.from(source.subarray(0, i));
    if (i >= 8) partial.writeUInt32LE(i - 8, 4);
    assert.throws(() => decodeWav(partial), RangeError);
  }
  for (const [at, value] of [[0, 0], [4, 0], [8, 0], [16, 0xff], [20, 2], [22, 3], [25, 0], [28, 8],
    [32, 1], [34, 8], [52, 7], [52, 0xff]]) {
    const damaged = Buffer.from(source);
    damaged[at] = value;
    assert.throws(() => decodeWav(damaged), RangeError, 'offset ' + at);
  }
  const fmt = source.subarray(12, 36), data = source.subarray(48);
  for (const bytes of [wave(data, fmt), wave(fmt, fmt, data), wave(fmt, data, data), wav([])])
    assert.throws(() => decodeWav(bytes), RangeError);
  for (const value of [Infinity, NaN, -1e30])
    assert.throws(() => decodeWav(wav([value], {float: true, bits: 32})), /finite/);
  const ext = wav([1 / 16], {bits: 24, ext: true});
  ext[59] ^= 1;
  assert.throws(() => decodeWav(ext), /format/);
  assert.throws(() => decodeWav(wave(Buffer.alloc(4097 * 8))), /chunk table/);
  assert.throws(() => decodeWav(source, 15), /256 MiB/);
  assert.throws(() => checkSize(rate, rate * 1800 + 1, 1, maxBytes), /30 minutes/);
  assert.throws(() => checkSize(96000, maxBytes / 8 + 1, 2, maxBytes), /256 MiB/);
});

test('accept only named sibling WAVs and explicit sample settings', () => {
  const files = new Map([[name, {rate, left: new Float32Array(rate)}]]);
  for (const take of ['../lead.wav', '/lead.wav', 'a/b.wav', 'a\\b.wav', 'file:lead.wav', 'https://x/a.wav',
    'NUL.wav', 'COM1.wav', 'a\u0000.wav', 'a.wav.js', 'a%2fb.wav', 'a'.repeat(125) + '.wav', {}, null])
    assert.throws(() => createSamplePack(pack({take}), files), /filename/);
  for (const manifest of [null, [], {}, {...cut(), version: 2}, {...cut(), run: 'bad'}, {version: 1, parts: {}},
    {version: 1, parts: {Bad: {take: name}}}, pack({take: name, slices: {}}), pack({take: name, hash: 'a'}),
    pack({slices: {}}), pack({slices: {a2: {file: name}}}), pack({take: 'missing.wav'}),
    {...cut(), sha256: {[name]: '0'.repeat(64)}}, ...[{start: -1}, {start: null}, {start: .4, end: .4},
      {end: .0001}, {end: 1.00001}, {end: Infinity}, {end: null}, {root: 1.5}, {root: 128}, {root: -1},
      {reverse: 1}, {gain: NaN}, {gain: -1}, {gain: 4.1}, {source: name}].map(cut)])
    assert.throws(() => createSamplePack(manifest, files), RangeError);
  assert.doesNotThrow(() => createSamplePack(cut({gain: 0, root: 0, end: 4 / rate, reverse: true}), files));
  assert.doesNotThrow(() => createSamplePack(pack({slices: {constructor: {file: name}}}), files));
  assert.throws(() => createSamplePack(cut(), new Map([[name, {rate, left: new Float32Array(30 * rate + 1)}]])), /30 seconds/);
});

test('reject invalid PCM, unequal channels, and excessive pack counts', () => {
  const audio = {rate, left: new Float32Array(8)};
  for (const invalid of [{rate: 7999}, {rate: 96001}, {rate: 48000.1}, {left: [0]}, {right: new Float32Array(4)},
    {left: new Float32Array()}, {left: Float32Array.of(NaN)}, {left: Float32Array.of(Infinity)}, {right: null}])
    assert.throws(() => createSamplePack(pack({take: name}), new Map([[name, {...audio, ...invalid}]])), RangeError);
  const many = (n, fn) => Object.fromEntries(Array.from({length: n}, (_, i) => {
    const id = (i + 1).toString(2).replaceAll('0', 'a').replaceAll('1', 'b');
    return [id, fn(i)];
  }));
  const files = new Map([[name, audio]]);
  assert.throws(() => createSamplePack({version: 1, parts: many(65, () => ({take: name}))}, files), /64 parts/);
  assert.throws(() => createSamplePack(pack({slices: many(1025, () => ({file: name}))}), files), /1024/);
  assert.throws(() => createSamplePack(pack({slices: many(65, i => ({file: i + '.wav'}))}), files), /64 WAV/);
});

test('an explicit pack rejects symlinks, directories, invalid JSON, and partial or stale file digests', async t => {
  const dir = await folder(t), json = join(dir, 'parts.json'), bytes = wav([.5, .25, .125, 0]);
  await writeFile(join(dir, name), bytes);
  const read = async content => {
    await writeFile(json, typeof content === 'object' ? JSON.stringify(content) : content);
    return readSamplePack(json);
  };
  await assert.rejects(read('{'), /JSON/);
  await assert.rejects(read(' '.repeat(1024 ** 2 + 1)), /1 MiB/);
  await assert.rejects(read({...cut(), sha256: {}}), /all referenced/);
  await assert.rejects(read({...cut(), sha256: {[name]: sha(bytes), 'other.wav': sha(bytes)}}), /unused/);
  await assert.rejects(read({...cut(), sha256: {[name]: sha('other')}}), /SHA-256 mismatch/);
  await assert.rejects(read(pack({take: '../outside.wav'})), /filename/);
  await mkdir(join(dir, 'folder.wav'));
  await assert.rejects(read(pack({take: 'folder.wav'})), /regular file/);
  await symlink(name, join(dir, 'link.wav'));
  await assert.rejects(read(pack({take: 'link.wav'})), /symbolic link/);
  await symlink('parts.json', join(dir, 'alias.json'));
  await assert.rejects(readSamplePack(join(dir, 'alias.json')), /symbolic link/);
  await assert.rejects(readSamplePack('https://example.com/pack.json'), /local/);
  await assert.rejects(readSamplePack('file:pack.json'), /local/);
  await assert.doesNotReject(read({...cut(), sha256: {[name]: sha(bytes)}}));
});

test('replacing the pack directory between manifest and audio reads stops the load', async t => {
  const dir = await folder(t), packDir = join(dir, 'pack'), json = join(packDir, 'parts.json');
  await mkdir(packDir);
  await writeFile(json, JSON.stringify(cut()));
  const {load} = await readManifest(json);
  await rename(packDir, join(dir, 'old'));
  await mkdir(packDir);
  await writeFile(join(packDir, name), wav([.5, .25, .125, 0]));
  await assert.rejects(load(name), /directory changed/);
});

test('pinning snapshots the manifest and hashes each complete WAV once without writing a file', async t => {
  const dir = await folder(t), dry = wav([.25, -.5, .125, 0]), alt = Buffer.from(dry);
  alt[44] ^= 1; // Same PCM, different JUNK metadata.
  await writeFile(join(dir, name), dry);
  await writeFile(join(dir, 'Alt.wav'), alt);
  const manifest = {version: 1, parts: {
    lead: {take: name, hash: sha('performance')},
    bits: {slices: {go: {file: name}, up: {file: 'Alt.wav', reverse: true}}}
  }};
  const original = structuredClone(manifest);
  const pending = pinSamplePack(manifest, dir);
  manifest.parts.bits.slices.go.file = 'other.wav';
  const pinned = await pending;
  assert.deepEqual(pinned, {...original, sha256: {[name]: sha(dry), 'Alt.wav': sha(alt)}});
  assert.deepEqual(await pinSamplePack(pinned, dir), pinned);
  assert.deepEqual((await readdir(dir)).sort(), ['Alt.wav', name]);
  const json = join(dir, 'pack.json');
  await writeFile(json, JSON.stringify(pinned));
  await assert.doesNotReject(readSamplePack(json));
  await writeFile(join(dir, name), alt);
  await assert.rejects(pinSamplePack(pinned, dir), /SHA-256 mismatch/);
  await assert.rejects(readSamplePack(json), /SHA-256 mismatch/);
});

test('pinning rejects malformed bindings, files, and out-of-bounds cuts', async t => {
  const dir = await folder(t);
  await assert.rejects(pinSamplePack(cut(), 'https://example.com/pack'), /local/);
  await assert.rejects(pinSamplePack(pack({take: '../outside.wav'}), dir), /filename/);
  await assert.rejects(pinSamplePack(pack({take: name, hash: 'bad'}), dir), /hexadecimal/);
  await assert.rejects(pinSamplePack({...cut(), sha256: {}}, dir), /all referenced/);
  await assert.rejects(pinSamplePack(cut(), dir), /Cannot read/);
  await writeFile(join(dir, name), 'broken');
  await assert.rejects(pinSamplePack(cut(), dir), /RIFF/);
  await writeFile(join(dir, name), wav([.25, -.5, .125, 0]));
  await assert.rejects(pinSamplePack(cut({end: 1}), dir), /within/);
  await symlink(name, join(dir, 'alias.wav'));
  await assert.rejects(pinSamplePack(pack({take: 'alias.wav'}), dir), /symbolic link/);
});

const score = 'v19.Take/tempo=120/human=0/vox:emma.words=go,home.port90/d:k808/A=chords:Em;vox:.1p5-;d.k:x.../B=A;vox.formant:2';
const performanceOf = text => check(text).performance;

test('a take hash follows its performed notes and singer settings across mix changes', () => {
  const hash = text => takeHash(performanceOf(text), 'vox');
  const expected = hash(score);
  assert.match(expected, /^[a-f0-9]{64}$/);
  assert.throws(() => takeHash(performanceOf(score), 'missing'), /part/);
  for (const change of [score.replace('Take', 'Rename'), score.replace('port90', 'port90.pan50.vol-6.rev20'),
    score + ';vox.pan:50;vox.vol:-7;vox.lp:1800', score.replace('x...', 'xxxx')])
    assert.equal(hash(change), expected, change);
  for (const change of [score.replace('120', '125'), score.replace('home', 'moon'), score.replace('p5', '5'),
    score.replace('.1p5-', '.2p5-'), score.replace('port90', 'port24'), score.replace('formant:2', 'formant:3'),
    score + ';vox.vel:70', score + ';vox.lag:10', score + ';vox.vib:5', score + ';vox.bend:-2', score + '/form=A'])
    assert.notEqual(hash(change), expected, change);
});

test('disk and caller PCM match after a source edit, and a mismatched take fails before playback', async t => {
  const dir = await folder(t), json = join(dir, 'pack.json');
  const performance = performanceOf(score), hash = takeHash(performance, 'vox');
  const left = Float32Array.from({length: rate * performance.seconds}, (_, i) => (i % 48 - 24) / 128);
  const bytes = wav(left, {bits: 24});
  const manifest = pack({take: name, hash});
  await writeFile(join(dir, name), bytes);
  await writeFile(json, JSON.stringify({...manifest, sha256: {[name]: sha(bytes)}}));
  const disk = await readSamplePack(json);
  const memory = createSamplePack(manifest, new Map([[name, {left, rate}]]));
  await writeFile(join(dir, name), 'changed');
  left.fill(0);
  manifest.parts.vox.hash = sha('changed');
  const render = samples => renderAll(performance, {samples, rate, tail: 0}).left;
  const output = render(disk);
  assert.deepEqual(render(memory), output);
  assert.notDeepEqual(render(undefined), output);
  assert.throws(() => renderAll(performanceOf(score.replace('go', 'hi')), {samples: memory, rate}), /changed/);
});

test('a pinned violin take survives a revision of the built-in vibrato', () => {
  const melody = 'v19.Song/tempo=120/human=0/seed=3/a:violin/A=chords:C;a:A4-';
  const hash = '80100498758168b8495fc2f2b3936beff0a6ea19f9c0bc48b50975d979189aac';
  const left = new Float32Array(2 * rate).fill(.15);
  const samples = createSamplePack({version:1, parts:{a:{take:name, hash}}}, new Map([[name,{left, rate}]]));
  const play = text => renderAll(performanceOf(text), {samples, rate, tail:0});
  for (const text of [melody, melody.replace('violin','violin.pan30'), melody + ';a.vib:22']) {
    assert.equal(takeHash(performanceOf(text), 'a'), hash);
    assert.ok(play(text).left.some(v => Math.abs(v) > .001));
  }
  for (const text of [melody.replace('A4-', 'B4-'), melody + ';a.vib:0', melody.replace('violin','violin.vib17')])
    assert.throws(() => play(text), /changed/);
});

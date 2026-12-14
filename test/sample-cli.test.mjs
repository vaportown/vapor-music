// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {encodeWav} from '../index.mjs';

const cli = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
const text = 'v19.Ink/tempo=120/key=Am/human=0/auto=off/lead:emma.words=go,blue,go.gate92/bits:emma.words=blue,go/A=chords:Am;lead:K.13-1---;bits:K..5.7...';
function folder(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'vapor-samples-'));
  t.after(() => rmSync(cwd, {force: true, recursive: true}));
  const tone = Float32Array.from({length: 48000}, (_, i) => Math.sin(2 * Math.PI * 246 * i / 24000) * .15);
  const wav = encodeWav(tone, tone, 24000);
  writeFileSync(join(cwd, 'line.wav'), wav);
  function run(command, ...args) {
    return spawnSync(process.execPath, [cli, command, ...args], {cwd, input: text, encoding: 'utf8'});
  }
  return {cwd, run, wav};
}

test('pack cuts the longest sung occurrence per word, pins bytes and notes and renders from stdin', t => {
  const {cwd, run, wav} = folder(t);
  const packed = run('pack', '-', '--take', 'lead=line.wav', '--chop', 'bits=lead');
  assert.equal(packed.status, 0, packed.stderr);
  const json = JSON.parse(packed.stdout);
  assert.equal(json.version, 1);
  assert.equal(json.sha256['line.wav'], createHash('sha256').update(wav).digest('hex'));
  assert.match(json.parts.lead.hash, /^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(json.parts.bits.slices).sort(), ['blue', 'go']);
  assert.ok(json.parts.bits.slices.go.start > .84);
  assert.ok(json.parts.bits.slices.blue.start < .51);
  assert.equal(json.parts.bits.slices.blue.root, json.parts.bits.slices.go.root + 3);
  writeFileSync(join(cwd, 'pack.json'), packed.stdout);
  const check = run('check', '-', '--samples', 'pack.json');
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /LUFS/);
  assert.notEqual(run('render', '-', '--samples', 'pack.json', '--out', 'line.wav').status, 0);
  assert.deepEqual(readFileSync(join(cwd, 'line.wav')), Buffer.from(wav));
  const print = run('render', '-', '--samples', 'pack.json', '--rate', '48000', '--stems', 'stems');
  assert.equal(print.status, 0, print.stderr);
  const sample = readFileSync(join(cwd, 'stems', 'mix.wav'));
  assert.equal(sample.readUInt32LE(24), 48000);
  assert.equal(run('render', '-', '--out', 'synth.wav', '--rate', '48000').status, 0);
  assert.notDeepEqual(sample, readFileSync(join(cwd, 'synth.wav')));
  const changed = run('check', text.replace('120', '121'), '--samples', 'pack.json');
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /lead/);
  writeFileSync(join(cwd, 'line.wav'), wav.subarray(0, 500));
  assert.notEqual(run('render', '-', '--samples', 'pack.json', '--out', 'bad.wav').status, 0);
  assert.throws(() => readFileSync(join(cwd, 'bad.wav')), {code: 'ENOENT'});
});

test('the downloaded skill packs, checks, and exports the mix with the same inputs', t => {
  const skill = readFileSync(new URL('../skill/SKILL.md', import.meta.url), 'utf8');
  const commands = [
    ['pack', '-', '--take', 'lead=line.wav', '--chop', 'bits=lead'],
    ['check', '-', '--samples', 'pack.json'],
    ['render', '-', '--samples', 'pack.json', '--stems', 'mix'],
  ];
  // Compare the documented pipeline with fixed arguments. Never execute prose.
  const lines = commands.map(args => 'vapor-music ' + args.join(' ') + ' < song.txt');
  lines[0] += ' > pack.json';
  assert.ok(skill.includes(lines.join('\n')));
  const {run, cwd, wav} = folder(t);
  const packed = run(...commands[0]);
  assert.equal(packed.status, 0, packed.stderr);
  writeFileSync(join(cwd, 'pack.json'), packed.stdout);
  for (const args of commands.slice(1)) {
    const output = run(...args);
    assert.equal(output.status, 0, output.stderr);
    assert.doesNotMatch(output.stdout, /warning:/);
  }
  const mix = readFileSync(join(cwd, 'mix/mix.wav'));
  assert.equal(mix.readUInt32LE(24), 44100);
  assert.equal(mix.readUInt16LE(22), 2);
  assert.ok(mix.length > 44);
  assert.notEqual(run(...commands[2]).status, 0);
  assert.deepEqual(readFileSync(join(cwd, 'mix/mix.wav')), mix);
  assert.deepEqual(readFileSync(join(cwd, 'line.wav')), Buffer.from(wav));
});

test('pack rejects invalid assignments, ambiguous sources, and absent words without emitting a draft', t => {
  const {run} = folder(t);
  for (const args of [[], ['--take', 'lead'], ['--take', 'other=line.wav'], ['--take', 'lead=../line.wav'],
    ['--take', 'lead=line.wav', '--take', 'lead=line.wav'], ['--take', 'lead=line.wav', '--chop', 'bits=bits'],
    ['--take', 'lead=line.wav', '--chop', 'lead=lead'], ['--take', 'lead=line.wav', '--out', 'new.json'],
    ['--chop', 'bits=lead'], ['--take', 'lead=line.wav', '--chop', 'bits=lead', '--chop', 'bits=lead']]) {
    const bad = run('pack', '-', ...args);
    assert.notEqual(bad.status, 0);
    assert.equal(bad.stdout, '');
  }
  const bad = run('pack', text.replace('blue,go/A', 'blue,no/A'), '--take', 'lead=line.wav', '--chop', 'bits=lead');
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /no/);
  assert.notEqual(run('midi', '-', '--samples', 'pack.json').status, 0);
  assert.notEqual(run('check', '-', '--take', 'lead=line.wav').status, 0);
});

test('pack pins multiple aligned takes and accepts the documented connected line', t => {
  const {run} = folder(t);
  const example = readFileSync(new URL('../docs/samples.md', import.meta.url), 'utf8').match(/'(?<score>v19\.Flash[^']+)'/).groups.score;
  const multi = run('pack', '-', '--take', 'lead=line.wav', '--take', 'bits=line.wav');
  assert.equal(multi.status, 0, multi.stderr);
  const {parts, sha256} = JSON.parse(multi.stdout);
  assert.deepEqual(Object.keys(sha256), ['line.wav']);
  assert.notEqual(parts.bits.hash, parts.lead.hash);
  const printed = run('pack', 'https://vapor.town/music/' + example, '--take', 'lead=line.wav', '--chop', 'bits=lead');
  assert.equal(printed.status, 0, printed.stderr);
  const {light, night} = JSON.parse(printed.stdout).parts.bits.slices;
  assert.ok(light.start >= .19 && light.start <= .25 && light.end <= night.start);
  assert.ok(night.start <= 1 && night.end <= 2);
  assert.deepEqual([light.root, night.root], [57, 60]);
  const invalid = run('pack', example, '--take', 'd=line.wav', '--chop', 'bits=d');
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /emma/);
});
test('a delayed last syllable keeps its tail even when the attack follows the last bar', t => {
  const {run, cwd} = folder(t);
  const channel = new Float32Array(3 * 8000).fill(.1);
  writeFileSync(join(cwd, 'late.wav'), encodeWav(channel, channel, 8000));
  const score = 'v19.End/tempo=120/human=0/auto=off/lead:emma.words=go.gate100.lag150/bits:emma.words=go/A=chords:Am;lead:';
  for (const clip of ['.......1', '...............1']) {
    const result = run('pack', score + clip + ';bits:1...', '--take', 'lead=late.wav', '--chop', 'bits=lead');
    assert.equal(result.status, 0, result.stderr);
    assert.ok(Math.abs(JSON.parse(result.stdout).parts.bits.slices.go.end - 2.15) < 1e-6);
  }
});

test('a whole take can supply the only sound without hiding other score warnings', t => {
  const {run, cwd} = folder(t);
  const score = 'v19.Space/tempo=120/auto=off/lead:emma/A=chords:Am;lead:....';
  const result = run('pack', score, '--take', 'lead=line.wav');
  assert.equal(result.status, 0, result.stderr);
  writeFileSync(join(cwd, 'pack.json'), result.stdout);
  assert.equal(run('check', score, '--samples', 'pack.json').status, 0);
  const typo = run('pack', score.replace('lead:emma', 'lead:emma.revb50'), '--take', 'lead=line.wav');
  assert.notEqual(typo.status, 0);
  assert.match(typo.stderr, /revb/);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {encodeWav} from '../audio/wav.mjs';
import {sha256} from '../bin/media-io.mjs';
import {runMedia} from '../bin/media.mjs';
import {decodeWav, splitRecording, transcribeRecording, encodeFloatWav} from 'vapor-music/recording';
import {check} from '../check.mjs';
import {openProject} from '../studio/project.mjs';

const cli = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'music-media-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const rate = 16000;
  const take = Float32Array.from({length: rate * 2}, (_, i) => {
    const time = i / rate;
    const pitch = [60, 64, 67, 72][Math.floor(time * 2)];
    return time % .5 < .4 ? .35 * Math.sin(2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12) * time) : 0;
  });
  const input = 'part (one).wav';
  const wav = Buffer.from(encodeWav(take, take, rate));
  writeFileSync(join(cwd, input), wav);
  function run(...args) {
    return spawnSync(process.execPath, [cli, 'media', ...args], {cwd, encoding: 'utf8'});
  }
  return {cwd, run, input, wav};
}

test('transcribe an isolated phrase, keep its onset times, and print a playable score', async t => {
  const {cwd, run, input, wav} = fixture(t);
  const result = run('notes', input, '--out', 'take', '--bpm', '120');
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.noteCount, 4);
  const direct = await transcribeRecording(decodeWav(wav), {bpm:120});
  const notes = JSON.parse(readFileSync(join(cwd, 'take', 'notes.json'), 'utf8'));
  assert.deepEqual(direct.notes, notes.notes);
  assert.deepEqual(notes.notes.map(n => n.pitch), [60, 64, 67, 72]);
  for (const [i, n] of notes.notes.entries()) {
    assert.ok(Math.abs(n.start - i * .5) <= .035);
    assert.ok(n.confidence > 0 && n.confidence <= 1);
  }
  const song = check(readFileSync(join(cwd, 'take', 'score.txt'), 'utf8').trim());
  assert.deepEqual(song.warnings, []);
  assert.deepEqual(song.performance.events.map(e => e.pitch), [60, 64, 67, 72]);
  const midi = readFileSync(join(cwd, 'take', 'notes.mid'));
  assert.equal(midi.toString('ascii', 0, 4), 'MThd');
  assert.deepEqual(midi, Buffer.from(direct.midi));
  assert.equal(direct.score, readFileSync(join(cwd, 'take', 'score.txt'), 'utf8').trim());
  assert.equal(run('notes', input, '--out', 'take').status, 1);
  assert.deepEqual(readFileSync(join(cwd, 'take', 'notes.mid')), midi);
  assert.deepEqual(readFileSync(join(cwd, input)), wav);
});

test('separate a recording with no external dependencies and reconstruct its waveform', async t => {
  const {cwd, run, input, wav} = fixture(t);
  const result = run('stems', input, '--out', 'parts');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout), parts = report.stems;
  assert.equal(report.input.sha256, sha256(wav));
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'parts', 'stems.json'), 'utf8')), report);
  assert.deepEqual(parts.map(p => p.file), ['harmonic.wav', 'percussive.wav']);
  const [h, p] = parts.map(r => {
    const bytes = readFileSync(join(cwd, 'parts', r.file));
    assert.equal(r.sha256, sha256(bytes));
    return decodeWav(bytes);
  });
  const original = decodeWav(wav);
  const direct = await splitRecording(original);
  assert.deepEqual(parts.map(p => p.sha256),[direct.harmonic,direct.percussive].map(s => sha256(encodeFloatWav(s))));
  for (const key of ['left', 'right']) {
    assert.equal(h[key].length, original[key].length);
    assert.equal(h.rate, original.rate);
    for (let i = 0; i < h[key].length; ++i)
      assert.ok(Math.abs(h[key][i] + p[key][i] - original[key][i]) < 1e-6);
  }
  assert.deepEqual(readFileSync(join(cwd, input)), wav);
});

test('fail before writing on unknown flags, duplicates, bad ranges, and malformed audio', t => {
  const {cwd, run, input} = fixture(t);
  writeFileSync(join(cwd, 'bad.wav'), 'RIFF');
  for (const args of [
    ['notes', input, '--bpm', '0'], ['notes', input, '--bpm', '120', '--bpm', '90'],
    ['notes', input, '--from', '1', '--to', '.5'], ['stems', input, '--bpm', '120'],
    ['notes', 'https://example.org/take.wav'], ['stems', 'bad.wav'], ['notes', input, '--force'],
  ]) {
    const result = run(...args, '--out', 'parts');
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
  assert.deepEqual(readdirSync(cwd).sort(), ['bad.wav', input]);
});

test('a recorded 7/8 bar stays in 7/8 for the DAW and the editor', t => {
  const {cwd,run,input} = fixture(t);
  const result = run('notes',input,'--meter','7/8','--out','odd','--bpm','120','--timing','played');
  assert.equal(result.status,0,result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.tempo,{source:'given',bpm:120,beats:3.5,meter:[7,8],grid:4});
  assert.match(readFileSync(join(cwd,'odd',report.score),'utf8'),/meter=7\.8/);
  assert.ok(readFileSync(join(cwd,'odd',report.midi)).includes(Buffer.from([255,88,4,7,3,12,8])));
});

test('send one selected phrase from a recording to an agent edit request', t => {
  const {cwd, run, input, wav} = fixture(t);
  const result = run('notes', input, '--out', 'take', '--from', '.5', '--to', '1.5', '--bpm', '121.5',
    '--grid', '3', '--beats', '3', '--patch', 'nylon');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.patch, 'nylon');
  assert.deepEqual(report.input, {format: 'wav', sha256: sha256(wav), rate: 16000, channels: 2, startFrame: 8000, frames: 16000});
  assert.deepEqual(report.tempo, {source: 'given', bpm: 121.5, beats: 3, grid: 3});
  assert.deepEqual(report.preview.map(n => n.pitch), [64, 67]);
  const score = readFileSync(join(cwd, 'take', report.score), 'utf8');
  assert.match(score, /line1:nylon/);
  const [{section, part}] = report.preview;
  const request = spawnSync(process.execPath, [cli, 'brief', '-', '--section', String(section), '--part', part,
    '--instruction', 'Hold the second note'], {cwd, input: score, encoding: 'utf8'});
  assert.equal(request.status, 0, request.stderr);
  assert.match(JSON.stringify(JSON.parse(request.stdout)), /Hold the second note/);
});

test('reject incompatible or out-of-range analysis settings before opening a recording', async () => {
  for (const args of [
    ['--meter','2/3'], ['--meter','7/8','--grid','3'], ['--meter','7/8','--beats','3'],
    ['--meter','2/4/8'], ['--meter','3e0/4'], ['--grid', '5'], ['--beats', '3.5'], ['--min-confidence', '1.01'], ['--bpm', '1e2'],
    ['--patch', 'surf'], ['--patch', 'kit'], ['--kind', 'drums', '--patch', 'piano'],
    ['--kind', 'drums', '--model', 'nmp.onnx'], ['--kind', 'unknown'], ['--kind', ''],
  ]) await assert.rejects(runMedia(['notes', 'not-a-file.wav', '--out', 'unused', ...args]), RangeError);
});

test('a missing optional tool does not block WAV analysis or cause a model fallback', t => {
  const {cwd, input} = fixture(t);
  const run = (...args) => spawnSync(process.execPath, [cli, 'media', ...args],
    {cwd, env: {...process.env, PATH: cwd}, encoding: 'utf8'});
  const info = run('doctor');
  assert.equal(info.status, 0, info.stderr);
  assert.deepEqual(JSON.parse(info.stdout).builtIn, ['hpss', 'yin', 'drums']);
  assert.equal(run('notes', input, '--out', 'native').status, 0);
  writeFileSync(join(cwd, 'bad.onnx'), 'unknown model');
  const rejected = run('notes', input, '--out', 'poly', '--model', 'bad.onnx');
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, '');
  assert.deepEqual(readdirSync(cwd).sort(), ['bad.onnx', 'native', input]);
});

test('choose performed timing without changing MIDI or the default grid', t => {
  const {run, cwd, input} = fixture(t);
  const take = (name, ...args) => {
    const result = run('notes', input, '--out', name, '--bpm', '106', ...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const base = take('base'), grid = take('grid', '--timing', 'grid'), played = take('played', '--timing', 'played');
  assert.equal(base.scoreTiming, 'grid');
  assert.equal(played.scoreTiming, 'played');
  const data = (name, file) => readFileSync(join(cwd, name, file));
  assert.deepEqual(data('base', base.score), data('grid', grid.score));
  assert.deepEqual(data('base', base.midi), data('played', played.midi));
  const p = check(data('played', played.score).toString().trim());
  for (const note of played.preview) {
    const v = p.performance.events.find(e => e.pitch === note.pitch);
    assert.ok(Math.abs(v.t - note.start) < .00051);
  }
  assert.equal(run('notes', input, '--out', 'none', '--timing', 'anything').status, 1);
});

test('arrange aligns two windows by recorded time and clears stale score locations', t => {
  const {run,cwd,input}=fixture(t);
  for(const [id,from] of [['a','0.25'],['b','0.5']]) {
    const result=run('notes',input,'--from',from,'--out',id,'--patch',id==='a'?'nylon':'flute');
    assert.equal(result.status,0,result.stderr);
  }
  const take=name=>JSON.parse(readFileSync(join(cwd,name,'notes.json'),'utf8'));
  const a=take('a'), b=take('b');
  b.notes[0].step=987;
  b.notes[0].part='secret';
  b.score='../never-read.txt';
  writeFileSync(join(cwd,'edit.json'),JSON.stringify(b));
  const result=run('arrange','a/notes.json','edit.json','--out','band','--bpm','120','--meter','7/8');
  assert.equal(result.status,0,result.stderr);
  assert.doesNotMatch(result.stdout,/secret|never-read/);
  const info=JSON.parse(result.stdout);
  const file=name=>readFileSync(join(cwd,'band',name));
  const report=JSON.parse(file('arrangement.json'));
  assert.equal(report.start,.25);
  assert.deepEqual(report.tempo.meter,[7,8]);
  assert.equal(report.scoreTiming,'played');
  assert.equal(report.noteCount,a.notes.length+b.notes.length);
  assert.deepEqual(report.tracks.map(t=>[t.id,t.patch,t.offset]),[['melody','nylon',0],['melody2','flute',.25]]);
  assert.deepEqual(report.tracks.map(t=>t.inputSha256),[a.input.sha256,b.input.sha256]);
  assert.deepEqual(report.tracks.map(t=>t.notes[0].start),[a.notes[0].start,Number((b.notes[0].start+.25).toFixed(6))]);
  assert.ok(!file('arrangement.json').includes('secret'));
  assert.equal(file(info.midi).readUInt16BE(10),3);
  const project=openProject(file(info.score).toString());
  assert.equal(check(project.score).performance.events.length,report.noteCount);
  assert.equal(info.tracks[1].reportSha256,sha256(readFileSync(join(cwd,'edit.json'))));
  assert.notEqual(run('arrange','a/notes.json','edit.json','--out','band').status,0);
  assert.deepEqual(JSON.parse(file('arrangement.json')),report);
});

test('arrange validates each report, cleans failed output, and never follows a path from JSON', async t => {
  const {run,cwd,input}=fixture(t);
  assert.equal(run('notes',input,'--out','a').status,0);
  const source=join(cwd,'a','notes.json');
  const good=JSON.parse(readFileSync(source));
  const file=join(cwd,'bad.json'), out=join(cwd,'out');
  for (const bad of [null,'{ invalid',{}, {...good,version:4},{...good,notes:null},
    {...good,notes:[{...good.notes[0],end:10}]},{...good,kind:'lead/secret'},
    ...[{sha256:'secret'},{frames:-1},{startFrame:1.2},{rate:2},{startFrame:good.input.rate*1200}]
      .map(change=>({...good,input:{...good.input,...change}}))]){
    writeFileSync(file,typeof bad==='string'?bad:JSON.stringify(bad));
    await assert.rejects(runMedia(['arrange',source,file,'--out',out]));
    assert.ok(!readdirSync(cwd).includes('out'));
  }
  for (const args of [[source],[source,source,'--from','1'],[source,source,'--patch','piano'],
      [source,source,'--bpm','1'],Array(9).fill(source)])
    await assert.rejects(runMedia(['arrange',...args,'--out',out]));
});

test('analysis errors identify missing inputs, reports, and outputs without their private paths', t => {
  const {cwd, run, input} = fixture(t);
  for (const [label, ...args] of [
    ['recording', 'notes', 'private-song.wav', '--out', 'take'],
    ['recording', 'stems', 'private-band/song.wav', '--out', 'layers'],
    ['output', 'notes', input, '--out', 'private-session/take'],
    ['model', 'notes', input, '--model', 'private-model.onnx', '--out', 'chords'],
    ['report', 'arrange', 'private-song/notes.json', 'second.json', '--out', 'arrangement'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /private-|music-media-/);
    assert.match(result.stderr, new RegExp(label + '.*ENOENT'));
    assert.deepEqual(readdirSync(cwd), [input]);
  }
});

test('an agent receives the chart for the selected bar of a take or a combined recording', t => {
  const {cwd,input,run} = fixture(t);
  const opts = ['--bpm','120','--beats','1','--key','C.mix','--chords','I13,-,bVII13,-'];
  const path = 'one/notes.json';
  for (const [folder,args] of [['one',['notes',input,'--kind','bass']],['band',['arrange',path,path]]]) {
    const result = run(...args,'--out',folder,...opts);
    assert.equal(result.status,0,result.stderr);
    const harmony = {key:'C.mix',chords:'I13,-,bVII13,-'};
    assert.deepEqual(JSON.parse(result.stdout).harmony,harmony);
    const report = join(cwd,folder,folder === 'one' ? 'notes.json' : 'arrangement.json');
    const data = JSON.parse(readFileSync(report,'utf8'));
    assert.deepEqual(data.harmony,harmony);
    const score = readFileSync(join(cwd,folder,'score.txt'),'utf8');
    const request = spawnSync(process.execPath,[cli,'brief','-','--section','1','--part',folder === 'one' ? 'line1' : 'bass',
      '--start','4','--end','4','--instruction','Leave space on beat two.'],{cwd,encoding:'utf8',input:score});
    assert.equal(request.status,0,request.stderr);
    const brief = JSON.parse(request.stdout);
    assert.equal(brief.key,'C Mixolydian');
    assert.deepEqual(brief.chords,[{symbol:'bVII13',beat:0}]);
    // Untrusted reports supply note measurements only.
    data.harmony = {key:'A',chords:'D/tempo=170'};
    writeFileSync(report,JSON.stringify(data));
  }
  const band = run('arrange',path,path,'--bpm','120','--out','straight');
  assert.equal(band.status,0,band.stderr);
  assert.ok(!('harmony' in JSON.parse(band.stdout)));
  assert.match(readFileSync(join(cwd,'straight/score.txt'),'utf8'),/chords:C;/);
  const bad = run('notes',input,'--out','broken','--chords','Cm/Funky=chords:C');
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/chord/i);
  assert.doesNotMatch(bad.stderr,/Funky/);
  assert.ok(!readdirSync(cwd).includes('broken'));
});

test('an agent can answer a recording in its last silent bar', t => {
  const {cwd, run, input, wav} = fixture(t);
  const {rate, left} = decodeWav(wav);
  const phrase = new Float32Array(rate * 6);
  phrase.set(left);
  writeFileSync(join(cwd, input), encodeFloatWav({rate, left:phrase}));
  const opts = ['--meter','6/8','--bpm','120','--grid','6','--chords','Cmaj7,Dm9,G7,C6'];
  const take = run('notes',input,'--kind','bass','--to','3','--out','a',...opts);
  assert.equal(take.status,0,take.stderr);
  const answer = run('notes',input,'--from','.5','--out','b',...opts);
  assert.equal(answer.status,0,answer.stderr);
  const band = run('arrange','a/notes.json','b/notes.json','--out','band',...opts);
  assert.equal(band.status,0,band.stderr);
  const score = readFileSync(join(cwd,'band','score.txt'),'utf8');
  const request = spawnSync(process.execPath,[cli,'brief','-','--section','1','--part','bass',
    '--start','4','--end','4','--instruction','Answer the first phrase.'],{cwd,encoding:'utf8',input:score});
  assert.equal(request.status,0,request.stderr);
  const brief = JSON.parse(request.stdout);
  assert.deepEqual(brief.chords,[{symbol:'C6',beat:0}]);
  assert.equal(brief.example.clip,'.');
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Run the installed analysis path on a generated recording. The original
// isolated signals and note events stay available for comparison.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {renderStems} from '../audio/index.mjs';
import {floatWav} from '../bin/stems.mjs';
import {localPath, sha256} from '../bin/media-io.mjs';
import {check} from '../check.mjs';
import {decodeWav} from '../samples/wav.mjs';

const {values} = parseArgs({options: {separator: {type: 'string'}, pitch: {type: 'string'}}});
const cli = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
const score = 'v19.Take/tempo=120/human=0/auto=off/drums:k909/bass:fingerbass/piano:piano/melody:flute' +
  '/A=chords:C,F,G,C;drums.k:x...x...;drums.s:..x...x.;drums.h:.x.x.x.x' +
  ';bass:C2-E2-G2-E2-,F2-A2-C3-A2-,G2-B2-D3-B2-,C2-G2-C3-C2-' +
  ';piano:C4+E4+G4---,C4+F4+A4---,B3+D4+G4---,C4+E4+G4---' +
  ';melody:C5.E5.G5.E5.,F5.A5.C6.A5.,G5.B5.D6.B5.,C5.G5.C6.C5.';
const channels = ['left', 'right'];
const round = n => Math.round(n * 1000) / 1000;

function sum(...parts) {
  const mix = {rate: parts[0].rate};
  for (const channel of channels) {
    const samples = new Float32Array(parts[0][channel].length);
    for (const part of parts) {
      if (part.rate !== mix.rate || part[channel].length !== samples.length)
        throw new Error('A stem differs in length or sample rate');
      for (let i = 0; i < samples.length; i++) samples[i] += part[channel][i];
    }
    mix[channel] = samples;
  }
  return mix;
}

// Le Roux et al. Use one gain for both channels so a pan change counts.
function siSdr(estimate, target) {
  let power = 0, dot = 0, error = 0;
  for (const ch of channels) for (let i = 0; i < target[ch].length; i++) {
    power += target[ch][i] ** 2;
    dot += target[ch][i] * estimate[ch][i];
  }
  const scale = dot / power;
  for (const ch of channels) for (let i = 0; i < target[ch].length; i++)
    error += (estimate[ch][i] - scale * target[ch][i]) ** 2;
  return round(10 * Math.log10((power * scale ** 2 + 1e-20) / (error + 1e-20)));
}

// In this score, successive attacks of the same pitch are over 100 ms
// apart. Each prediction can match at most one expected onset.
function matches(expected, notes) {
  const remaining = new Set(expected), errors = [];
  let offsets = 0;
  for (const note of notes) {
    const event = expected.find(e => remaining.has(e) && e.pitch === note.pitch && Math.abs(e.t - note.start) <= .05);
    if (!event) continue;
    remaining.delete(event);
    errors.push(Math.abs(event.t - note.start) * 1000);
    if (Math.abs(event.t + event.d - note.end) <= Math.max(.05, .2 * event.d)) offsets++;
  }
  errors.sort((a, b) => a - b);
  const hits = errors.length, median = hits ? (errors[Math.floor((hits - 1) / 2)] + errors[Math.floor(hits / 2)]) / 2 : null;
  return {expected: expected.length, detected: notes.length, hits, hitsWithOffset: offsets,
    onsetF1: round(2 * hits / (expected.length + notes.length)), medianOnsetErrorMs: hits ? round(median) : null};
}

function measure(cwd) {
  function run(command, input, out, model) {
    const args = [cli, 'media', command, ...[input].flat(), '--out', out];
    if (command !== 'stems') args.push('--bpm', '120');
    if (model) args.push('--model', localPath(model));
    const started = performance.now();
    const report = JSON.parse(execFileSync(process.execPath, args, {cwd, encoding: 'utf8'}));
    return {...report, ms: Math.round(performance.now() - started)};
  }

  const {performance: music, warnings} = check(score);
  if (warnings.length) throw new Error(warnings.join('\n'));
  const {stems} = renderStems(music, {rate: 44100, tail: 0});
  const dry = Object.fromEntries(stems);
  // Sum the dry sources directly. Limiting and shared effects would change
  // the reference waveform and add latency to the master.
  const mixed = sum(...stems.values()), bytes = floatWav(mixed);
  writeFileSync(join(cwd, 'mix.wav'), bytes, {flag: 'wx'});
  for (const [name, stem] of stems) writeFileSync(join(cwd, name + '.wav'), floatWav(stem), {flag: 'wx'});
  const result = run('stems', 'mix.wav', 'parts', values.separator);
  const outputs = Object.fromEntries(result.stems.map(({file}) =>
    [file.slice(0, -4), decodeWav(readFileSync(join(cwd, 'parts', file)))]));
  const reconstructed = sum(...Object.values(outputs));
  let error = 0;
  for (const ch of channels) for (let i = 0; i < mixed[ch].length; i++)
    error = Math.max(error, Math.abs(mixed[ch][i] - reconstructed[ch][i]));
  if (!(error < 1e-5)) throw new Error('The stems fail to reconstruct the input');
  const targets = result.engine === 'hpss'
    ? {harmonic: sum(dry.bass, dry.piano, dry.melody), percussive: dry.drums}
    : {drums: dry.drums, bass: dry.bass, ...(outputs.piano
      ? {piano: dry.piano, other: dry.melody} : {other: sum(dry.piano, dry.melody)})};
  const siSdrDb = {};
  for (const [name, target] of Object.entries(targets))
    siSdrDb[name] = {before: siSdr(mixed, target), after: siSdr(outputs[name], target)};
  const notes = {};
  function transcribe(kind, separated, model) {
    const id = [separated ? 'split' : 'dry', kind, model ? 'poly' : 'native'].join('-');
    const input = (separated ? 'parts/' : '') + kind + '.wav';
    const {engine, ms, events, modelSha256} = run('notes', input, id, model);
    const take = JSON.parse(readFileSync(join(cwd, id, events), 'utf8'));
    const expected = music.events.filter(e => music.parts[e.part].id === kind);
    notes[id] = {engine, modelSha256, ms, ...matches(expected, take.notes)};
    return join(id, events);
  }
  const arrangements = {};
  function arrange(name, reports) {
    const {score, events, midi, noteCount, ms} = run('arrange', reports, name);
    const band = JSON.parse(readFileSync(join(cwd,name,events),'utf8'));
    const bytes = readFileSync(join(cwd,name,midi));
    if (bytes.readUInt16BE(10)!==reports.length+1) throw new Error('Missing MIDI track');
    const played = score && check(readFileSync(join(cwd,name,score),'utf8').trim());
    const parts = {};
    for (const track of band.tracks) {
      const expected = music.events.filter(e=>music.parts[e.part].id===track.kind);
      const ids = new Set(track.notes.map(n=>n.part));
      const events = played?.performance.events.filter(e=>ids.has(played.performance.parts[e.part].id));
      parts[track.id] = {notes:matches(expected,track.notes), score:events && matches(expected,
        events.map(e=>({pitch:e.pitch,start:e.t,end:e.t+e.d})))};
    }
    arrangements[name] = {ms, noteCount, warnings:band.warnings, parts};
  }
  const band = ['bass','melody','drums'].map(kind=>transcribe(kind,false));
  if (values.pitch) band.push(transcribe('piano', false, values.pitch));
  arrange('isolated',band);
  if (outputs.bass) {
    const parts = [transcribe('bass',true),transcribe('drums',true)];
    if (values.pitch) transcribe('bass',true,values.pitch);
    if (values.pitch && outputs.piano) parts.push(transcribe('piano',true,values.pitch));
    arrange('separated',parts);
  }
  return {inputSha256: sha256(bytes), seconds: mixed.left.length / mixed.rate, engine: result.engine,
    modelSha256: result.modelSha256, ms: result.ms, maxReconstructionError: error, siSdrDb, notes, arrangements};
}

const folder = mkdtempSync(join(tmpdir(), 'music-bench-'));
try { console.log(JSON.stringify(measure(folder), null, 2)); }
finally { rmSync(folder, {recursive: true, force: true}); }

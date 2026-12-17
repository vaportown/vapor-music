// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {basename, extname, join} from 'node:path';
import {parseArgs} from 'node:util';
import {readRecording} from '../samples/files.mjs';
import {checkLevel, decodeWav} from '../samples/wav.mjs';
import {instrument} from '../track/catalog.mjs';
import {drums, melody, separate} from '../audio/media-dsp.mjs';
import {doctor, localPath, recording, runModel, sha256, stageOutput, writeNew} from './media-io.mjs';
import {recordingHarmony} from '../audio/media-harmony.mjs';
import {arrangeTranscriptions, patches, recordingGrid, transcribe} from '../audio/media-notes.mjs';
import {floatWav} from './stems.mjs';

const help = `Split a recording or turn an isolated part into MIDI.

  vapor-music media stems mix.wav --out parts
  vapor-music media notes parts/harmonic.wav --out take --bpm 96
  vapor-music media arrange bass/notes.json drums/notes.json --out band --bpm 96
  vapor-music media doctor [--model file]

Use a new output directory for each run. Commands print JSON.
WAV works offline with Node. MP3, FLAC, AIFF, and Ogg require FFmpeg.
Use --from and --to in seconds to select up to 10 minutes.

stems  Writes harmonic.wav and percussive.wav with the input timing.
       --model 5c90dfd2.safetensors  Demucs drums, bass, other, vocals, guitar, and piano
       --model 955717e8.safetensors  Demucs drums, bass, other, and vocals

notes  Writes notes.mid and notes.json, plus score.txt within the score limits.
       --kind melody|bass|guitar|piano|vocals|other|drums
       --patch nylon       choose an instrument or kit for playback
       --bpm 20..300       fixed tempo, estimated by default
       --beats 1..24       quarter notes per bar, default 4
       --meter 7/8         time signature in place of --beats
       --grid 2|3|4|6|8    score steps per quarter note, default 4
       --timing grid|played  snap attacks to the grid (default) or keep shifts up to 99 ms
       --key C.mix         set the score key, default C
       --chords "I13,-,bVII13,-"  repeat these bars under the take
       --min-confidence 0..1  default 0, Basic Pitch 0.4 or 0.5 for bass
       --model nmp.onnx    Basic Pitch for chords and overlapping notes

arrange  Combine two to eight notes.json files with a common time origin.
         Writes multitrack notes.mid, arrangement.json, and a shared score.txt
         when it fits. Set the tempo, meter, grid, timing, key, and chords as above.
         Timing defaults to played. Use one drum kit.

Use a single pitched line without a model, or --kind drums for kick, snare, and open or closed hats.
See docs/media.md for model downloads and Python setup. Audio stays local.`;

function numeric(value, min, max, flag, integer = false) {
  const number = Number(value);
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) || !(number >= min && number <= max) ||
      (integer && !Number.isInteger(number)))
    throw new RangeError('Choose --' + flag + ' from ' + min + ' to ' + max + (integer ? ' in whole numbers' : ''));
  return number;
}

function notationOptions(values, fallback) {
  const bpm = values.bpm === undefined ? undefined : numeric(values.bpm, 20, 300, 'bpm');
  const beats = values.beats === undefined ? undefined : numeric(values.beats, 1, 24, 'beats', true);
  if (values.meter !== undefined && !/^\d{1,2}\/\d{1,2}$/.test(values.meter))
    throw new RangeError('Use --meter 3/4 or --meter 7/8');
  const meter = values.meter?.split('/').map(Number);
  const grid = numeric(values.grid ?? '4', 2, 8, 'grid', true);
  const clock = recordingGrid({beats,meter,grid});
  const timing = values.timing ?? fallback;
  if (!['grid', 'played'].includes(timing)) throw new RangeError('Choose --timing grid or played');
  return {bpm,...clock,timing,harmony:recordingHarmony(values)};
}

function options(command, args) {
  const allowed = command === 'doctor' ? ['model'] : command === 'arrange' ? ['out'] : ['model','from','to','out'];
  if (command === 'notes') allowed.push('kind','patch','min-confidence');
  if (command === 'notes' || command === 'arrange') allowed.push('bpm','beats','meter','grid','timing','key','chords');
  const {values, positionals, tokens} = parseArgs({args, tokens: true, allowPositionals: true,
    options: Object.fromEntries(allowed.map(key => [key, {type: 'string'}]))});
  const flags = tokens.filter(token => token.kind === 'option');
  if (flags.length !== new Set(flags.map(f => f.name)).size || flags.some(f => !f.value.trim()))
    throw new RangeError('Give each option one nonempty value');
  if (command === 'doctor') {
    if (positionals.length) throw new RangeError('Use media doctor with --model or no options');
    return values;
  }
  if (command === 'arrange') {
    if (positionals.length<2 || positionals.length>8 || !values.out)
      throw new RangeError('Choose two to eight notes.json files and use --out with a new directory');
    return {files:positionals, out:values.out, ...notationOptions(values,'played')};
  }
  if (positionals.length !== 1 || !values.out)
    throw new RangeError('Give one input recording and use --out with a new directory');
  const [file] = positionals;
  const from = numeric(values.from ?? '0', 0, 1800, 'from');
  const to = values.to === undefined ? undefined : numeric(values.to, 0, 1800, 'to');
  if (to !== undefined && to <= from) throw new RangeError('Choose --to after --from');
  const common = {file, from, to, out: values.out, model: values.model};
  if (command === 'stems') return common;
  const name = basename(file, extname(file)).toLowerCase();
  const kind = values.kind ?? (patches.has(name) ? name : 'melody');
  if (!patches.has(kind)) throw new RangeError('Choose --kind ' + Array.from(patches.keys()).join(', '));
  if (kind === 'drums' && values.model) throw new RangeError('Use --kind drums without a pitch model');
  const patch = instrument(values.patch ?? patches.get(kind));
  if (patch?.kind !== (kind === 'drums' ? 'kit' : 'pitched'))
    throw new RangeError('Choose a matching --patch from `vapor-music list instruments`');
  const notation = notationOptions(values,'grid');
  const threshold = values.model ? (kind === 'bass' ? '.5' : '.4') : '0';
  const minimum = numeric(values['min-confidence'] ?? threshold, 0, 1, 'min-confidence');
  return {...common, kind, patch: patch.id, ...notation, minimum};
}

const json = value => JSON.stringify(value, null, 2) + '\n';
const demucs = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];

async function stems(stage, signal, {input, audio}, model) {
  const generated = model ? await runModel('stems', stage, signal, model, audio) : null;
  const separated = generated ? null : await separate(audio, signal);
  const names = generated ? demucs.slice(0, generated.engine === 'demucs-6s' ? 6 : 4) : Object.keys(separated);
  const stems = [];
  for (const name of names) {
    signal.throwIfAborted();
    const file = name + '.wav', path = join(stage, file);
    if (!generated) checkLevel(separated[name]);
    const bytes = generated ? await readRecording(path) : floatWav(separated[name]);
    if (!generated) await writeNew(path, bytes);
    const part = generated ? decodeWav(bytes) : separated[name];
    if (part.rate !== input.rate || part.left.length !== input.frames || !part.right)
      throw new Error('A stem has different timing. Try a shorter selection');
    let sum = 0, peak = 0;
    for (let i = 0; i < input.frames; i++) {
      sum += part.left[i] ** 2 + part.right[i] ** 2;
      peak = Math.max(peak, Math.abs(part.left[i]), Math.abs(part.right[i]));
    }
    stems.push({file, sha256: sha256(bytes), peak, rms: Math.sqrt(sum / (2 * input.frames))});
  }
  const summary = {version: 1, input, ...(generated ?? {engine: 'hpss'}), stems};
  await writeNew(join(stage, 'stems.json'), json(summary));
  return {summary, files: [...stems.map(s => s.file), 'stems.json']};
}

async function notes(stage, signal, {input, audio}, opts) {
  const {kind, model} = opts;
  const {events, ...source} = model ? await runModel('notes', stage, signal, model, audio, kind) :
    kind === 'drums' ? {engine: 'drums', events: await drums(audio, signal)} :
    {engine: 'yin', events: await melody(audio, kind, signal)};
  const take = transcribe(events, {...opts, duration: input.frames / input.rate});
  const {tempo, warnings, notes, midi, score} = take;
  const summary = {version: 1, input, ...source, kind, patch: opts.patch, tempo, warnings,
    scoreTiming: opts.timing, harmony: take.harmony, minConfidence: opts.minimum, candidateCount: events.length, noteCount: notes.length,
    midi: 'notes.mid', score: score ? 'score.txt' : null, events: 'notes.json'};
  await writeNew(join(stage, summary.midi), midi);
  if (score) await writeNew(join(stage, summary.score), score + '\n');
  await writeNew(join(stage, summary.events), json({...summary, notes}));
  const files = [summary.midi, summary.score, summary.events].filter(Boolean);
  return {summary: {...summary, preview: notes.slice(0, 8)}, files};
}

// Read only the named reports. Never follow a path inside a report or
// copy project text, file names, and stale score locations into the result.
async function arrange(stage, signal, opts) {
  let remaining = 32 * 1024 * 1024;
  const reports = [];
  for (const path of opts.files) {
    signal.throwIfAborted();
    const bytes = await readRecording(localPath(path), remaining, 'report');
    remaining -= bytes.length;
    let data;
    try { data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); } catch {}
    const {rate,startFrame,frames,sha256:inputSha256} = data?.input ?? {};
    if (data?.version!==1 || typeof inputSha256!=='string' || !/^[a-f0-9]{64}$/.test(inputSha256) ||
        !Number.isInteger(rate) || rate<8000 || rate>96000 ||
        !Number.isInteger(startFrame) || startFrame<0 || !Number.isInteger(frames) || frames<1 ||
        frames>600*rate || startFrame+frames>1800*rate ||
        typeof data.patch!=='string' || !Array.isArray(data.notes) || data.notes.length>50000 ||
        data.notes.some(note=>!note || !(note.end<=frames/rate + 1e-6)))
      throw new RangeError('Use a notes.json report from media notes');
    reports.push({reportSha256:sha256(bytes), inputSha256, start:startFrame/rate,
      end:(startFrame+frames)/rate, duration:frames/rate, kind:data.kind, patch:data.patch, notes:data.notes});
  }
  const start = Math.min(...reports.map(r=>r.start));
  if (reports.some(r=>r.end-start>600+1e-6))
    throw new RangeError('Choose parts within a shared ten-minute window');
  const {bpm, beats, grid, meter, timing} = opts;
  const {tempo, tracks, midi, score, warnings, harmony} = arrangeTranscriptions(
    reports.map(r=>({...r,offset:r.start-start})),
    {bpm,grid,timing,...opts.harmony,...(meter ? {meter} : {beats})});
  const summary = {version:1, start, tempo, scoreTiming:timing, harmony, warnings,
    noteCount:tracks.reduce((total,track)=>total+track.notes.length,0),
    tracks:tracks.map(({id,kind,patch,offset,notes},i)=>({
      id,kind,patch,offset,noteCount:notes.length,inputSha256:reports[i].inputSha256,reportSha256:reports[i].reportSha256
    })), midi:'notes.mid', score:score ? 'score.txt' : null, events:'arrangement.json'};
  await writeNew(join(stage,summary.midi),midi);
  if (score) await writeNew(join(stage,summary.score),score+'\n');
  await writeNew(join(stage,summary.events),json({...summary,
    tracks:summary.tracks.map((track,i)=>({...track,notes:tracks[i].notes}))}));
  return {summary,files:[summary.midi,summary.score,summary.events].filter(Boolean)};
}

export async function runMedia([command, ...args]) {
  if (!command || ['--help', '-h', 'help'].includes(command) || args.includes('--help')) {
    console.log(help);
    return;
  }
  if (!['stems', 'notes', 'arrange', 'doctor'].includes(command)) throw new RangeError('Choose media stems, notes, arrange, or doctor');
  const opts = options(command, args);
  const controller = new AbortController(), {signal} = controller;
  const cancel = name => {
    process.exitCode = name === 'SIGINT' ? 130 : 143;
    controller.abort();
  };
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  try {
    const summary = await stageOutput(opts.out, signal, async stage => {
      if (command === 'doctor') return {summary: await doctor(stage, signal, opts.model)};
      if (command === 'arrange') return arrange(stage,signal,opts);
      const take = await recording(opts.file, stage, signal, opts.from, opts.to);
      return command === 'notes' ? notes(stage, signal, take, opts) : stems(stage, signal, take, opts.model);
    });
    console.log(JSON.stringify(summary));
  } catch (error) {
    if (signal.aborted) throw new Error('Stopped local analysis');
    // Native filesystem messages carry the full path. Keep diagnostics
    // useful when the command output becomes part of an agent session.
    if (error.code && error.syscall)
      throw new Error('Cannot prepare or write the analysis output (' + error.code + ')');
    throw error;
  } finally {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}

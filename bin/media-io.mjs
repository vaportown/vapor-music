// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {chmod, link, lstat, mkdir, mkdtemp, realpath, rm, rmdir, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, delimiter, dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readRecording} from '../samples/files.mjs';
import {checkLevel, checkSize, decodeWav, maxBytes, recordingWindow} from '../samples/wav.mjs';
import {floatWav} from './stems.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const writeNew = (path, bytes) => writeFile(path, bytes, {flag: 'wx', mode: 0o600});

export function localPath(value) {
  if (!value || !value.trim() || Buffer.byteLength(value) > 4096 ||
      /[\x00-\x1f\x7f]/.test(value) || /^[\\/]{2}/.test(value) ||
      (!isAbsolute(value) && /^[a-z][a-z0-9+.-]*:/i.test(value)))
    throw new RangeError('Choose a local file or directory');
  return resolve(value);
}

const same = (a, b) => a.dev === b.dev && a.ino === b.ino;
async function stillOwn(path, identity) {
  const current = await lstat(path, {bigint: true}).catch(() => null);
  return current && same(identity, current);
}

// Publish by exclusive links. A final rename over a concurrently created
// empty directory could hide another take. The JSON index appears last.
async function publish(stage, directory, names, signal) {
  await mkdir(directory, {mode: 0o700});
  const identity = await lstat(directory, {bigint: true});
  if (!identity.isDirectory()) throw new Error('Output directory changed. Choose another path');
  const linked = [];
  try {
    for (const name of names) {
      signal.throwIfAborted();
      const file = join(stage, name), path = join(directory, name);
      const source = await lstat(file, {bigint: true});
      if (!source.isFile() || !await stillOwn(directory, identity))
        throw new Error('Output changed during analysis. Choose another path');
      await chmod(file, 0o600);
      await link(file, path);
      linked.push({path, source});
    }
    signal.throwIfAborted();
  } catch (error) {
    if (await stillOwn(directory, identity)) {
      for (const {path, source} of linked)
        if (await stillOwn(path, source)) await unlink(path);
      await rmdir(directory).catch(() => {});
    }
    throw error;
  }
}

export async function stageOutput(selected, signal, analyze) {
  const out = selected && localPath(selected);
  const folder = await realpath(out ? dirname(out) : tmpdir());
  const parent = await lstat(folder, {bigint: true});
  const directory = out && join(folder, basename(out));
  if (directory && await lstat(directory).catch(e => { if (e.code !== 'ENOENT') throw e; }))
    throw new Error('Choose a new output directory. The requested path is in use');
  const stage = await mkdtemp(join(folder, '.music-'));
  const identity = await lstat(stage, {bigint: true});
  try {
    const {summary, files} = await analyze(stage);
    signal.throwIfAborted();
    if (!await stillOwn(folder, parent) || !await stillOwn(stage, identity))
      throw new Error('The working directory changed. Choose another path');
    if (directory) await publish(stage, directory, files, signal);
    return summary;
  } finally {
    if (await stillOwn(stage, identity)) await rm(stage, {recursive: true, force: true});
  }
}

// Give helpers verified bytes on stdin, never a user-supplied URL, file
// name, or shell command. Prevent implicit model downloads and user plugins.
function childOutput(command, args, cwd, signal, input, limit, seconds = 120) {
  signal.throwIfAborted();
  const paths = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  const env = {
    PATH: paths.join(delimiter), LANG: 'en_US.UTF-8', HOME: cwd, XDG_CACHE_HOME: cwd,
    TMPDIR: cwd, TEMP: cwd, TMP: cwd,
    HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', TORCH_FORCE_WEIGHTS_ONLY_LOAD: '1',
    ORT_DISABLE_TELEMETRY: '1',
    OPENBLAS_NUM_THREADS: '1', VECLIB_MAXIMUM_THREADS: '1', OMP_NUM_THREADS: '2', MKL_NUM_THREADS: '2',
  };
  if (process.platform === 'win32') Object.assign(env, {SYSTEMROOT: process.env.SYSTEMROOT, USERPROFILE: cwd});
  return new Promise((resolve, reject) => {
    let size = 0, reason, stderr = '';
    const chunks = [];
    const child = spawn(command, args, {cwd, env, windowsHide: true, shell: false});
    function cancel(error) {
      if (!reason) {
        reason = error;
        child.kill('SIGTERM');
      }
    }
    const stop = () => cancel(signal.reason);
    signal.addEventListener('abort', stop, {once: true});
    const timer = setTimeout(() => cancel(new Error('Local analysis timed out. Try a shorter selection')), seconds * 1000);
    child.on('error', error => {
      reason ??= new Error('Cannot start ' + command + ' (' + error.code + '). Run `vapor-music media doctor`');
    });
    child.stdin.on('error', error => { if (error.code !== 'EPIPE') cancel(error); });
    child.stdout.on('data', bytes => {
      size += bytes.length;
      if (size > limit) cancel(new RangeError('Analysis exceeded the output limit. Trim the recording'));
      else chunks.push(bytes);
    });
    child.stderr.on('data', bytes => { stderr = (stderr + bytes.toString('utf8')).slice(-4096); });
    child.on('close', code => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (reason) return reject(reason);
      if (code !== 0) {
        const message = stderr.match(/^Music: ([^\r\n]{1,240})$/m)?.[1];
        return reject(new Error(message || command + ' could not process the input. Check the local tools and recording'));
      }
      resolve(Buffer.concat(chunks, size));
    });
    child.stdin.end(input);
  });
}

const python = process.platform === 'win32' ? 'python' : 'python3';
const helper = fileURLToPath(new URL('./media.py', import.meta.url));

export async function runModel(action, stage, signal, model, audio, kind) {
  const weights = model && await readRecording(localPath(model), 84_025_440, 'model');
  if (model && !weights.length) throw new Error('Choose a nonempty model');
  if (audio) await writeNew(join(stage, 'input.wav'), floatWav({...audio, right: audio.right ?? audio.left}));
  const args = ['-IB', helper, action];
  if (kind === 'guitar') args.push('guitar');
  const bytes = await childOutput(python, args, stage, signal, weights, 16 * 1024 * 1024, audio ? 1800 : 60);
  let report;
  try { report = JSON.parse(bytes.toString('utf8')); }
  catch { throw new Error('Unexpected analysis output. Check the Python setup in docs/media.md'); }
  if (model && (report?.modelSha256 !== sha256(weights) ||
    !['basic-pitch', 'demucs', 'demucs-6s'].includes(report.engine) ||
    (action === 'stems' && report.engine === 'basic-pitch') ||
    (action === 'notes' && report.engine !== 'basic-pitch')))
    throw new Error('Model report differs from the selected file or command');
  return report;
}

export async function doctor(stage, signal, model) {
  let ffmpeg, models;
  try {
    const output = await childOutput('ffmpeg', ['-version'], stage, signal, undefined, 64 * 1024, 10);
    ffmpeg = output.toString().match(/^ffmpeg version (\S+)/)?.[1] ?? null;
  } catch { ffmpeg = null; }
  try {
    models = await runModel('doctor', stage, signal, model);
  } catch (error) {
    if (model) throw error;
    models = {error: error.message};
  }
  return {version: 1, builtIn: ['hpss', 'yin', 'drums'], ffmpeg, ...models};
}

async function decode(bytes, stage, signal) {
  const magic = bytes.toString('latin1', 0, 4);
  if (magic === 'RIFF') return {audio: decodeWav(bytes), format: 'wav'};
  const format = magic === 'fLaC' ? 'flac' : magic === 'FORM' ? 'aiff' :
    magic === 'OggS' ? 'ogg' : magic.startsWith('ID3') || (bytes[0] === 0xff && [0xe2, 0xf2, 0xfa].includes(bytes[1] & 0xfe)) ? 'mp3' : null;
  if (!format) throw new RangeError('Use WAV, MP3, FLAC, AIFF, or Ogg audio');
  // Select the demuxer explicitly. Playlist readers cannot request files or
  // network streams. Reject a recording that decodes past the sample limit.
  const rate = 44100;
  // To discard MP3 end padding the demuxer must seek to the end.
  // Buffer only the verified stdin bytes in the private staging folder.
  const input = format === 'mp3'
    ? ['-protocol_whitelist', 'cache,pipe', '-read_ahead_limit', '-1', '-f', format, '-i', 'cache:pipe:0']
    : ['-protocol_whitelist', 'pipe', '-f', format, '-i', 'pipe:0'];
  const pcm = await childOutput('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-threads', '1',
    ...input, '-map', '0:a:0',
    '-ar', String(rate), '-ac', '2', '-f', 'f32le', 'pipe:1'], stage, signal, bytes, maxBytes);
  const frames = pcm.length / 8;
  checkSize(rate, frames, 2, maxBytes);
  const left = new Float32Array(frames), right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = pcm.readFloatLE(8 * i);
    right[i] = pcm.readFloatLE(8 * i + 4);
  }
  const audio = {left, right, rate};
  checkLevel(audio);
  return {audio, format};
}

export async function recording(file, stage, signal, from, to) {
  const bytes = await readRecording(localPath(file));
  const {audio: recording, format} = await decode(bytes, stage, signal);
  const {start,frames,audio} = recordingWindow(recording, from, to);
  const input = {sha256: sha256(bytes), format, rate:audio.rate, startFrame:start, frames, channels:audio.right ? 2 : 1};
  return {input, audio};
}

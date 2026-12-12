// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {lstat, mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {encodeWav} from '../audio/wav.mjs';

// WAVE_FORMAT_IEEE_FLOAT preserves peaks above full scale. Its fact chunk
// counts sample frames, so a DAW can line up the tracks without scanning them.
function floatWav({left, right, rate}) {
  const frames = left.length, bytes = 8 * frames;
  const wav = Buffer.alloc(58 + bytes);
  wav.write('RIFF', 0); wav.writeUInt32LE(bytes + 50, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(18, 16); wav.writeUInt16LE(3, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(8 * rate, 28);
  wav.writeUInt16LE(8, 32); wav.writeUInt16LE(32, 34);
  wav.write('fact', 38); wav.writeUInt32LE(4, 42); wav.writeUInt32LE(frames, 46);
  wav.write('data', 50); wav.writeUInt32LE(bytes, 54);
  for (let i = 0; i < frames; i++) {
    wav.writeFloatLE(left[i], 58 + 8 * i);
    wav.writeFloatLE(right[i], 62 + 8 * i);
  }
  return wav;
}

// Catch common collisions before rendering. Exclusive opens also protect
// against a new file or symlink appearing after this check.
export async function stemDestination(directory, out = join(directory, 'mix.wav')) {
  if (!directory || !out || resolve(directory).toLowerCase() === resolve(out).toLowerCase())
    throw new RangeError('Choose a new stem directory and a separate WAV file');
  for (const path of [directory, out]) {
    const previous = await lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (previous) throw new Error('Choose an unused path. ' + path + ' already exists');
  }
  return {directory, out};
}

export async function writeStems(mix, {directory, out}) {
  // Ordinal prefixes distinguish names such as bassA and bassa even when
  // the destination treats upper and lowercase letters as the same.
  const width = Math.max(2, String(mix.stems.size).length);
  const files = [[join(directory, '0'.repeat(width) + '-returns.wav'), mix.returns]];
  for (const [id, stem] of mix.stems) {
    const name = id.slice(0, 64).replace(/[^a-zA-Z0-9@]/g, '_');
    files.push([join(directory, String(files.length).padStart(width, '0') + '-' + name + '.wav'), stem]);
  }
  const path = resolve(out).toLowerCase();
  if (files.some(([file]) => resolve(file).toLowerCase() === path)) throw new RangeError('Choose a separate WAV name for --out');
  await mkdir(directory, {mode: 0o700});
  const exclusive = {flag: 'wx', mode: 0o600};
  await writeFile(out, encodeWav(mix.left, mix.right, mix.rate), exclusive);
  for (const [file, stem] of files) await writeFile(file, floatWav(stem), exclusive);
}

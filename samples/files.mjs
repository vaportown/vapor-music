// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {constants} from 'node:fs';
import {lstat, open, realpath} from 'node:fs/promises';
import {basename, dirname, isAbsolute, join, resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {decodeWav, maxBytes} from './wav.mjs';

const attributes = {bigint: true};
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;
const unchanged = (a, b) => sameFile(a, b) && a.size === b.size &&
  a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

// Read exactly the size we approved, even if a file grows. Reject replacement
// or modification of a selected file during the read.
async function read(path, folder, limit, message, label = basename(path)) {
  try {
    const before = await lstat(path, attributes);
    if (!before.isFile()) throw new RangeError('Choose a regular file without a symbolic link');
    if (before.size > limit) throw new RangeError(message);
    const handle = await open(path, flags);
    try {
      const current = await lstat(dirname(path), attributes);
      if (!current.isDirectory() || !sameFile(folder, current))
        throw new RangeError('The directory changed. Select the file again');
      if (!unchanged(before, await handle.stat(attributes))) throw new RangeError('File changed before reading');
      const bytes = Buffer.alloc(Number(before.size));
      let offset = 0;
      while (offset < bytes.length) {
        const {bytesRead} = await handle.read(bytes, offset, bytes.length - offset);
        if (!bytesRead) throw new RangeError('File shortened while reading');
        offset += bytesRead;
      }
      if (!unchanged(before, await handle.stat(attributes)) || !unchanged(before, await lstat(path, attributes)))
        throw new RangeError('File changed while reading');
      return bytes;
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error.code) throw new Error('Cannot read ' + label + ' (' + error.code + ')');
    throw error;
  }
}

function localPath(path, kind = 'sample pack') {
  if (typeof path !== 'string' || !path || path.includes('\0') || Buffer.byteLength(path) > 4096 ||
    /^[\\/]{2}/.test(path) || (!isAbsolute(path) && /^[a-z][a-z0-9+.-]*:/i.test(path)))
    throw new RangeError('Choose a local ' + kind + ' path');
  return resolve(path);
}

/** Read a local recording once, before choosing a decoder. */
export async function readRecording(path, limit = maxBytes, kind = 'recording') {
  return readLocalFile(path, limit, kind, 'Choose a smaller local file');
}

/** Read a bounded snapshot of the selected file without following an alias. */
export async function readLocalFile(path, limit, kind, message) {
  const selected = localPath(path, kind);
  const label = 'the selected ' + kind;
  let directory, folder;
  try {
    directory = await realpath(dirname(selected));
    folder = await lstat(directory, attributes);
  } catch (error) {
    throw new Error('Cannot read ' + label + ' (' + error.code + ')');
  }
  if (!folder.isDirectory()) throw new RangeError('Choose a ' + kind + ' in a local directory');
  return read(join(directory, basename(selected)), folder, limit, message, label);
}

/** Use the same directory and read limits when loading and pinning a pack. */
export async function sampleDirectory(path) {
  const selected = localPath(path);
  let directory, folder;
  try {
    directory = await realpath(selected);
    folder = await lstat(directory, attributes);
  } catch (error) {
    throw new Error('Cannot open the sample pack directory (' + error.code + ')');
  }
  if (!folder.isDirectory()) throw new RangeError('Choose a directory for the sample pack');
  async function readJson(name) {
    const bytes = await read(join(directory, name), folder, 1024 ** 2, 'Keep the sample pack JSON at or below 1 MiB');
    try {
      return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
    } catch {
      throw new RangeError('Use a sample pack written in UTF-8 JSON');
    }
  }
  let remaining = maxBytes;
  async function load(name, expected, capacity) {
    const data = await read(join(directory, name), folder, remaining, 'Keep the WAV files at or below 256 MiB in total');
    remaining -= data.length;
    const sha256 = createHash('sha256').update(data).digest('hex');
    if (expected && sha256 !== expected)
      throw new RangeError('SHA-256 mismatch for ' + name + '. Choose the matching recording');
    return {audio: decodeWav(data, capacity), sha256};
  }
  return {readJson, load};
}

/** The caller selects the JSON file. It can name only WAVs beside that file. */
export async function readManifest(path) {
  const file = localPath(path);
  const {readJson, load} = await sampleDirectory(dirname(file));
  return {manifest: await readJson(basename(file)), load};
}

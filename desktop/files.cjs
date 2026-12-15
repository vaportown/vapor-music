// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {constants, open, rename, unlink} = require('node:fs/promises');
const {dirname, join} = require('node:path');
const {randomUUID} = require('node:crypto');

const projectLimit = 128 * 1024;
const takeLimit = 8 * 1024;

async function readText(path, limit, singleLink = false) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || (singleLink && info.nlink !== 1)) throw new Error('Choose a regular file.');
    if (info.size > limit) throw new Error('File exceeds the size limit.');
    // Limit the read itself, even if a writer appends after stat.
    const buffer = Buffer.alloc(limit + 1);
    let size = 0;
    while (size <= limit) {
      const {bytesRead} = await file.read(buffer, size, buffer.length - size);
      if (bytesRead === 0) return new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, size));
      size += bytesRead;
    }
    throw new Error('File exceeds the size limit.');
  } finally {
    await file.close();
  }
}

function scoreExtension(text) {
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text) > projectLimit) {
    throw new Error('Choose a score or project up to 128 KiB.');
  }
  return text.trimStart().startsWith('{') ? 'vmusic' : 'v19';
}

async function saveText(path, text) {
  scoreExtension(text);
  const temp = join(dirname(path), '.vapor-' + randomUUID());
  const file = await open(temp, 'wx', 0o600);
  try {
    try {
      await file.writeFile(text);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, path);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

module.exports = {projectLimit, takeLimit, readText, saveText, scoreExtension};

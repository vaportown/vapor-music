// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {constants, open, rename, unlink} = require('node:fs/promises');
const {dirname, join} = require('node:path');
const {randomUUID} = require('node:crypto');

// media notes and media arrange write score.txt. Read it through the
// same UTF-8, file-size and score checks as a .v19 file.
const scoreExtensions = ['v19', 'vmusic', 'txt'];
const projectLimit = 128 * 1024;
const takeLimit = 8 * 1024;
// The desktop bundle reads set replies before the Studio worker parses them.
const setLimit = 32 * 1024;

async function readText(path, limit, singleLink = false) {
  return (await readSnapshot(path, limit, singleLink)).text;
}

// Observe the version on the same open file as the bytes. A replacement
// by rename during the read belongs to the next poll.
async function readSnapshot(path, limit, singleLink) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat({bigint: true});
    if (!info.isFile() || (singleLink && info.nlink !== 1n)) throw new Error('Choose a regular file.');
    if (info.size > limit) throw new Error('File exceeds the size limit.');
    // Limit the read itself, even if a writer appends after stat.
    const buffer = Buffer.alloc(limit + 1);
    let size = 0;
    while (size <= limit) {
      const {bytesRead} = await file.read(buffer, size, buffer.length - size);
      if (bytesRead === 0) {
        const text = new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, size));
        return {text, revision: [info.dev, info.ino, info.mtimeNs, info.ctimeNs].join('/')};
      }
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

// The editor suggests the name it gives a download. Take it only when it
// is a bare file name of the expected kind that every system accepts.
// Anything else gets the fixed name, and the person chooses in the dialog.
function saveName(name, ext) {
  const fallback = 'Vapor Music.' + ext;
  const end = '.' + ext;
  if (typeof name !== 'string' || !name.endsWith(end) || Buffer.byteLength(name) > 120) return fallback;
  const stem = name.slice(0, -end.length);
  if (!stem || /[<>:"/\\|?*]/.test(stem) || /^[. ]|[. ]$/.test(stem)) return fallback;
  // Control characters, marks that do not show or that reorder the name,
  // line separators, and halves of a character.
  if (/[\p{Cc}\p{Cf}\u2028\u2029]|[\ud800-\udfff]/u.test(stem)) return fallback;
  if (/^(con|prn|aux|nul|conin\$|conout\$|clock\$|(com|lpt)[0-9¹²³])$/i.test(stem.split('.')[0].trim())) return fallback;
  return name;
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

// Studio uses a fragment for large arrangements. Both score forms open
// the same browser player. Keep its host and the native URL size bound.
function canOpenLink(url) {
  if (typeof url !== 'string' || url.length >= 32768) return false;
  return /^https:\/\/vapor\.town\/music\/(?:play\/#\/)?v19[./][^?#\\\s]*$/.test(url) ||
    /^https:\/\/vapor\.town\/music\/s\/[a-f0-9]{64}$/.test(url) ||
    url === 'https://vapor.town/docs/getting-started';
}

module.exports = {canOpenLink, projectLimit, takeLimit, setLimit, readText, readSnapshot, saveText, saveName, scoreExtension, scoreExtensions};

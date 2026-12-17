// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {readLocalFile} from '../samples/files.mjs';

async function standardInput(limit, message) {
  const chunks = [];
  let size = 0;
  for await (const bytes of process.stdin) {
    size += bytes.length;
    if (size > limit) throw new RangeError(message);
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

// These diagnostics often appear in a session transcript. Never echo a
// local path, a malformed JSON fragment, or the contents of a reply.
export async function agentText(path, kind, kib = 128) {
  const limit = kib * 1024;
  const message = 'Use a ' + kind + ' up to ' + kib + ' KiB.';
  const bytes = path === '-' ? await standardInput(limit, message) : await readLocalFile(path, limit, kind, message);
  try {
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  } catch {
    throw new RangeError('Use UTF-8 for the ' + kind + '.');
  }
}

export function parseInput(text, kind) {
  try { return JSON.parse(text); }
  catch { throw new RangeError('Use valid JSON for the ' + kind + '.'); }
}

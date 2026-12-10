// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export async function contentDigest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), octet => octet.toString(16).padStart(2, '0')).join('');
}

// A chunked response or a decompressed request can exceed its advertised size.
export async function readBoundedBytes(message, limit, sizeError, missingError) {
  const length = message.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw new RangeError(sizeError);
  if (!message.body) throw new Error(missingError);
  const reader = message.body.getReader();
  let total = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new RangeError(sizeError);
      }
      if (value.length) chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {contentDigest, readBoundedBytes} from '../content-bytes.mjs';

export const revision = '0bd21da7698eaf29a0d7de3992de8a46ef624add';
export const manifest = [
  ['stories260K.bin', 'b0a507e7ad0f626624f17112325e66691f9076d622e1d3274d103d00299f2696', 1056540],
  ['tok512.bin', '037cb335abb25d1fa9e8ecae30ed2a3a8ace9302862ebcdc05d51a6bbb10c312', 6227]
];
export const tinySource = name => 'https://huggingface.co/karpathy/tinyllamas/resolve/' + revision + '/stories260K/' + name;

async function verify(value, [name, checksum, size]) {
  const view = value instanceof ArrayBuffer ? new Uint8Array(value)
    : ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : null;
  if (!view || view.byteLength !== size) throw new RangeError('Invalid TinyStories size for ' + name);
  const bytes = new Uint8Array(view);
  if (await contentDigest(bytes) !== checksum) throw Error('Invalid TinyStories checksum for ' + name);
  return bytes.buffer;
}

export function verifyTinyStoriesAssets(model, tokenizer) {
  return Promise.all([verify(model, manifest[0]), verify(tokenizer, manifest[1])]);
}

async function loadAsset(spec, base, fetcher, cache) {
  const [name, , size] = spec;
  const url = new URL(name, base), key = new URL(url);
  key.searchParams.set('revision', revision);
  const read = async response => verify(await readBoundedBytes(response, size,
    'Invalid TinyStories size for ' + name, 'Missing TinyStories data for ' + name), spec);
  const stored = await cache?.match(key).catch(() => undefined);
  if (stored) {
    try { return await read(stored); }
    catch { await cache.delete(key).catch(() => undefined); }
  }
  const response = await fetcher(url, {signal: AbortSignal.timeout(15000), credentials:'omit'});
  if (!response.ok) throw Error('TinyStories download failed for ' + name + ' (' + response.status + ')');
  const bytes = await read(response);
  await cache?.put(key, new Response(bytes)).catch(() => undefined);
  return bytes;
}

// Keep the original site worker's default. Embedders supply their own model directory.
export async function loadTinyStoriesAssets(baseURL, fetcher = globalThis.fetch) {
  const base = new URL(baseURL?.href ?? baseURL ?? '/models/film/', globalThis.location?.href);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  let cache;
  try { cache = await globalThis.caches?.open('vapor-music-model-' + revision); } catch {}
  return Promise.all(manifest.map(spec => loadAsset(spec, base, fetcher, cache)));
}

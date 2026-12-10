// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// TinyStories 260K, a CPU-only forward pass for the pinned llama2.c checkpoint.
// Upstream weight layout, tokenizer and architecture: /licenses/tinyllamas.txt.
export function readVocabulary(buffer) {
  const view = new DataView(buffer);
  const utf8 = new TextDecoder();
  const encoder = new TextEncoder();
  const pieces = [], scores = [], ids = new Map();
  let cursor = 4; // maximum piece length
  while (cursor < buffer.byteLength) {
    const score = view.getFloat32(cursor, true);
    const length = view.getUint32(cursor + 4, true);
    const piece = utf8.decode(new Uint8Array(buffer, cursor + 8, length));
    ids.set(piece, pieces.length);
    pieces.push(piece);
    scores.push(score);
    cursor += 8 + length;
  }
  if (pieces.length !== 512) throw Error('Unexpected TinyStories vocabulary');
  function encode(text) {
    const tokens = text ? [ids.get(' ')] : [];
    for (const character of text) {
      const token = ids.get(character);
      if (token !== undefined) tokens.push(token);
      else for (const byte of encoder.encode(character)) tokens.push(byte + 3);
    }
    while (tokens.length > 1) {
      let bestScore = -Infinity, index = -1, merged;
      for (let i = 0; i + 1 < tokens.length; i++) {
        const id = ids.get(pieces[tokens[i]] + pieces[tokens[i + 1]]);
        if (id !== undefined && scores[id] > bestScore) {
          bestScore = scores[id];
          index = i;
          merged = id;
        }
      }
      if (index === -1) break;
      tokens.splice(index, 2, merged);
    }
    return tokens;
  }
  return {encode, pieces};
}

function project(out, input, matrix, start = 0) {
  const width = input.length, height = out.length;
  for (let row = 0; row < height; row++) {
    let sum = 0;
    for (let col = 0; col < width; col++) sum += matrix[start++] * input[col];
    out[row] = sum;
  }
}

function normalize(out, input, scales, start) {
  let sum = 0;
  for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
  const factor = 1 / Math.sqrt(1e-5 + sum / input.length);
  for (let i = 0; i < input.length; i++) out[i] = scales[start + i] * factor * input[i];
}

function rotate(vector, position, headSize) {
  for (let i = 0; i < vector.length; i += 2) {
    const angle = position / 10000 ** ((i % headSize) / headSize);
    const a = vector[i], b = vector[i + 1];
    vector[i] = a * Math.cos(angle) - b * Math.sin(angle);
    vector[i + 1] = a * Math.sin(angle) + b * Math.cos(angle);
  }
}

export function tinyStories(buffer) {
  const [dim, hidden, layers, heads, kvHeads, vocab, context] = new Int32Array(buffer, 0, 7);
  if ([dim, hidden, layers, heads, kvHeads, vocab, context].join() !== '64,172,5,8,4,512,512') {
    throw Error('Unexpected TinyStories configuration');
  }
  const size = dim / heads, kv = size * kvHeads;
  const data = new Float32Array(buffer, 28);
  let cursor = 0;
  function weights(count) {
    const start = cursor;
    cursor += count;
    return data.subarray(start, cursor);
  }
  const embedding = weights(vocab * dim), attNorm = weights(layers * dim);
  const wq = weights(layers * dim * dim), wk = weights(layers * dim * kv), wv = weights(layers * dim * kv);
  const wo = weights(layers * dim * dim), ffnNorm = weights(layers * dim);
  const w1 = weights(layers * dim * hidden), w2 = weights(layers * dim * hidden), w3 = weights(layers * dim * hidden);
  const finalNorm = weights(dim);
  if (cursor + context * size !== data.length) throw Error('Unexpected TinyStories weights');
  const f32 = length => new Float32Array(length);
  const x = f32(dim), norm = f32(dim), q = f32(dim), mixed = f32(dim);
  const up = f32(hidden), gate = f32(hidden), scores = f32(context), logits = f32(vocab);
  const keys = f32(layers * context * kv), values = f32(keys.length);

  // Each new shot starts at position 0, overwriting the prefix of the shared KV cache.
  function forward(token, position, classify = true) {
    if (position >= context) throw Error('TinyStories context exceeded');
    x.set(embedding.subarray(token * dim, (token + 1) * dim));
    for (let l = 0; l < layers; l++) {
      const base = l * context * kv;
      const offset = base + position * kv;
      const key = keys.subarray(offset, offset + kv), value = values.subarray(offset, offset + kv);
      normalize(norm, x, attNorm, l * dim);
      project(q, norm, wq, l * dim * dim);
      project(key, norm, wk, l * kv * dim);
      project(value, norm, wv, l * kv * dim);
      rotate(q, position, size);
      rotate(key, position, size);
      for (let h = 0; h < heads; h++) {
        const query = h * size;
        const bank = base + Math.floor(h * kvHeads / heads) * size;
        let max = -Infinity;
        for (let t = 0; t <= position; t++) {
          let dot = 0;
          for (let j = 0; j < size; j++) dot += q[query + j] * keys[bank + t * kv + j];
          scores[t] = dot / Math.sqrt(size);
          max = Math.max(max, scores[t]);
        }
        let total = 0;
        for (let t = 0; t <= position; t++) total += scores[t] = Math.exp(scores[t] - max);
        mixed.fill(0, query, query + size);
        for (let t = 0; t <= position; t++) {
          const weight = scores[t] / total;
          for (let j = 0; j < size; j++) mixed[query + j] += weight * values[bank + t * kv + j];
        }
      }
      project(norm, mixed, wo, l * dim * dim);
      for (let j = 0; j < dim; j++) x[j] += norm[j];
      normalize(norm, x, ffnNorm, l * dim);
      project(up, norm, w1, l * dim * hidden);
      project(gate, norm, w3, l * dim * hidden);
      for (let j = 0; j < hidden; j++) up[j] *= gate[j] / (1 + Math.exp(-up[j]));
      project(norm, up, w2, l * dim * hidden);
      for (let j = 0; j < dim; j++) x[j] += norm[j];
    }
    if (classify) {
      normalize(norm, x, finalNorm, 0);
      project(logits, norm, embedding);
      return logits;
    }
  }
  return {forward};
}

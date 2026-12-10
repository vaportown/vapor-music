// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {deflateSync} from 'node:zlib';

const crcTable = Uint32Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(bytes) { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
/** Encode RGB pixels (Uint8Array, width*height*3) as a PNG. */
export function encodePng(rgb, width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width * 3 + 1)] = 0; Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1); }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** A spectrogram as a picture: low notes at the bottom, time left to right, brighter is louder. */
export function spectrogramPng({data, columns, rows}, {floor = -84, ceiling = -12} = {}) {
  const rgb = new Uint8Array(columns * rows * 3);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const x = Math.max(0, Math.min(1, (data[r * columns + c] - floor) / (ceiling - floor))), at = ((rows - 1 - r) * columns + c) * 3;
    rgb[at] = 255 * Math.min(1, Math.max(0, 1.6 * x - .3)); rgb[at + 1] = 255 * Math.min(1, Math.max(0, 1.9 * x - .9)) + 40 * x * (1 - x);
    rgb[at + 2] = 255 * Math.min(1, .25 + 1.4 * x * (1 - x) + Math.max(0, 2.5 * x - 1.9));
  }
  return encodePng(rgb, columns, rows);
}

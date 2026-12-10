// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

/** Encode stereo float samples as a 16-bit WAV file (Uint8Array), with triangular dither. */
export function encodeWav(left, right, rate) {
  const frames = left.length, bytes = new Uint8Array(44 + frames * 4), view = new DataView(bytes.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + frames * 4, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, frames * 4, true);
  let state = 22222;
  const dither = () => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return state / 4294967296 - .5; };
  for (let i = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, left[i])) * 32767 + dither() + dither();
    const r = Math.max(-1, Math.min(1, right[i])) * 32767 + dither() + dither();
    view.setInt16(44 + i * 4, Math.max(-32768, Math.min(32767, Math.round(l))), true);
    view.setInt16(46 + i * 4, Math.max(-32768, Math.min(32767, Math.round(r))), true);
  }
  return bytes;
}

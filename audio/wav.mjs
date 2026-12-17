// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

/** Encode stereo float samples as a 16-bit WAV file (Uint8Array), with triangular dither. */
export function encodeWav(left, right, rate) {
  return wavEncoder(left.length, rate)(left, right);
}

// One dither sequence for the whole file, independent of render size.
// The first block carries the header. Later blocks contain only PCM.
export function wavEncoder(frames, rate) {
  let at = 0, state = 22222;
  const dither = () => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return state / 4294967296 - .5; };
  return (left, right) => {
    const offset = at === 0 ? 44 : 0;
    const bytes = new Uint8Array(offset + left.length * 4), view = new DataView(bytes.buffer);
    if (!at) header(view, frames, rate);
    for (let i = 0; i < left.length; i++) {
      const l = Math.max(-1, Math.min(1, left[i])) * 32767 + dither() + dither();
      const r = Math.max(-1, Math.min(1, right[i])) * 32767 + dither() + dither();
      view.setInt16(offset + i * 4, Math.max(-32768, Math.min(32767, Math.round(l))), true);
      view.setInt16(offset + 2 + i * 4, Math.max(-32768, Math.min(32767, Math.round(r))), true);
    }
    at += left.length;
    return bytes;
  };
}

function header(view, frames, rate) {
  const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + frames * 4, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, frames * 4, true);
}

// WAVE_FORMAT_IEEE_FLOAT preserves peaks above full scale. Its fact chunk
// counts sample frames, so a DAW can line up the tracks without scanning them.
export function stereoFloat({left, right = left, rate}) {
  const frames = left.length, bytes = 8 * frames;
  const wav = new Uint8Array(58 + bytes), view = new DataView(wav.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) wav[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, bytes + 50, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 18, true); view.setUint16(20, 3, true); view.setUint16(22, 2, true);
  view.setUint32(24, rate, true); view.setUint32(28, 8 * rate, true);
  view.setUint16(32, 8, true); view.setUint16(34, 32, true);
  text(38, 'fact'); view.setUint32(42, 4, true); view.setUint32(46, frames, true);
  text(50, 'data'); view.setUint32(54, bytes, true);
  for (let i = 0; i < frames; i++) {
    view.setFloat32(58 + 8 * i, left[i], true);
    view.setFloat32(62 + 8 * i, right[i], true);
  }
  return wav;
}

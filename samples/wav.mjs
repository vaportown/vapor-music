// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Check both the declared duration and the space for unpacked samples before
// allocating a channel. A mono 16-bit file doubles in size when decoded.
export const maxBytes = 256 * 1024 * 1024;

export function checkSize(rate, frames, channels, remaining) {
  if (!Number.isInteger(rate) || rate < 8000 || rate > 96000)
    throw new RangeError('Use an integer sample rate from 8000 to 96000 Hz');
  if (!Number.isSafeInteger(frames) || frames < 1 || frames > rate * 1800)
    throw new RangeError('Use a nonempty recording up to 30 minutes long');
  if (frames * channels * 4 > remaining)
    throw new RangeError('Keep the decoded audio under 256 MiB per sample pack');
}

export function checkLevel(audio) {
  // Leave room for DAW stems above full scale while keeping extreme float
  // values out of the mixer and its feedback paths.
  for (const channel of [audio.left, audio.right]) {
    if (!channel) continue;
    for (let i = 0; i < channel.length; i++) {
      if (!(Math.abs(channel[i]) <= 16))
        throw new RangeError('Use finite audio samples between -16 and 16');
    }
  }
}

const tagAt = (bytes, at) => String.fromCharCode(bytes[at], bytes[at+1], bytes[at+2], bytes[at+3]);
const guid = [0,0,0,0,16,0,128,0,0,170,0,56,155,113];

function format(view, at, size) {
  if (size !== 16 && size !== 18 && size !== 40) throw new RangeError('Invalid WAV format length');
  let tag = view.getUint16(at, true);
  const channels = view.getUint16(at + 2, true), rate = view.getUint32(at + 4, true);
  const stride = view.getUint16(at + 12, true), bits = view.getUint16(at + 14, true);
  // FFmpeg uses WAVE_FORMAT_EXTENSIBLE for 24-bit PCM. Check the full
  // subformat GUID and the number of significant bits.
  if (tag === 0xfffe) {
    if (size !== 40 || view.getUint16(at + 16, true) !== 22 || view.getUint16(at + 18, true) !== bits
      || !guid.every((value, i) => view.getUint8(at + 26 + i) === value))
      throw new RangeError('Unsupported extended WAV format');
    tag = view.getUint16(at + 24, true);
  } else if (size === 40 || (size === 18 && view.getUint16(at + 16, true) !== 0)) {
    throw new RangeError('Invalid WAV format extension');
  }
  if ((channels !== 1 && channels !== 2) ||
    !(tag === 1 && [16, 24, 32].includes(bits) || tag === 3 && bits === 32))
    throw new RangeError('Use a mono or stereo WAV with 16-, 24-, or 32-bit PCM or 32-bit float audio');
  if (stride !== channels * bits / 8 || view.getUint32(at + 8, true) !== stride * rate)
    throw new RangeError('WAV frame size or byte rate differs from the format');
  return {channels, rate, stride, bits, float: tag === 3};
}

/** Decode one bounded RIFF file. Reject partial frames and ambiguous chunks. */
export function decodeWav(bytes, remaining = maxBytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > maxBytes)
    throw new RangeError('Use WAV bytes up to 256 MiB');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tagAt(bytes,0) !== 'RIFF' || view.getUint32(4, true) !== bytes.length - 8
    || tagAt(bytes,8) !== 'WAVE') throw new RangeError('Use a complete RIFF WAV file');
  let fmt, start, length, chunks = 0;
  for (let at = 12; at < bytes.length;) {
    if (++chunks > 4096 || at + 8 > bytes.length) throw new RangeError('Invalid WAV chunk table');
    const id = tagAt(bytes, at), size = view.getUint32(at + 4, true);
    at += 8;
    if (at + size > bytes.length) throw new RangeError('Truncated WAV chunk');
    if (id === 'fmt ') {
      if (fmt) throw new RangeError('Duplicate WAV format');
      fmt = format(view, at, size);
    } else if (id === 'data') {
      if (!fmt || start !== undefined || size % fmt.stride) throw new RangeError('Invalid WAV data chunk');
      start = at;
      length = size;
    }
    // Python's wave module omits the final pad byte on odd mono 24-bit takes.
    at += size;
    if (at < bytes.length || id !== 'data') at += size % 2;
    if (at > bytes.length) throw new RangeError('Truncated WAV padding');
  }
  if (start === undefined) throw new RangeError('Missing WAV data');
  const {channels, rate, stride, bits, float} = fmt, frames = length / stride;
  checkSize(rate, frames, channels, remaining);
  const left = new Float32Array(frames), right = channels === 2 ? new Float32Array(frames) : undefined;
  const width = bits / 8, full = 2 ** (bits - 1);
  const read = float ? at => view.getFloat32(at, true)
    : width === 2 ? at => view.getInt16(at, true) / full
    : width === 3 ? at => (view.getInt8(at+2) * 65536 + view.getUint16(at, true)) / full
    : at => view.getInt32(at, true) / full;
  for (let i = 0, at = start; i < frames; i++, at += stride) {
    left[i] = read(at);
    if (right) right[i] = read(at + width);
  }
  const audio = {rate, left, right};
  if (float) checkLevel(audio);
  return audio;
}

// Each output WAV uses stereo float, including when the input is mono.
const maxFloatFrames = Math.floor((maxBytes - 58) / 8);
const maxSeconds = 600;
export const recordingFrameLimit = rate => Math.min(rate * maxSeconds, maxFloatFrames);

/** A half-open interval in decoded samples. The two stems always share this clock. */
export function recordingWindow({left, right, rate}, from = 0, to) {
  if (!(left instanceof Float32Array) || (right !== undefined &&
      (!(right instanceof Float32Array) || left.length !== right.length)))
    throw new RangeError('Use matching Float32Array channels');
  checkSize(rate, left.length, right ? 2 : 1, maxBytes);
  const start = Math.round(from * rate), end = to === undefined ? left.length : Math.round(to * rate);
  if (!Number.isFinite(from) || from < 0 || (to !== undefined && !Number.isFinite(to))
      || !(end > start && end <= left.length))
    throw new RangeError('Choose a range inside the recording in increasing seconds');
  const frames = end - start;
  if (frames > rate * maxSeconds) throw new RangeError('Select up to 10 minutes with from and to');
  if (frames > maxFloatFrames) throw new RangeError('Select a shorter passage for 256 MiB stereo WAV files');
  return {start, frames, audio:{left:left.subarray(start,end), right:right?.subarray(start,end), rate}};
}

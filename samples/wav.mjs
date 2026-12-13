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

function format(bytes, at, size) {
  if (size !== 16 && size !== 18 && size !== 40) throw new RangeError('Invalid WAV format length');
  let tag = bytes.readUInt16LE(at);
  const channels = bytes.readUInt16LE(at + 2), rate = bytes.readUInt32LE(at + 4);
  const stride = bytes.readUInt16LE(at + 12), bits = bytes.readUInt16LE(at + 14);
  // FFmpeg uses WAVE_FORMAT_EXTENSIBLE for 24-bit PCM. Check the full
  // subformat GUID and the number of significant bits.
  if (tag === 0xfffe) {
    if (size !== 40 || bytes.readUInt16LE(at + 16) !== 22 || bytes.readUInt16LE(at + 18) !== bits
      || bytes.toString('hex', at + 26, at + 40) !== '000000001000800000aa00389b71')
      throw new RangeError('Unsupported extended WAV format');
    tag = bytes.readUInt16LE(at + 24);
  } else if (size === 40 || (size === 18 && bytes.readUInt16LE(at + 16) !== 0)) {
    throw new RangeError('Invalid WAV format extension');
  }
  if ((channels !== 1 && channels !== 2) ||
    !(tag === 1 && [16, 24, 32].includes(bits) || tag === 3 && bits === 32))
    throw new RangeError('Use a mono or stereo WAV with 16-, 24-, or 32-bit PCM or 32-bit float audio');
  if (stride !== channels * bits / 8 || bytes.readUInt32LE(at + 8) !== stride * rate)
    throw new RangeError('WAV frame size or byte rate differs from the format');
  return {channels, rate, stride, bits, float: tag === 3};
}

/** Decode one bounded RIFF file. Reject partial frames and ambiguous chunks. */
export function decodeWav(bytes, remaining = maxBytes) {
  if (bytes.length < 12 || bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.readUInt32LE(4) !== bytes.length - 8
    || bytes.toString('latin1', 8, 12) !== 'WAVE') throw new RangeError('Use a complete RIFF WAV file');
  let fmt, start, length, chunks = 0;
  for (let at = 12; at < bytes.length;) {
    if (++chunks > 4096 || at + 8 > bytes.length) throw new RangeError('Invalid WAV chunk table');
    const id = bytes.toString('latin1', at, at + 4), size = bytes.readUInt32LE(at + 4);
    at += 8;
    if (at + size > bytes.length) throw new RangeError('Truncated WAV chunk');
    if (id === 'fmt ') {
      if (fmt) throw new RangeError('Duplicate WAV format');
      fmt = format(bytes, at, size);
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
  const read = float ? at => bytes.readFloatLE(at) : at => bytes.readIntLE(at, width) / full;
  for (let i = 0, at = start; i < frames; i++, at += stride) {
    left[i] = read(at);
    if (right) right[i] = read(at + width);
  }
  const audio = {rate, left, right};
  if (float) checkLevel(audio);
  return audio;
}

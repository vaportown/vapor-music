// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {checkLevel, decodeWav as readWav, recordingWindow} from '../samples/wav.mjs';
import {instrument} from '../track/catalog.mjs';
import {stereoFloat} from './wav.mjs';
import {drums, melody, separate} from './media-dsp.mjs';
import {recordingHarmony} from './media-harmony.mjs';
import {patches, recordingGrid, transcribe} from './media-notes.mjs';

export {arrangeTranscriptions} from './media-notes.mjs';

/** Decode an entire PCM or float WAV, preserving its sample rate and channels. */
export function decodeWav(bytes) {
  return readWav(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
}

/** Keep the level and phase of each stem, including samples above full scale. */
export function encodeFloatWav(recording) {
  const {audio} = recordingWindow(recording);
  checkLevel(audio);
  return stereoFloat(audio);
}

// Capture the selected frames before yielding. A host can reuse its
// buffers for the next recording while these samples are being analyzed.
function capture(recording, {from, to, signal}) {
  signal?.throwIfAborted();
  const {audio} = recordingWindow(recording, from, to);
  const copy = {
    rate: audio.rate,
    left: new Float32Array(audio.left),
    right: audio.right && new Float32Array(audio.right)
  };
  checkLevel(copy);
  return copy;
}

/** Estimate harmonic and percussive parts with a shared stereo mask. */
export async function splitRecording(recording, options = {}) {
  const {signal} = options;
  const layers = await separate(capture(recording, options), signal);
  signal?.throwIfAborted();
  for (const part of Object.values(layers)) {
    if (part.left === part.right) part.right = part.left.slice();
    checkLevel(part);
  }
  return layers;
}

/** Transcribe one pitched line or a kick, snare, and hi-hat part locally. */
export async function transcribeRecording(recording, options = {}) {
  const {kind = 'melody', bpm, timing = 'grid', minConfidence = 0, signal} = options;
  if (!patches.has(kind)) throw new RangeError('Choose a melody, bass, guitar, piano, vocals, other, or drums');
  const patch = instrument(options.patch ?? patches.get(kind));
  if (patch?.kind !== (kind === 'drums' ? 'kit' : 'pitched'))
    throw new RangeError('Choose a matching instrument or kit');
  if (bpm !== undefined && (!Number.isFinite(bpm) || bpm < 20 || bpm > 300))
    throw new RangeError('Use 20 to 300 bpm');
  const clock = recordingGrid(options);
  const harmony = recordingHarmony(options);
  if (!['grid','played'].includes(timing)) throw new RangeError('Choose grid or played timing');
  if (!Number.isFinite(minConfidence) || minConfidence < 0 || minConfidence > 1)
    throw new RangeError('Use a confidence threshold from 0 to 1');
  const audio = capture(recording, options);
  const kit = kind === 'drums';
  const events = kit ? await drums(audio, signal) : await melody(audio, kind, signal);
  signal?.throwIfAborted();
  return {kind, engine: kit ? 'drums' : 'yin', patch:patch.id, candidateCount:events.length,
    ...transcribe(events, {kind, patch:patch.id, bpm, ...clock, timing, harmony, minimum:minConfidence, duration:audio.left.length / audio.rate})};
}

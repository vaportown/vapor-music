// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import {maxBytes, recordingWindow} from '../samples/wav.mjs';
import {decodeWav, encodeFloatWav, splitRecording, transcribeRecording} from '../audio/recording.mjs';
import {performanceFor} from './core.mjs';

// Keep the full recording and its two layers off the playback thread.
// A pair of peaks per bin includes transients shorter than a canvas pixel.
function peaks({left, right}) {
  const bins = Math.min(2048, left.length);
  const values = new Float32Array(bins * 2);
  let i = 0;
  for (let b = 0; b < bins; b++) {
    const end = Math.floor((b + 1) * left.length / bins);
    let min = 0, max = 0;
    for (; i < end; i++) {
      min = Math.min(min, left[i], right?.[i] ?? 0);
      max = Math.max(max, left[i], right?.[i] ?? 0);
    }
    values[2*b] = min;
    values[2*b+1] = max;
  }
  return values;
}

export function recordingReader(post) {
  let current, original, split;
  return async ({action, id, file, from, to, source = 'original', options}) => {
    if (action === 'cancel') {
      if (current?.id === id) {
        current.controller.abort();
        current = null;
      }
      return;
    }
    current?.controller.abort();
    const job = current = {id, controller: new AbortController()};
    const {signal} = job.controller;
    try {
      if (action === 'decode') {
        original = split = null;
        if (!(file instanceof Blob) || file.size > maxBytes)
          throw new RangeError('Choose a WAV file up to 256 MiB.');
        const bytes = await file.arrayBuffer();
        if (job !== current) return;
        original = decodeWav(bytes);
        const overview = peaks(original);
        post({id, rate:original.rate, frames:original.left.length, stereo:!!original.right, overview}, [overview.buffer]);
        return;
      }
      if (!original) throw new RangeError('Open a WAV file first.');
      const {audio, start, frames} = recordingWindow(original, from, to);
      if (action === 'split') {
        split = null;
        const layers = await splitRecording(audio, {signal});
        if (job !== current) return;
        split = {start, frames, layers};
        post({id});
        return;
      }
      let input = audio;
      if (source !== 'original') {
        if (!['harmonic','percussive'].includes(source) || split?.start !== start || split.frames !== frames)
          throw new RangeError('Split this selection before using its layers.');
        input = split.layers[source];
      }
      if (action === 'notes') {
        const take = await transcribeRecording(input, {...options, signal});
        if (job !== current) return;
        // The score can span more bars than the live editor admits.
        if (take.score) {
          try {
            performanceFor(take.score);
          } catch (error) {
            if (!(error instanceof RangeError)) throw error;
            take.score = null;
            take.warnings.push('Use a shorter passage for a new project. Save MIDI to keep every note.');
          }
        }
        post({id,take}, [take.midi.buffer]);
      } else if (action === 'wav') {
        const bytes = encodeFloatWav(input);
        post({id, bytes}, [bytes.buffer]);
      } else if (action === 'preview') {
        // Preview a bounded copy so playback cannot detach the original.
        const end = Math.min(frames, input.rate * 30);
        const channels = [input.left, input.right].filter(Boolean).map(ch => ch.slice(0,end));
        let peak = .001;
        for (const channel of channels)
          for (let i = 0; i < end; i++) peak = Math.max(peak, Math.abs(channel[i]));
        post({id, channels, rate:input.rate, peak},channels.map(ch => ch.buffer));
      } else throw new Error('Unknown recording operation.');
    } catch (error) {
      if (job === current) post({id, error:error.message});
    } finally {
      if (job === current) current = null;
    }
  };
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {restore} from './workspace.mjs';
import {waveWriter} from './export.mjs';
import {recordingReader} from './recording-reader.mjs';
import {loadLevels} from '../audio/calibration.mjs';
import {performanceFor} from './core.mjs';
import {loopStream} from '../audio/live-loop.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';

// Each worker serves either the export or the live monitors. The
// monitors reuse the same attacks through an A/B switch or a loop join.
let cache;
const notes = (limit) => (cache ??= noteCache(limit));
const renders = new Map();
// A monitor mix changes only the rendered audio. Score links and the
// project always contain every part, including muted instruments.
function compile(text) {
  if (text[0] !== '{') return performanceFor(text);
  const {score, muted} = JSON.parse(text);
  const p = performanceFor(score),
    excluded = new Set(muted);
  return {...p, events: p.events.filter((e) => !excluded.has(e.part))};
}

const post = (message, transfer) => self.postMessage(message, transfer ?? []);
// One turn per slice gives stop, edit, and fader messages a chance to
// run without paying a nested timer delay for every warm-up block.
const turns = [];
let port;
function defer(next) {
  if (!port) {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => turns.shift()();
    port = channel.port2;
  }
  turns.push(next);
  port.postMessage(null);
}
const channels = new Map();
const render = text => createRenderer(compile(text), {cache: notes(48), rate: 44100, tail: 2});
const writeWave = waveWriter(render);
const readRecording = recordingReader(post);
self.onmessage = ({data}) => {
  if (data.type === 'history') {
    let book = null;
    try { book = restore(data.raw); } catch {}
    return post({book});
  }
  if (data.type === 'levels') return loadLevels(data.data);
  if (data.type === 'wav') {
    const result = writeWave(data);
    return post(result, result.bytes ? [result.bytes.buffer] : []);
  }
  if (data.type === 'recording') return readRecording(data);
  if (data.type) {
    const {id, type} = data;
    if (!Number.isSafeInteger(id) || id < 1) return;
    let channel = channels.get(id);
    if (type === 'load' && !channel) {
      channel = {send: loopStream(post, {cache: notes(64), compile, defer})};
      channels.set(id, channel);
    }
    channel?.send(data);
    if (type === 'stop') channels.delete(id);
    return;
  }
  const {id, text, discard, offset = 0} = data;
  if (!Number.isSafeInteger(id) || id < 1) return;
  if (discard) return renders.delete(id);
  try {
    const renderer = renders.get(id) ?? render(text);
    if (renderer.position !== offset) throw new Error('Audio blocks arrived out of order. Choose the take again to retry.');
    const {rate, length} = renderer;
    // Match renderAll's block boundaries even when the loop ends partway
    // through a second. Transfer each sample once, then wait for another pull.
    const [left, right] = renderer.render(rate);
    if (renderer.position < length) renders.set(id, renderer);
    else renders.delete(id);
    self.postMessage({id, offset, left, right, rate, length}, [left.buffer, right.buffer]);
  } catch (e) {
    renders.delete(id);
    self.postMessage({id, error: String(e)});
  }
};

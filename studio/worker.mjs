// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {performanceFor} from './core.mjs';
import {createStream} from '../audio/stream.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';

const cache = noteCache(48);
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

let stream;
self.onmessage = ({data}) => {
  if (data.type) {
    stream ??= createStream((message, transfer) => self.postMessage(message, transfer ?? []), {
      cache,
      compile,
      ahead: 2,
    });
    return stream.handle(data);
  }
  const {id, text, discard} = data;
  if (discard) return renders.delete(id);
  try {
    const renderer = renders.get(id) ?? createRenderer(compile(text), {cache, rate: 44100, tail: 2});
    const {rate, length} = renderer;
    // Match renderAll's block boundaries even when the loop ends partway
    // through a second. Transfer each sample once, then wait for another pull.
    const [left, right] = renderer.render(rate);
    if (renderer.position < length) renders.set(id, renderer);
    else renders.delete(id);
    self.postMessage({id, left, right, rate, length}, [left.buffer, right.buffer]);
  } catch (e) {
    renders.delete(id);
    self.postMessage({id, error: String(e)});
  }
};

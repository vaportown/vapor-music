// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {performanceFor} from './core.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';

const cache = noteCache(48);
const renders = new Map();
self.onmessage = ({data: {id, text, discard}}) => {
  if (discard) return renders.delete(id);
  try {
    const renderer = renders.get(id) ?? createRenderer(performanceFor(text), {cache, rate: 44100, tail: 2});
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

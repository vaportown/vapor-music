// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {performanceFor} from './core.mjs';
import {renderAll, noteCache} from '../index.mjs';
let cache = noteCache(48);
self.onmessage = ({data: {id, text}}) => {
  try {
    const p = performanceFor(text);
    let {left, right, rate} = renderAll(p, {cache, rate: 44100, tail: 2});
    postMessage({id, left, right, rate}, [left.buffer, right.buffer]);
  } catch (e) {
    postMessage({id, error: String(e)});
  }
};

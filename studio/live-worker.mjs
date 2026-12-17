// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from '../audio/live-clock.mjs';

const maxSlices = 32;
const canPrepare = loop => !loop || loop[1] - loop[0] >= 0.2;
const until = chunk => chunk.at + chunk.left.length / rate;

// The two sides of a transition use the same instrument calibration
// and synthesized note cache. Keep their clocks and messages separate.
// No live deck shares a worker with a long WAV export.
export function liveWorker(makeWorker) {
  const ports = new Map();
  let worker, spare,
    next = 0;
  function open() {
    const owner = (worker = makeWorker());
    owner.onmessage = ({data}) => {
      if (owner !== worker) return;
      if (spare?.id === data.id) {
        if (data.type === 'error' || spare.queue.length >= maxSlices) {
          // Remember this failure until the source changes. A tap can
          // retry it, but another tick must not restart it every 120 ms.
          worker.postMessage({type:'stop', id:data.id});
          spare.id = null;
          spare.queue.length = 0;
        } else if (data.type === 'end' || until(data) > spare.time) {
          spare.queue.push(data);
        }
      } else ports.get(data.id)?.deliver(data);
    };
    owner.onerror = (error) => {
      if (owner !== worker) return;
      const active = [...ports.values()];
      close();
      for (const port of active) port.onerror(error);
    };
  }
  function discard() {
    if (spare?.id) worker.postMessage({type:'stop', id:spare.id});
    spare = null;
  }
  function matches(text, time, loop) {
    if (!spare || spare.text !== text || spare.loop?.[0] !== loop?.[0] ||
        spare.loop?.[1] !== loop?.[1] || time < spare.time) return false;
    // A slow main thread can skip several ticks while the original
    // renderer already covers the listener's position.
    return time - spare.time <= 0.5 || (spare.original &&
      spare.queue.some(data => data.type === 'chunk' && until(data) > time));
  }
  // The background take has no Web Audio nodes. It shares the worker's
  // instrument cache and keeps at most one lookahead of unheard frames.
  function prepare(text, time, loop, wake = false) {
    if (!canPrepare(loop)) return discard();
    if (!worker && wake) open();
    if (!worker) return;
    if (!matches(text, time, loop)) {
      discard();
      spare = {id:++next, text, loop, time, queue:[]};
      worker.postMessage({type:'load', id:spare.id, text, from:time, loop});
      return;
    }
    spare.time = time;
    if (!spare.id) return;
    const {queue, id} = spare;
    trim(queue, time);
    worker.postMessage({type:'clock', id, time});
  }
  function trim(queue, time) {
    while (queue[0]?.type === 'chunk' && until(queue[0]) <= time) queue.shift();
  }
  function close() {
    spare = null;
    ports.clear();
    worker?.terminate();
    worker = null;
  }
  function connect(loop, control, opening) {
    if (!worker) open();
    let sequence, id, stopped, firstFrame, text;
    // The source nodes have their own AudioBuffers. Keep only references
    // to the worker's unplayed slices for a possible Sound preview.
    let kept = !control && canPrepare(loop) ? [] : null;
    function release() {
      if (ports.get(sequence) !== port) return;
      ports.delete(sequence);
      opening = null;
      if (kept) kept.length = 0;
      worker.postMessage({type: 'stop', id: sequence});
    }
    // Use the same quarter-second slices as the monitor, with less
    // lookahead so it catches up. Read only frames the export has written.
    function prefix(time) {
      while (opening && ports.get(sequence) === port && firstFrame < (time + 1.5) * rate &&
        opening.frames >= firstFrame + rate / 4) {
        const start = firstFrame;
        firstFrame += rate / 4;
        const read = (ch) => opening.buf.getChannelData(ch).subarray(start, firstFrame);
        port.onmessage({data: {type: 'chunk', id, at: start / rate, left: read(0), right: read(1), levels: []}});
      }
    }
    const port = {
      get opening() { return !!opening; },
      reserve(time) {
        if (!kept || opening || ports.get(sequence) !== port) return;
        trim(kept, time);
        if (kept[0]?.type !== 'chunk' || kept[0].at > time + 1 / rate) return;
        // Transfer the renderer as well as the slices. A late stop from
        // this port must never retire the monitor that took its place.
        discard();
        ports.delete(sequence);
        stopped = true;
        spare = {id: sequence, text, loop, time, queue: kept, original: true};
        kept = null;
      },
      postMessage(data) {
        if (stopped) return;
        if (data.type === 'stop') return release();
        if (data.type === 'load') {
          release();
          id = data.id;
          text = data.text;
          firstFrame = null;
          if (!control && spare?.id && matches(data.text, data.from, loop)) {
            opening = null;
            const {queue, id: source} = spare;
            spare = null;
            sequence = source;
            ports.set(source, port);
            firstFrame = Math.round(data.from * rate);
            // Honor the worker's asynchronous delivery contract. A second
            // choice may have superseded this one within the same turn.
            queueMicrotask(() => {
              for (const chunk of queue) {
                if (ports.get(source) !== port) break;
                port.deliver(chunk);
              }
            });
            worker.postMessage({type:'clock', id:source, time:data.from});
          } else {
            discard();
            sequence = ++next;
            ports.set(sequence, port);
            worker.postMessage({...data, id: sequence, loop, control});
            if (opening && data.from === 0 && data.text === opening.text) {
              firstFrame = 0;
              const source = sequence;
              queueMicrotask(() => {
                if (ports.get(source) === port) prefix(0);
              });
            } else opening = null;
          }
        } else if (ports.has(sequence)) {
          worker.postMessage({...data, id: sequence});
          if (data.type === 'clock') {
            if (kept) trim(kept, data.time);
            prefix(data.time);
          }
        }
      },
      deliver(data) {
        // The first overlapping block may arrive after the handoff.
        if (firstFrame !== null && data.type === 'chunk') {
          const skip = firstFrame - Math.round(data.at * rate);
          if (skip >= data.left.length) return;
          if (skip > 0)
            data = {...data, at:firstFrame / rate, left:data.left.subarray(skip), right:data.right.subarray(skip)};
          firstFrame = null;
          opening = null;
        }
        if (kept && (data.type === 'chunk' || data.type === 'end')) {
          if (kept.length >= maxSlices) kept.shift();
          kept.push(data);
        }
        port.loopReady = !!data.loopReady;
        port.onmessage({data: {...data, id}});
      },
      terminate() {
        stopped = true;
        release();
      },
    };
    return port;
  }
  function ready(text, time, loop) {
    return !!spare?.id && matches(text, time, loop) &&
      spare.queue.some(data => data.type === 'chunk' && until(data) >= time + .8);
  }
  return {connect, prepare, ready, discard, close};
}

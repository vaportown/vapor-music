// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {wavEncoder} from '../audio/wav.mjs';

// One worker per explicit export. Encode the PCM we have already heard,
// or render from the start without keeping a long stereo buffer.
export function waveWriter(render) {
  let renderer, encode, length, rate, position = 0;
  return (block) => {
    try {
      if (!encode) {
        if (!block.left) renderer = render(block.text);
        ({length, rate} = renderer ?? block);
        encode = wavEncoder(length, rate);
      }
      const [left, right] = renderer ? renderer.render(rate) : [block.left, block.right];
      if (!left.length || left.length !== right.length || position + left.length > length)
        throw new Error('The WAV render returned an incomplete block.');
      const bytes = encode(left, right);
      position += left.length;
      return {position, length, bytes};
    } catch (error) {
      return {error: error.message};
    }
  };
}

// Pull one block at a time. Blob parts can leave the JavaScript heap as
// soon as each transfer completes. A canceled export never downloads.
export function exportWave(worker, {text, buf}, signal, progress) {
  return new Promise((resolve, reject) => {
    let closed = false;
    const parts = [];
    const close = (error, file) => {
      if (closed) return;
      closed = true;
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      parts.length = 0;
      if (error) reject(error);
      else resolve(file);
    };
    const cancel = () => close();
    if (signal.aborted) return cancel();
    signal.addEventListener('abort', cancel, {once:true});
    const pull = (position) => {
      if (!buf) return worker.postMessage({type:'wav', text:position === 0 ? text : undefined});
      const {sampleRate:rate, length} = buf;
      const count = Math.min(rate, length - position);
      const left = new Float32Array(count), right = new Float32Array(count);
      buf.copyFromChannel(left, 0, position);
      buf.copyFromChannel(right, 1, position);
      worker.postMessage({type:'wav', length, rate, left, right}, [left.buffer, right.buffer]);
    };
    worker.onerror = worker.onmessageerror = () => close(new Error('WAV export stopped. Try exporting again.'));
    worker.onmessage = ({data}) => {
      if (closed) return;
      try {
        if (data.error) throw new Error(data.error);
        const {position, length, bytes} = data;
        parts.push(new Blob([bytes]));
        if (position === length) {
          const file = new Blob(parts, {type:'audio/wav'});
          if (file.size !== 44 + 4 * length) throw new Error('The WAV render ended early.');
          return close(null, file);
        }
        progress(position / length);
        if (!closed) pull(position);
      } catch (error) {
        close(error);
      }
    };
    try {
      pull(0);
    } catch (error) {
      close(error);
    }
  });
}

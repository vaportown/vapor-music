// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {studioWorker} from './audio-worker.mjs';

// A history can contain 36 arrangements. Use a separate worker so
// validation cannot queue in front of playback, gestures, or WAV export.
// One read owns the worker. Cancel it when the user picks another song.
export function projectReader(make = studioWorker) {
  let active;
  function cancel() {
    active?.finish();
    active = null;
  }
  function read(raw) {
    cancel();
    return new Promise(resolve => {
      let worker, timer;
      const request = active = {finish};
      function finish(book) {
        if (active !== request) return;
        active = null;
        clearTimeout(timer);
        worker?.terminate();
        resolve(book);
      }
      try {
        worker = make();
        worker.onmessage = ({data}) => finish(data?.book);
        worker.onmessageerror = worker.onerror = event => {
          event.preventDefault?.();
          finish();
        };
        timer = setTimeout(finish,15000);
        worker.postMessage({type:'history',raw});
      } catch {
        finish();
      }
    });
  }
  return {read,cancel};
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Both decks use the same measurements. Send the table once per
// worker. A changed patch or register misses the cache as usual.
export function audioWorker(source) {
  const worker = studioWorker(source);
  if (typeof LIBRARY_LEVELS !== 'undefined') worker.postMessage({type:'levels', data:LIBRARY_LEVELS});
  return worker;
}

export function studioWorker(source = WORKER) {
  const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

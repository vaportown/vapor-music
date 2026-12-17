// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {grooveFor} from '../compose/groove.mjs';

// Store the point the listener pressed, even if a mix finishes before
// release. Never store the displayed title or other project text.
export function markHere(desk, preference) {
  const {track,bar} = desk.clockState();
  const mark = {track,bar,style:desk.current.style,preference};
  if (desk.performance) mark.groove = grooveFor(desk.performance,bar);
  return mark;
}

export function withMark(previous, mark) {
  const rest = previous.filter(p => p.track !== mark.track || p.bar !== mark.bar);
  return [...rest.slice(-7),mark];
}

// One publication at a time. When the filesystem is slow, retain only
// the latest complete state, including all feedback and the revision.
// Reverting to the value being written cancels a queued change.
export function deckWriter(send, active, missed, recovered) {
  let desired, written, writing = false, stale = false;
  async function flush() {
    if (writing) return;
    writing = true;
    try {
      while (active() && desired && desired.key !== written) {
        const next = desired;
        let ok;
        try { ok = await send(next.data); } catch { ok = false; }
        if (!active()) return;
        if (ok) {
          written = next.key;
          if (stale && desired?.key === written) {
            stale = false;
            recovered?.();
          }
        } else {
          written = undefined;
          if (desired.key === next.key) {
            desired = undefined;
            stale = true;
            missed();
          }
        }
      }
    } finally { writing = false; }
  }
  return data => {
    if (!active()) return;
    const key = JSON.stringify(data);
    if (desired?.key === key) return;
    desired = {key,data};
    return flush();
  };
}

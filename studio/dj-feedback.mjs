// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {grooveFor} from '../compose/groove.mjs';
import {djContext} from '../track/dj.mjs';

// Store the point the listener pressed, even if a mix finishes before
// release. Never store the displayed title or other project text.
export function markHere(desk, preference) {
  const time = desk.progress?.incomingMarkTime;
  if (time !== undefined) {
    const song = desk.queue[0];
    const at = Math.min(desk.candidate.seconds,time);
    const {bar} = djContext(song.score,desk.candidate,at);
    return {track:desk.incomingNumber(),bar,style:song.style,preference,groove:grooveFor(desk.candidate,bar)};
  }
  const {track,bar} = desk.clockState();
  const mark = {track,bar,style:desk.current.style,preference};
  if (desk.performance) mark.groove = grooveFor(desk.performance,bar);
  return mark;
}

// A button fires on Space release. As with a pointer, remember the
// press without committing until the browser activates the button.
export function markPress(button, desk, preference) {
  let pointer, space;
  const capture = () => markHere(desk,preference);
  button.onpointerdown = event => {
    space = undefined;
    pointer = event.isPrimary && event.button === 0 ? capture() : undefined;
  };
  button.onpointercancel = () => { pointer = undefined; };
  button.onkeydown = event => {
    if (event.key !== ' ') space = undefined;
    else if (!event.repeat && !event.defaultPrevented) space = capture();
  };
  button.onblur = () => { space = pointer = undefined; };
  return event => {
    const mark = event.detail ? pointer : space;
    space = pointer = undefined;
    return mark ?? capture();
  };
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

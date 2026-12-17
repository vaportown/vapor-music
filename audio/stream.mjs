// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {maxDeckAhead} from '../track/dj-contract.mjs';
import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {createRenderer, noteCache} from './mixer.mjs';
import {renderPickup} from './pickup.mjs';
import {describeBuses} from './describe.mjs';

// Streaming: render a score a slice at a time, a little ahead of where the
// listener is. This is the whole of what the browser worker does; it is kept
// free of worker globals so it can be driven from a test.
//
// Messages in:
//   {type: 'load', id, text, from}    start rendering `text` from `from` seconds
//   {type: 'extend', text, epoch, time?} the score grew: carry on into the new text, switching where the two part ways.
//                                     Sent at least `ahead` seconds before that point the change is seamless; sent later,
//                                     what was rendered past it is taken back (see `rewind`)
//   {type: 'clock', time, prebuffer?} listener position in seconds and an optional window for an upcoming mix
//   {type: 'stop'}
// Messages out (through `post(message, transfer)`):
//   {type: 'chunk', id, at, left, right, levels}
//   {type: 'end', id, at, epoch}      nothing more to render; `epoch` is that of the last extend, so a stale end can be told apart
//   {type: 'rewind', id, at, jump, blend} slices at or after `at` are replaced by the ones that follow: drop what is scheduled from
//                                     there. `jump` means the listener had already passed `at` (the old score had ended there),
//                                     so playback goes back to it. Blend the first `blend` frames with the scheduled audio.
//   {type: 'error', id, message}

export function createStream(post, {rate = 44100, ahead = 6, slice = .25, warm = 5, lead = 1, cache = noteCache(128), defer = fn => setTimeout(fn, 0),
  compile = text => perform(parseTrack(text))} = {}) {
  const windowFor = seconds => Number.isFinite(seconds) ? Math.max(ahead, Math.min(maxDeckAhead, seconds)) : ahead;
  let lookahead = ahead;
  let renderer = null, id = 0, epoch = 0, heard = 0, at = 0, scheduled = false, ended = false, pending = null;
  // Where two performances of a growing score part ways: the start of the first scene that differs.
  const divergence = (before, after) => {
    let seam = before.seconds, resume = before.seconds;
    for (let i = 0; i < before.sections.length; i++) {
      const a = before.sections[i], b = after.sections[i];
      if (!b || a.name !== b.name || Math.abs(a.start - b.start) > 1e-6 || Math.abs(a.end - b.end) > 1e-6) {
        resume = a.start;
        break;
      }
      // Lifting a fade changes the sound of a scene in place. Render
      // that change early, but never replay the scene to get to new bars.
      if (a.into !== b.into) seam = Math.min(seam, a.start);
    }
    return {seam: Math.min(seam, resume), resume};
  };
  const open = (performance, from) => createRenderer(performance, {rate, cache, from});
  // Run a renderer silently up to `to` so its echoes and reverb are already sounding when it takes over.
  // A long room needs a longer run-up: about half its decay time, which is where its tail has fallen 30 dB.
  const warmUp = (performance, to) => {
    const room = describeBuses(performance.track).space.decay / 10;
    const start = Math.max(0, to - Math.min(16, Math.max(warm, room * .5 + 1))), next = open(performance, start);
    let left = Math.round(to * rate) - next.position;
    while (left > 0) { const chunk = next.render(Math.min(left, 8192)); if (!chunk) break; left -= chunk[0].length; }
    return next;
  };
  // Replace the renderer at the current position, cross-fading one short block so the join cannot click.
  // On a seam the fade is a millisecond, so the downbeat that lands there keeps its attack.
  function swap(performance, fade = 2048) {
    const next = warmUp(performance, at), old = renderer;
    const a = old.render(fade), b = next.render(fade);
    renderer = next; pending = null;
    if (!b) return;
    if (a && a[0].length === b[0].length) for (let i = 0; i < b[0].length; i++) {
      const w = i / b[0].length;
      b[0][i] = a[0][i] * (1 - w) + b[0][i] * w; b[1][i] = a[1][i] * (1 - w) + b[1][i] * w;
    }
    const seconds = b[0].length / rate;                 // read before posting: a transferred buffer is empty afterwards
    post({type: 'chunk', id, at, left: b[0], right: b[1], levels: next.levels()}, [b[0].buffer, b[1].buffer]);
    at += seconds;
  }
  function pump() {
    scheduled = false;
    if (!renderer || ended) return;
    if (at - heard > lookahead) return;                     // far enough ahead; the next clock message wakes us
    try {
      if (pending && at >= pending.seam - 1e-6) swap(pending.performance, 64);
      // Stop exactly on the seam so the longer score takes over on the downbeat.
      const want = pending ? Math.min(Math.round(slice * rate), Math.max(1, Math.round((pending.seam - at) * rate))) : Math.round(slice * rate);
      const chunk = renderer.render(want);
      if (!chunk) { ended = true; post({type: 'end', id, at, epoch}); return; }
      const [left, right] = chunk, seconds = left.length / rate;
      post({type: 'chunk', id, at, left, right, levels: renderer.levels()}, [left.buffer, right.buffer]);
      at += seconds;
    } catch (error) { ended = true; post({type: 'error', id, message: String(error?.message ?? error)}); return; }
    schedule();
  }
  function schedule() { if (!scheduled) { scheduled = true; defer(pump); } }
  return {
    handle(message) {
      try {
        if (message.type === 'load') {
          lookahead = windowFor(message.prebuffer);
          // A queued pump reads the current renderer and ID together.
          // Retire the old renderer before validating the next cue.
          renderer = null; pending = null;
          id = message.id; epoch = 0; heard = at = Math.max(0, message.from ?? 0); ended = false;
          if (!Number.isSafeInteger(Math.round(at * rate))) throw new RangeError('Choose a position in the song.');
          const performance = compile(message.text);
          if (message.pickup) {
            if (message.pickup.incomingAt !== at) throw new RangeError('The drum pickup must lead into the requested cue');
            const pickup = renderPickup(performance, message.pickup, rate, cache);
            post({type:'chunk', id, ...pickup}, [pickup.left.buffer, pickup.right.buffer]);
          }
          renderer = at > 0 ? warmUp(performance, at) : open(performance, 0);
          at = renderer.position / rate;
          schedule();
        } else if (message.type === 'extend') {
          if (!renderer) return;
          // A longer score is balanced as a whole, so its levels may differ a little from the shorter one's.
          // The change is made where the music itself changes: at the end of what was already written.
          // The stream keeps its id, so slices already on their way are still played.
          const next = compile(message.text), old = renderer.performance;
          const {seam, resume} = divergence(old, next);
          if (Number.isFinite(message.time)) heard = message.time;
          epoch = message.epoch ?? epoch + 1; ended = false;
          if (at < seam - .05) pending = {performance: next, seam};
          else {
            // The worker may have finished the tail while the listener
            // is in the final scene. Only the playback clock can end it.
            const jump = heard >= old.seconds;
            // Allow time to render, without skipping the first new attack.
            const change = Math.max(seam, heard + lead);
            const back = jump || (heard < resume && change > resume) ? resume : change;
            if (jump || back < at - .02) {
              // Finish a short crossfade before the first new attack.
              // Use the old audio already queued on the playback thread.
              const room = Math.max(0, back - Math.max(seam, heard + .02));
              const blend = Math.round(rate * Math.min(.008, room));
              renderer = warmUp(next, back - blend / rate); pending = null;
              at = renderer.position / rate;
              if (jump) heard = at;
              post({type: 'rewind', id, at, jump, blend, epoch});
            } else swap(next);
          }
          schedule();
        } else if (message.type === 'clock' && Number.isFinite(message.time)) {
          heard = message.time;
          lookahead = windowFor(message.prebuffer);
          schedule();
        } else if (message.type === 'stop') { renderer = null; pending = null; }
      } catch (error) { post({type: 'error', id: message.id ?? id, message: String(error?.message ?? error)}); }
    }
  };
}

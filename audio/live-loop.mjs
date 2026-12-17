// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createCueRenderer} from './mixer.mjs';
import {cloudDefaults, divisionBeats, grainWindow} from './fx.mjs';
import {clamp} from './dsp.mjs';

import {createFader} from './live-fader.mjs';
import {rate, overlap, joinLoop} from './live-clock.mjs';

const fade = overlap(rate);

// Include the direct return and estimate how long the feedback needs to
// fall by 24 dB. Use the slowest tempo in the cue's eight-second window.
const passes = feedback => Math.max(1, -24 / (20 * Math.log10(feedback)));
function history(p, at, space, echo, cloud) {
  let seconds = space.decay / 20;
  if (echo) {
    const beats = divisionBeats(echo.time) ?? .75;
    let delay = 0;
    for (const sec of p.sections) if (sec.start <= at && sec.end >= at - 8)
      delay = Math.max(delay, Math.min(2.9, beats * 60 / sec.tempo));
    // Allow another 10 ms per repeat for head drift and the all-pass delay.
    seconds = Math.max(seconds, (delay + .01) * passes(clamp(echo.fb, 0, 95) / 100));
  }
  if (cloud) {
    const span = grainWindow(rate, cloud).frames / rate;
    seconds = Math.max(seconds, span * passes(clamp(cloud.fb ?? cloudDefaults.fb, 0, 100) / 250));
  }
  return clamp(seconds, 1.5, 8);
}

function* warmRenderer(p, cache, at, fader) {
  const next = createCueRenderer(p, {rate, cache, from: at / rate, fader, tail: 2}, history);
  if (at > next.length) throw new RangeError('Choose a position in the song.');
  // A late edit can spend longer rebuilding the room than rendering
  // a block. Let newer requests interrupt it between history slices.
  while (next.position < at) {
    yield;
    next.render(Math.min(at - next.position, 8192));
  }
  return next;
}

// A worker gives the next event a turn between slices. Synchronous
// readers can finish the same block in one call.
function reader(render) {
  let pending;
  return (frames, interruptible = false) => {
    if (!Number.isSafeInteger(frames) || frames <= 0) throw new RangeError('Request whole audio frames.');
    pending ??= render(frames);
    do {
      const {done, value} = pending.next();
      if (done) {
        pending = null;
        return value;
      }
    } while (!interruptible);
  };
}

function readSong(p, cache, at, fader) {
  let renderer;
  return reader(function* (frames) {
    if (!renderer) renderer = yield* warmRenderer(p, cache, at, fader);
    return renderer.render(frames);
  });
}

// Read the whole arrangement at the playhead. Cutting out a new score
// here would reset timing, omit ringing notes, or alter the mix balance.
export function readLoop(p, cache, [start, end], from, fader) {
  const first = Math.round(start * rate),
    last = Math.round(end * rate),
    length = last - first;
  if (
    ![start, end, from].every(Number.isFinite) ||
    from < 0 ||
    !Number.isSafeInteger(Math.round(from * rate)) ||
    !(start >= 0 && end <= p.seconds + 1 / rate && length >= 2 * fade)
  )
    throw new RangeError('Choose a loop within the song.');
  let at = first + (Math.max(0, Math.round((from - start) * rate)) % length);
  // A short loop becomes two arrays in the worker. Long selections keep
  // only the current block and warm the room again when playback wraps.
  const copy = !fader && length <= 24 * rate ? [new Float32Array(length), new Float32Array(length)] : null;
  let full = false,
    cycle = at === first,
    renderer,
    head,
    lead;
  function* prepare() {
    // Use the sound just before the selection for the join. Repeating the
    // actual downbeat here would add a second attack to every iteration.
    // Pre-roll may run much farther than the overlap. Give it its own
    // ramp while the outgoing renderer finishes the current gesture.
    const incoming = renderer && fader ? fader.fork() : fader;
    head = yield* warmRenderer(p, cache, Math.max(0, first - fade), incoming);
    lead = first ? head.render(Math.min(fade, first)) : null;
  }
  const read = reader(function* (frames) {
    const count = Math.min(frames, last - at);
    let block;
    if (full) {
      block = copy.map((samples) => samples.slice(at - first, at - first + count));
    } else {
      if (!renderer) {
        if (at === first) {
          if (!head) yield* prepare();
          renderer = head;
          head = null;
        } else renderer = yield* warmRenderer(p, cache, at, fader);
      }
      block = renderer.render(count);
      if (at + count > last - fade && (!cycle || !copy) && !head) yield* prepare();
      for (const [ch, samples] of block.entries()) {
        joinLoop(samples, at, first, last, lead?.[ch], rate);
        if (copy && cycle) copy[ch].set(samples, at - first);
      }
    }
    at += count;
    if (at === last) {
      full = !!copy && cycle;
      cycle = true;
      renderer = null;
      at = first;
    }
    return block;
  });
  // Build a little extra lead time before warming the next downbeat.
  read.remaining = () => (last - at) / rate;
  return read;
}

// One quarter-second per turn lets an edit preempt the next slice. The
// deck can retire a superseded request before its first block is ready.
export function loopStream(post, {compile, cache, defer = (fn) => setTimeout(fn, 0)}) {
  let active;
  function schedule(job) {
    const nearWrap = job.read?.remaining?.() < 0.8;
    const ahead = job.prime ? 0.02 : job.fader && !job.settled ? (nearWrap ? 0.55 : 0.12) : 2;
    if (job.scheduled || job.at / rate - job.heard > ahead) return;
    job.scheduled = true;
    defer(() => {
      if (active !== job) return;
      job.scheduled = false;
      const id = job.id;
      try {
        if (!job.read) {
          const p = compile(job.text);
          job.read = job.loop
            ? readLoop(p, cache, job.loop, job.from, job.fader)
            : readSong(p, cache, job.at, job.fader);
        }
        const block = job.read(job.fader && !job.settled ? rate / 25 : rate / 4, true);
        if (block === undefined) return schedule(job);
        const at = job.at / rate;
        if (!block) {
          active = null;
          post({type: 'end', id, at});
          return;
        }
        const [left, right] = block;
        job.at += left.length;
        post({type: 'chunk', id, at, left, right, levels: []}, [left.buffer, right.buffer]);
        schedule(job);
      } catch (error) {
        active = null;
        post({type: 'error', id, message: error.message});
      }
    });
  }
  return ({type, id, text, loop, from, time, control, delta}) => {
    try {
      if (type === 'load') {
        if (!Number.isFinite(from) || from < 0 || !Number.isSafeInteger(Math.round(from * rate)))
          throw new RangeError('Choose a position in the song.');
        const fader = control && createFader(control, rate);
        active = {
          id,
          text,
          loop,
          from,
          at: Math.round(from * rate),
          heard: from,
          fader,
          prime: control?.prime,
        };
        schedule(active);
        return;
      }
      if (!active || active.id !== id) return;
      if (type === 'clock' && Number.isFinite(time) && time >= active.heard) {
        active.heard = time;
        schedule(active);
      } else if (type === 'settle') {
        active.settled = true;
        schedule(active);
      } else if (type === 'fader') {
        active.fader?.move(delta);
        active.prime = false;
        schedule(active);
      } else if (type === 'stop') active = null;
    } catch (error) {
      active = null;
      post({type: 'error', id, message: error.message});
    }
  };
}

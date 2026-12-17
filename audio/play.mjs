// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Playing a score in a browser. The worker renders stereo slices ahead of the
// listener; this schedules them on an AudioContext sample-accurately and keeps
// one clock, `time`, that visuals can follow.
//
//   const playback = createPlayback({worker: new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'})});
//   playback.load(text); await playback.play();
//
// The object keeps no state on `this`: its methods can be passed around on their own.

import {maxDeckAhead} from '../track/dj-contract.mjs';
import {createDJPlayback} from './dj-play.mjs';
import {encodeWav} from './wav.mjs';

const rate = 44100;
// Quarter-second slices plus the sounding slice, the pickup, and short
// blocks at the join. The meter follows the listener, even in a long mix.
const meterHistory = 4 * maxDeckAhead + 8;
let mediaPrimed = false;

function primeMobileAudioSession(ctx) {
  try {
    const session = globalThis.navigator?.audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch { /* Browser exposes audioSession read-only or rejects assignment. */ }
  if (!mediaPrimed && globalThis.document && globalThis.navigator?.maxTouchPoints > 0) {
    mediaPrimed = true;
    try {
      if (!globalThis.navigator?.audioSession && typeof globalThis.Audio === 'function') {
        // Prime the media session with one frame of silence made here.
        const frame = new Float32Array(1);
        const wav = encodeWav(frame, frame, rate).fill(0, 44);
        const clip = new globalThis.Audio('data:audio/wav;base64,' + btoa(String.fromCharCode(...wav)));
        clip.volume = 0.01;
        clip.setAttribute?.('playsinline', '');
        const p = clip.play?.();
        if (p?.then) p.then(() => { clip.pause?.(); clip.src = ''; }, () => {});
      }
    } catch { /* HTMLAudioElement unavailable or blocked. */ }
    try {
      if (ctx && ctx.state !== 'running') {
        const silent = ctx.createBuffer(1, 1, rate);
        const kick = ctx.createBufferSource();
        kick.buffer = silent;
        kick.connect(ctx.destination);
        kick.start(0);
      }
    } catch { /* Mock or restricted AudioContext. */ }
  }
}

export function createAudioContext(sampleRate = rate) {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  try { return new Ctx({latencyHint: 'playback', sampleRate}); }
  catch { return new Ctx({latencyHint: 'playback'}); }
}

export function createPlayback(options = {}) {
  // A Web Audio connection cannot cross contexts. Borrowing the
  // destination's clock also leaves its lifetime with the host.
  if (!options.context && options.destination?.context) options = {...options, context: options.destination.context};
  return options.createWorker ? createDJPlayback(options, createDeck, rate) : createDeck(options);
}

function createDeck({worker, context = null, destination = null, audio, onEnd, onError, onLevels, onBuffer, onTick, onInterrupt, clockInterval = 120, followBuffer = false, stage = false, discardBefore}, ahead) {
  let ctx = context, out = null, id = 0, epoch = 0, origin = 0, from = 0, endAt = Infinity, playing = false, loaded = false, frozen = 0;
  // `started` is false between asking for sound and the first slice of it: the clock waits there instead of running ahead.
  let text = null, started = false, sources = [], pending = [], meters = [], timer = null, ended = false;
  let bufferedTo = 0, startAt = null, disposed = false, playRequest = 0, watchedCtx = null, onState;
  const watchContext = target => {
    if (!target || target === watchedCtx || typeof target.addEventListener !== 'function') return;
    watchedCtx = target;
    onState = () => {
      if (disposed) return;
      if (target.state === 'interrupted' || target.state === 'closed') {
        if (playing) {
          frozen = now();
          playing = false;
          silence();
          clearInterval(timer);
          timer = null;
          if (target.state !== 'closed' && text !== null) {
            try { request(frozen); } catch (error) { failed(error); return; }
          }
        }
        onInterrupt?.(target.state);
      }
    };
    target.addEventListener('statechange', onState);
  };
  const ensure = () => {
    if (!ctx && audio) ({context: ctx, destination} = audio());
    if (!ctx) ctx = createAudioContext(rate);
    watchContext(ctx);
    if (!out) {
      const gain = ctx.createGain();
      gain.connect(destination ?? ctx.destination);
      out = gain;
    }
    return ctx;
  };
  // A statechange arrives after the device has stopped. Its sample clock
  // still names the last frame. Freeze that position before clearing playing.
  // A live score waits for late audio. Keep its worker clock at the
  // last delivered frame through both the gap and the restart delay.
  let restart = 0;
  const now = (clock = ctx?.currentTime) => {
    if (!loaded) return from;
    if (!playing || !ctx) return frozen;
    if (!started) return from;
    const at = Math.min(endAt, from + Math.max(0, clock - origin));
    return followBuffer ? Math.min(bufferedTo, Math.max(restart, at)) : at;
  };
  // A queued edit can only choose a cut after the incoming buffers are
  // ready. A long allocation must leave the sounding deck untouched.
  const reaches = (chunk, time) => Math.round((time - chunk.at) * rate) < (chunk.frames ?? chunk.left.length);
  function prepare(chunk) {
    const buffer = ctx.createBuffer(2, chunk.left.length, rate);
    buffer.getChannelData(0).set(chunk.left); buffer.getChannelData(1).set(chunk.right);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    return source;
  }
  function place(chunk) {
    const source = chunk.source ?? prepare(chunk);
    source.connect(out);
    const {at, first = 0, frames = source.buffer.length} = chunk;
    if (!started) {
      restart = from;
      const targetStart = startAt !== null ? Math.max(ctx.currentTime + .005, startAt) : ctx.currentTime + .06;
      origin = (startAt !== null ? targetStart : Math.max(ctx.currentTime + .03, targetStart)) - (at - from);
      started = true;
    }
    let when = origin + (at - from);
    // A slice that arrives late moves the clock instead of being cut short.
    const floor = startAt !== null ? ctx.currentTime : ctx.currentTime + .01;
    if (when < floor) {
      restart = at;
      origin += ctx.currentTime + .03 - when;
      when = origin + (at - from);
    }
    if (first || frames < source.buffer.length) source.start(when, first / rate, frames / rate);
    else source.start(when);
    // A resampled slice can round its duration up by one device frame.
    // Give adjacent monitor slices the same absolute boundary.
    const prior = sources.at(-1);
    if (followBuffer && prior && ctx.sampleRate && ctx.sampleRate !== rate) {
      prior.stop(when);
      prior.stopAt = when;
    }
    source.at = at; source.first = first; source.until = at + frames / rate;
    sources.push(source);
    if (sources.length > (audio ? 96 : 64)) sources = sources.filter(s => origin + (s.until - from) > ctx.currentTime - (audio ? 12 : 1));
  }
  const stop = source => { try { source.stop(); } catch { /* already stopped */ } };
  const silence = () => { sources.forEach(stop); sources = []; pending = []; meters = []; };
  let pickupFrames = 0, failure, workerError, splice;
  function failed(error) {
    if (disposed || failure) return;
    failure = error;
    frozen = now();
    playing = started = false;
    clearInterval(timer);
    timer = null;
    silence();
    id++;
    onError?.(error);
  }
  // A DJ voice already owns error handling and guard transfer.
  function broken(event) {
    workerError = new Error(event.message || 'Audio worker failed to load or send audio');
    failed(workerError);
  }
  if (!audio) {
    worker.addEventListener?.('error',broken);
    worker.addEventListener?.('messageerror',broken);
  }
  const request = (at, prebuffer, pickup) => {
    if (workerError) throw workerError;
    failure = splice = undefined;
    id++; epoch = 0; from = frozen = Math.max(0, at); endAt = Infinity; ended = false; loaded = true; started = false;
    startAt = null; bufferedTo = from;
    pickupFrames = pickup ? Math.round(pickup.duration * rate) : 0;
    worker.postMessage({type: 'load', id, text, from, ...(prebuffer ? {prebuffer} : {}), ...(pickup && {pickup})});
  };
  // Both a DJ loop and a late revision need the actual scheduled
  // samples, including a source that was trimmed on its first play.
  function copyFrames(first, stereo) {
    const frames = stereo[0].length;
    let copied = 0;
    for (const source of sources) {
      const at = Math.round(source.at * rate);
      const a = Math.max(first, at), b = Math.min(first + frames, Math.round(source.until * rate));
      if (a >= b) continue;
      const offset = source.first;
      for (let ch = 0; ch < 2; ch++) stereo[ch].set(source.buffer.getChannelData(ch).subarray(a-at+offset, b-at+offset), a-first);
      copied += b-a;
    }
    return copied === frames;
  }
  // The worker took back what it had sent from `at` on: the score grew too late for a seamless join.
  function rewind({at, jump, blend}) {
    if (followBuffer && (!epoch || !Number.isFinite(at) || at < 0 || at > bufferedTo + 1 / rate ||
        typeof jump !== 'boolean' || (!jump && at < from - 1 / rate)))
      return failed(new Error('The live worker sent an invalid rewind point.'));
    // The replacement must start exactly where the kept audio ends.
    bufferedTo = at;
    splice = undefined;
    if (!jump && started && Number.isInteger(blend) && blend > 1 && blend <= Math.round(rate * .008)) {
      const stereo = [new Float32Array(blend), new Float32Array(blend)];
      const first = Math.round(at * rate);
      if (copyFrames(first, stereo)) splice = {first, stereo, blend};
    }
    pending = pending.filter(chunk => Math.round((at - chunk.at) * rate) >= 1);
    for (const chunk of pending) {
      // A waiting slice that crosses the join keeps only what comes before it.
      const keep = Math.round((at - chunk.at) * rate);
      if (chunk.source) chunk.frames = Math.min(keep, chunk.frames);
      else if (keep < chunk.left.length) { chunk.left = chunk.left.subarray(0, keep); chunk.right = chunk.right.subarray(0, keep); }
    }
    meters = meters.filter(meter => meter.at < at - 1e-6);
    if (jump || !playing || !started) {
      // Nothing that is sounding is kept: the listener is past the join (or nothing is playing), so playback resumes from it.
      if (jump) { sources.forEach(stop); sources = []; pending = []; from = frozen = at; started = false; }
      return;
    }
    const when = origin + (at - from);
    sources = sources.filter(source => {
      if (source.at >= at - 1e-6) { stop(source); return false; }
      if (source.until > at) { try { source.stop(Math.max(ctx.currentTime, when)); } catch { /* already stopped */ } source.until = at; }
      return true;
    });
  }
  worker.onmessage = ({data}) => {
    if (disposed || data?.id !== id) return;
    if (data.type === 'chunk') {
      // A gap or duplicate would move a live cue off the score clock.
      if (followBuffer && (!Number.isFinite(data.at) || Math.abs(data.at - bufferedTo) > 1 / rate ||
          !data.left?.length || data.left.length !== data.right?.length))
        return failed(new Error('The live worker sent an invalid audio slice.'));
      // The first slice may precede the cue. place() adds its duration
      // to origin, so the new score's clock starts on its own downbeat.
      // Reject old workers before they layer two incompatible harmonies.
      if (pickupFrames || data.pickup) {
        if (!pickupFrames || !data.pickup || data.left.length !== pickupFrames || data.right.length !== pickupFrames ||
            Math.round((from - data.at) * rate) !== pickupFrames) {
          onError?.(new Error('The audio worker missed the requested drum pickup'));
          return;
        }
        pickupFrames = 0;
      }
      meters.push({at: data.at, levels: data.levels});
      if (meters.length > meterHistory) meters.splice(0, meters.length - meterHistory);
      onLevels?.(data.levels, data.at);
      try {
        if (splice) {
          const {first, stereo, blend} = splice;
          const offset = Math.round(data.at * rate) - first;
          for (let i = 0; i < data.left.length && offset >= 0 && offset + i < blend; i++) {
            const old = .5 + .5 * Math.cos(Math.PI * (offset + i) / (blend - 1));
            data.left[i] += (stereo[0][offset + i] - data.left[i]) * old;
            data.right[i] += (stereo[1][offset + i] - data.right[i]) * old;
          }
          if (offset < 0 || offset + data.left.length >= blend) splice = undefined;
        }
        if (playing) place(data);
        else if (stage) {
          // Release the worker PCM here. A trim moves the playable range
          // inside this source without allocating a second audio buffer.
          const time = discardBefore?.() ?? -Infinity;
          while (pending.length && !reaches(pending[0], time)) pending.shift();
          if (reaches(data, time)) {
            ensure();
            pending.push({at: data.at, first: 0, frames: data.left.length, source: prepare(data)});
          }
        } else pending.push(data);
      } catch (error) { failed(error); return; }
      bufferedTo = data.at + data.left.length / rate;
      onBuffer?.();
    } else if (data.type === 'rewind') rewind(data);
    else if (data.type === 'end') {
      if ((data.epoch ?? 0) === epoch) {
        if (followBuffer && (!Number.isFinite(data.at) || data.at <= from || Math.abs(data.at - bufferedTo) > 1 / rate))
          return failed(new Error('The live worker ended outside the delivered audio.'));
        endAt = followBuffer ? bufferedTo : data.at;
        if (!started && !pending.length) from = frozen = Math.min(from, endAt);
        if (playing) tick();
        onBuffer?.();
      }
    }
    else if (data.type === 'error') failed(new Error(data.message));
  };
  const tick = () => {
    const time = now();
    if (started) {
      try {
        const prebuffer = ahead?.();
        worker.postMessage({type: 'clock', time, ...(prebuffer && {prebuffer})});
      } catch (error) { failed(error); return; }
    }
    if (playing) onTick?.(time);
    if (playing && (started || Number.isFinite(endAt)) && time >= endAt - (followBuffer ? 1e-7 : .02) && !ended) {
      ended = true; playing = false; from = frozen = endAt; started = false; sources = [];
      clearInterval(timer); timer = null; onEnd?.();
    }
  };
  /** Begin rendering `score` from `at` seconds. Sound starts on play(). */
  function load(score, at = 0, prebuffer, pickup) {
    text = String(score);
    silence();
    request(at, prebuffer, pickup);
  }
  /** The score grew at its end. Keeps playing; the new scenes follow without a gap when this is called a few seconds before they begin. */
  function extend(score) {
    // Everything already scheduled or on its way stays: the stream changes text where the two scores part ways.
    text = String(score);
    epoch++; endAt = Infinity; ended = false;
    worker.postMessage({type: 'extend', text, epoch, time:now()});
  }
  async function unlock() {
    ensure();
    primeMobileAudioSession(ctx);
    if (ctx.state !== 'running') {
      const resuming = ctx.resume();
      if (globalThis.document) {
        await Promise.race([
          resuming,
          new Promise((_, reject) => setTimeout(() => reject(new Error('Tap Play again to start audio.')), 2500))
        ]);
      } else {
        await resuming;
      }
    }
  }
  async function play(when, skipTo) {
    const requestId = ++playRequest;
    if (failure) throw failure;
    ensure();
    if (ctx.state !== 'running') await unlock();
    if (failure) throw failure;
    if (disposed || requestId !== playRequest || playing || text === null) return;
    if (ended) load(text, 0);
    // A second take can warm up behind the playing deck. Start it on the
    // same sample, discarding only audio the listener has already passed.
    if (!started && Number.isFinite(when) && Number.isFinite(skipTo) && skipTo > from) {
      const first = pending.findIndex(chunk => reaches(chunk, skipTo));
      if (first < 0) throw new RangeError('Wait for the requested audio before playing');
      pending.splice(0, first);
      const chunk = pending[0], trim = Math.max(0, Math.round((skipTo - chunk.at) * rate));
      if (chunk.source) {
        chunk.first += trim;
        chunk.frames -= trim;
      } else {
        chunk.left = chunk.left.subarray(trim);
        chunk.right = chunk.right.subarray(trim);
      }
      chunk.at += trim / rate;
      // Carry fractional sample rounding into the start time, so repeated
      // switches cannot accumulate error against the original clock.
      when += chunk.at - skipTo;
      meters = meters.filter(m => m.at >= chunk.at);
    }
    startAt = Number.isFinite(when) ? when : null;
    playing = true;
    try {
      for (const chunk of pending.splice(0)) place(chunk);
    } catch (error) {
      failed(error);
      throw error;
    }
    timer ??= setInterval(tick, clockInterval);
    tick();
  }
  async function pause() {
    playRequest++;
    if (!playing) return;
    frozen = now(); playing = false;
    // Scheduled audio is dropped and rendered again from here on resume, so a pause is exact.
    silence(); clearInterval(timer); timer = null;
    request(frozen);
  }
  return {
    get time() { return now(); },
    get playing() { return playing && (!ctx || (ctx.state !== 'interrupted' && ctx.state !== 'closed')); },
    get context() { return ctx; },
    /** Each part's level at the moment being heard, 0–1. */
    get levels() {
      const time = now();
      let levels = meters[0]?.levels ?? [];
      for (const meter of meters) { if (meter.at > time) break; levels = meter.levels; }
      return levels;
    },
    get ended() { return ended; },
    /** The score being played, as last given to load() or extend(). */
    get text() { return text; },
    set text(score) { text = score === null ? null : String(score); },
    load, extend, play, pause, unlock,
    get bufferedTo() { return bufferedTo; },
    get endAt() { return endAt; },
    contextTime(at) { return started ? origin + at - from : null; },
    timeAt(clock) { return now(clock); },
    // The guard loop is cut from the exact stereo PCM that was scheduled on this deck.
    // A short crossfade at the wrap removes a discontinuity at a non-zero sample.
    captureLoop(end, seconds) {
      if (!ctx || !sources.length) return null;
      const stop = Math.round(end * rate);
      const first = Math.max(Math.round(sources[0].at * rate), stop - Math.round(seconds * rate));
      const frames = stop - first;
      if (frames <= 0) return null;
      const buffer = ctx.createBuffer(2, frames, rate);
      if (!copyFrames(first, [buffer.getChannelData(0), buffer.getChannelData(1)])) return null;
      const smooth = Math.min(Math.round(rate * .004), Math.floor(frames / 4));
      for (let ch = 0; ch < 2; ch++) {
        const pcm = buffer.getChannelData(ch), last = pcm[frames - 1];
        for (let i = 0; i < smooth; i++) pcm[i] = last + (pcm[i] - last) * (i / smooth);
      }
      return buffer;
    },
    seek(at) { if (text !== null) load(text, at); },
    volume(value) { ensure(); out.gain.value = value; },
    dispose(releaseAt, disconnect) {
      disposed = true; playRequest++;
      if (!audio) {
        worker.removeEventListener?.('error',broken);
        worker.removeEventListener?.('messageerror',broken);
      }
      watchedCtx?.removeEventListener?.('statechange', onState);
      clearInterval(timer); timer = null; playing = false;
      try { worker.postMessage({type: 'stop'}); } catch { /* A closed port cannot receive stop. */ }
      worker.terminate();
      const close = () => {
        out?.disconnect?.();
        disconnect?.();
        if (ctx && !context && !audio) ctx.close();
      };
      // A shared clock may have a fade scheduled. End the sources on
      // that clock, then release the graph even if the context suspends.
      if (context && Number.isFinite(releaseAt) && releaseAt > ctx.currentTime) {
        // A later stop replaces an earlier one, even during a fade.
        for (const source of sources)
          if (source.stopAt === undefined || releaseAt < source.stopAt) source.stop(releaseAt);
        sources = []; pending = []; meters = [];
        setTimeout(close, (releaseAt - ctx.currentTime) * 1000 + 40);
      } else {
        silence();
        close();
      }
    }
  };
}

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

import {createDJPlayback} from './dj-play.mjs';
import {encodeWav} from './wav.mjs';

const rate = 44100;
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
  return options.createWorker ? createDJPlayback(options, createDeck, rate) : createDeck(options);
}

function createDeck({worker, context = null, destination = null, audio, onEnd, onError, onLevels, onBuffer, onTick, onInterrupt}) {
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
          if (target.state !== 'closed' && text !== null) request(frozen);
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
    if (!out) { out = ctx.createGain(); out.connect(destination ?? ctx.destination); }
    return ctx;
  };
  const now = () => !loaded ? from : !playing || !ctx || ctx.state === 'interrupted' || ctx.state === 'closed' ? frozen : !started ? from : Math.min(endAt, from + Math.max(0, ctx.currentTime - origin));
  function place(chunk) {
    const buffer = ctx.createBuffer(2, chunk.left.length, rate);
    buffer.getChannelData(0).set(chunk.left); buffer.getChannelData(1).set(chunk.right);
    const source = ctx.createBufferSource();
    source.buffer = buffer; source.connect(out);
    if (!started) {
      const targetStart = startAt !== null ? Math.max(ctx.currentTime + .005, startAt) : ctx.currentTime + .06;
      origin = (startAt !== null ? targetStart : Math.max(ctx.currentTime + .03, targetStart)) - (chunk.at - from);
      started = true;
    }
    let when = origin + (chunk.at - from);
    // A slice that arrives late moves the clock instead of being cut short.
    const floor = startAt !== null ? ctx.currentTime : ctx.currentTime + .01;
    if (when < floor) { origin += ctx.currentTime + .03 - when; when = origin + (chunk.at - from); }
    source.start(when);
    source.at = chunk.at; source.until = chunk.at + chunk.left.length / rate;
    sources.push(source);
    if (sources.length > (audio ? 96 : 64)) sources = sources.filter(s => origin + (s.until - from) > ctx.currentTime - (audio ? 12 : 1));
  }
  const stop = source => { try { source.stop(); } catch { /* already stopped */ } };
  const silence = () => { sources.forEach(stop); sources = []; pending = []; meters = []; };
  const request = (at, prebuffer) => {
    id++; epoch = 0; from = frozen = Math.max(0, at); endAt = Infinity; ended = false; loaded = true; started = false;
    startAt = null; bufferedTo = from;
    worker.postMessage({type: 'load', id, text, from, ...(prebuffer ? {prebuffer} : {})});
  };
  // The worker took back what it had sent from `at` on: the score grew too late for a seamless join.
  function rewind({at, jump}) {
    pending = pending.filter(chunk => Math.round((at - chunk.at) * rate) >= 1);
    for (const chunk of pending) {
      // A waiting slice that crosses the join keeps only what comes before it.
      const keep = Math.round((at - chunk.at) * rate);
      if (keep < chunk.left.length) { chunk.left = chunk.left.subarray(0, keep); chunk.right = chunk.right.subarray(0, keep); }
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
    if (disposed || data.id !== id) return;
    if (data.type === 'chunk') {
      meters.push({at: data.at, levels: data.levels});
      if (meters.length > 96) meters.splice(0, meters.length - 96);
      onLevels?.(data.levels, data.at);
      bufferedTo = data.at + data.left.length / rate;
      if (playing) place(data); else pending.push(data);
      onBuffer?.();
    } else if (data.type === 'rewind') rewind(data);
    else if (data.type === 'end') {
      if ((data.epoch ?? 0) === epoch) {
        endAt = data.at;
        if (!started && !pending.length) from = frozen = Math.min(from, endAt);
        if (playing) tick();
        onBuffer?.();
      }
    }
    else if (data.type === 'error') onError?.(new Error(data.message));
  };
  const tick = () => {
    const time = now();
    if (started) worker.postMessage({type: 'clock', time});
    if (playing) onTick?.(time);
    if (playing && (started || Number.isFinite(endAt)) && time >= endAt - .02 && !ended) {
      ended = true; playing = false; from = frozen = endAt; started = false; sources = [];
      clearInterval(timer); timer = null; onEnd?.();
    }
  };
  /** Begin rendering `score` from `at` seconds. Sound starts on play(). */
  function load(score, at = 0, prebuffer) {
    text = String(score);
    silence();
    request(at, prebuffer);
  }
  /** The score grew at its end. Keeps playing; the new scenes follow without a gap when this is called a few seconds before they begin. */
  function extend(score) {
    // Everything already scheduled or on its way stays: the stream changes text where the two scores part ways.
    text = String(score);
    epoch++; endAt = Infinity; ended = false;
    worker.postMessage({type: 'extend', text, epoch});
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
    ensure();
    if (ctx.state !== 'running') await unlock();
    if (disposed || requestId !== playRequest || playing || text === null) return;
    if (ended) load(text, 0);
    // A second take can warm up behind the playing deck. Start it on the
    // same sample, discarding only audio the listener has already passed.
    if (!started && Number.isFinite(when) && Number.isFinite(skipTo) && skipTo > from) {
      const first = pending.findIndex(chunk => Math.round((skipTo - chunk.at) * rate) < chunk.left.length);
      if (first < 0) throw new RangeError('Wait for the requested audio before playing');
      pending.splice(0, first);
      const chunk = pending[0], trim = Math.max(0, Math.round((skipTo - chunk.at) * rate));
      chunk.left = chunk.left.subarray(trim);
      chunk.right = chunk.right.subarray(trim);
      chunk.at += trim / rate;
      // Carry fractional sample rounding into the start time, so repeated
      // switches cannot accumulate error against the original clock.
      when += chunk.at - skipTo;
      meters = meters.filter(m => m.at >= chunk.at);
    }
    startAt = Number.isFinite(when) ? when : null;
    playing = true;
    for (const chunk of pending.splice(0)) place(chunk);
    timer ??= setInterval(tick, 120);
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
    // The guard loop is cut from the exact stereo PCM that was scheduled on this deck.
    // A short crossfade at the wrap removes a discontinuity at a non-zero sample.
    captureLoop(end, seconds) {
      if (!ctx || !sources.length) return null;
      const stop = Math.round(end * rate);
      const first = Math.max(Math.round(sources[0].at * rate), stop - Math.round(seconds * rate));
      const frames = stop - first;
      if (frames <= 0) return null;
      const buffer = ctx.createBuffer(2, frames, rate);
      let copied = 0;
      for (const source of sources) {
        const at = Math.round(source.at * rate);
        const a = Math.max(first, at), b = Math.min(stop, Math.round(source.until * rate));
        if (a >= b) continue;
        for (let ch = 0; ch < 2; ch++) buffer.getChannelData(ch).set(source.buffer.getChannelData(ch).subarray(a-at, b-at), a-first);
        copied += b-a;
      }
      if (copied !== frames) return null;
      const smooth = Math.min(Math.round(rate * .004), Math.floor(frames / 4));
      for (let ch = 0; ch < 2; ch++) {
        const pcm = buffer.getChannelData(ch), last = pcm[frames - 1];
        for (let i = 0; i < smooth; i++) pcm[i] = last + (pcm[i] - last) * (i / smooth);
      }
      return buffer;
    },
    seek(at) { if (text !== null) load(text, at); },
    volume(value) { ensure(); out.gain.value = value; },
    dispose() {
      disposed = true; playRequest++;
      watchedCtx?.removeEventListener?.('statechange', onState);
      silence(); clearInterval(timer); timer = null; playing = false;
      worker.postMessage({type: 'stop'}); worker.terminate();
      out?.disconnect?.();
      if (ctx && !context && !audio) ctx.close();
    }
  };
}

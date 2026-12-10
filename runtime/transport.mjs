// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {makeInstrument} from './musicbox/sound.mjs';

// A source may come from a score, a sequencer, or an async feed. Keep the
// already-consumed bars until their ends pass so pause can replay the current
// measure without asking a one-way iterator for the same value twice.
export function createTransport(context, source, {
  destination = context.destination,
  lookaheadSeconds = 3,
  createInstrument = makeInstrument,
  onBar,
  onError
} = {}) {
  if (!(lookaheadSeconds > 0) || !Number.isFinite(lookaheadSeconds))
    throw new RangeError('lookaheadSeconds must be positive and finite');
  const iterator = source?.[Symbol.asyncIterator]?.() ?? source?.[Symbol.iterator]?.();
  if (!iterator) throw new TypeError('A transport needs an iterable of performed bars');

  let state = 'paused', run, reading, exhausted = false, sourceError;
  let queue = [];

  async function peek() {
    if (sourceError) throw sourceError;
    if (!queue.length && !exhausted) {
      // A new play following pause can share a pending read from the old run.
      reading ??= Promise.resolve().then(() => iterator.next()).then(result => {
        if (result.done) exhausted = true;
        else if (state !== 'closed') queue.push(result.value);
      }).catch(error => { sourceError = error; throw error; }).finally(() => { reading = undefined; });
      await reading;
    }
    return queue[0];
  }

  function retire(current) {
    clearTimeout(current.timer);
    current.rig?.close();
  }

  function cancelSource() {
    try { Promise.resolve(iterator.return?.()).catch(error => onError?.(error)); }
    catch (error) { onError?.(error); }
  }

  function fail(current, error) {
    if (run !== current) return;
    state = 'failed';
    sourceError = error;
    run = undefined;
    retire(current);
    cancelSource();
    onError?.(error);
  }

  async function schedule(current) {
    const bar = await peek();
    if (run !== current || !queue.length) return false;
    if (!bar || !(bar.beats > 0) || !(bar.qpm > 0) ||
        !Number.isFinite(bar.beats) || !Number.isFinite(bar.qpm) || !Array.isArray(bar.notes))
      throw new TypeError('A performed bar needs finite positive beats and qpm and a notes array');

    const duration = bar.beats * 60 / bar.qpm;
    if (!Number.isFinite(duration) || !(duration > 0))
      throw new RangeError('A performed bar needs a finite, positive duration');
    const opening = current.nextAt === undefined;
    const remaining = opening ? 800 : Math.max(60, (current.nextAt - context.currentTime - .05) * 1000);
    await current.rig.prepare([bar], remaining, opening);
    if (run !== current) return false;
    const start = Math.max(current.nextAt ?? 0, context.currentTime + .025);
    current.rig.bar(bar, start);
    const end = start + duration;
    current.scheduled.push({bar, end});
    queue.shift();
    current.nextAt = end;
    onBar?.(bar, start);
    return true;
  }

  async function fill(current) {
    if (run !== current) return;
    try {
      if (context.state === 'closed') throw new Error('Audio context is closed');
      current.scheduled = current.scheduled.filter(item => item.end > context.currentTime);
      // Cap the number of retained measures as well as the lookahead in seconds.
      while (run === current && current.scheduled.length < 32 &&
             (current.nextAt === undefined || current.nextAt < context.currentTime + lookaheadSeconds)) {
        if (!await schedule(current)) break;
      }
      if (run !== current) return;
      if (exhausted && !queue.length && !current.scheduled.length) {
        state = 'ended'; // Allow the last room/echo tails to decay until close().
        return;
      }
      current.timer = setTimeout(() => fill(current), Math.min(100, lookaheadSeconds * 250));
    } catch (error) { fail(current, error); }
  }

  return {
    get state() { return state; },
    play() {
      if (state === 'closed' || state === 'failed')
        return Promise.reject(sourceError ?? new Error('Transport is closed'));
      if (run) return run.opening;
      const current = {scheduled: []};
      const interrupted = new Promise(resolve => { current.interrupt = resolve; });
      run = current;
      state = 'playing';
      const start = async () => {
        try {
          if (context.state === 'closed') throw new Error('Audio context is closed');
          current.rig = createInstrument(context, destination);
          if (context.state === 'suspended' || context.state === 'interrupted') await context.resume();
          if (run !== current) return;
          await schedule(current);
          if (run === current) void fill(current);
        } catch (error) {
          if (run !== current) return;
          fail(current, error);
          throw error;
        }
      };
      current.opening = Promise.race([start(), interrupted]);
      return current.opening;
    },
    pause() {
      if (!run || state !== 'playing') return;
      const current = run;
      run = undefined;
      state = 'paused';
      const remaining = current.scheduled.filter(item => item.end > context.currentTime);
      queue = remaining.map(item => item.bar).concat(queue);
      current.interrupt();
      retire(current);
    },
    close() {
      if (state === 'closed') return;
      const current = run;
      const cancelled = state === 'failed';
      run = undefined;
      state = 'closed';
      if (current) { current.interrupt(); retire(current); }
      queue = [];
      if (!cancelled) cancelSource();
    }
  };
}

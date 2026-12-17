// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {isTransitionPlan} from '../track/dj-contract.mjs';
import {createAudioContext} from './play.mjs';
// Two independent rendering workers feed one AudioContext. Incoming PCM must cover
// the overlap before we automate either fader. The browser's audio clock runs the
// envelopes and the guard loop even when the tab isn't drawing animation frames.
const safety = .075;
const cueStep = plan => plan.strategy === 'pickup' ? plan.barSeconds : 60 / plan.outgoingBpm;
const seam = .012;
const ramp = (param, from, to, when, duration) => {
  param.cancelScheduledValues(when);
  param.setValueAtTime(from, when);
  param.linearRampToValueAtTime(to, when + duration);
};
const stop = source => { try { source?.stop(); } catch { /* already ended */ } };


const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const echoLevel = (seconds, duration) => .30 * smooth(seconds / .06) * smooth((duration - seconds) / .10);

// Repeat the outgoing half-beat into the incoming downbeat. Taps are printed
// into a bounded buffer; no feedback network survives cancellation or handoff.
function echoBuffer(ctx, sample, phase, beat, duration, rate) {
  const tap = Math.max(1, Math.round(beat * rate / 2));
  const join = Math.min(Math.round(rate * .003), Math.floor(tap / 2));
  const buffer = ctx.createBuffer(2, Math.max(1, Math.round(duration * rate)), rate);
  for (let ch = 0; ch < 2; ch++) {
    const pcm = sample.getChannelData(ch), wet = buffer.getChannelData(ch);
    const from = ((phase - tap) % pcm.length + pcm.length) % pcm.length;
    // Even a continuous loop can click when the next tap drops to
    // 58% gain. Join the decayed samples before the shared envelope.
    let previous = 0;
    for (let start = 0, gain = 1; start < wet.length; start += tap, gain *= .58) {
      const count = Math.min(tap, wet.length - start);
      for (let i = 0; i < count; i++) {
        const value = pcm[(from + i) % pcm.length] * gain;
        const sample = start && i < join ? previous + (value - previous) * smooth(i / join) : value;
        wet[start + i] = sample * echoLevel((start + i) / rate, duration);
      }
      previous = pcm[(from + tap - 1) % pcm.length] * gain;
    }
  }
  return buffer;
}

// The dry sound can change decks before the last echo dies away.
const dryFade = plan => plan.strategy === 'echo' ? .09
  : plan.strategy === 'cut' ? Math.min(.09, plan.duration) : plan.duration;

function fadePair(out, into, plan, when) {
  // Complementary gains reserve headroom for the wet taps even for identical decks.
  const rise = new Float32Array(129), fall = new Float32Array(129);
  const fade = dryFade(plan);
  const duration = plan.strategy === 'echo' ? plan.duration : fade;
  for (let i = 0; i < rise.length; i++) {
    const t = i / (rise.length - 1), seconds = duration * t;
    // Bring the new hats up under the groove. Release the outgoing
    // band over the last two beats, keeping the low end until then.
    const mix = plan.strategy === 'pickup'
      ? .32 * smooth(t / .65) + .68 * smooth((t - .75) / .25)
      : smooth(plan.strategy === 'echo' ? seconds / fade : t);
    const dry = plan.strategy === 'echo' ? 1 - echoLevel(seconds, duration) : 1;
    rise[i] = mix * dry;
    fall[i] = (1 - mix) * dry;
  }
  // Cancel any prior curve events before scheduling so Safari/WebKit never throws NotSupportedError.
  const clearFrom = Math.max(0, when - 1e-4);
  out.fader.gain.cancelScheduledValues(clearFrom);
  into.fader.gain.cancelScheduledValues(clearFrom);
  out.fader.gain.setValueCurveAtTime(fall, when, duration);
  into.fader.gain.setValueCurveAtTime(rise, when, duration);
  if (plan.strategy === 'blend') {
    // Hand over the bass as the two arrangements overlap.
    into.low.gain.cancelScheduledValues(clearFrom);
    out.low.gain.cancelScheduledValues(clearFrom);
    into.low.gain.setValueAtTime(-10, when);
    ramp(out.low.gain, 0, -10, when, duration * .65);
    ramp(into.low.gain, -10, 0, when + duration * .30, duration * .70);
  }
}

export function createDJPlayback(options, createDeck, rate) {
  let ctx = options.context, master, volume = 1, job = null, disposed = false, activeGen = 0;
  const activeIncomingWorkers = new Set();
  const ensure = () => {
    ctx ??= createAudioContext(rate);
    if (!master) {
      const gain = ctx.createGain();
      gain.gain.value = volume;
      gain.connect(options.destination ?? ctx.destination);
      master = gain;
    }
    return ctx;
  };
  const interrupted = () => ctx?.state === 'interrupted' || ctx?.state === 'closed';
  const computePlaying = () => {
    if (interrupted()) return false;
    return current.deck.playing || Boolean(job && (job.guard || job.phase === 'scheduled' || job.phase === 'mixing'));
  };
  const traceState = () => ({
    ctxState: interrupted() ? 'interrupted' : 'running',
    outState: current.deck.ended ? 'ended' : current.deck.playing ? 'playing' : 'paused',
    outBuffered: current.deck.ended ? 'endedAtTail' : current.announcedNearEnd ? 'nearEnd' : 'ahead',
    phase: job ? job.phase : 'idle',
    deckOrigin: job ? job.deckOrigin : 'none',
    inBuffered: !job ? 'empty' : job.inState ?? 'empty',
    guardActive: Boolean(job?.guard),
    activeGen,
    retiredGenAlive: activeIncomingWorkers.size > (job?.incoming ? 1 : 0),
    reportedPlaying: computePlaying(),
    cueKind: job ? job.cueKind : 'none',
  });
  const trace = action => { options.onTrace?.(action, traceState()); };

  function voice(worker, isIncoming = false) {
    const v = {worker, isIncoming};
    if (isIncoming) activeIncomingWorkers.add(v);
    v.audio = () => {
      ensure();
      if (!v.fader) {
        const input = ctx.createGain(), low = ctx.createBiquadFilter(), fader = ctx.createGain();
        low.type = 'lowshelf'; low.frequency.value = 160;
        input.connect(low); low.connect(fader); fader.connect(master);
        Object.assign(v, {input, low, fader});
      }
      return {context: ctx, destination: v.input};
    };
    const fault = error => {
      if (job?.incoming === v) {
        finish('failed', error.message || 'Incoming audio worker failed');
        trace('IncomingWorkerFaults');
      } else if (current === v) options.onError?.(error);
    };
    const workerFault = event => fault(new Error(event.message || 'Audio worker failed'));
    worker.addEventListener?.('error', workerFault);
    worker.addEventListener?.('messageerror', workerFault);
    // The outgoing deck needs every frame through the overlap, even
    // if the incoming audio arrives one beat or pickup bar late.
    // A normal clock tick releases the reservation on every exit.
    const ahead = () => current === v && job?.phase === 'preparing'
      ? job.plan.duration + cueStep(job.plan) + .75 : undefined;
    v.deck = createDeck({
      worker, audio: v.audio, stage: isIncoming,
      onBuffer: () => {
        if (current === v && Number.isFinite(v.deck.endAt) && !v.announcedNearEnd) {
          v.announcedNearEnd = true;
          trace('OutgoingApproachesEnd');
        }
        advance();
      },
      onError: fault,
      onLevels: (...args) => { if (current === v) options.onLevels?.(...args); },
      onTick: time => { if (current === v) options.onTick?.(time); },
      onInterrupt: state => {
        // Both decks hear the same state change. Past the end of the
        // fade only the incoming voice owns the last frame. Let that
        // voice freeze its offset before the desk sees the interruption.
        if (handoffPassed()) {
          if (job.incoming !== v) return;
          finish('complete');
          options.onInterrupt?.(state);
          return;
        }
        if (current !== v) return;
        const at = loopPosition();
        finish('cancelled', undefined, true);
        if (at !== undefined && state !== 'closed') v.deck.seek(at);
        trace('InterruptContext');
        options.onInterrupt?.(state);
      },
      onEnd: () => {
        if (current !== v) return;
        if (!job) options.onEnd?.();
        else if (job.phase === 'scheduled' || job.phase === 'mixing') trace('OutgoingEndsDuringHandoff');
        else if (job.guard && job.phase === 'preparing') trace('OutgoingEndsUnderGuard');
        else if (!job.guard && job.phase === 'preparing') finish('failed', 'The outgoing score ended before it could provide a cue');
      },
    }, ahead);
    v.dispose = () => {
      activeIncomingWorkers.delete(v);
      worker.removeEventListener?.('error', workerFault);
      worker.removeEventListener?.('messageerror', workerFault);
      v.deck.dispose();
      v.input?.disconnect(); v.low?.disconnect(); v.fader?.disconnect();
    };
    return v;
  }
  let current = voice(options.worker, false);

  function emit(j, phase, message, extra = {}) {
    j.phase = phase;
    j.state = {phase, plan: j.plan, text: j.text, origin: j.deckOrigin, ...(message ? {message} : {}), ...extra};
    options.onTransition?.(j.state);
  }
  function marker(j, when) {
    const source = ctx.createBufferSource();
    // The second allocation or start can fail after the first marker is live.
    j.markers.push(source);
    source.buffer = ctx.createBuffer(1, 1, rate);
    source.connect(master);
    source.onended = () => { source.disconnect(); if (job === j) advance(); };
    source.start(when);
  }
  function clearGuard(j) {
    if (!j.guard) return;
    stop(j.guard.source);
    j.guard.source.disconnect();
    j.guard.gain.disconnect();
    j.guard = null;
  }
  function reset(param, value) {
    param.cancelScheduledValues(0);
    param.setValueAtTime(value, ctx.currentTime);
  }
  // Reserve a repeating phrase at the audible queue's edge only when we are near
  // the cue or approaching runout. Healthy outgoing audio far ahead of an outro
  // cue is never intercepted early.
  function audible(buffer) {
    if (!buffer) return false;
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i += 16) if (Math.abs(data[i]) > .0004) return true;
    }
    return false;
  }
  function loopPosition() {
    const g = job?.guard;
    if (g && (g.downbeat <= ctx.currentTime || current.deck.ended))
      return g.end - g.seconds + Math.max(0, ctx.currentTime - g.downbeat) % g.seconds;
  }
  function protect(j) {
    const deck = current.deck, now = ctx.currentTime;
    if (j.plan.at - deck.time > 1.0 && deck.bufferedTo - deck.time > 1.5) return;
    const limit = Math.min(deck.bufferedTo, Math.max(j.plan.outgoingSeconds ?? (j.plan.at + j.plan.duration), deck.time + safety * 2));
    const when = deck.contextTime(limit);
    if (when == null || when <= now) return;
    if (j.guard && (j.guard.when <= now + seam || when < j.guard.when + .20)) return;
    const beat = 60 / j.plan.outgoingBpm;
    const seconds = Math.min(12, Number.isFinite(j.plan.barSeconds) && j.plan.barSeconds >= .1 ? j.plan.barSeconds : 4 * beat);
    let end = limit;
    let prefix = deck.captureLoop(end, seconds);
    // During a written rest or a fading tail keep the preceding audible phrase.
    if (!audible(prefix)) {
      prefix = j.guard?.source.buffer;
      if (prefix) end = j.guard.end;
      for (let bars = 1; !prefix && bars <= 4 && limit >= bars * seconds; bars++) {
        const earlier = deck.captureLoop(limit - bars * seconds, seconds);
        if (audible(earlier)) { prefix = earlier; end = limit - bars * seconds; }
      }
    }
    // A slow copy can bring the earlier guard on air.
    if (!prefix || (j.guard && j.guard.when <= ctx.currentTime + seam)) return;
    const hadGuard = Boolean(j.guard);
    clearGuard(j);
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = prefix; source.loop = true; source.connect(gain); gain.connect(current.low);
    const at = Math.max(now, when - seam);
    gain.gain.value = 0; ramp(gain.gain, 0, 1, at, Math.max(.001, when - at));
    reset(current.input.gain, 1);
    ramp(current.input.gain, 1, 0, at, Math.max(.001, when - at));
    const length = prefix.length / rate;
    // The wrap lands on the cue itself. The tiny overlap before it plays the end of the phrase.
    source.start(at, Math.max(0, length - (when - at)));
    if (!hadGuard && !current.announcedNearEnd) {
      current.announcedNearEnd = true;
      trace('OutgoingApproachesEnd');
    }
    j.guard = {source, gain, when: at, downbeat: when, end, seconds: length};
    if (!hadGuard) trace('ArmRunoutGuardAtEdge');
  }
  function finish(status, message, replacing = false, successor = null) {
    const j = job;
    if (!j) return;
    job = successor;
    clearInterval(j.timer);
    for (const source of j.markers) {
      source.onended = null;
      stop(source);
      source.disconnect();
    }
    if (j.echo) { stop(j.echo); j.echo.disconnect(); }
    const old = current;
    if (status === 'complete') {
      activeIncomingWorkers.delete(j.incoming);
      j.incoming.isIncoming = false;
      current = j.incoming;
    }
    // Once the old deck has run out, this loop can be the only sound.
    // A change of target takes ownership of the loop and its beat origin.
    // Keep the scheduled handoff between the old input and the loop intact.
    if (successor && j.guard && (old.deck.ended || j.guard.when <= ctx.currentTime + safety)) {
      successor.guard = j.guard;
      successor.origin = j.origin;
      j.guard = null;
    } else clearGuard(j);
    if (status === 'complete') {
      if (current.fader) reset(current.fader.gain, 1);
      if (current.low) reset(current.low.gain, 0);
      old.dispose();
    } else {
      j.incoming?.dispose();
      if (old.input) {
        if (!successor?.guard) reset(old.input.gain, 1);
        reset(old.low.gain, 0);
        reset(old.fader.gain, 1);
      }
    }
    j.resolve({status, plan: j.plan, ...(replacing ? {replaced: true} : {}), ...(message ? {message} : {})});
    emit(j, status, message, replacing ? {replaced: true} : {});
    if (status === 'complete') trace(interrupted() ? 'InterruptAfterHandoff' : 'CompleteMix');
    else if (status === 'cancelled' && !replacing) trace('CancelQueuedOrMixing');
    if (!replacing && current.deck.ended) options.onEnd?.();
  }
  function advance() {
    const j = job;
    if (!j || disposed || !ctx || !j.incoming || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (j.phase !== 'preparing') {
      if (now >= j.start && j.phase === 'scheduled') {
        emit(j, 'mixing');
        trace('BeginMixing');
      }
      if (job === j && now >= j.end) finish('complete');
      return;
    }
    try {
      prepare(j, now);
    } catch (error) {
      if (job !== j) throw error;
      finish('failed', error.message);
    }
  }
  function prepare(j, now) {
    const out = current.deck, incoming = j.incoming.deck;
    const origin = out.contextTime(0);
    if (origin != null && !(j.guard && j.guard.when <= now)) j.origin = origin;
    protect(j);
    if (incoming.bufferedTo > j.progress) { j.progress = incoming.bufferedTo; j.progressAt = now; }
    if (out.bufferedTo > j.outProgress) { j.outProgress = out.bufferedTo; j.outProgressAt = now; }
    const after = j.plan.incomingAt + j.plan.duration;
    if (incoming.endAt < after - 1 / rate) { finish('failed', 'Incoming audio is shorter than the planned overlap'); return; }
    const targetBuffer = Math.min(after + .5, incoming.endAt) - 1 / rate;
    if (incoming.bufferedTo < targetBuffer) {
      if (now - j.progressAt > 30) { finish('failed', 'Incoming audio did not finish buffering'); return; }
      if (incoming.bufferedTo > j.plan.incomingAt + 1 / rate && j.inState === 'empty') {
        j.inState = 'partial';
        trace('IncomingBuffersPartial');
      }
      return;
    }
    if (j.origin == null) {
      if (now - j.outProgressAt > 30) finish('failed', 'Outgoing audio did not start');
      return;
    }
    if (j.inState !== 'overlap') {
      j.inState = 'overlap';
      trace('IncomingBuffersOverlap');
    }
    // The requested cue may have passed while rendering. Move to a future beat
    // on the same grid and report the actual, unwrapped outgoing clock.
    const beat = 60 / j.plan.outgoingBpm, requested = j.plan.at;
    const ready = ctx.currentTime;
    const late = Math.max(0, ready + safety - j.origin - requested);
    const step = cueStep(j.plan);
    const at = requested + Math.ceil(late / step) * step;
    const when = j.origin + at;
    const naturalEnd = Number.isFinite(out.endAt) && out.bufferedTo >= out.endAt - 1 / rate && at < out.endAt - .02;
    const covered = naturalEnd || out.bufferedTo >= at + j.plan.duration - 1 / rate;
    if (!covered && !(j.guard && j.guard.when <= ready + safety)) {
      if (now - j.outProgressAt > 30) finish('failed', 'Outgoing audio did not finish buffering');
      return;
    }
    // Rendered room decay can extend several seconds past the last bar.
    // If a late downbeat pushes the blend into that decay, keep the bar
    // looping through the handoff, even if every tail sample is buffered.
    const musicEnd = j.plan.outgoingSeconds ?? (requested + j.plan.duration);
    const needsLoop = requested < musicEnd && late > 0 && at + j.plan.duration > musicEnd + 1 / rate;
    const release = j.guard && covered && !needsLoop && j.guard.when > ready + seam;
    let echo;
    if (j.plan.strategy === 'echo') {
      // Echo the phrase heard, including a guard already carrying the mix.
      const guard = !release && j.guard && j.guard.when <= when ? j.guard : null;
      const sample = guard?.source.buffer ?? out.captureLoop(Math.min(at, out.bufferedTo), beat / 2);
      if (sample) {
        const phase = guard ? Math.round((when - guard.downbeat) * rate) : sample.length;
        echo = echoBuffer(ctx, sample, phase, beat, j.plan.duration, rate);
      }
    }
    // A long echo can take a beat to print. Keep the original deck
    // and its guard up until both sides can meet the same deadline.
    if (ctx.currentTime + seam >= when || (release && j.guard.when <= ctx.currentTime + seam)) return;
    if (late) j.plan = {...j.plan, at, delaySeconds: at - requested};
    if (release) {
      clearGuard(j);
      reset(current.input.gain, 1);
    }
    const next = j.incoming;
    next.audio();
    next.fader.gain.value = 0;
    j.start = when; j.end = when + j.plan.duration;
    j.phase = 'scheduled';
    if (echo) {
      j.echo = ctx.createBufferSource(); j.echo.buffer = echo;
      j.echo.connect(master); j.echo.start(when);
    } else if (j.plan.strategy === 'echo') {
      j.plan = {...j.plan, strategy: 'cut', reason: 'No preceding audio was available for an echo'};
    }
    fadePair(current, next, j.plan, when);
    next.deck.play(when).catch(error => { if (job === j) finish('failed', error.message); });
    // Draining queued PCM or sending the first clock can fail synchronously.
    // The error callback already retired this transition in that case.
    if (job !== j) return;
    marker(j, when);
    marker(j, j.end);
    emit(j, 'scheduled');
    trace(j.guard && !out.ended ? 'ScheduleUnderGuard' : 'ScheduleCrossfade');
  }
  // The audio thread completes a scheduled handoff even if a busy tab
  // has not yet delivered either marker to the main thread.
  function handoffPassed() {
    return job?.end != null && ctx.currentTime >= job.end;
  }
  function settle(replacing = true) {
    if (!handoffPassed()) finish('cancelled', undefined, replacing);
    else if (ctx.state === 'running') advance();
    else finish('complete');
  }
  function transition(score, plan, meta = {}) {
    // Scheduled gain changes can be audible before the marker's callback.
    const replace = meta.replace && job && job.phase !== 'mixing'
      && (job.start == null || job.start > ctx.currentTime)
      && (current.deck.playing || Boolean(job.guard));
    if (disposed || !computePlaying() || (job && !replace) || !isTransitionPlan(plan)) {
      const message = job && !replace ? 'A transition is already active' : 'A transition needs a playing score and a finite cue';
      return Promise.resolve({status: 'failed', plan, message});
    }
    activeGen++;
    const deckOrigin = meta.origin === 'auto' ? 'auto' : 'explicit';
    const cueKind = meta.cueKind ?? (deckOrigin === 'auto' ? (Number.isFinite(current.deck.endAt) ? 'tail' : 'outro') : 'soon');
    const j = {
      text: String(score), plan: {...plan}, deckOrigin, origin: null, cueKind, inState: 'empty',
      markers: [], phase: 'preparing', progress: plan.incomingAt, progressAt: ctx.currentTime,
      outProgress: current.deck.bufferedTo, outProgressAt: ctx.currentTime
    };
    const result = new Promise(resolve => { j.resolve = resolve; });
    if (replace) finish('cancelled', undefined, true, j);
    else job = j;
    if (job !== j) return result;
    try {
      j.incoming = voice(options.createWorker(), true);
      j.timer = setInterval(advance, 120);
      emit(j, 'preparing');
      if (replace) trace('ReplaceBeforeMix');
      else if (cueKind === 'tail') trace('QueueNearNaturalEnd');
      else if (deckOrigin === 'auto') trace('QueueAutoOutro');
      else trace('QueueExplicitSoon');
      if (job !== j) return result;
      j.incoming.deck.load(j.text, plan.incomingAt, plan.duration + .75,
        j.plan.strategy === 'pickup' ? j.plan : undefined);
      advance();
    } catch (error) { if (job === j) finish('failed', error.message); }
    return result;
  }
  return {
    get time() { return loopPosition() ?? current.deck.time; },
    get playing() { return computePlaying(); },
    get ended() { return !job && current.deck.ended; },
    get levels() { return current.deck.levels; },
    get context() { return ctx ?? null; },
    get text() { return current.deck.text; },
    set text(score) { current.deck.text = score; },
    get transitionState() { return job?.state ?? null; },
    get transitionProgress() {
      if (!job || !ctx) return null;
      const now = ctx.currentTime;
      const startsIn = job.start != null ? Math.max(0, job.start - now) : Math.max(0, job.plan.at - current.deck.time);
      const phase = job.phase === 'scheduled' && startsIn === 0 ? 'mixing' : job.phase;
      const progress = phase === 'mixing' && job.end > job.start
        ? Math.max(0, Math.min(1, (now - job.start) / (job.end - job.start)))
        : 0;
      const {strategy,duration} = job.plan;
      const state = {phase, origin: job.deckOrigin, strategy, duration, startsIn, progress};
      // A pickup precedes the incoming score. Otherwise follow the
      // higher dry fader, even if both marker callbacks are waiting.
      const change = strategy === 'pickup' ? duration : Math.min(duration,dryFade(job.plan)/2);
      if (phase === 'mixing' && now >= job.start + change)
        state.incomingMarkTime = job.incoming.deck.timeAt(now);
      return state;
    },
    snapshotState: traceState,
    unlock() { return current.deck.unlock(); },
    transition,
    cancelTransition() { settle(false); },
    load(score, at) { settle(); current.announcedNearEnd = false; current.deck.load(score, at); },
    extend(score) { settle(); current.announcedNearEnd = false; current.deck.extend(score); },
    seek(at) { settle(); current.announcedNearEnd = false; current.deck.seek(at); },
    async play() {
      const wasInterrupted = Boolean(ctx && ctx.state === 'interrupted');
      if (wasInterrupted) current.announcedNearEnd = false;
      await current.deck.play();
      if (wasInterrupted && computePlaying()) trace('ResumeAfterInterrupt');
    },
    async pause() {
      const wasPlaying = computePlaying(), old = current, at = loopPosition();
      settle();
      const pause = current.deck.pause();
      if (old === current && at !== undefined) current.deck.seek(at);
      await pause;
      if (wasPlaying) trace('PauseTransport');
    },
    volume(value) { volume = value; if (master) master.gain.value = value; },
    dispose() {
      if (disposed) return;
      disposed = true;
      finish('cancelled', undefined, true); current.dispose(); master?.disconnect();
      if (ctx && !options.context) ctx.close();
    },
  };
}

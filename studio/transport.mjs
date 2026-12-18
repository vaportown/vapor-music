// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createPlayback} from '../audio/play.mjs';
import {writtenBar} from '../track/pulse.mjs';
import {audioWorker} from './audio-worker.mjs';
import {liveWorker} from './live-worker.mjs';
import {loopTime, overlap, joinLoop, rate} from '../audio/live-clock.mjs';

const playbackGain = 0.9;

// A half-hour take would need over 600 MiB before the first block
// played. Keep short comparisons in memory and stream longer ones.
const cacheFrames = 64 * 1024 * 1024 / (2 * Float32Array.BYTES_PER_ELEMENT);

function cacheBlock(job, {offset, left, right, rate, length}) {
  const invalid = () => new RangeError('Studio could not read the audio block. Choose the take again to retry.');
  if (offset !== job.frames || !Number.isSafeInteger(rate) || rate < 1 ||
      !Number.isSafeInteger(length) || !(left instanceof Float32Array) || !(right instanceof Float32Array) ||
      !left.length || left.length !== Math.min(rate, length - offset) || right.length !== left.length ||
      (job.buf && (job.buf.length !== length || job.buf.sampleRate !== rate))) throw invalid();
  // A share preview can arrive without a timeline. Switch long cuts to
  // streaming before reserving space for the whole song.
  if (length > cacheFrames) return false;
  for (let i = 0; i < left.length; i++)
    if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) throw invalid();
  job.buf ??= new AudioBuffer({length, numberOfChannels: 2, sampleRate: rate});
  job.buf.copyToChannel(left, 0, offset);
  job.buf.copyToChannel(right, 1, offset);
  job.frames += left.length;
  job.done = job.frames === length;
  return true;
}

export function makeWorker() {
  return audioWorker();
}

export function timeline(performance) {
  const starts = [];
  for (const s of performance.sections) {
    for (let i = 0; i < s.bars; i++) starts.push(s.start + ((s.end - s.start) * i) / s.bars);
  }
  const bars = starts.length;
  starts.push(performance.seconds);
  return {
    starts,
    bars,
    divisions: performance.track.meter[0],
    beatAt(seconds) {
      const s = performance.sections.findLast(scene => scene.start <= seconds);
      const count = s?.meter?.[0] ?? this.divisions;
      if (!s || !performance.track.swing) return Math.floor((this.barAt(seconds) % 1) * count) + 1;
      return Math.floor(writtenBar(seconds, s, performance.track).phase * count) + 1;
    },
    barAt(seconds) {
      if (seconds >= performance.seconds) return bars;
      let a = 0,
        b = bars;
      while (b - a > 1) {
        const mid = Math.floor((a + b) / 2);
        if (starts[mid] > seconds) b = mid;
        else a = mid;
      }
      return a + (seconds - starts[a]) / (starts[a + 1] - starts[a]);
    },
  };
}

// Volumes are complementary during an A/B switch. In particular, two
// identical takes must not get quieter halfway through the change.
const ramps = new WeakMap();
function fade(param, value, when, initial) {
  // A linear ramp without an explicit start uses the previous event as
  // its anchor. That can be the downbeat several minutes back. Hold the
  // outgoing gain until the incoming sample is ready, even on a reversal.
  // A source can start on the output frame immediately before the
  // automation event rounds up. A new node must already be silent there.
  if (initial !== undefined) param.value = initial;
  const prior = ramps.get(param);
  let from = initial ?? param.value;
  if (prior) {
    const phase = Math.max(0, Math.min(1, (when - prior.start) / (prior.end - prior.start)));
    from = prior.from + phase * (prior.to - prior.from);
  }
  const end = when + 0.008;
  param.cancelScheduledValues(when);
  if (prior && when > prior.start && when <= prior.end) param.linearRampToValueAtTime(from, when);
  else param.setValueAtTime(from, when);
  param.linearRampToValueAtTime(value, end);
  ramps.set(param, {start: when, end, from, to: value});
}

function repeatBuffer(ctx, buf, start, end) {
  const hz = buf.sampleRate,
    first = Math.round(start * hz),
    last = Math.round(end * hz);
  const copy = ctx.createBuffer(2, last - first, hz);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch),
      out = copy.getChannelData(ch);
    out.set(data.subarray(first, last));
    joinLoop(out, first, first, last, data.subarray(Math.max(0, first - overlap(hz)), first), hz);
  }
  return copy;
}

export class Transport {
  constructor(refresh, fail, beforePlay) {
    this.beforePlay = beforePlay;
    this.refresh = refresh;
    this.fail = fail;
    this.generation = 0;
    this.buffers = [];
    this.jobs = [];
    this.nextId = 0;
    this.monitors = liveWorker(makeWorker);
    this.pending = false;
    this.nodes = [];
    this.clocks = [];
    this.playing = false;
    this.take = 0;
    this.offset = 0;
    this.loop = true;
    this.previewId = 0;
  }
  get switching() {
    return this.playing ? !!this.moveTo || this.heard !== this.jobs[this.take] : this.pending && !!this.incoming;
  }
  get switchFailed() {
    const job = this.jobs[this.take];
    return this.playing && this.switching && !!job && (this.failedSwitch === job || !!job.error);
  }
  // The selected take can change before the audio does. Ignore renderers
  // held for Undo or a temporary comparison outside the visible slots.
  get outgoingTake() {
    if (!this.switching) return 0;
    // Mute and Solo create new renderers for the same performance.
    const score = this.heard?.view?.performance;
    const i = this.jobs.findIndex((job) => job === this.heard || (score && job.view?.performance === score));
    return i > 0 && i < this.takeCount ? i : 0;
  }
  get unwrapped() {
    if (this.live) return Math.max(this.offset, this.live.time);
    if (!this.playing) return this.offset;
    return Math.max(this.offset, this.ctx.currentTime - this.origin);
  }
  wrap(time) {
    const {loop, start, end} = this.moveTo?.prior ?? this;
    return loop && this.playing ? loopTime(time, start, end) : time;
  }
  get time() {
    return this.wrap(this.unwrapped);
  }
  // The output device can be several edits behind the render thread.
  // Store only the clock and score view for each scheduled cut. The old
  // PCM and its graph can go away as soon as the fade has been rendered.
  cut(when, origin, view) {
    const {clocks, start, end, loop} = this;
    while (clocks.length && clocks.at(-1).when >= when) clocks.pop();
    while (clocks.length >= 64 || clocks[1]?.when < this.ctx.currentTime - 1) clocks.shift();
    clocks.push({when, origin, view, start, end, loop});
  }
  get display() {
    // Use the device clock only for drawing. Scheduling uses currentTime.
    if (this.playing && this.ctx.getOutputTimestamp && this.clocks.length) {
      const {contextTime, performanceTime} = this.ctx.getOutputTimestamp();
      const age = (performance.now() - performanceTime) / 1000;
      const output = contextTime + age;
      const lag = this.ctx.currentTime - output;
      if (contextTime > 0 && age >= 0 && age < 0.25 && lag >= 0 && lag < 1) {
        const clock = this.clocks.findLast((c) => c.when <= output) ?? this.clocks[0];
        const live = clock === this.clocks.at(-1) ? this.live : null;
        const time = Math.max(clock.when, output);
        const at = live ? live.timeAt(time) : Math.min(clock.until ?? Infinity, time - clock.origin);
        return {time: clock.loop ? loopTime(at, clock.start, clock.end) : at, view: clock.view};
      }
    }
    return {time: this.time, view: this.heard?.view};
  }
  get cursor() {
    return this.display.time;
  }
  // A selection change can move a running loop across the song. Keep
  // playing the old range while preparing the new downbeat. Releasing
  // Loop instead follows the note already sounding through the switch.
  move({start = this.start, end = this.end, loop = this.loop, from, take = this.take}) {
    if (
      !(Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start) ||
      (from !== undefined && (!Number.isFinite(from) || from < 0 || (loop && (from < start || from >= end))))
    )
      throw new RangeError('Choose a position within the selection.');
    if (!this.jobs[take]) return;
    const prior = this.moveTo?.prior ?? {start: this.start, end: this.end, loop: this.loop};
    if (from === undefined && loop === this.loop && (!loop || (start === this.start && end === this.end))) {
      this.start = start;
      this.end = end;
      if (take !== this.take) this.choose(take);
      return;
    }
    const time = this.time;
    if (from === undefined && loop && (time < start || time >= end)) from = start;
    const resume = this.pending;
    if (resume) this.pause();
    this.start = start;
    this.end = end;
    this.loop = loop;
    this.take = take;
    this.retry();
    this.failedSwitch = null;
    if (!this.playing) {
      this.releaseCue?.();
      this.offset = from ?? time;
      this.refresh();
      if (resume) return this.play();
      return;
    }
    this.incoming?.dispose();
    this.incoming = null;
    this.moveTo = {prior, from: from ?? time, follow: from === undefined ? this.unwrapped : null};
    this.syncPlayback();
    this.pull();
    this.refresh();
  }
  destination(clock) {
    if (!this.moveTo) return clock;
    const {from, follow} = this.moveTo;
    return from + (follow === null ? 0 : Math.max(0, clock - follow));
  }
  stopNode([src, g], when = this.ctx.currentTime) {
    src.onended = null;
    if (this.ctx.state !== 'running') {
      src.stop();
      g.disconnect();
      return;
    }
    fade(g.gain, 0, when);
    src.stop(when + 0.02);
  }
  pause() {
    this.releaseCue?.();
    this.generation++;
    this.offset = this.moveTo?.from ?? this.time;
    this.moveTo = null;
    if (this.live && this.playing && this.ctx.state === 'running') this.retire(this.ctx.currentTime);
    else {
      this.cover?.disconnect();
      this.cover = null;
      this.live?.dispose();
    }
    this.live = null;
    this.incoming?.dispose();
    this.incoming = null;
    this.monitors.close();
    this.step = null;
    this.heard = this.currentNode = this.failedSwitch = this.mixing = this.tone = null;
    this.pending = false;
    this.releaseNodes();
    this.refresh();
  }
  releaseNodes() {
    this.nodes.forEach((node) => node && this.stopNode(node));
    if (this.waitingNode) this.stopNode(this.waitingNode);
    this.waitingNode = this.currentNode = null;
    this.nodes = [];
    this.clocks = [];
    this.playing = false;
  }
  sourceEnded(time) {
    // A pending jump belongs to the next source. Finishing the old
    // buffer or stream during warm-up must not cancel that request.
    if (this.moveTo) {
      const next = this.jobs[this.take];
      if (!this.incoming && (next.error || this.failedSwitch === next)) return this.pause();
      this.offset = this.destination(time);
      this.origin = this.ctx.currentTime - this.offset;
      this.live?.dispose();
      this.moveTo = this.heard = this.live = null;
      this.releaseNodes();
      this.pending = true;
    } else {
      this.pause();
      this.offset = 0;
    }
    this.refresh();
  }
  buffer(i) {
    const job = this.jobs[i];
    if (this.buffers[i]) return this.buffers[i];
    // Incomplete buffers are only ever read through repeatBuffer, which
    // snapshots the requested loop before the next block arrives.
    if (this.loop && job?.buf && job.frames >= Math.round(this.end * job.buf.sampleRate)) return job.buf;
  }
  // Unlooped playback can start anywhere. The independent render from zero
  // continues to supply exact WAV exports and sample-aligned loop comparisons.
  canPlay(i) {
    const job = this.jobs[i];
    return !!this.buffer(i) || (!!job && !job.error && (job.stream || !this.loop || this.heard === job));
  }
  async seek(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0 || !Number.isSafeInteger(Math.round(seconds * rate)))
      throw new RangeError('Choose a position in the song.');
    return this.move({loop: false, from: seconds});
  }
  // Keep the current stream audible until its replacement covers the same
  // clock position. Warm-up can take several slices on a busy machine.
  retire(when, original) {
    this.monitors.discard();
    if (this.cover) {
      fade(this.cover.gain, 0, when);
      this.cover = null;
    }
    const old = this.live;
    if (original && old.text === original.text && !this.buffer(this.take)) old.reserve();
    const clock = this.clocks.at(-1);
    if (clock) {
      clock.origin = old.contextTime(0) ?? clock.origin;
      clock.until = old.bufferedTo;
    }
    this.live = null;
    fade(old.output.gain, 0, when);
    old.dispose(when + 0.02);
  }
  // Rebuild room history while the pointer rests over a fader. Stay
  // silent until a value changes. No sound or score changes on hover.
  primeMix(control) {
    if (!this.playing || this.switching || this.tone) return;
    if (this.mixing?.prime) {
      this.mixing.worker.postMessage({type: 'clock', time: this.unwrapped});
      return;
    }
    if (this.mixing || this.incoming) return;
    this.startStream(true, {...control, delta: 0, prime: true});
  }
  // A gain button has exactly one possible next value. The spare can
  // prepare the written take without connecting a node or editing a job.
  primeStep(text) {
    if (!this.playing || !this.live || this.live.fader || this.switching || this.mixing || this.tone ||
        this.incoming || this.failedSwitch || this.live.bufferedTo - this.unwrapped < 0.75) return;
    this.step = {text};
    this.monitors.prepare(text, this.unwrapped, this.loop ? [this.start, this.end] : undefined);
  }
  cancelPrime() {
    if (this.step) {
      this.step = null;
      this.monitors.discard();
    }
    if (!this.mixing?.prime) return;
    this.mixing = null;
    this.incoming?.dispose();
    this.incoming = null;
    this.syncPlayback();
  }
  // A drag has one monitor stream and creates at most one history entry.
  // On release, switch back to the fully balanced score on this clock.
  previewMix(control) {
    if (!this.playing || this.switching || this.tone) return;
    if (this.mixing) {
      if (this.mixing.part === control.part && this.mixing.word === control.word) {
        this.mixing.worker.postMessage({type: 'fader', delta: control.delta});
        if (this.mixing.prime) {
          this.mixing.prime = false;
          this.mixing.worker.postMessage({type: 'clock', time: this.unwrapped});
        }
        return;
      }
      this.endMix();
    }
    if (!this.incoming) this.startStream(true, control);
  }
  endMix() {
    if (!this.mixing) return;
    this.mixing = null;
    this.syncPlayback();
    this.refresh();
  }
  // While a hand rests on a Sound slider, listen to the proposed
  // settings on this clock. The WAV, score, and other takes retain
  // their original jobs until the editor commits the gesture.
  previewSound(text) {
    if (!this.playing || this.switching || this.mixing || this.live?.fader) return;
    const job = this.jobs[this.take];
    if (text === job.text) return this.endSound();
    if (job.error) return;
    if (this.tone?.text === text) return;
    this.tone = {text, job};
    this.syncPlayback();
  }
  endSound() {
    if (!this.tone) return;
    this.tone = null;
    this.syncPlayback();
  }
  startStream(replace = false, control) {
    const loop = this.loop ? [this.start, this.end] : undefined;
    const output = this.ctx.createGain();
    output.connect(this.ctx.destination);
    const job = this.jobs[this.take];
    // The export starts at zero too. Its written prefix covers a cold
    // monitor without sharing the mutable AudioBuffer with a playing node.
    const opening = !replace && !this.loop && this.offset === 0 && job.buf?.sampleRate === rate &&
      job.frames >= 2 * rate ? job : null;
    // A further movement can keep the original renderer running. Let
    // the scheduled preview ring over it while the next sound warms.
    const restore = this.tone && this.live && this.live.text !== job.text &&
      !this.buffer(this.take) && this.monitors.ready(job.text, this.unwrapped, loop);
    const worker = this.monitors.connect(loop, control, opening);
    if (control) this.mixing = {...control, worker};
    const failed = (error) => {
      if (this.incoming === live) {
        if (this.mixing?.prime) return this.cancelPrime();
        if (control) this.mixing = null;
        else if (!this.tone) this.failedSwitch = this.jobs[this.take];
        this.incoming = null;
        live.dispose();
        if (this.pending || this.previewOutOfDate()) this.pause();
        this.endSound();
        this.pull();
        this.refresh();
      } else if (this.live === live) this.pause();
      else return;
      this.fail(error);
    };
    const live = createPlayback({
      worker,
      context: this.ctx,
      destination: output,
      stage: replace,
      discardBefore: () => this.destination(this.unwrapped),
      followBuffer: true,
      clockInterval: control ? 28 : undefined,
      onTick: (time) => {
        if (this.live !== live || this.incoming || !this.playing || worker.opening) return;
        // While a Sound slider is held, use the one spare for returning
        // to the selected score. Wait for headroom before advancing it.
        if (this.tone?.job.text === live.text) return;
        const other = this.tone ? this.take : this.take ? 0 : 1;
        const next = this.step || (other < this.takeCount && this.jobs[other]);
        const lead = live.bufferedTo - time;
        if (this.tone && lead < 0.75) return;
        if (
          !next || next.error || (!this.step && this.buffer(other)) || this.switching || this.mixing ||
          this.failedSwitch || live.fader || lead < 0.4
        ) return this.monitors.discard();
        // Protect the sounding stream on a slow device or a cold start.
        if (lead >= 0.75) this.monitors.prepare(next.text, time, this.loop ? [this.start, this.end] : undefined);
      },
      onBuffer: () => {
        if (this.incoming === live) {
          if (this.mixing?.prime) return;
          const origin = this.live?.contextTime(0) ?? this.origin;
          const when = Math.max(this.ctx.currentTime + 0.025, origin + this.unwrapped);
          // A sleeping tab may have run out of scheduled sound. Resume
          // on the last delivered frame, even if B arrives before A.
          const at = this.pending ? this.offset : this.destination(this.live ? this.live.timeAt(when) : when - origin);
          // A fader can catch the old clock just before the loop ends.
          // Keep the original deck until the worker has prepared the
          // next room or delivered the last slice of this loop.
          const wrap = this.loop ? this.end - loopTime(at, this.start, this.end) : Infinity;
          const guard = Math.max(control ? 0.06 : 0.15, wrap < 0.45 && !worker.loopReady ? wrap - 2 / rate : 0);
          // A finite cue may end inside the guard. A released loop may
          // even pass the end while the room is warming.
          if (at >= live.endAt - 0.5 / rate) {
            this.pause();
            this.offset = 0;
            this.refresh();
            return;
          }
          if (live.bufferedTo < Math.min(at + guard, live.endAt)) {
            // A slow warm-up may have exhausted the initial lookahead.
            worker.postMessage({type: 'clock', time: this.destination(this.unwrapped)});
            return;
          }
          // Starting the buffered sources and sending the first clock can
          // fail synchronously. Keep the sounding take until both succeed.
          live.play(when, at).catch(failed);
          if (this.incoming !== live) return;
          this.incoming = null;
          this.offset = this.moveTo ? at : this.unwrapped;
          this.moveTo = null;
          // Release the superseded renderer immediately. If the new
          // preview is slow, return to the score before its predecessor
          // runs out. Neither handoff starts another worker.
          const wait = restore && this.tone ? Math.max(0, Math.min(.8, this.live.bufferedTo - at - .04)) : 0;
          const cover = wait ? this.live.output : null;
          if (this.live) this.retire(when + wait, this.tone?.job);
          this.cover = cover;
          this.nodes.forEach((node) => node && this.stopNode(node, when));
          this.nodes = [];
          if (this.waitingNode) this.stopNode(this.waitingNode, when);
          this.waitingNode = null;
          this.currentNode = null;
          // A slider release can commit the staged sound before its
          // first slice arrives. Bind the cut to the committed view.
          this.heard = this.jobs[this.take];
          this.live = live;
          this.pending = false;
          this.playing = true;
          fade(output.gain, 1, when + wait, 0);
          if (!cover) this.cut(when, when - at, this.heard.view);
          if (restore && this.tone) this.syncPlayback();
          this.refresh();
          return;
        }
        if (this.live === live && live.settling) {
          this.syncPlayback();
          return;
        }
        if (this.live !== live || !this.pending || live.contextTime(this.offset) === null) return;
        const when = live.contextTime(this.offset);
        fade(output.gain, 1, when, 0);
        this.cut(when, live.contextTime(0), job.view);
        this.heard = job;
        this.playing = true;
        this.pending = false;
        this.refresh();
      },
      onError: failed,
      onInterrupt: () => {
        if (this.live === live) this.pause();
      },
      onEnd: () => {
        if (this.live === live) this.sourceEnded(live.time);
      },
    });
    worker.onerror = () => failed(new Error('Playback stopped. Press Play to retry.'));
    live.output = output;
    live.reserve = () => worker.reserve(live.time);
    live.fader = !!control;
    live.settle = () => {
      if (!live.settling) worker.postMessage({type: 'settle'});
      live.settling = true;
    };
    const release = live.dispose;
    live.dispose = (when) => release(when, () => output.disconnect());
    live.volume(playbackGain);
    if (replace) {
      this.incoming = live;
      live.load(restore ? job.text : this.tone?.text ?? job.text, this.destination(this.unwrapped));
      return;
    }
    this.live = live;
    live.load(job.text, this.offset);
    return live.play().catch(failed);
  }
  playFrom() {
    return this.loop && (this.offset >= this.end || this.offset < this.start) ? this.start : this.offset;
  }
  streamFirst(job) {
    const remaining = this.end - (job.buf ? job.frames / job.buf.sampleRate : 0);
    return job.stream || !this.loop || remaining > 4;
  }
  // A cue away from the opening may need several seconds of room history.
  // Prepare it only after the selection settles. No AudioContext until Play.
  // A pause is one event with nothing to settle, so it passes no delay.
  preparePlay(settle = 240) {
    const job = this.jobs[this.take], page = globalThis.document;
    if (this.releaseCue || !job) return;
    const ready = () => {
      if (this.playing || this.pending || this.previewing || this.tone || this.mixing) return false;
      if (page?.hidden || page?.hasFocus?.() === false) return false;
      return this.jobs[this.take] === job && !job.error && !this.buffer(this.take) &&
        this.playFrom() > 0 && this.streamFirst(job);
    };
    if (!ready()) return;
    const cancel = () => release();
    const release = (reuse = false) => {
      if (this.releaseCue !== release) return;
      this.releaseCue = null;
      clearTimeout(timer);
      page?.removeEventListener('visibilitychange', cancel);
      globalThis.removeEventListener?.('blur', cancel);
      if (!reuse) this.monitors.close();
    };
    this.releaseCue = release;
    page?.addEventListener('visibilitychange', cancel);
    globalThis.addEventListener?.('blur', cancel);
    let timer = setTimeout(() => {
      if (this.releaseCue !== release) return;
      if (!ready()) return cancel();
      try {
        this.monitors.prepare(job.text, this.playFrom(), this.loop ? [this.start, this.end] : undefined, true);
        timer = setTimeout(cancel, 8000);
      } catch {
        // A deliberate Play can retry a blocked or failed worker.
        cancel();
      }
    }, settle);
  }
  resume() {
    if (!this.ctx || this.ctx.state === 'closed') {
      const ctx = (this.ctx = new AudioContext({latencyHint: 'interactive'}));
      ctx.addEventListener?.('statechange', () => {
        if (ctx !== this.ctx || (ctx.state !== 'interrupted' && ctx.state !== 'closed')) return;
        if (this.playing || this.pending) this.pause();
        if (this.previewing) this.stopPreview();
      });
    }
    return this.ctx.resume();
  }
  async play() {
    const job = this.jobs[this.take];
    if (this.playing || this.pending || !job) return;
    this.retry();
    this.beforePlay?.();
    const generation = ++this.generation;
    this.pending = true;
    this.resumed = false;
    this.refresh();
    try {
      await this.resume();
      if (generation !== this.generation) return;
      this.releaseCue?.(!this.buffer(this.take) && this.streamFirst(this.jobs[this.take]));
      this.resumed = true;
      this.offset = this.playFrom();
      if (!this.loop && !this.buffer(this.take)) {
        await this.startStream();
        return;
      }
      this.syncPlayback();
      this.refresh();
    } catch (error) {
      if (generation !== this.generation) return;
      this.pause();
      this.fail(error);
    }
  }
  previewOutOfDate() {
    return this.live && !this.tone && !this.mixing &&
      (this.live.fader || this.live.text !== this.heard?.text);
  }
  syncPlayback() {
    if (!this.playing && !(this.pending && this.resumed)) return;
    const job = this.jobs[this.take];
    if (this.tone && (this.tone.job !== job || this.moveTo || this.mixing)) this.tone = null;
    // connect() consumes only an exact text, loop, and clock match.
    if (this.step && (this.heard !== job || this.moveTo || this.tone)) this.step = null;
    const text = this.tone?.text ?? job.text;
    const buf = this.tone ? null : this.buffer(this.take);
    if (this.mixing && !this.moveTo && this.heard === job) return;
    this.mixing = null;
    if (this.incoming && (this.incoming.fader || this.incoming.text !== text || buf)) {
      this.incoming.dispose();
      this.incoming = null;
    }
    if (!this.moveTo && this.live?.text === text && !this.live.fader && (!this.loop || !buf)) {
      if (this.playing) this.heard = job;
      if (this.cover && !this.tone) {
        const when = Math.max(this.ctx.currentTime + .025, this.live.contextTime(this.unwrapped));
        fade(this.cover.gain, 0, when);
        fade(this.live.output.gain, 1, when);
        this.cover = null;
        this.cut(when, this.live.contextTime(0), job.view);
      }
      return;
    }
    if (this.live && !this.playing) {
      this.live.dispose();
      this.live = null;
    }
    if (!buf) {
      // A canceled gesture may be waiting for a nearly complete WAV.
      // If that writer fails, use the independent monitor to restore
      // the same take. A failed switch to a different take needs Retry.
      if (!this.incoming && this.previewOutOfDate() && (job.error || this.failedSwitch === job)) {
        if (this.heard !== job || this.moveTo || this.failedSwitch === job) return this.pause();
        try {
          this.live.settling = false;
          this.startStream(true);
        } catch (error) {
          this.pause();
          this.fail(error);
        }
        return;
      }
      // A moving fader needs a short queue. Extend it again before
      // warming another renderer on the same worker after the gesture.
      if (this.live?.fader && !this.incoming && !Number.isFinite(this.live.endAt)) {
        const time = this.unwrapped;
        const {loop, start, end} = this.moveTo?.prior ?? this;
        const wrap = loop ? end - loopTime(time, start, end) : Infinity;
        // Give the sounding renderer the worker through the next nearby
        // downbeat. Two concurrent room warm-ups can drain its queue.
        const guard = Math.max(0.8, wrap < 1.6 ? wrap - 2 / rate : 0);
        if (this.live.bufferedTo < time + guard) {
          this.live.settle();
          return;
        }
      }
      if (this.live) this.live.settling = false;
      // Let a nearly ready export finish. Otherwise a selection near the
      // end of the song should cost no more to hear than one near the top.
      if (!job.error && !this.incoming && this.failedSwitch !== job && (this.tone || this.streamFirst(job)))
        this.startStream(this.playing);
      return;
    }
    // The audio clock can pass both ends before either event reaches the
    // editor. Do not revive an expired take while switching or reordering it.
    if (this.playing && !this.loop && !this.moveTo && !this.live && this.unwrapped >= buf.duration)
      return this.sourceEnded(buf.duration);
    if (this.failedSwitch === job) return;
    const prepared = [];
    let clock;
    try {
      clock = this.prepareCached(buf, prepared);
    } catch (error) {
      // Keep the scheduled gains and display clocks until every source
      // starts. A failed cut can be retried with the same PCM.
      prepared.forEach(([src, g]) => {
        src.onended = null;
        g.disconnect();
        try { src.stop(); } catch { /* Web Audio rejects stop before start. */ }
      });
      // A canceled preview cannot stand in for its written take.
      // If the loop cannot resume, stop the preview until Play.
      if (this.pending || this.previewOutOfDate()) this.pause();
      else if (this.switching) this.failedSwitch = job;
      this.refresh();
      this.fail(error);
      return;
    }
    const {when, origin, offset} = clock;
    if (this.live) this.retire(when);
    if (this.moveTo) {
      this.nodes.forEach((node) => node && this.stopNode(node, when));
      this.nodes = [];
      this.moveTo = null;
    }
    this.offset = offset;
    this.origin = origin;
    this.pending = false;
    this.playing = true;
    if (this.waitingNode) {
      this.stopNode(this.waitingNode, when);
      this.waitingNode = null;
    }
    this.jobs.forEach((_, i) => {
      if (prepared[i]) this.nodes[i] = prepared[i];
      else if (this.nodes[i]) {
        const {gain} = this.nodes[i][1];
        fade(gain, i === this.take ? playbackGain : 0, when);
      }
    });
    this.currentNode = this.nodes[this.take];
    this.heard = job;
    this.cut(when, this.origin, job.view);
  }
  prepareCached(buf, prepared) {
    // Copy every needed loop before reading the cut clock. One copy can
    // take longer than the entire lead time on a busy main thread.
    this.jobs.forEach((_, i) => {
      if (i >= this.takeCount || (!this.moveTo && this.nodes[i])) return;
      const ready = this.buffer(i);
      if (!ready) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.loop ? repeatBuffer(this.ctx, ready, this.start, this.end) : ready;
      src.loop = this.loop;
      const g = this.ctx.createGain();
      src.connect(g);
      prepared[i] = [src, g];
    });
    // The first streamed slice can be scheduled ahead of this switch.
    // Keep its future downbeat instead of starting PCM at a negative offset.
    let origin = this.live ? this.live.contextTime(0) : this.origin;
    let offset = this.live ? this.unwrapped : this.offset;
    const when = Math.max(this.ctx.currentTime + 0.025, this.playing ? origin + this.unwrapped : 0);
    if (this.live) origin = when - this.live.timeAt(when);
    if (this.moveTo) {
      offset = this.destination(when - origin);
      origin = when - offset;
    }
    if (!this.playing) {
      if (offset >= buf.duration) offset = 0;
      origin = when - offset;
    }
    prepared.forEach((node, i) => this.attach(node, i, when, origin));
    prepared.forEach(([, g]) => g.connect(this.ctx.destination));
    return {when, origin, offset};
  }
  attach([src, g], i, when, origin) {
    let time = when - origin;
    if (this.loop) time = (time - this.start + src.buffer.duration) % src.buffer.duration;
    fade(g.gain, i === this.take ? playbackGain : 0, when, 0);
    if (!src.loop) src.onended = () => {
      if (src === this.currentNode?.[0]) this.sourceEnded(src.buffer.duration);
      else {
        // An edit may have moved this take to a different slot.
        const slot = this.nodes.findIndex(node => node?.[0] === src);
        if (slot !== -1) this.nodes[slot] = undefined;
      }
    };
    src.start(when, time);
  }
  choose(take) {
    if (!this.jobs[take]) return;
    if (take !== this.take) this.releaseCue?.();
    this.take = take;
    this.retry();
    this.failedSwitch = null;
    this.syncPlayback();
    this.pull();
    this.refresh();
  }
  retry() {
    const job = this.jobs[this.take];
    if (!job?.error) return false;
    // Keep the identity of the sounding take, but give the worker a
    // fresh request ID. A partially rendered file must start over at zero.
    Object.assign(job, this.job(job.text), {error: false});
    this.buffers[this.take] = undefined;
    this.failedSwitch = null;
    this.pull();
    this.refresh();
    return true;
  }
  job(text, buf) {
    return {text, id: ++this.nextId, buf, frames: buf?.length ?? 0, done: !!buf};
  }
  render(
    texts,
    reuse,
    previewEndSeconds,
    {take = 0, preserve = false, remember = false, hold, views, keepPreview = false, audition} = {},
  ) {
    // While browsing the library, jump to the next study like a seek.
    // Keep the previous piece audible until we can schedule the new cue.
    if (!keepPreview) this.tone = null;
    const browsing = this.playing && !!audition;
    if (browsing) {
      this.incoming?.dispose();
      this.incoming = this.mixing = this.failedSwitch = null;
      this.monitors.discard();
      this.moveTo = {prior: this.moveTo?.prior ?? audition.prior, from: audition.from, follow: null};
      this.loop = false;
      this.start = audition.from;
    }
    const continuing = browsing || (preserve && previewEndSeconds === this.end && (this.playing || this.pending));
    if (!continuing) this.pause();
    if (!keepPreview) this.stopPreview();
    const previous = this.jobs;
    this.take = take;
    this.takeCount = texts.length;
    this.end = previewEndSeconds;
    // Reuse both the PCM and the running node. Keep one extra slot for the
    // last working score so Undo can bring it back on the original clock.
    // A shared edit can make two proposals sound alike. They may share
    // finished PCM, but each needs its own gain, render progress, and view.
    const available = new Set(previous.filter(job => !job.error));
    this.jobs = texts.map((text, i) => {
      // A background reply can fill the other slot while the listener
      // decides whether to retry this take. Keep its failure in place.
      if (keepPreview && previous[i]?.error && previous[i].text === text) return previous[i];
      const match = previous.find(job => available.has(job) && job.text === text);
      if (match) {
        available.delete(match);
        return match;
      }
      const finished = previous.find(job => job.done && !job.error && job.text === text);
      return this.job(text, finished?.buf ?? (i === 0 ? reuse : null));
    });
    if (views) views.forEach((view, i) => {
      const job = this.jobs[i];
      job.view = view;
      if ((view.performance?.seconds + 2) * rate > cacheFrames) job.stream = true;
    });
    // A temporary blend borrows the proposal slot. Keep its original
    // renderer and audio in reserve so Cancel restores the same take.
    if (hold && !hold.error && !this.jobs.includes(hold)) this.jobs.push(hold);
    if (remember && previous[0] && !previous[0].error && !this.jobs.includes(previous[0]))
      this.jobs.push(previous[0]);
    if (continuing) {
      const nodes = this.nodes;
      this.nodes = this.jobs.map((job) => nodes[previous.indexOf(job)]);
      nodes.forEach((node, i) => {
        if (!node || this.nodes.includes(node)) return;
        if (node === this.currentNode) this.waitingNode = node;
        else this.stopNode(node);
      });
    }
    this.buffers = this.jobs.map((job) => (job.done ? job.buf : undefined));
    if (preserve || this.previewJob || previous.some((job) => this.jobs.includes(job) && !job.done)) {
      for (const job of previous) {
        if (!job.done && !job.error && !this.jobs.includes(job) && job !== this.previewJob)
          this.worker?.postMessage({id: job.id, discard: true});
      }
    } else {
      this.worker?.terminate();
      this.worker = this.running = null;
    }
    if (continuing) this.syncPlayback();
    this.pull();
    this.refresh();
  }
  // One outstanding block bounds the wait for a new loop or a share
  // preview. Fill the current loops in A/B order, then finish each WAV.
  pull() {
    if (this.running) return;
    const waiting = (job, i) => i < this.takeCount && !job.error && !job.stream && !job.done;
    const selected = this.jobs[this.take];
    const job =
      this.previewJob ??
      ((this.playing || this.pending) && selected && waiting(selected, this.take) && !this.buffer(this.take)
        ? selected
        : null) ??
      this.jobs.find((job, i) => waiting(job, i) && !this.buffer(i)) ??
      this.jobs.find(waiting);
    if (!job) return;
    if (!this.worker) {
      const w = (this.worker = makeWorker());
      w.onerror = w.onmessageerror = () => {
        if (w !== this.worker) return;
        w.terminate();
        this.worker = this.running = null;
        this.releaseCue?.();
        for (const render of this.jobs) if (!render.done && !render.stream) render.error = true;
        this.stopPreview();
        // The monitor is independent. A failed export must not cut
        // the loop or prevent selecting a different take.
        this.renderFailed();
        this.fail('Audio rendering stopped. Choose the take again to retry.');
      };
      w.onmessage = ({data}) => {
        const render = this.running;
        if (w !== this.worker || !render || render.id !== data?.id) return;
        // A duplicate cannot consume the next outstanding pull.
        if (Number.isSafeInteger(data.offset) && data.offset >= 0 && data.offset < render.frames &&
            data.offset % render.buf.sampleRate === 0) return;
        this.running = null;
        if (render === this.previewJob || this.jobs.includes(render)) this.receive(render, data);
        this.pull();
      };
    }
    this.running = job;
    this.worker.postMessage(job.frames ? {id: job.id, offset: job.frames} : {id: job.id, text: job.text});
  }
  renderFailed() {
    if (this.pending && !this.live) return this.pause();
    if (this.previewOutOfDate() && !this.incoming) this.syncPlayback();
    this.refresh();
  }
  rejectRender(job, error) {
    if (job === this.jobs[this.take]) this.releaseCue?.();
    job.error = true;
    job.buf = undefined;
    job.frames = 0;
    if (job === this.previewJob) this.stopPreview();
    if (this.jobs[this.take] === job) this.renderFailed();
    else this.refresh();
    this.fail(error);
  }
  receive(job, data) {
    if (typeof data.error === 'string' && data.error) return this.rejectRender(job, data.error);
    const i = this.jobs.indexOf(job);
    const ready = this.buffer(i);
    let cached;
    try {
      cached = cacheBlock(job, data);
    } catch (error) {
      // The worker has already advanced. Even one failed channel copy
      // requires a fresh renderer and a fresh buffer on retry.
      if (i >= 0) this.worker?.postMessage({id: job.id, discard: true});
      return this.rejectRender(job, error);
    }
    if (!cached) {
      job.stream = true;
      this.worker?.postMessage({id: job.id, discard: true});
      if (job === this.previewJob) this.streamPreview();
      else if (job === this.jobs[this.take]) this.syncPlayback();
      this.refresh();
      return;
    }
    if (job.done && job === this.previewJob) this.playPreview();
    // Refresh controls at loop readiness and completion, not on every block.
    if (i < 0 || (!job.done && (ready || !this.buffer(i)))) return;
    if (i === this.take) this.releaseCue?.();
    if (job.done) this.buffers[i] = job.buf;
    // A retry can keep a muted snapshot of this range. Restore its
    // gain as soon as the new prefix is ready, even if the node exists.
    const switching = i === this.take && this.switching;
    if (this.pending || (this.playing && (switching || !this.nodes[i]))) this.syncPlayback();
    this.refresh();
  }
  async listen(text) {
    this.releaseCue?.();
    this.beforePlay?.();
    this.stopPreview();
    const id = this.previewId;
    this.previewing = true;
    this.refresh();
    try {
      await this.resume();
      if (id !== this.previewId) return;
      this.previewJob = this.jobs.find((job) => job.text === text && !job.error) ?? this.job(text);
      if (this.previewJob.stream) this.streamPreview();
      else if (this.previewJob.done) this.playPreview();
      else this.pull();
    } catch (error) {
      if (id !== this.previewId) return;
      this.stopPreview();
      this.fail(error);
    }
  }
  streamPreview() {
    const {text} = this.previewJob;
    this.previewJob = null;
    const id = this.previewId;
    const end = (error) => {
      if (id !== this.previewId) return;
      this.stopPreview();
      if (error) this.fail(error);
    };
    const pool = liveWorker(makeWorker);
    this.previewPool = pool;
    try {
      const worker = pool.connect();
      const deck = this.previewDeck = createPlayback({
        context: this.ctx, worker, onEnd: end, onError: end, onInterrupt: () => end(),
      });
      worker.onerror = () => end(new Error('Preview stopped. Try the link again.'));
      deck.load(text, 0);
      deck.play().catch(end);
    } catch (error) {
      end(error);
    }
  }
  playPreview() {
    const buffer = this.previewJob.buf;
    this.previewJob = null;
    let src;
    try {
      src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.ctx.destination);
      src.onended = () => {
        if (src === this.preview) this.stopPreview();
      };
      src.start();
      this.preview = src;
    } catch (error) {
      src?.disconnect?.();
      this.stopPreview();
      this.fail(error);
    }
  }
  stopPreview() {
    this.previewId++;
    this.previewing = false;
    this.previewDeck?.dispose();
    this.previewPool?.close();
    this.previewDeck = this.previewPool = null;
    if (this.previewJob && !this.jobs.includes(this.previewJob))
      this.worker?.postMessage({id: this.previewJob.id, discard: true});
    this.previewJob = null;
    if (this.preview) {
      this.preview.onended = null;
      this.preview.stop();
      this.preview = null;
    }
    this.refresh();
  }
}

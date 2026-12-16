// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createPlayback} from '../audio/play.mjs';

const playbackGain = 0.9;

function makeWorker() {
  const url = URL.createObjectURL(new Blob([WORKER], {type: 'text/javascript'}));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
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
      return Math.floor((this.barAt(seconds) % 1) * this.divisions) + 1;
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

// Keep the downbeat in place. Crossfade the last 8 ms into the audio just
// before the selection, so the next attack does not get played twice.
function repeatBuffer(ctx, buf, start, end) {
  const hz = buf.sampleRate,
    first = Math.round(start * hz),
    last = Math.round(end * hz);
  const copy = ctx.createBuffer(2, last - first, hz),
    n = Math.min(Math.round(0.008 * hz), last - first);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch),
      out = copy.getChannelData(ch);
    out.set(data.subarray(first, last));
    for (let j = 0; j < n; j++) {
      const w = (1 - Math.cos((Math.PI * j) / (n - 1))) / 2;
      out[out.length - n + j] = out[out.length - n + j] * (1 - w) + (first ? data[first - n + j] : 0) * w;
      if (!first) out[j] *= w;
    }
  }
  return copy;
}

export class Transport {
  constructor(refresh, fail) {
    this.refresh = refresh;
    this.fail = fail;
    this.generation = 0;
    this.buffers = [];
    this.jobs = [];
    this.nextId = 0;
    this.pending = false;
    this.nodes = [];
    this.playing = false;
    this.take = 0;
    this.offset = 0;
    this.loop = true;
    this.previewId = 0;
    this.retiring = new Set();
  }
  get switching() {
    return !!this.incoming || (this.playing && !this.live && !this.buffer(this.take));
  }
  get time() {
    if (this.live) return this.live.time;
    if (!this.playing) return this.offset;
    const now = this.ctx.currentTime - this.origin;
    return this.loop
      ? this.start + (Math.max(0, now - this.start) % (this.end - this.start))
      : Math.max(0, now);
  }
  stopNode([src, g], when = this.ctx.currentTime) {
    g.gain.cancelScheduledValues(when);
    g.gain.setTargetAtTime(0, when, 0.003);
    src.stop(when + 0.02);
  }
  pause() {
    this.generation++;
    this.offset = this.time;
    this.live?.dispose();
    this.live = null;
    this.incoming?.dispose();
    this.incoming = null;
    for (const stream of this.retiring) stream.dispose();
    this.retiring.clear();
    this.pending = false;
    this.nodes.forEach((node) => node && this.stopNode(node));
    if (this.waitingNode) this.stopNode(this.waitingNode);
    this.waitingNode = null;
    this.nodes = [];
    this.playing = false;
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
    return !!this.buffer(i) || (!this.loop && !!this.jobs[i] && !this.jobs[i].error);
  }
  async seek(seconds) {
    const resume = this.playing || this.pending;
    this.pause();
    this.loop = false;
    this.offset = seconds;
    this.refresh();
    if (resume) await this.play();
  }
  // Keep the current stream audible until its replacement covers the same
  // clock position. Warm-up can take several slices on a busy machine.
  retire(when) {
    const old = this.live;
    this.live = null;
    old.output.gain.cancelScheduledValues(when);
    old.output.gain.setTargetAtTime(0, when, 0.003);
    this.retiring.add(old);
    const finish = () => {
      if (!this.retiring.has(old)) return;
      if (this.ctx.currentTime < when + 0.025 && this.ctx.state === 'running') return setTimeout(finish, 50);
      this.retiring.delete(old);
      old.dispose();
    };
    setTimeout(finish, 80);
  }
  startStream(replace = false) {
    const output = this.ctx.createGain();
    output.connect(this.ctx.destination);
    const worker = makeWorker();
    const failed = (error) => {
      if (this.live !== live && this.incoming !== live) return;
      this.pause();
      this.fail(error);
    };
    const live = createPlayback({
      worker,
      context: this.ctx,
      destination: output,
      onBuffer: () => {
        if (this.incoming === live) {
          const origin = this.live?.contextTime(0) ?? this.origin;
          const when = Math.max(this.ctx.currentTime + 0.025, origin + this.time);
          const at = when - origin;
          if (live.bufferedTo < at + 0.15) {
            // A slow warm-up may have exhausted the initial lookahead.
            worker.postMessage({type: 'clock', time: this.time});
            return;
          }
          this.incoming = null;
          if (this.live) this.retire(when);
          this.nodes.forEach((node) => node && this.stopNode(node, when));
          this.nodes = [];
          if (this.waitingNode) this.stopNode(this.waitingNode, when);
          this.waitingNode = null;
          this.live = live;
          output.gain.setValueAtTime(0, when);
          output.gain.linearRampToValueAtTime(1, when + 0.008);
          live.play(when, at).catch(failed);
          this.refresh();
          return;
        }
        if (this.live !== live || !this.pending || live.contextTime(this.offset) === null) return;
        this.playing = true;
        this.pending = false;
        this.refresh();
      },
      onError: failed,
      onInterrupt: () => {
        if (this.live === live) this.pause();
      },
      onEnd: () => {
        if (this.live !== live) return;
        this.pause();
        this.offset = 0;
        this.refresh();
      },
    });
    worker.onerror = () => failed(new Error('Playback stopped. Press Play to retry.'));
    live.output = output;
    const release = live.dispose;
    live.dispose = () => {
      release();
      output.disconnect();
    };
    live.volume(playbackGain);
    if (replace) {
      this.incoming = live;
      live.load(this.jobs[this.take].text, this.time);
      return;
    }
    this.live = live;
    live.load(this.jobs[this.take].text, this.offset);
    return live.play().catch(failed);
  }
  async play() {
    const job = this.jobs[this.take];
    if (this.playing || this.pending || !job || (job.error && !this.buffer(this.take))) return;
    const generation = ++this.generation;
    this.pending = true;
    this.resumed = false;
    this.refresh();
    try {
      this.ctx ??= new AudioContext({latencyHint: 'interactive'});
      await this.ctx.resume();
      if (generation !== this.generation) return;
      this.resumed = true;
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
  syncPlayback() {
    if (!this.playing && !(this.pending && this.resumed)) return;
    const buf = this.buffer(this.take);
    const text = this.jobs[this.take].text;
    if (this.incoming && (this.incoming.text !== text || buf)) {
      this.incoming.dispose();
      this.incoming = null;
    }
    if (this.live?.text === text) return;
    if (this.live && !this.playing) {
      this.live.dispose();
      this.live = null;
    }
    if (!buf) {
      if (!this.loop && !this.incoming) this.startStream(this.playing);
      return;
    }
    // The first streamed slice can be scheduled ahead of this switch.
    // Keep its future downbeat instead of starting PCM at a negative offset.
    if (this.live) this.origin = this.live.contextTime(0);
    const when = Math.max(this.ctx.currentTime + 0.025, this.playing ? this.origin + this.time : 0);
    if (this.live) this.retire(when);
    if (!this.playing) {
      if (this.loop && (this.offset >= this.end || this.offset < this.start)) this.offset = this.start;
      if (this.offset >= buf.duration) this.offset = 0;
      this.origin = when - this.offset;
      this.pending = false;
      this.playing = true;
    }
    if (this.waitingNode) {
      this.stopNode(this.waitingNode, when);
      this.waitingNode = null;
    }
    this.jobs.forEach((_, i) => {
      const ready = this.buffer(i);
      if (ready && !this.nodes[i]) this.nodes[i] = this.attach(ready, i, when);
      else if (this.nodes[i]) {
        const {gain} = this.nodes[i][1];
        gain.cancelScheduledValues(when);
        gain.setTargetAtTime(i === this.take ? playbackGain : 0, when, 0.008);
      }
    });
  }
  attach(buf, i, when) {
    const src = this.ctx.createBufferSource(),
      g = this.ctx.createGain();
    let time = when - this.origin;
    if (this.loop) {
      src.buffer = repeatBuffer(this.ctx, buf, this.start, this.end);
      src.loop = true;
      time = (time - this.start + src.buffer.duration) % src.buffer.duration;
    } else src.buffer = buf;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(i === this.take ? playbackGain : 0, when + 0.008);
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(when, time);
    return [src, g];
  }
  choose(take) {
    if (!this.jobs[take]) return;
    this.take = take;
    this.syncPlayback();
    this.pull();
    this.refresh();
  }
  job(text, buf) {
    return {text, id: ++this.nextId, buf, frames: buf?.length ?? 0, done: !!buf};
  }
  render(texts, reuse, previewEndSeconds, {take = 0, preserve = false, remember = false} = {}) {
    const continuing = preserve && previewEndSeconds === this.end && (this.playing || this.pending);
    if (!continuing) this.pause();
    this.stopPreview();
    const previous = this.jobs,
      oldTake = this.take;
    this.take = take;
    this.end = previewEndSeconds;
    // Reuse both the PCM and the running node. Keep one extra slot for the
    // last working score so Undo can bring it back on the original clock.
    this.jobs = texts.map(
      (text, i) =>
        previous.find((job) => job.text === text && !job.error) ?? this.job(text, i === 0 ? reuse : null),
    );
    if (remember && previous[0] && !previous[0].error && !this.jobs.includes(previous[0]))
      this.jobs.push(previous[0]);
    if (continuing) {
      const nodes = this.nodes;
      this.nodes = this.jobs.map((job) => nodes[previous.indexOf(job)]);
      nodes.forEach((node, i) => {
        if (!node || this.nodes.includes(node)) return;
        if (i === oldTake && !this.waitingNode) this.waitingNode = node;
        else this.stopNode(node);
      });
    }
    this.buffers = this.jobs.map((job) => (job.done ? job.buf : undefined));
    if (previous.some((job) => this.jobs.includes(job) && !job.done)) {
      for (const job of previous) {
        if (!this.jobs.includes(job)) this.worker?.postMessage({id: job.id, discard: true});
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
    const job =
      this.previewJob ??
      (this.playing && !this.buffer(this.take) && !this.jobs[this.take]?.error
        ? this.jobs[this.take]
        : null) ??
      this.jobs.find((job, i) => !job.error && !this.buffer(i)) ??
      this.jobs.find((job) => !job.error && !job.done);
    if (!job) return;
    if (!this.worker) {
      const w = (this.worker = makeWorker());
      w.onerror = () => {
        if (w !== this.worker) return;
        w.terminate();
        this.worker = this.running = null;
        for (const task of this.jobs) if (!task.done) task.error = true;
        this.stopPreview();
        if (this.pending || this.jobs[this.take]?.error) this.pause();
        this.fail('Audio rendering stopped. Reopen the project to retry.');
      };
      w.onmessage = ({data}) => {
        if (w !== this.worker || this.running?.id !== data.id) return;
        const task = this.running;
        this.running = null;
        if (task === this.previewJob || this.jobs.includes(task)) this.receive(task, data);
        this.pull();
      };
    }
    this.running = job;
    this.worker.postMessage(job.frames ? {id: job.id} : {id: job.id, text: job.text});
  }
  receive(job, {error, left, right, rate, length}) {
    if (error) {
      job.error = true;
      if (job === this.previewJob) this.stopPreview();
      if (this.jobs[this.take] === job && !this.buffer(this.take)) this.pause();
      this.fail(error);
      return;
    }
    const i = this.jobs.indexOf(job);
    const ready = this.buffer(i);
    job.buf ??= new AudioBuffer({length, numberOfChannels: 2, sampleRate: rate});
    job.buf.copyToChannel(left, 0, job.frames);
    job.buf.copyToChannel(right, 1, job.frames);
    job.frames += left.length;
    job.done = job.frames === length;
    if (job.done && job === this.previewJob) this.playPreview();
    // Refresh controls at loop readiness and completion, not on every block.
    if (i < 0 || (!job.done && (ready || !this.buffer(i)))) return;
    if (job.done) this.buffers[i] = job.buf;
    if (this.pending || (this.playing && !this.nodes[i])) this.syncPlayback();
    this.refresh();
  }
  async listen(text) {
    this.stopPreview();
    const id = this.previewId;
    this.previewing = true;
    this.refresh();
    try {
      this.ctx ??= new AudioContext();
      await this.ctx.resume();
      if (id !== this.previewId) return;
      this.previewJob = this.jobs.find((job) => job.text === text && !job.error) ?? this.job(text);
      if (this.previewJob.done) this.playPreview();
      else this.pull();
    } catch (error) {
      if (id !== this.previewId) return;
      this.stopPreview();
      this.fail(error);
    }
  }
  playPreview() {
    const src = (this.preview = this.ctx.createBufferSource());
    src.buffer = this.previewJob.buf;
    this.previewJob = null;
    src.connect(this.ctx.destination);
    src.onended = () => {
      if (src === this.preview) this.stopPreview();
    };
    src.start();
  }
  stopPreview() {
    this.previewId++;
    this.previewing = false;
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

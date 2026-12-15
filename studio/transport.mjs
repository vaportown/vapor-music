// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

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

function audioBuffer({left, right, rate}) {
  const buf = new AudioBuffer({length: left.length, numberOfChannels: 2, sampleRate: rate});
  buf.copyToChannel(left, 0);
  buf.copyToChannel(right, 1);
  return buf;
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
    this.nodes = [];
    this.playing = false;
    this.take = 0;
    this.offset = 0;
    this.loop = true;
    this.previewId = 2;
  }
  get time() {
    if (!this.playing) return this.offset;
    const now = this.ctx.currentTime - this.origin;
    return this.loop ? this.start + (Math.max(0, now - this.start) % (this.end - this.start)) : Math.max(0, now);
  }
  pause() {
    this.generation++;
    this.offset = this.time;
    for (const [src, g] of this.nodes) {
      g.gain.cancelScheduledValues(this.ctx.currentTime);
      g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.003);
      src.stop(this.ctx.currentTime + 0.02);
    }
    this.nodes = [];
    this.playing = false;
    this.refresh();
  }
  async play() {
    if (this.playing || !this.buffers[this.take]) return;
    const generation = ++this.generation;
    this.ctx ??= new AudioContext({latencyHint: 'interactive'});
    await this.ctx.resume();
    if (generation !== this.generation) return;
    if (this.loop && (this.offset >= this.end || this.offset < this.start)) this.offset = this.start;
    if (this.offset >= this.buffers[0].duration) this.offset = 0;
    const when = this.ctx.currentTime + 0.025;
    this.origin = when - this.offset;
    this.nodes = this.buffers.map((buf, i) => this.attach(buf, i, when));
    this.playing = true;
    this.refresh();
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
    g.gain.linearRampToValueAtTime(i === this.take ? 0.9 : 0, when + 0.008);
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(when, time);
    return [src, g];
  }
  choose(take) {
    this.take = take;
    this.nodes.forEach(([, g], i) => {
      g.gain.cancelScheduledValues(this.ctx.currentTime);
      g.gain.setTargetAtTime(i === take ? 0.9 : 0, this.ctx.currentTime, 0.008);
    });
    this.refresh();
  }
  render(texts, reuse) {
    this.pause();
    this.stopPreview();
    this.worker?.terminate();
    this.take = 0;
    this.buffers = reuse ? [reuse] : [];
    const blob = URL.createObjectURL(new Blob([WORKER], {type: 'text/javascript'}));
    const w = (this.worker = new Worker(blob));
    URL.revokeObjectURL(blob);
    w.onerror = () => {
      if (w === this.worker) this.fail('Audio rendering stopped. Reopen the project to retry.');
    };
    w.onmessage = ({data: m}) => {
      if (w !== this.worker || (m.id >= 2 && this.previewId !== m.id)) return;
      if (m.error) {
        this.stopPreview();
        this.fail(m.error);
        return;
      }
      const buf = audioBuffer(m);
      if (m.id >= 2) {
        const src = (this.preview = this.ctx.createBufferSource());
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.onended = () => {
          if (src === this.preview) this.stopPreview();
        };
        src.start();
      } else {
        this.buffers[m.id] = buf;
        if (m.id === 1 && this.playing) this.nodes.push(this.attach(buf, 1, this.ctx.currentTime + 0.03));
      }
      this.refresh();
    };
    texts.forEach((text, id) => {
      if (!this.buffers[id]) w.postMessage({id, text});
    });
    this.refresh();
  }
  async listen(text) {
    const id = ++this.previewId;
    this.previewing = true;
    this.refresh();
    this.ctx ??= new AudioContext();
    await this.ctx.resume();
    if (id === this.previewId) this.worker.postMessage({id, text});
  }
  stopPreview() {
    this.previewId++;
    this.previewing = false;
    if (this.preview) {
      this.preview.onended = null;
      this.preview.stop();
      this.preview = null;
    }
    this.refresh();
  }
}

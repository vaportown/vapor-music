// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import {createLivePlayer} from './live.mjs';

// The host supplies the typeface and colors. Labels, scores and error messages
// never pass through the HTML parser.
const style = `
  :host { display: block; min-width: 0; font-size: 14px; line-height: 1.4; }
  :host([hidden]) { display: none; }
  section { display: grid; gap: .55em; }
  header, div { display: flex; align-items: center; gap: .6em; }
  header { justify-content: space-between; }
  strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  time { font-size: .9em; font-variant-numeric: tabular-nums; white-space: nowrap; }
  button {
    color: inherit; background: transparent; border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
    border-radius: 8px; padding: .5em .8em; min-width: 44px; min-height: 44px;
    font: inherit; font-weight: 700; cursor: pointer; display: grid; place-items: center;
  }
  button:first-child { min-width: 6em; }
  button:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  button:disabled { opacity: .5; cursor: default; }
  progress { width: 100%; height: 7px; accent-color: currentColor; }
  output { flex: 1; text-align: end; font-variant-numeric: tabular-nums; }
  small { overflow-wrap: anywhere; }
  small:empty { display: none; }
`;
const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

export function defineVaporScore() {
  const tag = 'vapor-score';
  const registered = customElements.get(tag);
  if (registered) return registered;
  class VaporScore extends HTMLElement {
    static observedAttributes = ['label', 'score', 'loop'];
    #player;
    #serial = 0;
    // Each replacement player counts from one. Reserve all the revisions
    // it accepted so delayed edits cannot match a new song on this element.
    #base = 0;
    #reflecting = false;
    #bar = 0;
    #device;
    #presented = 'idle';
    #page;
    #title;
    #toggle;
    #stop;
    #elapsed;
    #position;
    #counter;
    #status;

    constructor() {
      super();
      const root = this.attachShadow({mode:'open'});
      const make = (parent, name, part, text) => {
        const node = this.ownerDocument.createElement(name);
        if (part) node.setAttribute('part', part);
        if (text) node.textContent = text;
        parent.append(node);
        return node;
      };
      make(root, 'style', null, style);
      const container = make(root, 'section', 'player');
      const header = make(container, 'header', 'header');
      this.#title = make(header, 'strong', 'title');
      this.#elapsed = make(header, 'time', 'time');
      this.#position = make(container, 'progress', 'progress');
      this.#position.setAttribute('aria-label', 'Playback');
      const controls = make(container, 'div', 'controls');
      this.#toggle = make(controls, 'button', 'toggle', 'Play');
      this.#stop = make(controls, 'button', 'stop', 'Stop');
      this.#counter = make(controls, 'output', 'bar');
      this.#counter.setAttribute('aria-live', 'off');
      this.#status = make(container, 'small', 'status');
      this.#status.setAttribute('role', 'status');
      this.#toggle.onclick = () => {
        if (this.state === 'playing' || this.state === 'preparing') this.pause();
        else this.play().catch(() => {}); // Also shown in the status region.
      };
      this.#stop.onclick = () => this.stop();
    }
    connectedCallback() {
      // A host can set these properties before the module is downloaded.
      // Replay them through the accessors installed during upgrade.
      for (const key of ['label','score','loop']) {
        if (!Object.hasOwn(this, key)) continue;
        const value = this[key];
        delete this[key];
        this[key] = value;
      }
      this.#page = this.ownerDocument.defaultView;
      this.#page?.addEventListener('pagehide', this.#release);
      this.#draw();
    }
    disconnectedCallback() {
      this.#page?.removeEventListener('pagehide', this.#release);
      this.#page = null;
      this.#release();
    }
    attributeChangedCallback(name, before, after) {
      if (this.#reflecting) return;
      if (before === after && (name !== 'score' || this.score === after)) return;
      if (name === 'loop' && before !== null && after !== null) return;
      if (name === 'label') this.#draw();
      else this.#close(name === 'score');
    }
    get label() { return this.getAttribute('label') ?? ''; }
    set label(value) { this.setAttribute('label', value); }
    get score() { return this.#player?.score ?? this.getAttribute('score') ?? ''; }
    set score(value) { this.setAttribute('score', value); }
    get loop() { return this.hasAttribute('loop'); }
    set loop(value) { this.toggleAttribute('loop', value); }
    get state() { return this.#player?.state ?? 'idle'; }
    get bar() { return this.#player?.bar ?? 0; }
    get pending() { return this.#player?.pending ?? false; }
    get revision() {
      const local = this.#player?.revision;
      return local ? this.#base + local : 0;
    }
    get time() { return this.#player?.time ?? 0; }
    get duration() { return this.#player?.duration ?? 0; }

    snapshot() {
      const frame = this.#player?.snapshot() ?? {
        state:'idle', bar:0, duration:0, time:0, revision:0, pending:false,
      };
      frame.score ??= this.getAttribute('score') ?? '';
      if (frame.revision) frame.revision += this.#base;
      return frame;
    }

    #emit(name, detail) { this.dispatchEvent(new CustomEvent(name, {detail})); }
    #reflectScore() {
      const score = this.#player?.score;
      if (!score || score === this.getAttribute('score')) return;
      this.#reflecting = true;
      try { this.score = score; } finally { this.#reflecting = false; }
    }
    #release = () => this.#close(false);
    #close(replacing) {
      this.#serial++;
      this.#device?.removeEventListener('statechange', this.#interrupted);
      this.#device = null;
      this.#player?.dispose();
      // The clock can commit a take before its promise callback. Carry
      // that take through a reconnect, unless the host just replaced it.
      if (!replacing) this.#reflectScore();
      this.#base += this.#player?.revision ?? 0;
      this.#player = null;
      this.#status.textContent = '';
      this.#bar = 0;
      this.#draw();
    }
    #interrupted = () => {
      // The deck also listens for device loss. Its handler can pause the
      // transport first, so use the state last shown to the listener.
      if (this.#device?.state !== 'running' && (this.#presented === 'playing' || this.#presented === 'preparing')) {
        this.pause();
      } else this.#draw();
    };
    #draw({time, duration, score, state, bar} = this.snapshot()) {
      this.#presented = state;
      this.#title.textContent = this.label || /^v19\.([^/]+)/.exec(score)?.[1].replaceAll('-', ' ') || 'Score';
      this.#toggle.disabled = !score;
      this.#toggle.textContent = state === 'playing' ? 'Pause' : state === 'preparing' ? 'Cancel' : 'Play';
      this.#stop.disabled = state === 'idle' || state === 'ended';
      this.#position.value = duration ? time / duration : 0;
      this.#elapsed.textContent = clock(time) + (duration ? ' / ' + clock(duration) : '');
      this.#counter.textContent = state === 'preparing' ? 'Loading' : state === 'ended' ? 'End'
        : bar ? 'Bar ' + bar : this.loop ? 'Loop' : '';
    }
    #tick() {
      const frame = this.snapshot();
      this.#draw(frame);
      const {bar, time, revision} = frame;
      if (bar !== this.#bar) {
        this.#bar = bar;
        this.#emit('bar', {bar, time, revision});
      }
    }
    #error(error) {
      this.#status.textContent = error.message;
      this.#draw();
      this.#emit('error', error);
    }
    #open() {
      if (!this.isConnected) throw new Error('Add the score to the page before playing.');
      if (this.#player) return;
      this.#player = createLivePlayer({
        loop:this.loop,
        onTick: () => this.#tick(),
        onEnd: () => { this.#draw(); this.#emit('ended'); },
        onError: error => this.#error(error),
      });
    }
    async #request(edit, score, options) {
      const serial = this.#serial, base = this.#base;
      try {
        this.#open();
        if (edit && typeof options?.expectedRevision === 'number')
          options = {bar: options.bar, expectedRevision: options.expectedRevision - base};
        const reply = !edit ? this.#player.play(this.#player.score ? undefined : this.score, options)
          : this.#player.edit(score, options);
        if (this.#device !== this.#player.context && this.#player.context) {
          this.#device?.removeEventListener('statechange', this.#interrupted);
          this.#device = this.#player.context;
          this.#device.addEventListener('statechange', this.#interrupted);
        }
        this.#status.textContent = '';
        this.#draw();
        const accepted = await reply;
        const cue = {...accepted, revision: base + accepted.revision};
        if (serial === this.#serial) {
          if (edit) this.#reflectScore();
          this.#tick();
          // A bar listener can stop, remove, or replace the score.
          if (serial === this.#serial && this.state === 'playing') this.#emit(edit ? 'change' : 'play', cue);
        }
        return cue;
      } catch (error) {
        if (serial === this.#serial) {
          if (error.name === 'AbortError') this.#draw();
          else this.#error(error);
        }
        throw error;
      }
    }
    play(options) { return this.#request(false, undefined, options); }
    edit(score, options) { return this.#request(true, score, options); }
    cancelEdit() { return this.#player?.cancelEdit() ?? false; }
    pause() {
      if (this.#presented !== 'playing' && this.#presented !== 'preparing') return;
      this.#player?.pause();
      this.#draw();
      this.#emit('pause');
    }
    stop() {
      if (this.#presented === 'idle') return;
      this.#player?.stop();
      this.#bar = 0;
      this.#draw();
      this.#emit('stop');
    }
  }
  customElements.define(tag, VaporScore);
  return VaporScore;
}

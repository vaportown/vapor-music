// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';

// One PTY for an editor review or a set. Poll take.json separately from the
// terminal stream. On exit, wait for any in-flight take before one final read.
export function attachTerminal({native,id,viewport,receive,status,accepted,exit,resize,kind='take'}) {
  const term = new Terminal({
    fontFamily: 'OpenMono, monospace',
    fontSize: 13,
    lineHeight: 1.16,
    scrollback: 3000,
    theme: {
      background: '#101010',
      foreground: getComputedStyle(document.documentElement).getPropertyValue('--vapor-ink-primary').trim() || '#f2f2f0',
      cursor: '#ff895e',
      selectionBackground: '#4d3933',
    },
    linkHandler: {activate() {}},
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(viewport);

  let closed = false, live = true,
    timer,
    last,
    version = 0;
  const current = () => !closed && live;
  const warn = () => {
    if (current()) status('Input failed. Try again with a shorter message.');
  };
  term.onData((data) => {
    if (current())
      native
        .input(id, data)
        .then((ok) => {
          if (!ok) warn();
        })
        .catch(warn);
  });
  const size = () => {
    if (closed || !viewport.clientWidth || !viewport.clientHeight) return;
    fit.fit();
    if (current()) native.resize(id, term.cols, term.rows).catch(warn);
    resize?.();
  };
  const observer = new ResizeObserver(size);
  observer.observe(viewport);
  document.fonts.ready.then(size);

  function finish() {
    live = false;
    clearTimeout(timer);
    term.options.disableStdin = true;
    native.cancel(id).catch(() => {
      if (!closed) status('Could not close Vapor. Quit the app to retry.');
    });
  }

  let rejected;
  async function check() {
    try {
      const raw = await native.readTake(id);
      if (!current() || raw === null || raw === last) return;
      // The bridge sends each file revision once. A rejected reply can
      // be written again unchanged after the person makes room.
      last = undefined;
      const choice = await receive(raw);
      last = raw;
      if (!current() || !choice) return;
      rejected = null;
      version = choice.version;
      accepted?.(choice);
    } catch (error) {
      rejected = 'Rejected ' + kind + '. ' + error.message;
      if (current()) status(rejected);
    }
  }
  let checking,
    draining = false;
  function poll() {
    checking = check().then(() => {
      if (current() && !draining) timer = setTimeout(poll, 450);
    });
  }
  async function stream() {
    let reason;
    try {
      while (current()) {
        const {data, exited, code} = await native.readOutput(id);
        if (!current()) return;
        if (data) await new Promise((done) => term.write(data, done));
        if (exited) {
          reason =
            code === 0
              ? 'Session ended.'
              : 'Vapor stopped' + (code == null ? '' : ' (exit ' + code + ')') + '.';
          break;
        }
      }
    } catch {
      reason = 'Lost the connection to Vapor.';
    }
    draining = true;
    clearTimeout(timer);
    await checking;
    if (!current()) return;
    await check();
    if (!current()) return;
    finish();
    exit({reason,rejected,version});
  }
  poll();
  stream();
  return {
    term, size,
    close() {
      if (closed) return;
      if (live) finish();
      closed = true;
      observer.disconnect();
      term.dispose();
    },
  };
}

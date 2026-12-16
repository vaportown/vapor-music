// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';

const el = (id) => document.getElementById(id);
const pane = el('sessionPane');
const grip = el('grip');
const compact = matchMedia('(max-width: 880px)');
const narrow = matchMedia('(max-width: 729px)');
const toggle = el('agentToggle');
const status = (message) => (el('sessionStatus').textContent = message);
let terminal, size, cancel;
export function sessionRunning() {
  return !!terminal && !terminal.options.disableStdin;
}

function show(visible) {
  pane.hidden = !visible;
  toggle.setAttribute('aria-expanded', visible);
  if (visible) {
    toggle.removeAttribute('data-update');
    el('liveDot').hidden = !sessionRunning();
    size();
    terminal.focus();
  } else {
    expand(false);
    toggle.focus();
  }
}
function expand(value) {
  document.body.classList.toggle('expanded', value);
  const button = el('expand');
  button.setAttribute('aria-pressed', value);
  button.title = value ? 'Show score' : 'Expand session';
  button.setAttribute('aria-label', button.title);
}
function composer(visible) {
  el('desk').classList.toggle('agentOff', !visible);
  toggle.setAttribute('aria-expanded', visible);
}
composer(!narrow.matches);
narrow.onchange = () => {
  if (!terminal) composer(!narrow.matches);
};
compact.onchange = () => expand(false);
toggle.onclick = () => {
  if (terminal) show(pane.hidden);
  else {
    const visible = el('desk').classList.contains('agentOff');
    composer(visible);
    if (visible) el('ask').focus();
  }
};
el('expand').onclick = () => expand(!document.body.classList.contains('expanded'));
el('hideSession').onclick = () => show(false);
el('focusAgent').onclick = () => terminal?.focus();

function resize(width) {
  width = Math.min(innerWidth - 420, Math.max(400, width));
  pane.style.setProperty('--sessionWidth', width + 'px');
}
grip.onpointerdown = (e) => {
  if (e.button === 0) grip.setPointerCapture(e.pointerId);
};
grip.onpointermove = (e) => {
  if (grip.hasPointerCapture(e.pointerId)) resize(innerWidth - e.clientX);
};
grip.onkeydown = (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    resize(pane.offsetWidth + (e.key === 'ArrowLeft' ? 24 : -24));
  }
};
grip.ondblclick = () => pane.style.removeProperty('--sessionWidth');

export function endSession() {
  cancel?.();
}
export function startSession({native, id, label, scope, receive, hear, close}) {
  const term = (terminal = new Terminal({
    fontFamily: 'OpenMono, monospace',
    fontSize: 13,
    lineHeight: 1.16,
    scrollback: 3000,
    theme: {
      background: '#101010',
      foreground: '#f2f2f0',
      cursor: '#ff895e',
      selectionBackground: '#4d3933',
    },
    linkHandler: {activate() {}},
  }));
  const fit = new FitAddon();
  term.loadAddon(fit);
  document.body.classList.add('hasSession');
  el('sessionLabel').textContent = 'Vapor · ' + label;
  el('sessionScope').textContent = scope;
  el('inspectTake').hidden = el('otherTake').hidden = true;
  el('liveDot').hidden = false;
  el('focusAgent').hidden = false;
  el('stop').textContent = 'End session';
  status('Waiting for a take. Reply to prompts in the terminal.');
  pane.hidden = false;
  const viewport = el('terminal');
  term.open(viewport);

  let live = true,
    timer,
    last,
    version = 0;
  const current = () => terminal === term && live;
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
  size = () => {
    if (terminal !== term || pane.hidden) return;
    fit.fit();
    if (current()) native.resize(id, term.cols, term.rows).catch(warn);
    grip.setAttribute('aria-valuenow', Math.round((pane.offsetWidth * 100) / innerWidth));
  };
  const observer = new ResizeObserver(size);
  observer.observe(viewport);
  document.fonts.ready.then(size);
  show(true);
  // Focus after the review dialog releases its modal focus trap.
  queueMicrotask(() => {
    if (current() && !pane.hidden) term.focus();
  });

  function finish() {
    live = false;
    clearTimeout(timer);
    el('liveDot').hidden = true;
    term.options.disableStdin = true;
    el('stop').textContent = 'Close';
    el('focusAgent').hidden = true;
    native.cancel(id).catch(() => {
      if (terminal === term) status('Could not close Vapor. Quit the app to retry.');
    });
  }
  cancel = () => {
    if (live) finish();
    observer.disconnect();
    term.dispose();
    terminal = cancel = size = undefined;
    document.body.classList.remove('hasSession');
    toggle.removeAttribute('data-update');
    el('liveDot').hidden = true;
    el('stop').onclick = el('inspectTake').onclick = el('otherTake').onclick = null;
    pane.hidden = true;
    expand(false);
    composer(!narrow.matches);
  };
  el('stop').onclick = close;
  for (const button of ['inspectTake', 'otherTake'])
    el(button).onclick = () => {
      if (compact.matches) show(false);
      else expand(false);
      hear(button === 'otherTake');
    };

  // The take may arrive during a long reply or immediately before exit.
  // Serialize file reads independently of terminal output and drain once at exit.
  let rejected;
  async function check() {
    try {
      const raw = await native.readTake(id);
      if (!current() || raw === null || raw === last) return;
      last = raw;
      const choice = await receive(raw);
      if (!current() || !choice) return;
      const {take, other} = choice;
      el('otherTake').hidden = !other;
      if (other) el('otherTake').textContent = 'Hear ' + other;
      rejected = null;
      el('inspectTake').textContent = 'Hear ' + take;
      status('Take ' + ++version + ' ready. Hear ' + take + ' or ask for another pass.');
      el('inspectTake').hidden = false;
      if (pane.hidden) toggle.toggleAttribute('data-update', true);
    } catch (error) {
      rejected = 'Rejected take. ' + error.message;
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
    status(
      reason +
        ' ' +
        (rejected ??
          (version ? 'Hear a take or close this session.' : 'No take received. Close to try again.')),
    );
    if (pane.hidden) {
      el('liveDot').hidden = false;
      toggle.toggleAttribute('data-update', true);
    }
  }
  poll();
  stream();
}

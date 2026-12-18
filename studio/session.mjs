// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {attachTerminal} from './agent-terminal.mjs';

const el = (id) => document.getElementById(id);
const pane = el('sessionPane');
const grip = el('grip');
const compact = matchMedia('(max-width: 880px)');
const narrow = matchMedia('(max-width: 729px)');
const toggle = el('agentToggle');
const status = (message) => (el('sessionStatus').textContent = message);
let terminal, size, cancel, exitMessage, returning = false;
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
// In a narrow window the request form covers the takes. Show the takes
// when one arrives. Returns whether the view changed.
export function showTakes() {
  if (terminal || !narrow.matches || el('desk').classList.contains('agentOff')) return false;
  composer(false);
  returning = true;
  return true;
}
// Once a take is kept or discarded, bring back the request form that the
// reply covered. A form the person closed stays closed.
export function showComposer() {
  if (returning && !terminal && narrow.matches) composer(true);
  returning = false;
}
narrow.onchange = () => {
  returning = false;
  if (!terminal) composer(!narrow.matches);
};
compact.onchange = () => expand(false);
toggle.onclick = () => {
  if (terminal) show(pane.hidden);
  else {
    const visible = el('desk').classList.contains('agentOff');
    returning = false;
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
export function updateSession({take, other, changed, message, issue, bars=[], conflicts=[], waiting=0}) {
  if (!terminal) return;
  el('sessionSource').hidden = !changed;
  el('currentClip').hidden = true;
  el('inspectTake').hidden = !take;
  el('otherTake').hidden = !other;
  el('retryTake').hidden = el('skipReply').hidden = !waiting;
  el('retryTake').textContent = waiting > 1 ? 'Try oldest of ' + waiting : 'Try waiting take';
  el('skipReply').textContent = waiting > 1 ? 'Skip oldest' : 'Skip reply';
  if (take) el('inspectTake').textContent = 'Hear ' + take;
  if (other) el('otherTake').textContent = 'Hear ' + other;
  el('sessionChanges').hidden = !bars.length;
  const group = el('changeBars');
  const key = JSON.stringify([take, bars, conflicts]);
  if (group.dataset.key !== key) {
    group.dataset.key = key;
    group.replaceChildren();
    el('overlapStatus').hidden = !conflicts.length;
    el('overlapStatus').textContent = conflicts.length
      ? 'Both takes changed the marked bars. Review them before keeping ' + take + '.'
      : '';
    el('changeLabel').textContent = take ? take + ' · ' + (bars.length === 1 ? 'Bar' : 'Bars') : '';
    for (const bar of bars) {
      const button = document.createElement('button');
      const shared = conflicts.includes(bar);
      button.dataset.bar = bar;
      button.classList.toggle('sharedBar',shared);
      button.textContent = bar + 1;
      button.title = 'Hear bar ' + (bar+1) + ' in ' + take + (shared ? ' · Both takes changed this bar' : '');
      button.setAttribute('aria-label',button.title);
      group.append(button);
    }
  }
  // Local takes can be heard, kept, and undone after the terminal exits.
  if (message) status(exitMessage ? exitMessage(waiting, (waiting || issue) && message) : message);
}

export function startSession({native, id, label, scope, receive, hear, retry, skip, close}) {

  pane.hidden = false;
  const client = attachTerminal({
    native,id,viewport:el('terminal'),receive,status,
    resize: () => grip.setAttribute('aria-valuenow', Math.round((pane.offsetWidth * 100) / innerWidth)),
    accepted() {
      if (pane.hidden) toggle.toggleAttribute('data-update',true);
    },
    exit({reason, rejected, version}) {
      el('liveDot').hidden = true;
      el('stop').textContent = 'Close';
      el('focusAgent').hidden = true;
      el('newSelection').hidden = el('nextNotice').hidden = true;
      // A valid reply gets its version only when it occupies a take slot.
      const waiting = !el('retryTake').hidden;
      const received = version || waiting;
      const done = received ? 'Close the session to start another request.' : 'No take received. Close to try again.';
      exitMessage = (pending, issue) => [reason, issue,
        pending ? 'Closing the session discards waiting replies.' : done].filter(Boolean).join(' ');
      status(exitMessage(waiting, rejected));
      if (pane.hidden) {
        el('liveDot').hidden = false;
        toggle.toggleAttribute('data-update',true);
      }
    },
  });
  const term = (terminal = client.term);
  size = client.size;
  document.body.classList.add('hasSession');
  el('sessionLabel').textContent = 'Vapor · ' + label;
  el('sessionScope').textContent = scope;
  el('newSelection').hidden = !native.selection;
  el('nextNotice').hidden = true;
  updateSession({});
  el('liveDot').hidden = false;
  el('focusAgent').hidden = false;
  el('stop').textContent = 'End session';
  status('Waiting for a take. Reply to prompts in the terminal.');
  show(true);
  // Focus after the review dialog releases its modal focus trap.
  queueMicrotask(() => {
    if (terminal === term && !pane.hidden) term.focus();
  });

  cancel = () => {
    client.close();
    terminal = cancel = size = exitMessage = undefined;
    document.body.classList.remove('hasSession');
    toggle.removeAttribute('data-update');
    el('liveDot').hidden = true;
    for (const id of ['stop', 'inspectTake', 'otherTake', 'changeBars', 'retryTake', 'skipReply']) el(id).onclick = null;
    pane.hidden = true;
    expand(false);
    composer(!narrow.matches);
  };
  el('stop').onclick = close;
  el('retryTake').onclick = retry;
  el('skipReply').onclick = skip;
  const listen = (other, bar) => {
    if (compact.matches) show(false);
    else expand(false);
    hear(other, bar);
  };
  el('inspectTake').onclick = () => listen(false);
  el('otherTake').onclick = () => listen(true);
  el('changeBars').onclick = (event) => {
    const bar = event.target.closest('button')?.dataset.bar;
    if (bar !== undefined) listen(false, Number(bar));
  };

}

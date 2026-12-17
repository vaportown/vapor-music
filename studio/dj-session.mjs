// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {setLimit} from '../compose/set.mjs';
import {attachTerminal} from './agent-terminal.mjs';
import {markHere, withMark, deckWriter} from './dj-feedback.mjs';

// The visible request is exactly what the bridge receives. An editor
// session keeps its terminal even if the listener opens a local set.
export function connectDJ({desk, native, el, worker, sessionRunning}) {
  let review, launch, running, terminal, pending;
  el('Reply').maxLength = setLimit;
  let closed = false, manual = 0, feedback = [], lastTick;
  const previousMarks = [];
  const view = el('Terminal');
  let message = '';
  const status = (text = message) => {
    if (closed) return;
    message = text;
    const warning = running?.staleDeck ? 'The session missed a deck update. Tell the agent before the next change.' : '';
    el('Status').textContent = [message,warning].filter(Boolean).join(' ');
  };
  const handle = (name, fn) => {
    el(name).onclick = async () => {
      if (closed) return;
      try { await fn(); } catch (error) { status(error.message); }
    };
  };

  function requestFor(setId) {
    const brief = desk.brief(setId, el('Ask').value);
    return JSON.stringify(brief, null, 2);
  }
  function current(job) {
    if (!job || job.stale) return false;
    if (job.request === requestFor(job.setId) && job.provider === el('Provider').value) return true;
    // Retire the preview but keep its ID for a reply the person copied
    // earlier. A pasted set is reconciled with the latest pins and skips.
    job.stale = true;
    el('ReviewBox').hidden = true;
    el('Payload').value = '';
    status('The set changed. Review the request again.');
    return false;
  }

  function sync() {
    if (closed) return;
    const auto = desk.automatic && desk.queue.some(track => track.source === 'local');
    el('Refill').disabled = !auto;
    if (!launch && !terminal && !running) current(review);
    const job = running;
    if (!job?.id || !native) return;
    const deck = desk.snapshot(job.revision);
    job.send({...deck,feedback});
  }

  function showFeedback() {
    desk.mark(feedback);
    const last = feedback.at(-1);
    el('Refill').hidden = !last;
    el('MarkList').hidden = feedback.length<2;
    el('MarkCount').textContent = 'Review ' + feedback.length + ' marks';
    const label = mark => (mark.preference === 'more' ? 'More' : 'Less') +
      ' · Track ' + mark.track + ' · Bar ' + mark.bar + (mark.style ? ' · ' + mark.style : '');
    el('Marked').replaceChildren(...feedback.map(mark=>{
      const li = document.createElement('li');
      li.textContent = label(mark);
      return li;
    }));
    el('UndoMark').disabled = !previousMarks.length;
    el('Mark').textContent = last ? label(last) : 'Mark a bar to guide the next auto fill or agent request.';
  }

  for (const preference of ['more','less']) {
    const button = el(preference === 'more' ? 'More' : 'Less');
    let pressed;
    button.onpointerdown = event => {
      pressed = event.isPrimary && event.button === 0 ? markHere(desk,preference) : undefined;
    };
    button.onpointercancel = () => { pressed = undefined; };
    button.onclick = event => {
      if (closed) return;
      const mark = (event.detail && pressed) || markHere(desk,preference);
      previousMarks.push(feedback);
      if (previousMarks.length > 8) previousMarks.shift();
      feedback = withMark(feedback,mark);
      pressed = undefined;
      showFeedback();
      sync();
    };
  }
  el('UndoMark').onclick = () => {
    feedback = previousMarks.pop() ?? feedback;
    showFeedback();
    sync();
  };
  handle('Refill', () => {
    const old = desk.queue;
    desk.direct(desk.arc);
    if (old.every((t,i)=>t.score===desk.queue[i]?.score) && old.length===desk.queue.length)
      status('The same tracks fit your marks.');
    else status('Refilled automatic picks. Pins and agent choices stay in place.');
  });
  showFeedback();

  // A parse may finish after Back, a new request, or a terminal restart.
  // Retiring the worker also releases its waiter so the final read can drain.
  function cancelParse() {
    pending?.finish();
  }
  function decode(data) {
    if (pending) throw new Error('Wait for the previous set to finish.');
    if (typeof data.raw !== 'string' || data.raw.length > setLimit)
      throw new RangeError('Use one JSON set up to ' + setLimit / 1024 + ' KiB.');
    const w = worker();
    return new Promise((resolve, reject) => {
      const job = pending = {finish};
      function finish(value, message) {
        if (pending !== job) return;
        pending = undefined;
        clearTimeout(timeout);
        w.terminate();
        if (message) reject(new Error(message));
        else resolve(value);
      }
      const timeout = setTimeout(() => finish(null, 'The set took too long. Try a shorter queue.'), 20000);
      w.onerror = w.onmessageerror = () => finish(null, 'Could not read the set. Try again.');
      w.onmessage = ({data}) => finish(data, data.error);
      try { w.postMessage({...data, type:'set'}); } catch (error) { finish(null, error.message); }
    });
  }

  async function receive(raw, job) {
    const id = job?.setId ?? 'manual';
    const reply = await decode({raw, id, after: job?.revision ?? manual});
    if (!reply || closed || (job && review !== job)) return;
    // Queue listeners publish synchronously. Pair the accepted queue
    // with its own revision even on the very first notification.
    const previous = job?.revision;
    if (job) job.revision = reply.revision;
    try { desk.replace(reply.tracks); }
    catch (error) {
      if (job) job.revision = previous;
      throw error;
    }
    if (!job) manual = reply.revision;
    sync();
    return {version: reply.revision};
  }

  function reset() {
    review = undefined;
    el('ReviewBox').hidden = true;
    el('Payload').value = '';
    status('');
  }

  function end(message) {
    launch = running = lastTick = undefined;
    cancelParse();
    terminal?.close();
    terminal = undefined;
    view.replaceChildren();
    el('Live').hidden = el('End').hidden = true;
    el('Compose').hidden = false;
    el('Launch').disabled = false;
    reset();
    status(message);
  }

  el('Provider').replaceChildren(...Array.from(document.getElementById('provider').options,
    option => new Option(option.text, option.value)));
  el('Provider').value = document.getElementById('provider').value;
  el('Ask').oninput = el('Provider').onchange = reset;
  el('Reply').value = '';
  el('Manual').open = false;
  reset();

  handle('Review', async () => {
    if (launch || running || pending) return;
    reset();
    const setId = crypto.randomUUID();
    const request = requestFor(setId);
    const provider = el('Provider').selectedOptions[0];
    const job = review = {request, setId, label:provider.text, provider:provider.value, revision:0};
    const available = native && (await native.availability().catch(() => ({}))).vapor;
    if (closed || job !== review || !current(job)) return;
    const busy = sessionRunning();
    el('Payload').value = request;
    el('ReviewBox').hidden = false;
    el('Launch').textContent = 'Start ' + job.label;
    el('Launch').hidden = !available || busy;
    el('Disclosure').textContent = busy
      ? 'Your editor session is open. Copy the request or end that session first.'
      : available
        ? 'Vapor uses your subscription. The agent sees your marks, the clock, the transition, and changes to the queue, pins, direction, and skips. The deck lists up to eight recent styles from this session. Its replies change unpinned tracks.'
        : 'Copy the request into your session and paste the reply below.';
    el('Manual').open = !available || busy;
    el('ReviewBox').scrollIntoView({block:'nearest'});
  });

  handle('Copy', async () => {
    if (!current(review)) return;
    try {
      await navigator.clipboard.writeText(el('Payload').value);
      status('Request copied.');
    } catch {
      if (!closed) el('Payload').select();
      status('Copy the selected request with your keyboard.');
    }
  });
  handle('Apply', async () => {
    if (launch || running || pending) return;
    const raw = el('Reply').value;
    let manualSet = false;
    try { manualSet = JSON.parse(raw)?.setId === 'manual'; } catch { /* diagnosed by the worker */ }
    el('Apply').disabled = true;
    try {
      const result = await receive(raw, manualSet ? null : review);
      if (!result || closed) return;
      if (el('Reply').value === raw) el('Reply').value = '';
      status('Accepted revision ' + result.version + '.');
    } finally { if (!closed) el('Apply').disabled = false; }
  });
  handle('Launch', async () => {
    const job = review;
    if (!native || launch || pending || running || sessionRunning() || !current(job)) return;
    launch = job;
    el('Launch').disabled = true;
    try {
      const res = await native.launch(job.provider, job.request);
      if (closed || job !== launch || job !== review) {
        if (res.ok) await native.cancel(res.id);
        return;
      }
      if (!res.ok) throw new Error(res.message);
      job.id = res.id;
      job.send = deckWriter(deck => native.deck(job.id,deck), () => running === job && !closed, () => {
        job.staleDeck = true;
        status();
      }, () => {
        job.staleDeck = false;
        status();
      });
      running = job;
      el('Live').hidden = el('End').hidden = false;
      el('Compose').hidden = true;
      status(job.label + ' is planning the set.');
      try {
        sync();
        terminal = attachTerminal({
          native, id: job.id, kind:'set', viewport:view, status,
          receive: raw => receive(raw, job),
          accepted: result => status('Accepted revision ' + result.version + '. Type feedback in the session.'),
          exit: ({reason, rejected, version}) => {
            if (running !== job || closed) return;
            running = undefined;
            el('End').textContent = 'Close terminal';
            status([reason, rejected, version ? 'Last revision ' + version + '.' : ''].filter(Boolean).join(' '));
          },
        });
        el('End').textContent = 'End session';
        terminal.term.focus();
      } catch (error) {
        end('');
        await native.cancel(job.id);
        throw error;
      }
    } finally {
      if (launch === job) launch = undefined;
      if (!closed) el('Launch').disabled = false;
    }
  });
  handle('End', () => end('The session closed. Your queue stays in place.'));
  el('Apply').disabled = false;

  return {
    sync,
    tick(bar, mixing) {
      if (!running || closed) return;
      const tick = 2 * bar + Number(mixing);
      if (lastTick !== tick) {
        lastTick = tick;
        sync();
      }
    },
    get live() { return Boolean(launch || running); },
    get typing() { return Boolean(terminal && view.contains(document.activeElement)); },
    close() {
      closed = true;
      end('');
      el('Status').textContent = '';
    },
  };
}

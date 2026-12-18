// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {audioWorker} from './audio-worker.mjs';
import {createPlayback} from '../audio/play.mjs';
import {arcs, cards} from '../compose/set.mjs';
import {djContext} from '../track/dj.mjs';
import {keyLabel, parseKey} from '../track/theory.mjs';
import {paintNotes, timestamp as time} from './minimap.mjs';
import {deckSlider, entryControls} from './dj-entry.mjs';
import {setPlayer} from './dj-player.mjs';
import {connectDJ} from './dj-session.mjs';

const el = id => document.getElementById('dj' + id);
const put = (id, value) => {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
};
const labels = {blend:'Blend', cut:'Cut', echo:'Echo', pickup:'Drums'};
const displayKey = key => keyLabel(parseKey(key));
const metadata = track => [track.name, track.tempo + ' bpm', displayKey(track.key), track.meter.join('/')].join(' · ');

function worker() {
  return audioWorker(DJ_WORKER);
}

function create(options) {
  return createPlayback({...options, worker:worker(), createWorker:worker});
}

function row(track, badge, actions) {
  const node = document.createElement('li');
  node.dataset.style = track.style ?? '';
  const main = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = track.title;
  if (badge) {
    const label = document.createElement('b');
    label.textContent = badge;
    title.append(label);
  }
  const meta = document.createElement('small');
  meta.textContent = metadata(track);
  main.append(title, meta);
  node.append(main);
  for (const [name, hint, action] of actions) {
    const button = document.createElement('button');
    button.disabled = !action;
    button.textContent = name;
    button.title = hint;
    button.setAttribute('aria-label', hint + ' · ' + track.title);
    button.onclick = action;
    node.append(button);
  }
  return node;
}

export function installDJ({button, menu, project, pause, edit, report, onOpen, sessionRunning}) {
  const dialog = el('');
  const notify = message => put('Notice', message);
  const seek = el('Seek');
  let desk, session, previous, list, wasMixing;
  for (const [key, label] of Object.entries(arcs)) el('Arc').add(new Option(label, key));
  const groups = new Map();
  for (const card of cards) {
    if (!groups.has(card.family)) {
      const group = document.createElement('optgroup');
      group.label = card.family;
      el('Library').append(group);
      groups.set(card.family, group);
    }
    groups.get(card.family).append(new Option(card.name + ' · ' + card.title, card.style));
  }

  function handle(fn) {
    return async () => {
      if (!desk) return;
      const original = desk;
      try { notify(''); await fn(); } catch (error) {
        if (desk === original) {
          // Restore inputs when a mix starts before the edit can apply.
          change();
          notify(error.message);
        }
        else if (!desk) report(error.message);
      }
    };
  }

  // Escape or Back ends a set that can take a while to steer, and takes
  // the marks with it. Say so once, then leave on the second press. A live
  // session asks its own question.
  let leaving = false;
  function back() {
    // A paused set has a place to lose as well.
    const paused = desk && !desk.ended && desk.time > 0;
    const busy = desk && (desk.playing || desk.mixing || desk.pending || paused || session?.marks);
    if (!busy || leaving || session?.live) return leave();
    leaving = true;
    notify('Leaving stops the set and removes your marks. Press again to leave.');
  }

  function leave(track) {
    const warning = track ? 'End the DJ session and edit a copy of this track?' : 'End the DJ session and return to the editor?';
    if (session?.live && !confirm(warning)) return;
    // Editing can ask to end a separate editor session. Cancelling
    // that request must leave the set, queue and playback untouched.
    if (track && !edit(track.score)) return;
    stop();
  }

  const incoming = entryControls({
    el, select:settings=>handle(()=>desk.setCue(settings))(),
    restore:()=>{ if (desk) incoming.update(desk); },
  });

  function renderQueue() {
    incoming.update(desk);
    if (desk.queue === list && desk.mixing === wasMixing) return;
    const queue = el('Queue');
    const first = desk.mixing ? 1 : 0;
    const focused = document.activeElement;
    const index = [...queue.children].indexOf(focused?.parentElement);
    const column = index >= 0 ? [...focused.parentElement.children].indexOf(focused) : -1;
    const focusedScore = list?.[index]?.score;
    list = desk.queue;
    wasMixing = desk.mixing;
    queue.replaceChildren(...list.map((track, i) => {
      const pinned = track.source === 'manual';
      const locked = i < first;
      const label = locked ? 'Mixing' : pinned ? 'Pinned' : track.source === 'agent' ? 'Set' : '';
      return row(track, label, [
        ['Pin', 'Move up and pin', locked || (pinned && i === first) ? null : handle(() => desk.move(i))],
        ['Skip', 'Skip', locked ? null : handle(() => desk.skip(i))],
      ]);
    }));
    if (!list.length) {
      const empty = document.createElement('li');
      empty.textContent = 'The set ends after this track. Pin a track or turn on Auto fill.';
      queue.append(empty);
    }
    if (index >= 0) {
      // A revision can move a track or remove it between keyboard actions.
      const at = list.findIndex(track => track.score === focusedScore);
      const next = queue.children[at]?.children[column];
      (next && !next.disabled ? next : el('Library')).focus({preventScroll:true});
    }
    el('Mix').disabled = !list.length || desk.mixing;
    seek.disabled = desk.mixing;
    put('Next', list.length ? 'Next · ' + list[0].title : 'Last track');
  }

  function clock() {
    if (!desk) return;
    if (desk.mixing !== wasMixing) renderQueue();
    const progress = desk.progress;
    const seconds = desk.performance.seconds;
    const dragging = drag.active();
    const at = Math.max(0, Math.min(seconds, dragging ? Number(seek.value) : desk.time));
    const context = djContext(desk.current.score, desk.performance, at);
    put('Elapsed', time(at) + ' / ' + time(seconds));
    put('Meta', [desk.current.name, context.tempo + ' bpm', displayKey(context.key), context.meter.join('/')].join(' · '));
    put('Position', [context.scene, 'Bar ' + context.bar, context.chord].filter(Boolean).join(' · '));
    if (!dragging) seek.value = at;
    if (!dragging) session?.tick(context.bar,desk.mixing);
    seek.setAttribute('aria-valuetext', time(at) + ', bar ' + context.bar);
    el('Fill').style.width = Math.min(100,100*at/seconds) + '%';
    put('State', desk.pending ? 'Starting' : desk.mixing ? 'Mixing' : desk.playing ? 'On air' : desk.ended ? 'Ended' : at ? 'Paused' : 'Ready');
    const cue = desk.cue;
    el('Target').hidden = !cue;
    if (cue) {
      el('Target').style.left = Math.min(99.5,100 * cue.at / seconds) + '%';
      el('Target').style.width = 100 * cue.duration / seconds + '%';
    }
    const countdown = progress?.startsIn ?? Math.max(0,(cue?.at ?? 0) - at);
    const phase = desk.mixing ? Math.round(100 * (progress?.progress ?? 0)) + '%'
      : progress?.phase === 'preparing' ? 'preparing'
      : desk.playing ? 'in ' + time(Math.ceil(countdown)) : 'at ' + time(cue?.at ?? 0);
    put('When', cue ? labels[cue.strategy] + ' ' + phase : '');
    put('Reason', cue?.reason || '');
  }

  function draw() {
    if (!desk || !dialog.open) return;
    incoming.draw();
    const canvas = el('Notes');
    canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
    canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
    paintNotes(canvas, desk.performance, devicePixelRatio,
      seconds => Math.round(canvas.width * seconds / desk.performance.seconds));
  }
  const resize = new ResizeObserver(draw);

  function change() {
    if (!desk) return;
    if (desk.current !== previous) {
      previous = desk.current;
      put('Title', desk.current.title);
      seek.max = desk.performance.seconds;
      el('Marks').replaceChildren(...desk.performance.sections.slice(1).map(section => {
        const span = document.createElement('span');
        span.style.left = 100 * section.start / desk.performance.seconds + '%';
        return span;
      }));
      draw();
      el('History').hidden = !desk.history.length;
      el('Past').replaceChildren(...desk.history.slice().reverse().map(track =>
        row(track, '', [['Edit a copy','End set and edit a copy',handle(() => leave(track))]])));
    }
    el('Auto').checked = desk.automatic;
    el('Arc').value = desk.arc;
    put('Play', desk.pending ? 'Cancel' : desk.playing ? 'Pause' : 'Play set');
    put('Mix', desk.playing ? 'Mix next' : 'Cue next');
    renderQueue();
    clock();
    session?.sync();
  }

  function open() {
    if (desk) return;
    onOpen?.();
    try {
      pause();
      desk = setPlayer({score:project().score, create, notify, change, clock});
      desk.volume(Number(el('Volume').value)/100);
      session = connectDJ({desk, worker, el, native: window.vaporStudio, sessionRunning});
      el('Library').value = desk.queue[0].style;
      el('History').open = false;
      notify('');
      change();
      dialog.showModal();
      resize.observe(el('Notes'));
      resize.observe(el('IncomingNotes'));
      for (const node of dialog.querySelectorAll('.dj-grid,.dj-agent,.dj-decks')) node.scrollTop = 0;
    } catch (error) {
      stop();
      report(error.message);
    }
  }

  function stop() {
    if (!desk) return;
    resize.disconnect();
    incoming.reset();
    session?.close();
    desk.dispose();
    desk = session = list = previous = wasMixing = undefined;
    leaving = false;
    drag.reset();
    if (dialog.open) dialog.close();
  }

  el('Play').onclick = handle(() => desk.toggle());
  el('Mix').onclick = handle(() => desk.mix());
  el('Auto').onchange = handle(() => desk.auto(el('Auto').checked));
  el('Arc').onchange = handle(() => desk.direct(el('Arc').value));
  el('Add').onclick = handle(() => desk.pin(el('Library').value));
  el('Keep').onclick = handle(() => leave(desk.current));
  el('Back').onclick = back;
  // Any other action withdraws the request to leave. Capture the click
  // so a control can post its own notice afterward.
  dialog.addEventListener('click', event => {
    if (!leaving || event.target.closest('#djBack')) return;
    leaving = false;
    notify('');
  }, true);
  el('Volume').oninput = () => desk?.volume(Number(el('Volume').value)/100);
  const drag = deckSlider(seek, ()=>desk?.current, {
    preview:clock, commit:handle(()=>desk.seek(Number(seek.value))), restore:clock,
  });
  dialog.oncancel = event => {
    event.preventDefault();
    if (!session?.typing) back();
  };
  dialog.onkeydown = event => {
    if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest('button,input,textarea,summary,select,#djTerminal')) return;
    event.preventDefault();
    el('Play').click();
  };
  button.addEventListener('click', open);
  menu.addEventListener('click', open);
  return {active: () => Boolean(desk), stop};
}

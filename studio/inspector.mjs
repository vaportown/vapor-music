// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {barAtBeat} from '../track/pulse.mjs';

import {lanes} from '../track/catalog.mjs';
import {selectedClip} from './core.mjs';
import {noteChanges} from './arrangement.mjs';
import {drumSteps, hitEdit, insertAt, laneName, pitchName, roll, stepEdit} from './roll.mjs';

const el = (id) => document.getElementById(id);
let cursor;
function bindHead(detail, start, end) {
  const heads = [];
  for (const line of detail.querySelectorAll('.cells, .piano')) {
    const head = document.createElement('span');
    head.className = 'editHead';
    head.setAttribute('aria-hidden', 'true');
    head.hidden = true;
    line.append(head);
    heads.push(head);
  }
  cursor = {heads, start, end};
}

// Follow the written steps, including swing, without changing the
// selected drum bar or taking focus away from a keyboard edit.
export function detailClock({bar, phase}, playing) {
  if (!cursor) return;
  const {heads, start, end} = cursor;
  const visible = playing && bar >= start && bar < end;
  if (visible !== cursor.visible) {
    for (const head of heads) head.hidden = !visible;
    cursor.visible = visible;
  }
  if (!visible) return;
  const at = ((bar + phase - start) / (end - start)) * 100 + '%';
  for (const head of heads) head.style.left = at;
}

function button(parent, label, title) {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = title;
  b.setAttribute('aria-label', title);
  parent.append(b);
  return b;
}

function drawKit(detail, pair, take, scope, actions) {
  const {start, end, lane} = scope,
    bars = el('beatBar');
  const at = Number(bars.value || -1);
  bars.replaceChildren();
  for (let n = start; n < end; n++) bars.add(new Option('Bar ' + (n + 1), n));
  if (at >= start && at < end) bars.value = at;
  bars.hidden = end === start + 1;
  bars.onchange = actions.refresh;
  const bar = Number(bars.value) - start;
  detail.className = 'kitGrid';
  const mode = el('hitMode');
  const adjusting = () => mode.getAttribute('aria-pressed') === 'true';
  function changeMode(on) {
    mode.setAttribute('aria-pressed', on);
    detail.querySelector('.selectedHit')?.classList.remove('selectedHit');
    el('noteActions').hidden = true;
    el('tip').textContent = on
      ? 'Select a hit to change timing or velocity.'
      : 'Click to toggle. Shift-click to accent. Drag to move.';
  }
  changeMode(adjusting());
  mode.onclick = () => changeMode(!adjusting());
  for (const id of new Set(['k', 's', 'h', lane])) {
    const row = document.createElement('div');
    row.className = 'hits';
    detail.append(row);
    const name = lanes[id].name;
    const label = button(row, laneName(id), 'Select ' + name);
    label.className = 'laneName';
    label.setAttribute('aria-pressed', lane === id);
    label.onclick = () => actions.lane(id);
    const target = {...scope, lane: id};
    const clip = selectedClip(pair[take], target);
    const steps = drumSteps(clip)[bar];
    const before = take && drumSteps(selectedClip(pair[0], target))[bar];
    const line = document.createElement('div');
    line.className = 'cells';
    row.append(line);
    steps.forEach(({word, rest, span, at, touch}, i) => {
      const hit = word.at(-1);
      const shift = touch.offset ?? 0;
      const velocity = touch.velocity ?? Math.round(127 * touch.level);
      const title = name + ', bar ' + (start + bar + 1) + ', step ' + (i + 1);
      const hint = rest ? '' : ' · Velocity ' + velocity +
        (shift ? ' · ' + Math.abs(shift) + ' ms ' + (shift < 0 ? 'early' : 'late') : '');
      const b = button(line, rest ? '' : hit === 'x' ? '•' : hit, title + hint);
      if (shift) b.classList.add(shift < 0 ? 'earlyHit' : 'lateHit');
      b.style.flexGrow = span;
      b.setAttribute('aria-pressed', !rest);
      b.classList.toggle('beat', Math.abs((at * pair[take].sections[scope.section].meter[0]) % 1) < 1e-6);
      if (before && (before[i]?.word !== word || before[i]?.at !== at)) b.classList.add('changed');
      b.dataset.step = i;
      b.dataset.lane = id;
      function edit(action, delta = 0) {
        if (!b.isConnected) return;
        const dest = action === 'move' ? i + delta : i;
        actions.edit(
          () => hitEdit(clip, bar, i, action, delta),
          target,
          () => {
            detail
              .querySelector('[data-lane="' + id + '"][data-step="' + dest + '"]')
              ?.focus({preventScroll: true});
          },
        );
      }
      function adjust() {
        if (rest) return;
        if (!adjusting()) changeMode(true);
        detail.querySelector('.selectedHit')?.classList.remove('selectedHit');
        b.classList.add('selectedHit');
        el('tip').textContent = laneName(id) + ' · ' + (i + 1);
        el('noteActions').hidden = false;
        touchControls(touch, velocity, edit);
        el('earlier').onclick = () => edit('move', -1);
        el('later').onclick = () => edit('move', 1);
        el('removeNote').onclick = () => edit('toggle');
      }
      b.onfocus = () => { if (adjusting() && id === lane && !rest) adjust(); };
      let drag,
        suppressClick = false;
      b.onpointerdown = (e) => {
        suppressClick = false;
        if (e.button || rest) return;
        b.setPointerCapture(e.pointerId);
        drag = e.pointerId;
      };
      b.onpointercancel = b.onlostpointercapture = () => {
        drag = null;
      };
      b.onpointerup = (e) => {
        if (e.pointerId !== drag) return;
        drag = null;
        const other = document.elementFromPoint(e.clientX, e.clientY);
        if (other !== b) {
          e.preventDefault();
          suppressClick = true;
          if (other?.dataset.lane === id) edit('move', Number(other.dataset.step) - i);
          else actions.refresh();
        }
      };
      b.onclick = (e) => {
        if (!suppressClick || e.detail === 0) {
          if (!rest && !e.shiftKey && (adjusting() || e.altKey)) {
            if (id !== lane) {
              changeMode(true);
              actions.lane(id);
              detail.querySelector('[data-lane="' + id + '"][data-step="' + i + '"]')?.focus({preventScroll: true});
            } else adjust();
          } else edit(e.shiftKey ? 'accent' : 'toggle');
        }
        suppressClick = false;
      };
      b.onkeydown = (e) => {
        if (rest) return;
        if (e.altKey && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
          e.preventDefault();
          adjust();
          nudge(e.key, touch, velocity, edit);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          edit('move', e.key === 'ArrowLeft' ? -1 : 1);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          edit('toggle');
        }
      };
    });
  }
}

function nudge(key, touch, velocity, apply) {
  const up = key === 'ArrowUp' || key === 'ArrowRight';
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const next = (touch.velocity ?? velocity) + (up ? 1 : -1);
    if (next >= 1 && next <= 127) apply('velocity', next);
  } else {
    const next = (touch.offset ?? 0) + (up ? 1 : -1);
    if (Math.abs(next) <= 99) apply('offset', next);
  }
}

function touchControls(touch, velocity, apply, velocityRequired = false) {
  for (const name of ['velocity', 'offset']) {
    const input = el(name);
    const empty = name === 'velocity' ? null : 0;
    const written = touch[name] ?? empty;
    input.value = written ?? '';
    input.required = name === 'velocity' && velocityRequired;
    input.title = name === 'velocity'
      ? 'Velocity ' + velocity + ' of 127 · Alt + ↑ or ↓ · ' +
        (velocityRequired ? 'Use Clip to reset the upstroke' : 'Clear to use the default velocity')
      : 'Negative plays early, positive plays late · Alt + ← or →';
    input.onkeydown = event => {
      if (event.key === 'Escape') {
        input.value = written ?? '';
        input.blur();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (input.reportValidity()) input.blur();
      }
    };
    input.onchange = () => {
      if (el('noteActions').hidden) return;
      if (!input.reportValidity()) {
        input.value = written ?? '';
        return;
      }
      const value = input.value === '' ? empty : input.valueAsNumber;
      if (value !== written) apply(name, value);
    };
  }
}

function touchOf(note) {
  return note.step.notes[note.hand ? 0 : note.voice];
}

function noteControls(note, apply) {
  const wholeOnly = !!note.step.upstroke?.wholeOnly;
  el('noteActions').hidden = false;
  el('noteActions').querySelector('.touchPair').hidden = wholeOnly;
  el('tip').textContent =
    pitchName(note.event.pitch) + (wholeOnly ? ' · Move or resize the upstroke'
      : note.events.length > 1 ? ' · Move or resize the chord' : '');
  if (hint) {
    const more = document.createElement('span');
    more.className = 'more';
    more.textContent = ' · ' + hint;
    el('tip').append(more);
  }
  const touch = touchOf(note);
  if (!wholeOnly) touchControls(touch, Math.round(note.event.vel * 127), apply, !!note.step.upstroke && note.events.length > 1);
  for (const [key, action, value] of [
    ['down', 'pitch', note.event.pitch - 1],
    ['up', 'pitch', note.event.pitch + 1],
    ['earlier', 'move', -1],
    ['later', 'move', 1],
    ['longer', 'length', 1],
    ['shorter', 'length', -1],
    ['removeNote', 'delete'],
  ]) {
    const control = el(key);
    control.onclick = () => apply(action, value);
    control.hidden = action === 'delete' ? !note.canRemove : wholeOnly && action === 'pitch';
    control.disabled = false;
    if (action === 'length' || action === 'move') {
      control.title =
        (action === 'length' ? 'Resize' : 'Move') +
        (note.events.length > 1 ? ' the whole chord' : ' this note');
    }
  }
}

// A line the editor wants beside the notes, such as where an edit went.
let hint = '';
export function drawDetail(pair, take, scope, clip, actions) {
  hint = actions.hint ?? '';
  const detail = el('detail');
  detail.replaceChildren();
  detail.className = '';
  el('noteActions').hidden = true;
  el('beatBar').hidden = true;
  el('noteTools').hidden = detail.hidden = !!scope.crossed;
  cursor = null;
  el('hitMode').hidden = !!scope.crossed || !scope.lane;
  for (const key of ['up', 'down', 'longer', 'shorter']) el(key).hidden = !!scope.lane;
  if (!scope.lane) el('hitMode').setAttribute('aria-pressed', 'false');
  if (scope.crossed) return;
  if (scope.lane) {
    el('removeNote').hidden = false;
    el('noteActions').querySelector('.touchPair').hidden = false;
    el('earlier').title = 'Move hit earlier';
    el('later').title = 'Move hit later';
    el('removeNote').setAttribute('aria-label', 'Remove hit');
    const direct = drawKit(detail, pair, take, scope, actions);
    const bar = Number(el('beatBar').value);
    bindHead(detail, bar, bar + 1);
    return direct;
  }

  const {start, end, section} = scope;
  const count = end - start,
    p = pair[take],
    s = p.sections[section],
    beats = s.beatsPerBar;
  el('removeNote').setAttribute('aria-label', 'Remove note');
  const all = pair.map((q) => roll(q, scope));
  const notes = all[take],
    events = notes.map((n) => n.event);
  const diff =
    take &&
    noteChanges(
      all[0].map((n) => n.event),
      events,
    );
  const compare = diff && (diff.added.size || diff.removed.length);
  const pitches = all.flatMap((list) => list.map((n) => n.event.pitch));
  const center = pitches.length ? Math.round((Math.min(...pitches) + Math.max(...pitches)) / 2) : 60;
  const high = Math.max(center + 5, ...pitches),
    low = Math.min(center - 5, ...pitches);
  const rows = high - low + 1;
  const y = (n) => (high - n + 0.5) / rows;
  const keys = document.createElement('div');
  keys.className = 'pianoKeys';
  const grid = document.createElement('div');
  grid.className = 'piano';
  detail.append(keys, grid);
  bindHead(detail, start, end);
  grid.style.setProperty('--row', 100 / rows + '%');
  grid.style.setProperty('--measure', 100 / count + '%');
  grid.style.setProperty('--beat', 100 / count / s.meter[0] + '%');
  for (let n = high; n >= low; n--) {
    const key = document.createElement('span');
    const name = pitchName(n);
    key.title = name;
    if (name.length > 2) key.className = 'black';
    if (n % 12 === 0 || (rows < 12 && n === center)) key.textContent = name;
    keys.append(key);
  }
  el('tip').textContent = hint || 'Drag to move or tune. Double-click an empty step to add a note.';
  function mark(e, b) {
    b.style.top = y(e.pitch) * 100 + '%';
    const at = barAtBeat(s, e.beat) - start;
    b.style.left = Math.max(0, (at * 100) / count) + '%';
    b.style.width = 'max(4px, calc(' + (((e.d * s.tempo) / 60 / beats) * 100) / count + '% - 1px))';
    b.style.height = 'max(4px, calc(' + 100 / rows + '% - 1px))';
    b.style.opacity = 0.5 + 0.5 * e.vel;
  }
  if (compare)
    for (const e of diff.removed) {
      const ghost = document.createElement('i');
      ghost.className = 'ghost';
      mark(e, ghost);
      grid.append(ghost);
    }
  grid.ondblclick = (e) => {
    if (e.target !== grid) return;
    const box = grid.getBoundingClientRect();
    const at = ((e.clientX - box.left) * count) / box.width;
    const pitch = high - Math.floor(((e.clientY - box.top) * rows) / box.height);
    actions.edit(() => insertAt(clip, at, pitch), scope);
  };
  for (const note of notes) {
    const {event: e, step, index, voice} = note;
    const title = pitchName(e.pitch) + ' · bar ' + (1 + Math.floor(barAtBeat(s, e.beat) + 1e-6));
    const b = button(grid, '', title);
    b.className = step ? 'edit' : 'fixed';
    if (compare) b.classList.add(diff.added.has(e) ? 'changed' : 'unchanged');
    mark(e, b);
    if (!step) {
      b.title += ' · Use Clip to change this chord or tie';
      b.disabled = true;
      continue;
    }
    if (step.upstroke?.wholeOnly) {
      b.title += ' · Move or resize the upstroke. Use Clip for other changes.';
      b.setAttribute('aria-label', b.title);
    }
    b.dataset.index = index;
    b.dataset.voice = voice;
    b.title += ' · Velocity ' + Math.round(e.vel * 127) +
      (e.offset ? ' · ' + Math.abs(e.offset) + ' ms ' + (e.offset < 0 ? 'early' : 'late') : '');
    const apply = (action, value) => {
      if (!b.isConnected) return;
      actions.edit(
        () => stepEdit(clip, note, action, value),
        scope,
        () => {
          if (action === 'delete') return;
          const i = action === 'move' ? index + value : index;
          detail
            .querySelector('[data-index="' + i + '"][data-voice="' + voice + '"]')
            ?.focus({preventScroll: true});
        },
      );
    };
    b.onfocus = b.onclick = () => {
      grid.querySelector('[aria-pressed="true"]')?.removeAttribute('aria-pressed');
      b.setAttribute('aria-pressed', 'true');
      noteControls(note, apply);
    };
    b.onkeydown = (event) => {
      const key = event.key;
      if (key === 'Delete' || key === 'Backspace') {
        event.preventDefault();
        apply('delete');
      } else if (/^Arrow(Up|Down|Left|Right)$/.test(key)) {
        event.preventDefault();
        if (event.altKey) nudge(key, touchOf(note), Math.round(e.vel * 127), apply); else if (key === 'ArrowUp' || key === 'ArrowDown') apply('pitch', e.pitch + (key === 'ArrowUp' ? 1 : -1));
        else apply(event.shiftKey ? 'length' : 'move', key === 'ArrowRight' ? 1 : -1);
      }
    };
    let drag;
    b.onpointerdown = (event) => {
      if (event.button !== 0) return;
      b.setPointerCapture(event.pointerId);
      const bounds = b.getBoundingClientRect(),
        box = grid.getBoundingClientRect();
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        box,
        resize: bounds.width > 16 && bounds.right - event.clientX < 7,
      };
    };
    b.onpointermove = (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x,
        dy = event.clientY - drag.y;
      const vertical = !drag.resize && Math.abs(dy) > Math.abs(dx);
      b.style.translate = (vertical ? 0 : dx) + 'px ' + (vertical ? dy : 0) + 'px';
    };
    b.onpointercancel = b.onlostpointercapture = () => {
      b.style.translate = '';
      drag = null;
    };
    b.onpointerup = (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const {x, y, resize, box} = drag;
      b.style.translate = '';
      drag = null;
      const dx = event.clientX - x,
        dy = event.clientY - y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) return;
      if (!resize && Math.abs(dy) > Math.abs(dx)) {
        const shift = Math.round((-dy * rows) / box.height);
        if (shift) apply('pitch', e.pitch + shift);
      } else if (resize) apply('length', Math.sign(dx));
      else {
        const destination = step.bar + step.at + (dx * count) / box.width;
        const exact = note.steps.reduce(
          (nearest, s, i) =>
            Math.abs(s.bar + s.at - destination) <
            Math.abs(note.steps[nearest].bar + note.steps[nearest].at - destination)
              ? i
              : nearest,
          index,
        );
        if (exact !== index) apply('move', exact - index);
      }
    };
  }
  return !!notes.some((n) => n.step);
}

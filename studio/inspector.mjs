// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {lanes} from '../track/catalog.mjs';
import {selectedClip} from './core.mjs';
import {noteChanges} from './arrangement.mjs';
import {drumSteps, hitEdit, insertAt, pitchName, roll, stepEdit} from './roll.mjs';

const el = (id) => document.getElementById(id);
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
  el('tip').textContent = 'Click to toggle. Shift-click for accents. Drag a hit to move it.';
  for (const id of new Set(['k', 's', 'h', lane])) {
    const row = document.createElement('div');
    row.className = 'hits';
    detail.append(row);
    const name = lanes[id].name;
    const label = button(row, id === 'h' ? 'Hat' : name, 'Select ' + name);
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
    steps.forEach(({word, rest, span, at}, i) => {
      const title = name + ', bar ' + (start + bar + 1) + ', step ' + (i + 1);
      const b = button(line, rest ? '' : word === 'x' ? '•' : word, title);
      b.style.flexGrow = span;
      b.setAttribute('aria-pressed', !rest);
      b.classList.toggle('beat', Math.abs((at * pair[0].track.meter[0]) % 1) < 1e-6);
      if (before && (before[i]?.word !== word || before[i]?.at !== at)) b.classList.add('changed');
      b.dataset.step = i;
      b.dataset.lane = id;
      function edit(action, delta = 0) {
        actions.edit(
          () => hitEdit(clip, bar, i, action, delta),
          target,
          () => {
            detail
              .querySelector('[data-lane="' + id + '"][data-step="' + (i + delta) + '"]')
              ?.focus({preventScroll: true});
          },
        );
      }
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
        if (!suppressClick || e.detail === 0) edit(e.shiftKey ? 'accent' : 'toggle');
        suppressClick = false;
      };
      b.onkeydown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          edit('move', e.key === 'ArrowLeft' ? -1 : 1);
        }
      };
    });
  }
}

function noteControls(note, apply) {
  el('noteActions').hidden = false;
  el('tip').textContent =
    pitchName(note.event.pitch) + (note.events.length > 1 ? ' · Move or resize the chord' : '');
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
    control.disabled = false;
    if (action === 'length' || action === 'move') {
      control.title =
        (action === 'length' ? 'Resize' : 'Move') +
        (note.events.length > 1 ? ' the whole chord' : ' this note');
    }
  }
}

export function drawDetail(pair, take, scope, clip, actions) {
  const detail = el('detail');
  detail.replaceChildren();
  detail.className = '';
  el('noteActions').hidden = true;
  el('beatBar').hidden = true;
  el('noteTools').hidden = detail.hidden = !!scope.crossed;
  if (scope.crossed) return;
  if (scope.lane) return drawKit(detail, pair, take, scope, actions);

  const {start, end, section} = scope;
  const count = end - start,
    p = pair[take],
    s = p.sections[section],
    beats = s.beatsPerBar;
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
  grid.style.setProperty('--row', 100 / rows + '%');
  grid.style.setProperty('--measure', 100 / count + '%');
  grid.style.setProperty('--beat', 100 / count / p.track.meter[0] + '%');
  for (let n = high; n >= low; n--) {
    const key = document.createElement('span');
    const name = pitchName(n);
    key.title = name;
    if (name.length > 2) key.className = 'black';
    if (n % 12 === 0 || (rows < 12 && n === center)) key.textContent = name;
    keys.append(key);
  }
  el('tip').textContent = 'Drag to move or tune. Double-click an empty step to add a note.';
  function mark(e, b) {
    b.style.top = y(e.pitch) * 100 + '%';
    const at = e.beat / beats - start;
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
    const title = pitchName(e.pitch) + ' · bar ' + (1 + Math.floor(e.beat / beats + 1e-6));
    const b = button(grid, '', title);
    b.className = step ? 'edit' : 'fixed';
    if (compare) b.classList.add(diff.added.has(e) ? 'changed' : 'unchanged');
    mark(e, b);
    if (!step) {
      b.title += ' · Use Clip for a tie, upstroke, or anticipated chord';
      b.disabled = true;
      continue;
    }
    b.dataset.index = index;
    b.dataset.voice = voice;
    const apply = (action, value) => {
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
        if (key === 'ArrowUp' || key === 'ArrowDown') apply('pitch', e.pitch + (key === 'ArrowUp' ? 1 : -1));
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

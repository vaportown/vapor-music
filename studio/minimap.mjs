// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {colors} from './arrangement.mjs';

export const timestamp = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

// Both the board and the overview give each bar equal space. Convert to
// seconds inside the chosen bar so a tempo change cannot move the cue.
export function timeAt(grid, fraction) {
  const at = Math.max(0, Math.min(1, fraction)) * grid.bars;
  const bar = Math.min(grid.bars - 1, Math.floor(at));
  return grid.starts[bar] + (at - bar) * (grid.starts[bar + 1] - grid.starts[bar]);
}

export function keyTime(grid, time, key, shift) {
  const step = shift ? 4 : 1;
  const bar = Math.floor(grid.barAt(time));
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return grid.starts[grid.bars - 1];
    case 'ArrowUp':
    case 'ArrowRight':
      return grid.starts[Math.min(grid.bars - 1, bar + step)];
    case 'ArrowDown':
    case 'ArrowLeft':
      return grid.starts[Math.max(0, bar - step)];
  }
}

export function viewport(width, rail, total, left) {
  const span = Math.min(1, Math.max(0, (width - rail) / total));
  return {span, from: Math.min(1 - span, Math.max(0, left / total))};
}

export function createMinimap({begin, preview, commit, cancel}) {
  const el = (id) => document.getElementById(id);
  const map = el('minimap'),
    canvas = el('mapNotes'),
    scroll = el('scroll');
  const head = el('mapHead'),
    view = el('mapView'),
    range = el('mapRange');
  let grid,
    time = 0,
    drag,
    lastBar,
    lastSecond;

  function draw(p, timeline) {
    grid = timeline;
    lastBar = lastSecond = undefined;
    map.setAttribute('aria-valuemax', grid.bars);
    el('duration').textContent = timestamp(p.seconds);
    const ctx = canvas.getContext('2d');
    const {width, height} = canvas;
    const visible = p.parts.filter((v) => !v.hidden);
    const rows = new Map(visible.map((v, i) => [v.index, i]));
    const rowHeight = height / visible.length;
    const x = (seconds) => (grid.barAt(seconds) * width) / grid.bars;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff0e';
    for (const s of p.sections) {
      if (s.index % 2) ctx.fillRect(x(s.start), 0, x(s.end) - x(s.start), height);
    }
    for (const e of p.events) {
      const row = rows.get(e.part);
      if (row === undefined) continue;
      const left = x(e.t);
      ctx.fillStyle = colors[e.part % colors.length];
      ctx.globalAlpha = Math.min(1, 0.45 + e.vel * 0.65);
      ctx.fillRect(
        left,
        row * rowHeight + rowHeight * 0.15,
        Math.max(2, x(e.t + e.d) - left),
        rowHeight * 0.7,
      );
    }
    ctx.globalAlpha = 1;
    sync();
  }

  function sync() {
    if (!grid) return;
    const overlay = el('overlay');
    const {from, span} = viewport(
      scroll.clientWidth,
      overlay.offsetLeft,
      overlay.clientWidth,
      scroll.scrollLeft,
    );
    view.style.left = from * 100 + '%';
    view.style.width = span * 100 + '%';
  }
  function selection(start, end) {
    range.style.left = (start * 100) / grid.bars + '%';
    range.style.width = ((end - start) * 100) / grid.bars + '%';
  }
  function clock(seconds, at) {
    time = seconds;
    const bar = Math.min(grid.bars, Math.floor(at) + 1);
    head.style.left = (at * 100) / grid.bars + '%';
    if (lastBar === bar && lastSecond === Math.floor(seconds)) return;
    lastBar = bar;
    lastSecond = Math.floor(seconds);
    el('elapsed').textContent = timestamp(seconds);
    map.setAttribute('aria-valuenow', bar);
    map.setAttribute('aria-valuetext', 'Bar ' + bar + ' of ' + grid.bars + ', ' + timestamp(seconds));
  }
  function point(event) {
    const rect = map.getBoundingClientRect();
    return timeAt(grid, (event.clientX - rect.left) / rect.width);
  }
  map.onpointerdown = (event) => {
    if (event.button !== 0 || drag) return;
    map.focus({preventScroll: true});
    map.setPointerCapture(event.pointerId);
    drag = {id: event.pointerId, resume: begin()};
    preview(point(event));
  };
  map.onpointermove = (event) => {
    if (drag?.id === event.pointerId) preview(point(event));
  };
  map.onpointerup = (event) => {
    if (drag?.id !== event.pointerId) return;
    const {resume} = drag;
    drag = null;
    commit(point(event), resume);
  };
  map.onlostpointercapture = (event) => {
    if (drag?.id !== event.pointerId) return;
    const {resume} = drag;
    drag = null;
    cancel(resume);
  };
  map.onkeydown = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || drag) return;
    const at = keyTime(grid, time, event.key, event.shiftKey);
    if (at === undefined) return;
    event.preventDefault();
    commit(at);
  };
  scroll.addEventListener('scroll', sync, {passive: true});
  new ResizeObserver(sync).observe(scroll);
  return {draw, clock, selection, sync};
}

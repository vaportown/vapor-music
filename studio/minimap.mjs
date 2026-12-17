// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {colors, noteScale, trackNotes} from './arrangement.mjs';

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

// Studio spaces bars evenly. The DJ deck spaces seconds evenly so a
// tempo change in either view keeps the cursor on the sounding notes.
export function paintNotes(canvas, score, scale, x) {
  const {width, height} = canvas;
  const ctx = canvas.getContext('2d');
  const visible = score.parts.filter((v) => !v.hidden);
  const tracks = trackNotes(score);
  const row = height / visible.length;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff0e';
  for (const s of score.sections) {
    if (s.index % 2) ctx.fillRect(x(s.start), 0, x(s.end) - x(s.start), height);
  }
  for (const [i, part] of visible.entries()) {
    const events = tracks[part.index],
      {y} = noteScale(events);
    const thickness = Math.max(1, Math.round(Math.min(row * 0.4, 2.5 * scale)));
    ctx.fillStyle = colors[part.index % colors.length];
    for (const e of events) {
      const left = x(e.t),
        center = (i + 0.5 + (y(e) - 0.5) * 0.6) * row;
      const length = e.lane
        ? Math.round(1.5 * scale)
        : Math.max(Math.round(2 * scale), x(e.t + e.d) - left - 1);
      ctx.globalAlpha = 0.45 + e.vel * 0.55;
      ctx.fillRect(left, Math.round(center - thickness / 2), Math.max(1, length), thickness);
    }
  }
  ctx.globalAlpha = 1;
}

export function createMinimap({begin, preview, commit, cancel, requested}) {
  const el = (id) => document.getElementById(id);
  const map = el('minimap'),
    canvas = el('mapNotes'),
    scroll = el('scroll');
  const head = el('mapHead'),
    view = el('mapView'),
    range = el('mapRange');
  let grid,
    score,
    owner,
    time = 0,
    drag,
    lastBar,
    lastSecond;

  function draw(p, timeline, take = p) {
    // A project or take switch owns its own transport. A late release
    // cannot seek it or restore the previous playhead on cancellation.
    if (take !== owner) drag = null;
    owner = take;
    grid = timeline;
    lastBar = lastSecond = undefined;
    map.setAttribute('aria-valuemax', grid.bars);
    el('duration').textContent = timestamp(p.seconds);
    score = p;
    paint(true);
    sync();
  }

  // Match physical pixels so one-pixel attacks stay sharp on a Retina
  // display, after a resize, and when opening the agent pane.
  function paint(force = false) {
    if (!score) return;
    const rect = map.getBoundingClientRect(),
      scale = devicePixelRatio;
    const width = Math.round(rect.width * scale),
      height = Math.round(rect.height * scale);
    if (!width || !height || (!force && canvas.width === width && canvas.height === height)) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    paintNotes(canvas, score, scale, (seconds) => Math.round((grid.barAt(seconds) * width) / grid.bars));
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
    if (!grid || event.button !== 0 || drag) return;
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
  map.onpointercancel = map.onlostpointercapture = (event) => {
    if (drag?.id !== event.pointerId) return;
    const {resume} = drag;
    drag = null;
    cancel(resume);
  };
  map.onkeydown = (event) => {
    if (!grid || event.metaKey || event.ctrlKey || event.altKey || drag) return;
    const at = keyTime(grid, requested?.() ?? time, event.key, event.shiftKey);
    if (at === undefined) return;
    event.preventDefault();
    commit(at);
  };
  scroll.addEventListener('scroll', sync, {passive: true});
  const resize = new ResizeObserver(() => {
    paint();
    sync();
  });
  resize.observe(map);
  resize.observe(scroll);
  resize.observe(el('lanes'));
  return {draw, clock, selection, sync};
}

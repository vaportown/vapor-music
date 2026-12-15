// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {lanes as kit} from '../track/catalog.mjs';

export const colors = ['#d9d3c7', '#86bdb6', '#c6adc9', '#e69779', '#95b7d3', '#d1bd8e'];
const el = (id) => document.getElementById(id);
function element(parent, tag, cls, text) {
  const item = document.createElement(tag);
  item.className = cls;
  if (text !== undefined) item.textContent = text;
  parent.append(item);
  return item;
}

// Each instrument has its own register. Use one scale across both takes
// so the unedited notes stay in place when switching between A and B.
export function noteScale(events) {
  if (!events.length) return {y: () => 0.5, lanes: 0};
  if (events[0]?.lane) {
    const pitches = new Map(events.map((e) => [e.lane, e.pitch]));
    const lanes = [...pitches.keys()].sort((a, b) => pitches.get(a) - pitches.get(b) || a.localeCompare(b));
    const row = new Map(
      lanes.map((id, i) => [id, 0.5 + ((lanes.length - 1 - 2 * i) * 0.4) / lanes.length]),
    );
    return {y: (e) => row.get(e.lane), lanes: lanes.length};
  }
  const pitches = events.map((e) => e.pitch);
  const low = Math.min(...pitches),
    high = Math.max(...pitches);
  const middle = (low + high) / 2;
  const step = 0.76 / Math.max(8, high - low);
  return {y: (e) => 0.5 + (middle - e.pitch) * step, lanes: 0};
}

export function trackNotes(p) {
  const groups = p.parts.map(() => []);
  for (const e of p.events) groups[e.part].push(e);
  return groups;
}

// Use one path per velocity band. The coordinates are tenths of a pixel
// at 32 px per bar, with fixed-width strokes at every zoom level.
function drawNotes(line, events, {bars, barAt}, color) {
  if (!events.length) return;
  const {y: height, lanes} = noteScale(events);
  const paths = ['', '', '', '', ''];
  const x = (t) => Math.round(barAt(t) * 320);
  for (const e of events) {
    const left = x(e.t),
      y = Math.round(height(e) * 400);
    const band = Math.min(4, Math.floor(e.vel * 5));
    if (lanes) {
      const half = Math.round(Math.min(60, 122 / lanes) * (0.42 + e.vel * 0.58));
      paths[band] += `M${left} ${y - half}v${2 * half}`;
    } else {
      paths[band] += `M${left} ${y}H${Math.max(left + 34, x(e.t + e.d) - 12)}`;
    }
  }
  // Only numeric coordinates and the fixed palette enter the SVG.
  const strokes = paths
    .map((d, i) => d && `<path d="${d}" opacity="${0.44 + i * 0.14}" vector-effect="non-scaling-stroke"/>`)
    .join('');
  line.innerHTML = `<svg viewBox="0 0 ${bars * 320} 400" preserveAspectRatio="none" aria-hidden="true" stroke="${color}" stroke-width="${lanes ? 1.8 : 3}" fill="none">${strokes}</svg>`;
}

export function drawBoard(p, timeline, actions) {
  const {bars} = timeline,
    lanes = el('lanes');
  lanes.replaceChildren();
  lanes.style.setProperty('--bars', bars);
  function row(label, cls) {
    const row = element(lanes, 'div', 'r');
    element(row, 'div', 'tag', label);
    return element(row, 'div', cls);
  }
  const sections = row('Scene', 'sections');
  for (const s of p.sections) {
    const b = element(sections, 'button', '', s.name);
    b.title = s.name;
    b.style.gridColumn = 'span ' + s.bars;
    b.dataset.scene = s.index;
    b.onclick = () => actions.range(s.startBar, s.startBar + s.bars);
  }
  function drag(row, part) {
    const hit = (e) =>
      Math.min(
        bars - 1,
        Math.max(0, Math.floor(((e.clientX - row.getBoundingClientRect().left) / row.clientWidth) * bars)),
      );
    let gesture;
    row.onpointerdown = (e) => {
      if (e.button !== 0 || gesture) return;
      row.setPointerCapture(e.pointerId);
      gesture = {first: hit(e), id: e.pointerId};
      row.onpointermove(e);
    };
    row.onpointermove = (e) => {
      if (gesture?.id !== e.pointerId) return;
      const last = hit(e);
      if (last === gesture.last) return;
      gesture.last = last;
      highlight(Math.min(gesture.first, last), Math.max(gesture.first, last) + 1, bars);
    };
    row.onpointerup = (e) => {
      if (gesture?.id !== e.pointerId) return;
      const {first} = gesture,
        last = hit(e);
      gesture = null;
      actions.range(Math.min(first, last), Math.max(first, last) + 1, part);
    };
    row.onpointercancel = row.onlostpointercapture = (e) => {
      if (gesture?.id !== e.pointerId) return;
      gesture = null;
      actions.update();
    };
  }
  const time = row('Bar', 'time');
  time.setAttribute('role', 'toolbar');
  time.setAttribute('aria-label', 'Select bars');

  for (let i = 0; i < bars; i++) {
    const b = element(time, 'button', '', i + 1);
    b.setAttribute('aria-label', 'Select bar ' + (i + 1));
    b.onclick = (e) => {
      if (!e.detail) actions.range(i, i + 1);
    };
    b.onkeydown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const next = Math.max(0, Math.min(bars - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
      let anchor = next;
      if (e.shiftKey) {
        const selected = time.querySelectorAll('.in');
        const opposite = selected[0] === b ? selected[selected.length - 1] : selected[0];
        anchor = b.classList.contains('in') ? Number(opposite.textContent) - 1 : i;
      }
      const target = time.children[next];
      target.focus({preventScroll: true});
      const pane = el('scroll'),
        view = pane.getBoundingClientRect(),
        bar = target.getBoundingClientRect();
      const left = view.left + el('overlay').offsetLeft;
      if (bar.left < left) pane.scrollLeft += bar.left - left;
      else if (bar.right > view.right) pane.scrollLeft += bar.right - view.right;
      actions.range(Math.min(anchor, next), Math.max(anchor, next) + 1);
    };
  }
  drag(time);
  const tracks = trackNotes(p);
  for (const v of p.parts) {
    if (v.hidden) continue;
    const index = v.index,
      color = colors[index % colors.length];
    const row = element(lanes, 'div', 'r');
    const b = element(row, 'button', 'track');
    row.style.setProperty('--track-color', color);
    b.dataset.part = v.id;
    b.title = v.id + ' · ' + v.name;
    element(b, 'b', '').style.background = color;
    const label = element(b, 'span', '', v.id);
    element(label, 'small', '', v.name);
    b.onclick = () => actions.part(v.id);
    const line = element(row, 'div', 'notes');
    drawNotes(line, tracks[index], timeline, color);
    drag(line, v.id);
  }
  const overlay = element(lanes, 'div', '');
  overlay.id = 'overlay';
  for (const id of ['sel', 'needle']) element(overlay, 'div', '').id = id;
}

export function highlight(start, end, bars) {
  el('sel').style.left = (start * 100) / bars + '%';
  el('sel').style.width = ((end - start) * 100) / bars + '%';
  document.querySelectorAll('.time button').forEach((b, i) => {
    const selected = i >= start && i < end;
    const tabIndex = i === start ? 0 : -1;
    if (b.tabIndex !== tabIndex) b.tabIndex = tabIndex;
    if (b.classList.contains('in') === selected && b.hasAttribute('aria-pressed')) return;
    b.classList.toggle('in', selected);
    b.setAttribute('aria-pressed', selected);
  });
}

const pitches = ['C', 'Cs', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B'];
const pitch = (n) => pitches[n % 12] + (Math.floor(n / 12) - 1);

// Restrict direct pitch edits to a one-to-one written note and event mapping.
// Chords, aliases, idioms and repeated bars remain editable as clip text.
export function noteTokens(clip, events, bars) {
  if (!clip || clip.split(',').length !== bars || /[*~+xXoU]|D(?![bs]?-?\d)/.test(clip)) return [];
  const tokens = Array.from(clip.matchAll(/[udbsagpnq]*(?:[A-G][bs]?-?\d|[1-9])/g));
  if (events.length !== tokens.length) return [];
  // The renderer sorts by performed time. Lag can swap attacks at a bar edge.
  const order = Array.from(events.keys()).sort((a, b) => events[a].beat - events[b].beat);
  const byEvent = [];
  for (const [i, at] of order.entries()) byEvent[at] = tokens[i];
  return byEvent;
}

export function changeNote(clip, token, nextPitch) {
  if (nextPitch < 12 || nextPitch > 119) throw new RangeError('Choose a pitch from C0 to B8');
  const keep = token[0].match(/^[udbsagpnq]*/)[0].replace(/[udbsn]/g, '');
  return clip.slice(0, token.index) + keep + pitch(nextPitch) + clip.slice(token.index + token[0].length);
}

// Match the written attack. Humanization can move each onset by 11 ms
// and vary touch by ±8% on each take (1.08 / 0.92 < 1.18).
export function noteChanges(before, after) {
  const key = (e) => [e.beat, e.pitch, e.d, e.lane, e.glideFrom, e.ring, e.word].join('/');
  const byNote = new Map(),
    added = new Set(),
    removed = new Set(before);
  for (const e of before) {
    const id = key(e);
    if (!byNote.has(id)) byNote.set(id, []);
    byNote.get(id).push(e);
  }
  for (const e of after) {
    const old = byNote.get(key(e))?.pop();
    if (!old || Math.max(e.vel, old.vel) > Math.min(e.vel, old.vel) * 1.18) added.add(e);
    else removed.delete(old);
  }
  return {added, removed: [...removed]};
}

export function drawDetail(pair, take, scene, part, clip, change) {
  const detail = el('detail');
  detail.replaceChildren();
  const v = pair[0].parts.find((v) => v.id === part);
  const lists = pair.map((p) => p.events.filter((e) => e.part === v.index && e.section === scene.index));
  const events = lists[take],
    tokens = noteTokens(clip, events, scene.bars);
  const {y, lanes} = noteScale(lists.flat());
  const diff = take && noteChanges(lists[0], events);
  const compare = diff && (diff.added.size || diff.removed.length);
  const span = scene.end - scene.start;
  detail.style.backgroundSize =
    100 / scene.bars + '% 100%, ' + 100 / (scene.bars * pair[0].track.meter[0]) + '% 100%';
  function mark(e, kind) {
    const b = element(detail, kind === 'edit' ? 'button' : 'i', kind);
    b.style.top = y(e) * 100 + '%';
    b.style.transform = 'translateY(-50%)';
    b.style.left = Math.max(0, (100 * (e.t - scene.start)) / span) + '%';
    b.style.width = lanes ? '3px' : 'max(4px, calc(' + (100 * e.d) / span + '% - 2px))';
    b.style.height = lanes ? `min(${68 / lanes}%, ${7 + 10 * e.vel}px)` : kind === 'ghost' ? '12px' : '8px';
    if (kind !== 'ghost') {
      b.title = e.lane ? kit[e.lane].name : pitch(e.pitch);
      b.style.opacity = 0.44 + e.vel * 0.56;
      if (compare) b.classList.add(diff.added.has(e) ? 'changed' : 'unchanged');
    }
    return b;
  }
  if (compare) for (const e of diff.removed) mark(e, 'ghost');
  events.forEach((e, i) => {
    const token = tokens[i],
      b = mark(e, token ? 'edit' : 'fixed');
    if (!token) return;
    b.title += ' · Click to raise, Shift-click to lower';
    b.setAttribute(
      'aria-label',
      'Note ' + (i + 1) + ' ' + pitch(e.pitch) + (diff?.added?.has(e) ? ' · Changed' : ''),
    );
    b.onclick = (event) => change(token, e.pitch + (event.shiftKey ? -1 : 1), i);
    b.onkeydown = (event) => {
      if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault();
        change(token, e.pitch + (event.key === 'ArrowUp' ? 1 : -1), i);
      }
    };
  });
  return !!tokens.length;
}

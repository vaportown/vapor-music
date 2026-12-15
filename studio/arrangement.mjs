// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
export const colors = ['#ff946c', '#9acaf9', '#c6a7fb', '#eed18a', '#88decb', '#e5abc9'];
const el = (id) => document.getElementById(id);
function element(parent, tag, cls, text) {
  const item = document.createElement(tag);
  item.className = cls;
  if (text !== undefined) item.textContent = text;
  parent.append(item);
  return item;
}

function notes(p, index, section) {
  return p.events.filter((e) => e.part === index && (section === undefined || e.section === section));
}

export function drawBoard(p, timeline, actions) {
  const {bars, barAt} = timeline,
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
      gesture.a = Math.min(gesture.first, hit(e));
      gesture.b = 1 + Math.max(gesture.first, hit(e));
      highlight(gesture.a, gesture.b, bars);
    };
    row.onpointerup = (e) => {
      if (gesture?.id !== e.pointerId) return;
      const {a, b} = gesture;
      gesture = null;
      actions.range(a, b, part);
    };
    row.onlostpointercapture = () => {
      if (gesture) actions.update();
      gesture = null;
    };
  }
  const time = row('Bar', 'time');
  for (let i = 0; i < bars; i++) {
    const b = element(time, 'button', '', i + 1);
    b.setAttribute('aria-label', 'Select bar ' + (i + 1));
    b.onclick = (e) => {
      if (!e.detail) actions.range(i, i + 1);
    };
  }
  drag(time);
  for (const v of p.parts) {
    if (v.hidden) continue;
    const index = v.index,
      color = colors[index % colors.length];
    const row = element(lanes, 'div', 'r');
    const b = element(row, 'button', 'track');
    b.dataset.part = v.id;
    element(b, 'b', '').style.background = color;
    const label = element(b, 'span', '', v.id);
    element(label, 'small', '', v.name);
    b.onclick = () => actions.part(v.id);
    const line = element(row, 'div', 'notes');
    const events = notes(p, index);
    const pitches = events.map((e) => e.pitch);
    const low = Math.min(...pitches) - 1,
      high = Math.max(...pitches) + 1;
    // Coordinates are numbers from the performance. Score labels use textContent.
    line.innerHTML =
      '<svg viewBox="0 0 1280 50" preserveAspectRatio="none" aria-hidden="true">' +
      events
        .map((e) => {
          const x = (barAt(e.t) * 1280) / bars,
            y = 4 + (38 * (high - e.pitch)) / (high - low);
          return (
            '<rect x="' +
            x +
            '" y="' +
            y +
            '" width="' +
            (e.lane ? 3.5 : Math.max(3, (barAt(e.t + e.d) * 1280) / bars - x - 1)) +
            '" height="4" rx="1.4" fill="' +
            color +
            '" opacity="' +
            Math.min(1, 0.4 + e.vel * 0.8) +
            '"/>'
          );
        })
        .join('') +
      '</svg>';
    drag(line, v.id);
  }
  const overlay = element(lanes, 'div', '');
  overlay.id = 'overlay';
  for (const id of ['sel', 'needle']) element(overlay, 'div', '').id = id;
}

export function highlight(start, end, bars) {
  el('sel').style.left = (start * 100) / bars + '%';
  el('sel').style.width = ((end - start) * 100) / bars + '%';
  document.querySelectorAll('.time button').forEach((b, i) => b.classList.toggle('in', i >= start && i < end));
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

export function drawDetail(pair, take, scene, part, clip, change) {
  const detail = el('detail');
  detail.replaceChildren();
  const v = pair[0].parts.find((v) => v.id === part);
  const lists = pair.map((p) => notes(p, v.index, scene.index));
  const events = lists[take],
    tokens = noteTokens(clip, events, scene.bars);
  const pitches = lists.flat().map((e) => e.pitch);
  const low = Math.min(...pitches) - 1,
    high = Math.max(...pitches) + 1;
  const span = scene.end - scene.start;
  detail.style.backgroundSize =
    100 / scene.bars + '% 100%, ' + 100 / (scene.bars * pair[0].track.meter[0]) + '% 100%';
  function mark(e, kind) {
    const b = element(detail, kind === 'edit' ? 'button' : 'i', kind);
    b.style.top = (88 * (high - e.pitch)) / (high - low) + '%';
    b.style.left = (100 * (e.t - scene.start)) / span + '%';
    b.style.width = 'max(4px, calc(' + (100 * e.d) / span + '% - 2px))';
    return b;
  }
  if (take) for (const e of lists[0]) mark(e, 'ghost');
  events.forEach((e, i) => {
    const token = tokens[i],
      b = mark(e, token ? 'edit' : 'fixed');
    if (!token) return;
    b.title = pitch(e.pitch) + ' · Click to raise, Shift-click to lower';
    b.setAttribute('aria-label', 'Note ' + (i + 1) + ' ' + pitch(e.pitch));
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

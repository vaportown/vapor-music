// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {lanes} from '../track/catalog.mjs';
import {colors} from './arrangement.mjs';
import {selectedClip} from './core.mjs';
import {drumSteps, laneName, pitchName, stepsFor} from './roll.mjs';

// The editor selection can be several scenes away from the playhead.
// Resolve repeats and inherited clips with the same rules as the note editor.
export function scoreBar(p, grid, bar, selected, drum) {
  const scene = p.sections.findLast((s) => s.startBar <= bar);
  const lines = [];
  const sounding = p.parts.map(() => []);
  const first = scene.startBeat + (bar - scene.startBar) * scene.beatsPerBar;
  const hits = p.parts.map(() => new Set());
  for (const e of p.events) {
    if (e.t < grid.starts[bar + 1] && e.t + e.d > grid.starts[bar]) sounding[e.part].push(e);
    if (e.lane && e.beat >= first && e.beat < first + scene.beatsPerBar) hits[e.part].add(e.lane);
  }
  for (const part of p.parts) {
    if (part.hidden || !scene.playing.includes(part.id)) continue;
    // A song can split kick, snare, and hats across separate kits.
    let lane;
    if (part.kind === 'kit') {
      const played = hits[part.index];
      lane = part.id === selected ? drum : (Object.keys(lanes).find((id) => played.has(id)) ?? 'k');
    }
    const clip = selectedClip(p, {
      section: scene.index,
      start: bar,
      end: bar + 1,
      part: part.id,
      lane,
    });
    const steps = lane && clip !== '.' ? drumSteps(clip)[0] : stepsFor(clip);
    lines.push({part, lane, clip, steps, events: sounding[part.index]});
  }
  return {scene, lines};
}

// The printed steps divide a beat evenly. Undo the time shift applied by perform().
export function writtenPhase({swing, meter}, scene, phase) {
  if (swing.amount === 50 || meter[1] === 8) return phase;
  const pairs = scene.beatsPerBar * (swing.grid === 8 ? 1 : 2);
  const at = phase * pairs;
  const fraction = at % 1;
  const split = swing.amount / 100;
  const step = fraction < split ? fraction / split : 1 + (fraction - split) / (1 - split);
  return (Math.floor(at) + step / 2) / pairs;
}

const el = (id) => document.getElementById(id);
function put(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function scoreLine({part, lane, clip, steps, events}) {
  const li = document.createElement('li');
  li.style.setProperty('--voice', colors[part.index % colors.length]);
  const name = document.createElement('b');
  name.textContent = part.id;
  const notes = document.createElement('span');
  const code = document.createElement('code');
  code.title = part.id + (lane ? '.' + lane : '') + ': ' + clip;
  const mark = document.createElement('mark');
  const before = document.createElement('span');
  const after = document.createElement('span');
  code.append(before, mark, after);
  li.append(name, notes, code);
  let last;
  return {
    li,
    read(time, phase, {muted, solo}) {
      const silent = solo ? solo !== part.id : muted.has(part.id);
      const pitches = new Set();
      if (!silent) {
        for (const e of events) {
          if (e.t <= time && time < e.t + e.d) pitches.add(e.lane ? laneName(e.lane) : pitchName(e.pitch));
        }
      }
      const label = silent ? 'Muted' : [...pitches].join('·');
      if (notes.textContent !== label) notes.textContent = notes.title = label;
      const step = steps.findLast((s) => s.at <= phase + 1e-8);
      if (last === step) return;
      last = step;
      before.textContent = (lane ? lane + ': ' : '') + clip.slice(0, step.offset);
      mark.textContent = step.word;
      after.textContent = clip.slice(step.offset + step.word.length);
    },
  };
}

export function createLiveScore(redraw) {
  const desk = el('desk'),
    toggle = el('liveToggle'),
    panel = el('liveScore');
  const lines = el('liveLines');
  let docked,
    shown = true,
    compactShown = false;
  let source, bar, lane, selected, scene, rows;
  function display() {
    const open = docked ? shown : compactShown;
    toggle.setAttribute('aria-expanded', open);
    panel.hidden = !open;
    bar = undefined;
    redraw();
  }
  toggle.onclick = () => {
    if (docked) shown = !shown;
    else compactShown = !compactShown;
    display();
    el('review').scrollTop = 0;
  };
  // A session can change the editor width without resizing the window.
  new ResizeObserver(([{contentRect}]) => {
    const wide = contentRect.width >= 980;
    if (wide !== docked) {
      docked = wide;
      desk.classList.toggle('scoreDocked', wide);
      display();
    }
  }).observe(desk);
  return (p, grid, time, at, monitor) => {
    const next = Math.min(grid.bars - 1, Math.floor(at));
    const {beat} = monitor;
    put(el('liveMeter'), panel.hidden ? next + 1 + '.' + beat : 'Beat ' + beat);
    if (panel.hidden) return;
    if (p !== source || next !== bar || lane !== monitor.drum || selected !== monitor.part) {
      const result = scoreBar(p, grid, next, monitor.part, monitor.drum);
      selected = monitor.part;
      source = p;
      bar = next;
      lane = monitor.drum;
      if (scene !== result.scene) lines.scrollTop = 0;
      scene = result.scene;
      put(el('liveScene'), scene.name);
      put(el('liveBar'), 'Bar ' + (bar - scene.startBar + 1) + '/' + scene.bars);
      put(el('liveCue'), scene.into ? 'into:' + scene.into : '');
      rows = result.lines.map(scoreLine);
      lines.replaceChildren(...rows.map((row) => row.li));
    }
    const chord = scene.chords.find((c) => time < c.end) ?? scene.chords.at(-1);
    put(el('liveChord'), chord.symbol === chord.name ? chord.name : chord.symbol + ' → ' + chord.name);
    const phase = writtenPhase(p.track, scene, at - bar);
    for (const row of rows) row.read(time, phase, monitor);
  };
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {sceneTime, writtenBar} from '../track/pulse.mjs';
import {lanes} from '../track/catalog.mjs';
import {colors} from './arrangement.mjs';
import {selectedClip} from './core.mjs';
import {sceneTitle} from './labels.mjs';
import {drumSteps, laneName, pitchName, stepsFor} from './roll.mjs';

// The editor selection can be several scenes away from the playhead.
// Resolve repeats and inherited clips with the same rules as the note editor.
export function scoreBar(p, bar, selected, drum) {
  const scene = p.sections.findLast((s) => s.startBar <= bar);
  const lines = [];
  const sounding = p.parts.map(() => []);
  const offset = (bar - scene.startBar) * scene.beatsPerBar;
  const first = scene.startBeat + offset;
  const played = (beat) => sceneTime(beat, scene, p.track);
  const start = played(offset),
    end = played(offset + scene.beatsPerBar);
  const hits = p.parts.map(() => new Set());
  for (const e of p.events) {
    if (e.t < end && e.t + e.d > start) sounding[e.part].push(e);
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

export function writtenPosition(p, time) {
  const scene = p.sections.findLast((s) => s.start <= time) ?? p.sections[0];
  const {bar: relative, phase} = writtenBar(time, scene, p.track);
  const bar = scene.startBar + relative;
  const beat = Math.floor(phase * scene.meter[0]) + 1;
  const chord = scene.chords.find((c) => time < c.end - 1e-9) ?? scene.chords.at(-1);
  return {bar, phase, beat, chord};
}

// Stamp the same output frame as the visible bar. A discarded take can
// still be reaching the device after its shortcut belongs to another score.
export function feedbackCue(audio, pair) {
  const {time, view} = audio.display;
  const p = view?.performance ?? pair[audio.take];
  return {projectId:view?.projectId, take: pair.indexOf(p), title: p.track.title || 'Untitled', time, bar: writtenPosition(p, time).bar + 1};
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
  // Opening a terminal replaces the prompt column. Its space can
  // keep the score under the instruments, even with a narrower desk.
  const composer = el('composer');
  const layout = new ResizeObserver(() => {
    const wide = desk.clientWidth >= (composer.getClientRects().length ? 980 : 730);
    if (wide !== docked) {
      docked = wide;
      desk.classList.toggle('scoreDocked', wide);
      display();
    }
  });
  layout.observe(desk);
  layout.observe(composer);
  return (p, time, {bar: next, phase, beat, chord}, monitor) => {
    put(el('liveMeter'), panel.hidden ? next + 1 + '.' + beat : 'Beat ' + beat);
    if (panel.hidden) return;
    if (p !== source || next !== bar || lane !== monitor.drum || selected !== monitor.part) {
      const result = scoreBar(p, next, monitor.part, monitor.drum);
      selected = monitor.part;
      source = p;
      bar = next;
      lane = monitor.drum;
      if (scene !== result.scene) lines.scrollTop = 0;
      scene = result.scene;
      put(el('liveScene'), sceneTitle(p.track, scene.name));
      put(el('liveBar'), 'Bar ' + (bar - scene.startBar + 1) + '/' + scene.bars);
      put(el('liveCue'), scene.into ? 'into:' + scene.into : '');
      rows = result.lines.map(scoreLine);
      lines.replaceChildren(...rows.map((row) => row.li));
    }
    put(el('liveChord'), chord.symbol === chord.name ? chord.name : chord.symbol + ' → ' + chord.name);
    for (const row of rows) row.read(time, phase, monitor);
  };
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {barAtBeat} from '../track/pulse.mjs';
import {drawNotes, noteScale} from './arrangement.mjs';
import {barLabel} from './decisions.mjs';
import {prepareReview} from './live-revision.mjs';

const el = (id) => document.getElementById(id);

// Choose the row by the written bar. Draw by sounding time, including
// groove and player timing. The two buttons always share a pitch scale.
function reviewNotes(performance) {
  const parts = new Map();
  for (const note of performance.events) {
    const id = performance.parts[note.part].id + (note.lane ? '.' + note.lane : '');
    const bar = Math.floor(barAtBeat(performance.sections[note.section], note.beat + 1e-6));
    if (!parts.has(id)) parts.set(id, []);
    (parts.get(id)[bar] ??= []).push(note);
  }
  return (id, bar) => parts.get(id)?.slice(bar.start, bar.end).flat() ?? [];
}

// No edits to the workspace until the player chooses Keep. Keep the
// proposal object, not its shortcut, while another reply may arrive.
export function reviewOverlap(project, option, name, {commit, listen, cancel, grid, left, right}) {
  const {rows:choices,choose} = prepareReview(project,option,left,right);
  const partial = !option.edits && !option.sound && !option.conflicts;
  const grouped = choices.some(c => c.end > c.start + 1);
  const selected = new Set(choices.filter(c => c.key && !c.conflict).map(c => c.key));
  const list = el('reviewBars');
  const dialog = el('overlap');
  const text = el('reviewText');
  text.hidden = !!option.sound;
  text.setAttribute('aria-pressed', false);
  list.classList.remove('scoreText');
  text.onclick = () => text.setAttribute('aria-pressed', list.classList.toggle('scoreText'));
  const notesA = !option.sound && reviewNotes(left);
  const notesB = !option.sound && reviewNotes(right);
  const error = el('overlapError');
  const restore = el('restorePicks');
  restore.hidden = true;
  const rows = [];
  const filter = el('reviewVoice');
  el('overlapScope').hidden = !!option.edits;
  filter.hidden = !option.edits;
  filter.replaceChildren(new Option('All parts · ' + barLabel(option.scope), ''));
  const labels = new Set();
  for (const choice of choices) {
    if (!choice.label || labels.has(choice.label)) continue;
    filter.add(new Option(choice.name + ' · ' + choice.label, choice.label));
    labels.add(choice.label);
  }
  const visible = () => rows.filter(r=>!r.row.hidden);
  list.replaceChildren();
  list.classList.toggle('arrangement', !!(option.edits || option.sound));
  el('reviewTitle').textContent = option.sound ? 'Choose sound' : option.edits ? 'Choose parts' : partial ? 'Pick bars' : 'Choose shared bars';
  error.textContent = '';
  el('reviewIncoming').hidden = true;
  el('overlapScope').textContent =
    (option.edits ? option.edits.length + ' parts' : option.scope.part) + (option.sound && option.scope.lane ? ' · Entire kit' : '') + ' · ' + barLabel(option.scope);
  el('overlapHint').textContent = partial
    ? 'Pick A or ' + name + ' for each row. Hear Selection to play your choices.' +
      (grouped ? ' Ties and glides stay together.' : '')
    : option.sound
    ? 'Choose A or ' + name + ' for each control. Hear Selection to try the mix.' +
      (choices.some(c => c.conflict) ? ' Where both sides changed, A starts selected.' : '')
    : option.edits
    ? 'Choose A or ' + name + ' for each change. Hear Selection to check them together.' +
      (option.conflicts ? ' Where both sides changed, A starts selected.' : '')
    : grouped
      ? 'Choose one version of each linked phrase. Ties, glides, and pitch frames stay together.'
      : 'Both takes changed these bars. Choose the notes to keep. The other bars already include edits from both sides.';
  el('useAllB').textContent = 'All ' + name;
  el('listenB').textContent = name;
  el('listenB').setAttribute('aria-label', 'Hear ' + name);
  const modes = ['listenA', 'listenB', 'listenSelection'];
  let mode = 'listenB', blend, lastPicks;
  const selection = () => blend === undefined ? (blend = choose(selected)) : blend;
  function highlight(valid = true) {
    for (const id of modes) el(id).setAttribute('aria-pressed', valid && id === mode);
  }
  function failed(failure) {
    const stale = mode === 'listenSelection' && lastPicks && (
      lastPicks.size !== selected.size || [...selected].some(key => !lastPicks.has(key))
    );
    if (stale) highlight(false);
    restore.hidden = !stale;
    error.textContent = failure.message.replace(/([^.?!])$/, '$1.') +
      (stale ? ' The previous mix stays loaded.' : '');
  }
  function hear(id, play, from) {
    try {
      const mix =
        id === 'listenA'
          ? project
          : id === 'listenB'
            ? option.project
            : (selection()?.project ?? project);
      const shown = visible();
      // Rows are listed by part. Start at the earliest bar among the picks,
      // or among every row when comparing whole takes.
      const picked = id === 'listenSelection' ? shown.filter(r => selected.has(r.start)) : [];
      const earliest = Math.min(...(picked.length ? picked : shown).map(r => r.bar.start));
      listen(mix, from ?? earliest, play, from !== undefined);
      mode = id;
      if (id === 'listenSelection') lastPicks = new Set(selected);
      restore.hidden = true;
      highlight();
      error.textContent = '';
    } catch (failure) {
      // Leave the draft available for another pick. Never light up a
      // rejected combination as if it had replaced the sounding mix.
      failed(failure);
    }
  }
  for (const id of modes) el(id).onclick = () => hear(id, true);
  dialog.onkeydown = (event) => {
    if (event.target === filter || event.key.toLowerCase() !== 'p' || event.metaKey || event.ctrlKey || event.altKey || event.repeat)
      return;
    event.preventDefault();
    el('reviewPlay').click();
  };
  highlight();
  const pick = (start, useB) => {
    if (useB) selected.add(start);
    else selected.delete(start);
    update();
  };
  function update(changed = true) {
    for (const {row,bar,start,a,b} of rows) {
      row.hidden = !!filter.value && bar.label !== filter.value;
      a.setAttribute('aria-pressed', !selected.has(start));
      b.setAttribute('aria-pressed', selected.has(start));
    }
    const shown = visible();
    el('useAllA').disabled = shown.every(r=>!selected.has(r.start));
    el('useAllB').disabled = shown.every(r=>selected.has(r.start));
    for (const side of ['A','B']) el('useAll' + side).title =
      'Use ' + (side === 'B' ? name : side) + ' for ' + (option.sound ? 'all controls' : option.edits ? filter.value || 'all parts' : 'all rows');
    if (!changed) return;
    blend = undefined;
    error.textContent = '';
    if (mode === 'listenSelection') hear(mode, false);
  }
  function cell(row, key, clip, bar, useB, preview) {
    const button = document.createElement('button');
    const notes = document.createElement('span');
    button.type = 'button';
    button.append(key, notes);
    notes.textContent = clip;
    if (preview) {
      const roll = document.createElement('span');
      button.title = key + ' · ' + clip;
      notes.className = 'reviewNotation';
      roll.className = 'reviewRoll';
      roll.setAttribute('aria-hidden', true);
      const events = useB ? preview.b : preview.a;
      if (!events.length) roll.textContent = 'Rest';
      else drawNotes(roll, events, preview, 'currentColor', preview.scale);
      button.append(roll);
    }
    button.setAttribute('aria-label', [bar.name, bar.label, barLabel(bar), key, clip].filter(Boolean).join(', '));
    button.onclick = () => pick(bar.key ?? bar.start, useB);
    row.append(button);
    return button;
  }
  for (const bar of choices) {
    const row = document.createElement('div');
    const label = document.createElement('b');
    row.dataset.start = bar.start;
    row.dataset.end = bar.end;
    row.classList.toggle('changedBoth', !!bar.conflict);
    if (bar.label || option.sound) {
      const voice = document.createElement('span');
      voice.textContent = bar.name;
      label.append(voice);
      if (bar.label) label.append(bar.label + ' · ');
    }
    if (!option.sound) label.append(barLabel(bar));
    if (bar.conflict) label.append(option.sound ? 'Both changed' : ' · both');
    if (option.sound) row.append(label);
    else {
      const cue = document.createElement('button');
      cue.type = 'button';
      cue.className = 'hearBar';
      cue.title = 'Play from ' + barLabel(bar).toLowerCase();
      cue.setAttribute('aria-label', [cue.title, bar.name, bar.label, bar.conflict && 'both changed'].filter(Boolean).join(', '));
      cue.onclick = () => hear(mode, true, bar.start);
      cue.append(label);
      row.append(cue);
    }
    let preview;
    if (!option.sound) {
      const id = bar.label ?? option.scope.part + (option.scope.lane ? '.' + option.scope.lane : '');
      const a = notesA(id,bar), b = notesB(id,bar);
      const bars = bar.end - bar.start;
      row.style.setProperty('--length', bars);
      preview = {
        a, b, bars, scale:noteScale([...a,...b]),
        barAt:t => Math.max(0, Math.min(bars, grid.barAt(t) - bar.start)),
      };
    }
    const a = cell(row, 'A', bar.a, bar, false, preview);
    const b = cell(row, name, bar.b, bar, true, preview);
    rows.push({row,bar,start: bar.key ?? bar.start, a, b});
    list.append(row);
  }
  filter.onchange = () => {
    list.scrollTop = 0;
    update(false);
  };
  el('useAllA').onclick = () => {
    for (const {start} of visible()) selected.delete(start);
    update();
  };
  el('useAllB').onclick = () => {
    for (const {start} of visible()) selected.add(start);
    update();
  };
  restore.onclick = () => {
    if (!lastPicks) return;
    selected.clear();
    for (const key of lastPicks) selected.add(key);
    update();
    el('listenSelection').focus();
  };
  el('mergeTake').onclick = () => {
    try {
      const choice = selection();
      if (!choice) {
        error.textContent = option.sound
          ? 'This selection matches A. Choose a different setting or cancel to keep comparing.'
          : 'This selection matches A. Choose a different bar or cancel to keep comparing.';
        return;
      }
      commit(choice.project);
      dialog.close();
    } catch (failure) {
      failed(failure);
    }
  };
  dialog.onclose = () => {
    cancel();
    for (const id of modes) el(id).onclick = null;
    filter.onchange = dialog.onkeydown = text.onclick = restore.onclick = null;
    list.replaceChildren();
    el('useAllA').onclick = el('useAllB').onclick = el('mergeTake').onclick = dialog.onclose = null;
  };
  update();
  dialog.showModal();
}

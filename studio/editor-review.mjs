// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {barLabel} from './decisions.mjs';
import {resolve, reviewBars} from './live-revision.mjs';

const el = (id) => document.getElementById(id);

// No edits to the workspace until the player chooses Keep. Keep the
// proposal object, not its shortcut, while another reply may arrive.
export function reviewOverlap(project, option, name, {commit, listen, cancel}) {
  const choices = reviewBars(project, option);
  const selected = new Set(choices.filter(c => c.key && !c.conflict).map(c => c.key));
  const list = el('reviewBars');
  const dialog = el('overlap');
  const error = el('overlapError');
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
  el('reviewTitle').textContent = option.sound ? 'Choose sound' : option.edits ? 'Choose parts' : 'Choose shared bars';
  error.textContent = '';
  el('reviewIncoming').hidden = true;
  el('overlapScope').textContent =
    (option.edits ? option.edits.length + ' parts' : option.scope.part) + (option.sound && option.scope.lane ? ' · Entire kit' : '') + ' · ' + barLabel(option.scope);
  el('overlapHint').textContent = option.sound
    ? 'Choose A or ' + name + ' for each control. Hear Selection to try the mix.' +
      (choices.some(c => c.conflict) ? ' Where both sides changed, A starts selected.' : '')
    : option.edits
    ? 'Choose A or ' + name + ' for each change. Hear Selection to check them together.' +
      (option.conflicts ? ' Where both sides changed, A starts selected.' : '')
    : choices.length === 1 && choices[0].end - choices[0].start > 1
      ? 'These takes use different pitch frames. Choose one version for the whole clip.'
      : 'Both takes changed these bars. Choose the notes to keep. The other bars already include edits from both sides.';
  el('useAllB').textContent = 'All ' + name;
  el('listenB').textContent = name;
  el('listenB').setAttribute('aria-label', 'Hear ' + name);
  const modes = ['listenA', 'listenB', 'listenSelection'];
  let mode = 'listenB';
  function highlight() {
    for (const id of modes) el(id).setAttribute('aria-pressed', id === mode);
  }
  function hear(id, play) {
    try {
      const mix =
        id === 'listenA'
          ? project
          : id === 'listenB'
            ? option.project
            : (resolve(project, option, selected)?.project ?? project);
      listen(mix, Math.min(...visible().map(r=>r.bar.start)), play);
      mode = id;
      highlight();
      error.textContent = '';
    } catch (failure) {
      error.textContent = failure.message;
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
      'Use ' + (side === 'B' ? name : side) + ' for ' + (option.sound ? 'all controls' : filter.value || 'all parts');
    if (!changed) return;
    error.textContent = '';
    if (mode === 'listenSelection') hear(mode, false);
  }
  function cell(row, key, clip, bar, useB) {
    const button = document.createElement('button');
    const notes = document.createElement('span');
    button.type = 'button';
    button.append(key, notes);
    notes.textContent = clip;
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
    row.append(label);
    const a = cell(row, 'A', bar.a, bar, false);
    const b = cell(row, name, bar.b, bar, true);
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
  el('mergeTake').onclick = () => {
    try {
      const choice = resolve(project, option, selected);
      if (!choice) {
        error.textContent = option.sound
          ? 'This selection matches A. Choose a different setting or cancel to keep comparing.'
          : 'This selection matches A. Choose a different bar or cancel to keep comparing.';
        return;
      }
      commit(choice.project);
      dialog.close();
    } catch (failure) {
      error.textContent = failure.message;
    }
  };
  dialog.onclose = () => {
    cancel();
    for (const id of modes) el(id).onclick = null;
    filter.onchange = dialog.onkeydown = null;
    list.replaceChildren();
    el('useAllA').onclick = el('useAllB').onclick = el('mergeTake').onclick = dialog.onclose = null;
  };
  update();
  dialog.showModal();
}

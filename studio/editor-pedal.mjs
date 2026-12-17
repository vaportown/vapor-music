// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {hasDampers} from '../track/pedal.mjs';
import {replacePedal, selectedPedal} from './core.mjs';

const el = id => document.getElementById(id);

export function drawPedal(p, scope, apply) {
  const lane = el('pedalLane'), bars = el('pedalBars'), panel = el('pedalEditor');
  if (panel.matches(':popover-open')) panel.hidePopover();
  const rows = !scope.crossed && selectedPedal(p, scope);
  lane.hidden = !rows;
  bars.replaceChildren();
  if (!rows) return;

  const selector = el('pedalBar'), steps = el('pedalSteps');
  const all = el('repeatPedal'), link = el('linkPianos');
  const choose = i => {
    selector.selectedIndex = i;
    steps.value = rows[i];
    steps.select();
  };
  const focus = i => {
    const button = el('pedalBars').children[i];
    if (button) button.focus({preventScroll:true});
  };
  const edit = (i, button) => {
    selector.replaceChildren();
    rows.forEach((_, n) => selector.add(new Option('Bar ' + (scope.start + n + 1), n)));
    all.parentElement.hidden = rows.length === 1;
    link.parentElement.hidden = p.parts.filter(v => !v.hidden && hasDampers(v.inst)).length < 2;
    link.checked = all.checked = false;
    el('pedalError').textContent = '';
    panel.showPopover();
    const box = button.getBoundingClientRect();
    panel.style.left = Math.max(6, Math.min(box.x, innerWidth - panel.offsetWidth - 6)) + 'px';
    const inside = box.top > panel.offsetHeight + 12 ? box.top - panel.offsetHeight - 6 : box.bottom + 6;
    panel.style.top = Math.max(6, Math.min(inside, innerHeight - panel.offsetHeight - 6)) + 'px';
    steps.focus({preventScroll:true});
    choose(i);
  };
  rows.forEach((row, i) => {
    const bar = document.createElement('button');
    bar.title = 'Bar ' + (scope.start + i + 1) + ' · Pedal ' + (row === '0' ? 'up' : row === '9' ? 'down' : row);
    bar.setAttribute('aria-label', bar.title);
    bar.setAttribute('aria-controls', panel.id);
    for (const n of row) {
      const mark = document.createElement('i');
      mark.style.height = (1 + Number(n) * 1.45) + 'px';
      bar.append(mark);
    }
    bar.onclick = () => edit(i, bar);
    bars.append(bar);
  });
  el('editPedal').onclick = e => edit(0, e.currentTarget);
  selector.onchange = () => choose(selector.selectedIndex);
  el('closePedal').onclick = () => { panel.hidePopover(); focus(selector.selectedIndex); };
  el('pedalPresets').onclick = e => {
    const row = e.target.dataset.row;
    if (row) { steps.value = row; steps.focus(); steps.select(); }
  };
  panel.onsubmit = event => {
    event.preventDefault();
    const i = selector.selectedIndex;
    const start = scope.start + i;
    const range = all.checked ? scope : {...scope, start, end:start + 1};
    try {
      const row = steps.value, together = link.checked;
      apply(text => replacePedal(text, range, row, together));
      if (panel.matches(':popover-open')) panel.hidePopover();
      focus(i);
    } catch (error) {
      el('pedalError').textContent = error.message;
    }
  };
}

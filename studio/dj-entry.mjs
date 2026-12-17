// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {highlightFor, listeningSet} from '../examples/listening.mjs';
import {mixNames} from '../track/entry.mjs';
import {timeline} from './transport.mjs';
import {paintNotes} from './minimap.mjs';

// A handoff or queue edit can replace a track between pointerdown and
// change. Keep the gesture with its original track until release.
export function deckSlider(input, owner, {preview, commit, restore}) {
  let pointer, drag, canceled;
  const active = () => Boolean(drag && drag===owner() && !input.disabled);
  const reset = () => { pointer = drag = undefined; canceled = false; };
  input.onpointerdown = () => { reset(); pointer = owner(); };
  input.onkeydown = () => { if (canceled) reset(); };
  input.oninput = () => {
    if (canceled) return restore();
    drag ??= pointer ?? owner();
    if (active()) preview(+input.value);
    else restore();
  };
  input.onchange = () => {
    const apply = active();
    drag = undefined;
    if (apply) commit(+input.value);
    else restore();
  };
  input.onpointerup = () => { pointer = undefined; canceled = false; };
  input.onpointercancel = input.onblur = () => {
    // A native range can keep sending input after a mix disables it.
    canceled = Boolean(pointer);
    drag = undefined;
    restore();
  };
  return {active,reset};
}

// A bar on this rail is always the same width. The main deck follows
// elapsed seconds. Their clocks meet at the chosen incoming downbeat.
export function entryControls({el, select, restore}) {
  const bar = el('Bar'), entry = el('Entry'), method = el('Method');
  const canvas = el('IncomingNotes');
  let score, grid, slot;
  for (const [id,label] of Object.entries(mixNames)) method.add(new Option(label,id));

  function draw() {
    if (!score) return;
    const scale = devicePixelRatio;
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    if (canvas.width && canvas.height)
      paintNotes(canvas, score, scale, t=>Math.round(canvas.width * grid.barAt(t) / grid.bars));
  }

  const title = n => 'Bar ' + n + ' · ' + score.sections.findLast(s=>s.startBar<n).name;
  function point(n) {
    const x = 100 * (n - 1) / grid.bars + '%';
    el('Before').style.width = el('Cursor').style.left = x;
    bar.setAttribute('aria-valuetext',title(n));
  }
  function show(n) {
    const item = entry.querySelector('[data-custom]');
    item?.remove();
    if (n && ![...entry.options].some(o=>o.value===String(n))) {
      const option = new Option(title(n), n);
      option.dataset.custom = '';
      entry.add(option);
    }
    entry.value = n ? String(n) : '';
  }

  function update(desk) {
    const next = desk.queue[0];
    el('Incoming').hidden = !next;
    slot = next;
    if (score!==desk.candidate) {
      score = desk.candidate;
      if (!score) return;
      grid = timeline(score);
      bar.max = grid.bars;
      entry.replaceChildren(new Option('Auto',''));
      const song = listeningSet.find(s=>s.a===next.score);
      if (song) {
        const n = highlightFor(song,score).bar;
        entry.add(new Option('Highlight · bar ' + n,'highlight'));
      }
      for (const s of score.sections) entry.add(new Option(title(s.startBar+1),s.startBar+1));
      draw();
    }
    if (!next) return;
    bar.disabled = entry.disabled = method.disabled = desk.mixing;
    if (drag.active()) return;
    method.value = next.mix ?? 'auto';
    const n = next.bar ?? 1 + Math.round(grid.barAt(desk.incomingAt));
    entry.options[0].text = next.bar ? 'Auto' : 'Auto · bar ' + n;
    bar.value = n;
    point(n);
    show(next.bar);
  }

  const drag = deckSlider(bar, ()=>slot, {
    preview(n) { point(n); show(n); },
    commit:n=>select({bar:n, mix:slot.mix}), restore,
  });
  // A native menu can deliver its choice after a queue revision.
  function choice(input, apply) {
    let opened;
    input.onpointerdown = input.onkeydown = () => { opened = slot; };
    input.onchange = () => {
      const current = slot && !input.disabled && (!opened || opened===slot);
      opened = undefined;
      if (current) apply();
      else restore();
    };
    return () => { opened = undefined; };
  }
  const resetEntry = choice(entry, () => select({
    bar:entry.value==='highlight' ? 'highlight' : Number(entry.value) || undefined, mix:slot.mix,
  }));
  const resetMethod = choice(method, () => select({bar:slot.bar, mix:method.value}));
  function reset() {
    drag.reset();
    resetEntry();
    resetMethod();
    slot = score = grid = undefined;
  }
  return {update,draw,reset};
}

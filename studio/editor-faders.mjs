// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mixRange} from './decisions.mjs';

const el = (id) => document.getElementById(id);
const panLabel = (value) => (value ? (value < 0 ? 'L ' : 'R ') + Math.abs(value) : 'C');

export function installFaders(audio, apply, report, step) {
  let drag, frame, selected, hover;
  const controls = [
    {word: 'vol', input: el('level'), output: el('gain'), label: (value) => value + ' dB'},
    {word: 'pan', input: el('balance'), output: el('pan'), label: panLabel},
  ];
  function display({word, input, output, label}, value) {
    const text = label(value);
    output.textContent = text;
    input.setAttribute(
      'aria-valuetext',
      word === 'pan' ? (value === 0 ? 'Center' : Math.abs(value) + (value < 0 ? ' left' : ' right')) : text,
    );
    const percent = (v) => Math.max(0, Math.min(100, (100 * (v - input.min)) / (input.max - input.min || 1)));
    input.style.setProperty('--from', percent(Math.min(0, value)) + '%');
    input.style.setProperty('--to', percent(Math.max(0, value)) + '%');
  }
  function finish(commit) {
    if (!drag) return;
    cancelAnimationFrame(frame);
    const {control, start, delta} = drag;
    drag = null;
    // A native range keeps sending input after Escape until pointer-up.
    // Ignore the rest of the canceled drag, even outside the control.
    control.canceled = !commit;
    try {
      if (commit && delta) apply(control.word, delta);
    } catch (error) {
      report(error);
    } finally {
      audio.endMix();
      if (control.range === start) {
        control.input.value = start.at;
        display(control, start.at);
      }
    }
  }
  function leave() {
    clearTimeout(hover);
    audio.cancelPrime();
  }
  function interrupt() {
    leave();
    // Pressing the thumb at its current value sends no input. A take
    // switch, Escape, or blur can invalidate it before the first move.
    for (const control of controls) if (control.pressed) control.canceled = true;
    finish(false);
  }
  window.addEventListener('blur', interrupt);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interrupt();
  });
  for (const [id, delta] of [['raise', 1], ['lower', -1]]) {
    const button = el(id);
    button.onpointerenter = event => {
      if (event.pointerType !== 'mouse' || !audio.playing || drag || button.disabled) return;
      clearTimeout(hover);
      hover = setTimeout(() => {
        if (!button.matches(':hover') || button.disabled || !audio.playing || drag) return;
        try {
          const text = step(delta);
          if (text) audio.primeStep(text);
        } catch {
          // Only a deliberate click reports a rejected edit.
          return leave();
        }
        hover = setTimeout(leave, 1800);
      }, 70);
    };
    button.onpointerleave = leave;
  }
  for (const control of controls) {
    const {input, word} = control;
    input.onpointerenter = () => {
      if (!audio.playing || drag) return;
      // Skip the warm-up when a pointer moves across the controls.
      const until = performance.now() + 1800;
      function warm() {
        if (drag || !input.matches(':hover') || performance.now() > until) return leave();
        audio.primeMix({part: selected.index, word});
        hover = setTimeout(warm, 40);
      }
      hover = setTimeout(warm, 50);
    };
    input.onpointerleave = leave;
    input.onpointerdown = () => {
      control.canceled = false;
      control.pressed = true;
    };
    input.onpointerup = () => {
      control.pressed = false;
      if (drag?.control === control && !drag.delta) finish(false);
    };
    input.oninput = () => {
      if (control.canceled) {
        input.value = control.range.at;
        return;
      }
      if (drag?.control !== control) finish(false);
      clearTimeout(hover);
      const delta = input.valueAsNumber - control.range.at;
      const first = !drag;
      drag = {control, start: control.range, delta};
      display(control, input.valueAsNumber);
      cancelAnimationFrame(frame);
      const preview = () => audio.previewMix({part: selected.index, word, delta});
      if (first && input.matches(':hover')) preview();
      else frame = requestAnimationFrame(preview);
    };
    input.onchange = () => {
      // Chromium sends change before blur and can keep the slider active
      // when another window takes focus.
      if (drag?.control === control) finish(!control.pressed || (document.hasFocus() && document.activeElement === input));
    };
    input.onpointercancel = input.onblur = () => {
      if (control.pressed) control.canceled = true;
      control.pressed = false;
      if (drag?.control === control) finish(false);
    };
    input.onkeydown = (event) => {
      if (!control.pressed && event.key !== 'Escape') control.canceled = false;
      if (event.key === 'Escape' && (control.pressed || drag)) {
        event.preventDefault();
        interrupt();
      }
    };
  }
  return (p, part) => {
    if (selected?.p !== p || selected.id !== part.id) interrupt();
    else if (drag) return;
    selected = {p, id: part.id, index: part.index};
    for (const control of controls) {
      const {word, input} = control;
      const {at, min, max} = (control.range = mixRange(p, part.id, word));
      input.min = min;
      input.max = max;
      input.disabled = min === max;
      input.value = at;
      display(control, at);
      if (word === 'vol') {
        el('lower').disabled = at <= min;
        el('raise').disabled = at >= max;
      }
    }
  };
}

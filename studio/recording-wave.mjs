// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


function context(canvas) {
  const scale = Math.min(3, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  return {ctx, w, h};
}

// Collapse the whole recording to the visible columns at this window size.
// Draw the play cursor independently so animation doesn't rescan the peaks.
function drawWave(canvas, {overview, seconds}, range) {
  const view = context(canvas);
  if (!view) return;
  const {ctx, w, h} = view;
  const start = range ? range.from * w / seconds : 0, end = range ? range.to * w / seconds : 0;
  if (range) {
    ctx.fillStyle = '#34231e';
    ctx.fillRect(start, 0, end - start, h);
  }
  const bins = overview.length / 2;
  let peak = .001;
  for (const value of overview) peak = Math.max(peak, Math.abs(value));
  const gain = (h - 8) / (2 * peak);
  for (let x = 0; x < w; ++x) {
    let down = 0, up = 0;
    for (let i = 2 * Math.floor(x * bins / w); i < 2 * Math.ceil((x + 1) * bins / w); i += 2) {
      down = Math.min(down, overview[i]);
      up = Math.max(up, overview[i+1]);
    }
    ctx.fillStyle = x < start || x >= end ? '#6d6b68' : '#ffac8e';
    ctx.fillRect(x, h / 2 - gain * up, 1, Math.max(1, gain * (up - down)));
  }
  if (!range) return;
  ctx.fillStyle = '#ff895e';
  for (const x of [start, end - 2]) ctx.fillRect(x, 0, 2, h);
  ctx.fillRect(start, 0, 7, 8);
  ctx.fillRect(end - 7, h - 8, 7, 8);
}

function drawNotes(canvas, notes, seconds) {
  const view = context(canvas);
  if (!view) return;
  const {ctx, w, h} = view;
  const kit = !!notes[0].lane;
  const y = n => kit ? ['k','s','h','o'].indexOf(n.lane) : n.pitch;
  let low = Infinity, high = -Infinity;
  for (const n of notes) {
    low = Math.min(low, y(n));
    high = Math.max(high, y(n));
  }
  const line = (h - 10) / (high - low + 1);
  const height = Math.min(8, Math.max(2, line * .7));
  for (const note of notes) {
    ctx.fillStyle = '#ff996e';
    ctx.globalAlpha = .3 + .7 * note.velocity / 127;
    const top = 5 + (high - y(note) + .5) * line - height / 2;
    ctx.fillRect(w * note.start / seconds, top, Math.max(2, w * (note.end - note.start) / seconds), height);
  }
}

export function recordingWave(wave, roll, state, change) {
  let drag;
  function redraw() {
    const {recording, range, take} = state();
    if (!recording) return;
    drawWave(wave, recording, range);
    if (range && take) drawNotes(roll, take.notes, range.to - range.from);
  }
  const observer = new ResizeObserver(redraw);
  observer.observe(wave);
  observer.observe(roll);

  function at(event, seconds) {
    const rect = wave.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * seconds;
  }
  wave.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    const {recording,range} = state();
    if (!recording) return;
    const {seconds} = recording;
    const start = at(event, seconds);
    const near = 12 * seconds / wave.clientWidth;
    let anchor = start;
    if (range && Math.abs(start - range.from) <= near && Math.abs(start - range.from) < Math.abs(start - range.to))
      anchor = range.to;
    else if (range && Math.abs(start - range.to) <= near) anchor = range.from;
    drag = {id:event.pointerId, anchor, recording};
    wave.setPointerCapture(drag.id);
  };
  wave.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.recording !== state().recording) return;
    const point = at(event, drag.recording.seconds);
    if (Math.abs(point - drag.anchor) * drag.recording.rate >= 1)
      change(Math.min(point, drag.anchor), Math.max(point, drag.anchor));
  };
  function endDrag() {
    if (drag && wave.hasPointerCapture(drag.id)) wave.releasePointerCapture(drag.id);
    drag = null;
  }
  wave.onlostpointercapture = event => {
    if (drag?.id === event.pointerId) drag = null;
  };
  return {redraw, endDrag};
}

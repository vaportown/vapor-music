// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Step strings. A clip is bars separated by `,`. A bar divides evenly into its
// steps, or first into `_`-separated groups (usually beats) that each divide
// evenly into their own steps, so `x-x-_xxx_x-x-_x---` puts a triplet on beat
// two without a finer grid anywhere else. `-` holds the previous note and `.`
// is silence. Any number of steps is valid: four steps are quarter notes,
// twelve are triplet eighths.

const prefixes = new Set(['u', 'd', 'b', 's', 'a', 'g', 'p', 'n', 'q', 'v', 'e', 'l']);

// Fixed widths keep v0823 (degree three) unambiguous. These belong
// to a single finger of a chord. The following step stays on the grid.
export function articulation(note) {
  const touch = note.velocity == null ? (note.accent ? 'a' : '') + (note.ghost ? 'g' : '')
    : 'v' + String(note.velocity).padStart(3, '0');
  const shift = note.offset ? (note.offset < 0 ? 'e' : 'l') + String(Math.abs(note.offset)).padStart(2, '0') : '';
  return touch + shift + (note.glide ? 'p' : '') + (note.short ? 'q' : '');
}

function readTouch(c, text, i, note, warn) {
  if (c === 'v') {
    const value = text.slice(i, i + 3);
    if (note.velocity != null || !/^\d{3}$/.test(value) || +value < 1 || +value > 127)
      warn?.('Write one velocity from v001 to v127 before a note');
    else note.velocity = +value;
    if (/^\d{3}$/.test(value)) i += 3;
  } else {
    const value = text.slice(i, i + 2);
    if (note.offset != null || !/^\d{2}$/.test(value))
      warn?.('Write one timing mark in milliseconds, such as e12 or l08');
    else note.offset = (c === 'e' ? -1 : 1) * +value;
    if (/^\d{2}$/.test(value)) i += 2;
  }
  return i;
}

function readNote(text, at, warn) {
  const note = {octave: 0, alter: 0, accent: false, ghost: false, glide: false, next: false, short: false};
  let i = at;
  while (i < text.length && prefixes.has(text[i])) {
    const c = text[i++];
    if (c === 'u') note.octave++;
    else if (c === 'd') note.octave--;
    else if (c === 'b') note.alter--;
    else if (c === 's') note.alter++;
    else if (c === 'a') note.accent = true;
    else if (c === 'g') note.ghost = true;
    else if (c === 'p') note.glide = true;
    else if (c === 'n') note.next = true;
    else if (c === 'q') note.short = true;
    else i = readTouch(c, text, i, note, warn);
  }
  const c = text[i];
  if (note.velocity != null && (note.accent || note.ghost || c === 'o' || c === 'X'))
    warn?.('Use one velocity, accent, or ghost for each note');
  if (c >= '1' && c <= '9') return [{...note, degree: Number(c)}, i + 1];
  if (c === 'x' || c === 'X' || c === 'o') return [{...note, all: true, accent: note.accent || c === 'X', ghost: note.ghost || c === 'o'}, i + 1];
  const absolute = /^([A-G][bs]?)(-?\d)/.exec(text.slice(i, i + 4));
  if (absolute) return [{...note, name: absolute[1], register: Number(absolute[2])}, i + absolute[0].length];
  if (c === 'D' || c === 'U') return [{...note, all: true, strum: c === 'D' ? 1 : -1}, i + 1];
  return [null, i + 1];
}

function pitchedSteps(text, warn, written) {
  const steps = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '-') { steps.push({hold: true}); i++; continue; }
    if (c === '.') { steps.push({rest: true}); i++; continue; }
    const notes = [];
    for (;;) {
      const [note, next] = readNote(text, i, warn);
      if (note && written) note.written = text.slice(i,next);
      i = next;
      if (note) notes.push(note);
      else { warn?.('Skipped “' + text[next - 1] + '” in a clip'); break; }
      if (text[i] === '+') { i++; continue; }
      break;
    }
    if (notes.length) steps.push({notes});
  }
  return steps;
}

function drumSteps(text, warn, written) {
  const steps = [];
  let i = 0;
  while (i < text.length) {
    const at = i;
    const step = {};
    while (text[i] === 'v' || text[i] === 'e' || text[i] === 'l') {
      const c = text[i++];
      i = readTouch(c, text, i, step, warn);
    }
    const c = text[i++];
    if (c === '.' || c === '-' || c == null) {
      if (step.offset != null || step.velocity != null) warn?.('Put timing and velocity before a drum hit');
      if (c == null) break;
      step.rest = true;
    } else if (c === 'x') step.level = .74;
    else if (c === 'X') step.level = 1;
    else if (c === 'o') step.level = .36;
    else if (c >= '1' && c <= '9') step.level = .16 + .105 * (c - 1);
    else if (c === 'r' || c === 't') { step.level = .7; step.roll = c === 'r' ? 2 : 3; }
    else if (c === 'f') { step.level = .8; step.flam = true; }
    else { warn?.('Skipped “' + c + '” in a drum lane'); continue; }
    if (step.velocity != null && !step.rest && !'xrtf'.includes(c))
      warn?.('Use one drum velocity, accent, ghost, or level per hit');
    if (written) step.written = text.slice(at, i);
    steps.push(step);
  }
  return steps;
}

/**
 * Bars are separated by `,`; a bar followed by `*N` plays N times in a row
 * (`x---*3,x-x-` is three bars of x--- and one of x-x-).
 */
export function splitBars(text) {
  const bars = [];
  for (const bar of text.split(',')) {
    const m = /^(.*)\*(\d{1,2})$/.exec(bar);
    if (m && +m[2] >= 1) for (let i = 0; i < +m[2]; i++) bars.push(m[1]);
    else bars.push(bar);
  }
  return bars;
}

/**
 * Tokenise a clip. Each returned bar is a list of {at, span, ...step} where
 * `at` and `span` are fractions of the bar.
 */
export function readClip(text, kind = 'pitched', warn, written = false) {
  let frame = null, body = text;
  if (kind === 'pitched' && /^[KRV]/.test(body)) { frame = body[0]; body = body.slice(1); }
  const read = kind === 'drum' ? drumSteps : pitchedSteps;
  const bars = splitBars(body).map(barText => {
    const groups = barText.split('_');
    const placed = [];
    groups.forEach((group, g) => {
      const steps = read(group, warn, written);
      const count = Math.max(1, steps.length);
      if (!steps.length) steps.push({rest: true});
      steps.forEach((step, s) => placed.push({...step, at: (g + s / count) / groups.length, span: 1 / count / groups.length}));
    });
    return placed;
  });
  return {frame, bars};
}

/** Chords: bars by `,`, several chords in a bar by `.`, `-` keeps the previous chord. */
export function readChords(text) {
  return splitBars(text).map(bar => {
    const slots = bar.split('.').filter(Boolean);
    return (slots.length ? slots : ['-']).map((symbol, i, all) => ({symbol, at: i / all.length, span: 1 / all.length}));
  });
}

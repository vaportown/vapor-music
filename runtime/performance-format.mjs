// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {currentEdition} from './edition.mjs';
import {instruments, toneAvailable, voices} from './performance.mjs';
import {validBend, checkEnvironment, checkGrain, checkPhraseAutomation} from './texture-gestures.mjs';

function whole(n, low, high) { return Number.isInteger(n) && n >= low && n <= high; }
function finite(n, low, high) { return Number.isFinite(n) && n >= low && n <= high; }
const pairs = (data, valid) => Array.isArray(data) && data.every(pair =>
  Array.isArray(pair) && pair.length === 2 && valid(...pair));

function checkBar(bar, index) {
  const bad = detail => { throw new TypeError(`Bar ${index + 1} has invalid ${detail}`); };
  if (!bar || typeof bar !== 'object') bad('data');
  if (bar.edition !== undefined && !whole(bar.edition, 1, currentEdition)) bad('musical edition');
  if (!whole(bar.number, 0, Number.MAX_SAFE_INTEGER) || !whole(bar.movement, 1, Number.MAX_SAFE_INTEGER) ||
      !whole(bar.position, 0, Number.MAX_SAFE_INTEGER) || typeof bar.title !== 'string' ||
      typeof bar.dance !== 'string' || typeof bar.keyLabel !== 'string') bad('measure metadata');
  if (!bar.key || !whole(bar.key.pc, 0, 11) || typeof bar.key.minor !== 'boolean') bad('key');
  if (!Array.isArray(bar.meter) || bar.meter.length !== 2 ||
      !whole(bar.meter[0], 1, 32) || ![1, 2, 4, 8, 16, 32].includes(bar.meter[1]) ||
      bar.beats !== bar.meter[0] * 4 / bar.meter[1] || !finite(bar.qpm, 4, 1000)) bad('meter or tempo');
  if (!Array.isArray(bar.palette) || bar.palette.length > voices.length ||
      bar.palette.some(id => id !== null && (!whole(id, 0, instruments.length - 1) || !toneAvailable(id, bar.edition ?? 1)))) bad('palette');
  if (bar.pedals !== undefined && (!pairs(bar.pedals, (at, depth) => finite(at, 0, bar.beats) && whole(depth, 0, 127)) ||
      (bar.pedals.length && bar.palette.length <= 7))) bad('piano pedal events');
  if (!Array.isArray(bar.notes)) bad('notes');
  checkEnvironment(bar.environment, bar.edition, bar.beats);
  for (const n of bar.notes) {
    if (!n || !whole(n.voice, 0, voices.length - 1) || !whole(n.tone, 0, instruments.length - 1) ||
        !whole(n.pitch, 0, 127) || !whole(n.velocity, 1, 127) || !finite(n.at, 0, bar.beats) ||
        !Number.isFinite(n.length) || n.length <= 0 || n.at + n.length > bar.beats + 1e-8) bad('performed note');
    if (bar.palette[n.voice] !== n.tone) bad('instrument assignment for voice ' + n.voice);
    checkGrain(n.grain, bar.edition);
    checkPhraseAutomation(n, bar.edition ?? 1);
    if (!validBend(n.bend, bar.edition)) bad('pitch bend');
    if (n.taps !== undefined && (!Array.isArray(n.taps) || n.taps.some(t =>
      !Array.isArray(t) || (t.length !== 3 && t.length !== 4) || !t.every(Number.isFinite) ||
      t[0] <= 0 || t[1] < 0 || !finite(t[2], -1, 1)))) bad('echo taps');
    if (n.midiProgram !== undefined && !whole(n.midiProgram, 0, 127)) bad('MIDI program');
  }
}

/** Capture a detached JSON representation, including all optional performance gestures. */
export function createPerformance(bars) {
  if (!Array.isArray(bars)) throw new TypeError('A performance needs an array of bars');
  const saved = JSON.parse(JSON.stringify(bars));
  saved.forEach(checkBar);
  return {format: 'vapor-music', version: 1, bars: saved};
}

export function readPerformance(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (data?.format !== 'vapor-music' || data.version !== 1)
    throw new RangeError('Unknown Vapor Music performance format or version');
  return createPerformance(data.bars);
}

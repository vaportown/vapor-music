// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, sine, tau} from '../dsp.mjs';
import {tunedPitch} from '../acoustic-tuning.mjs';

// Only the Node entry points register a renderer. The browser has no takes,
// decoder, or bank loader. Older scores keep their pitch, rhythm, and slides.
const banks = new WeakMap();
let serial = 0;
export function registerBank(words, render) {
  const key = Object.freeze({words: Object.freeze(words)});
  banks.set(key, {render, id: ++serial});
  return key;
}

function local(key) {
  const bank = banks.get(key);
  if (!bank) throw new TypeError('Load a local bank with createVoiceBank() in Node.js');
  return bank;
}

export const bankId = key => key == null ? 0 : local(key).id;

function guide(patch, note, rate) {
  const size = Math.max(1, Math.round(note.dur * rate)), out = new Float32Array(size);
  const glide = Math.min(size * .85, (patch.glide ?? 0) * rate);
  const shift = note.glideFrom == null ? 0 : note.glideFrom - note.pitch;
  const overtone = .18 * 2 ** ((patch.formant ?? 0) / 12);
  let phase = 0;
  for (let i = 0; i < size; i++) {
    const slide = i < glide ? shift * (1 - i / glide) ** 2 : 0;
    const y = Math.max(0, 2 * i / size - 1);
    const bend = (patch.bend ?? 0) * y * y * (3 - 2 * y);
    const vibrato = (patch.vib ?? 0) * .01 * sine(i * 5.6 / rate) * clamp(i / rate * 4 - .35, 0, 1);
    const hz = Math.min(rate * .45, note.hz * 2 ** ((slide + bend + vibrato) / 12));
    out[i] = sine(phase) + (hz * 2 < rate * .45 ? overtone * sine(phase * 2) : 0);
    phase += hz / rate;
  }
  return out;
}

export function render(patch, note, rate) {
  if (patch.tuning) note = {...note, pitch: tunedPitch(patch, note.pitch)};
  const bank = note.voiceBank == null ? null : local(note.voiceBank);
  const out = bank?.render(patch, note, rate) ?? guide(patch, note, rate);
  const size = out.length, flip = patch.flip ?? 0;
  // Keep both ends at zero when reversing a note or retriggering it.
  const fade = Math.min(size * .2, rate * .004);
  let energy = 0, dc = 0;
  const follow = 1 - Math.exp(-tau * 52 / rate);
  for (let i = 0; i < size; i++) {
    dc += follow * (out[i] - dc);
    out[i] = (out[i] - dc) * Math.min(1, i / fade, (size - 1 - i) / (2 * fade));
    energy += out[i] * out[i];
  }
  const gain = note.vel * Math.min(4, .18 / Math.sqrt(energy / size + 1e-9));
  for (let i = 0, j = size - 1; i <= j; i++, j--) {
    const a = out[i], b = out[j];
    out[i] = (a + (b - a) * flip) * gain;
    out[j] = (b + (a - b) * flip) * gain;
  }
  return out;
}

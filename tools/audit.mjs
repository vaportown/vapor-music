#!/usr/bin/env node
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// One held note from every instrument, measured: where its energy sits, how bright it is, how it decays.
import {instruments} from '../track/catalog.mjs';
import {patches, renderNote} from '../audio/patches.mjs';
import {balance, stats} from '../audio/meter.mjs';
const rate = 44100, only = process.argv[2];
for (const inst of instruments) {
  if (only && inst.family !== only && inst.id !== only) continue;
  const pitch = inst.kind === 'kit' ? 36 : inst.center ?? 60;
  const out = renderNote(patches[inst.id], {pitch, hz: 440 * 2 ** ((pitch - 69) / 12), vel: .8, dur: 1, seed: 7, lane: 'k'}, rate);
  const [L, R] = Array.isArray(out) ? out : [out, out];
  const b = balance(L, R, rate), s = stats(L, R, rate);
  const rms = (from, to) => { let sum = 0; for (let i = Math.round(from * rate); i < Math.min(L.length, Math.round(to * rate)); i++) sum += L[i] * L[i]; return 10 * Math.log10(Math.max(1e-12, sum / ((to - from) * rate))); };
  const f = v => String(Math.round(v)).padStart(4);
  console.log(inst.family.padEnd(8), inst.id.padEnd(12), 'hz', String(Math.round(440 * 2 ** ((pitch - 69) / 12))).padStart(5), '|', Object.entries(b).map(([k, v]) => k.slice(0, 3) + f(v)).join(' '),
    '| at .05s', f(rms(0, .1)), '.5s', f(rms(.45, .55)), '1.2s', f(rms(1.15, 1.25)), '| width', f(s.width), 'len', (L.length / rate).toFixed(1));
}

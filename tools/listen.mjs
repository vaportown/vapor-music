#!/usr/bin/env node
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Render a score and print what a mixing engineer would look at first.
//   node tools/listen.mjs <url-or-path> [--wav out.wav] [--png out.png] [--stems] [--from s] [--to s]
import {writeFileSync} from 'node:fs';
import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {renderAll} from '../audio/mixer.mjs';
import {encodeWav} from '../audio/wav.mjs';
import {report, spectrogram} from '../audio/meter.mjs';
import {spectrogramPng} from './png.mjs';

const args = process.argv.slice(2), flag = name => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1] ?? true; };
const performance_ = perform(parseTrack(args[0]));
for (const warning of performance_.warnings) console.log('warning:', warning);
const started = Date.now();
const cache = new Map(), mix = renderAll(performance_, {cache});
console.log(`${performance_.track.title || 'Untitled'}: ${performance_.seconds.toFixed(1)} s, ${performance_.events.length} notes, rendered in ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log('sections:', performance_.sections.map(s => `${s.name}(${s.bars})`).join(' '));
const line = (name, r) => console.log(name.padEnd(10), `${String(r.lufs).padStart(6)} LUFS  peak ${String(r.peakDb).padStart(5)}  crest ${String(r.crest).padStart(4)}  width ${String(r.width).padStart(5)}  ` +
  Object.entries(r.bands).map(([k, v]) => `${k} ${String(v).padStart(5)}`).join('  ') + (r.clipped ? `  CLIPPED ${r.clipped}` : '') + (r.finite ? '' : '  NOT FINITE'));
line('mix', report(mix.left, mix.right, mix.rate));
if (flag('stems')) for (const part of mix.renderer.parts) {
  const stem = renderAll(performance_, {cache, solo: part.index});
  line(part.id, report(stem.left, stem.right, stem.rate));
  if (flag('stems') === 'v') console.log('   target', part.target, 'estimated', part.loudness?.toFixed(1), 'gain dB', (20 * Math.log10(part.gain)).toFixed(1));
}
const from = Math.round(Number(flag('from') ?? 0) * mix.rate), to = flag('to') ? Math.round(Number(flag('to')) * mix.rate) : mix.left.length;
if (flag('wav')) writeFileSync(flag('wav'), encodeWav(mix.left.subarray(from, to), mix.right.subarray(from, to), mix.rate));
if (flag('png')) writeFileSync(flag('png'), spectrogramPng(spectrogram(mix.left.subarray(from, to), mix.right.subarray(from, to), mix.rate)));

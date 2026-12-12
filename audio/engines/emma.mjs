// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, tau} from '../dsp.mjs';
import {bank} from './emma-bank.mjs';

// Speech is analysed once, offline. The package carries mono syllables and
// the sample index of each glottal pulse, with no runtime model or fetch.
const sourceRate = 24000;
const store = new WeakMap();
let serial = 0;

/** An immutable set of local additions to the stock voice. Accept data only. */
export function createVoiceBank(data) {
  if (data?.version !== 1 || data?.voice !== 'bf_emma' || data?.rate !== sourceRate
      || typeof data.samples !== 'object' || !data.samples || Array.isArray(data.samples))
    throw new RangeError('Use a version 1 bf_emma bank at 24 kHz');
  const words = Object.keys(data.samples);
  if (!words.length || words.length > 96) throw new RangeError('A bank takes 1 to 96 syllables');
  const samples = new Map();
  for (const name of words) {
    const {pcm, pulses} = data.samples[name] ?? {};
    if (!/^[a-z]{1,24}$/.test(name) || typeof pcm !== 'string' || pcm.length < 1600 || pcm.length > 64000
      || pcm.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(pcm) || !Array.isArray(pulses)
      || pulses.length < 6 || pulses.length > 1400) throw new RangeError('Invalid vocal sample');
    const length = pcm.length / 4 * 3 - (pcm.endsWith('==') ? 2 : pcm.endsWith('=') ? 1 : 0);
    for (let i = 0; i < pulses.length; i++) {
      const t = pulses[i], gap = t - pulses[i - 1];
      if (!Number.isInteger(t) || t < 0 || t >= length || (i && (gap < 32 || gap > 380)))
        throw new RangeError('Invalid pitch marks for ' + name);
    }
    samples.set(name, {pcm, pulses: [...pulses]});
  }
  const result = Object.freeze({words: Object.freeze(words)});
  store.set(result, {samples, id: ++serial});
  return result;
}

const stock = createVoiceBank(bank);
export const emmaWords = stock.words;

// A cache key must distinguish two versions of the same word across renders.
export function bankId(voiceBank) {
  if (voiceBank == null) return 0;
  const entry = store.get(voiceBank);
  if (!entry) throw new TypeError('Load the vocal bank with createVoiceBank()');
  return entry.id;
}

function sampleFor(word, voiceBank) {
  const samples = store.get(stock).samples;
  const source = store.get(voiceBank)?.samples.get(word) ?? samples.get(word) ?? samples.get('oh');
  if (!source.x) {
    const bytes = atob(source.pcm);
    const x = new Float32Array(bytes.length);
    for (let i = 0; i < x.length; i++) {
      const q = bytes.charCodeAt(i) - 128;
      x[i] = Math.sign(q) * (2 ** (8 * Math.abs(q) / 127) - 1) / 255;
    }
    source.x = x;
  }
  return source;
}

function read(x, t) {
  const i = Math.floor(t);
  return i < 0 || i >= x.length - 1 ? 0 : x[i] + (x[i + 1] - x[i]) * (t - i);
}

// A pitched grain is centred on one closure. Its neighbours meet under a
// raised cosine. The spacing of the grains sets F0. Reading each grain
// faster or slower shifts the vocal tract resonances independently.
export function render(patch, note, rate) {
  const {x, pulses} = sampleFor(note.word, note.voiceBank);
  const size = Math.max(1, Math.round(note.dur * rate)), out = new Float32Array(size);
  const first = pulses[0], last = pulses.at(-1), scale = sourceRate / rate;
  const onset = Math.min(first / scale, .085 * rate, size * .26);
  const coda = Math.min((x.length - last) / scale, .098 * rate, size * .28);
  const end = size - coda, body = end - onset;
  const pitch = note.hz, glide = Math.min(body * .85, (patch.glide ?? 0) * rate);
  const shift = note.glideFrom == null ? 0 : note.glideFrom - note.pitch;
  const flip = patch.flip ?? 0, bend = patch.bend ?? 0, vib = (patch.vib ?? 0) * .01;
  const formant = 2 ** ((patch.formant ?? 0) / 12);
  const overlap = Math.min(body * .18, rate * .008);
  // Keep unvoiced edges out of the pitch shifter. Short chops take the
  // beginning of the attack and the release burst nearest the vowel.
  const skipped = Math.max(0, first - onset * scale);
  for (let i = 0; i < onset + overlap; i++) {
    const cross = clamp(i / Math.max(1, onset) * 4 - 1.5, 0, 1);
    const a = read(x, i * scale), b = read(x, i * scale + skipped);
    out[i] = (a + (b - a) * cross) * clamp((onset + overlap - i) / (2 * overlap), 0, 1);
  }
  for (let i = Math.ceil(end - overlap); i < size; i++) {
    const cross = clamp((i - end) / Math.max(1, coda) * 5 - 1, 0, 1);
    const a = read(x, last + (i - end) * scale), b = read(x, x.length - (size - i) * scale);
    out[i] = (a + (b - a) * cross) * clamp((i - end + overlap) / (2 * overlap), 0, 1);
  }
  // Vowel attack and diphthong release keep their movement on long sustains.
  const edge = Math.min(body * .32, .09 * rate);
  let mark = 0;
  for (let center = onset - overlap; center < end + overlap + rate / 65;) {
    const t = center - onset, u = clamp(t / body, 0, 1);
    const f = t < edge ? .32 * t / edge : t > body - edge ? 1 - .32 * (body - t) / edge
      : .32 + .36 * (t - edge) / (body - 2 * edge);
    const target = first + clamp(f, 0, 1) * (last - first);
    while (mark + 1 < pulses.length && pulses[mark] + pulses[mark + 1] < 2 * target) mark++;
    const pulse = pulses[mark];
    const period = (pulses[mark + 1] ?? pulse) - (pulses[mark - 1] ?? pulse);
    const width = period / (mark && mark < pulses.length - 1 ? 2 : 1);
    const slide = glide ? shift * (1 - clamp(t / glide, 0, 1)) ** 2 : 0;
    const y = Math.max(0, 2 * u - 1);
    const move = slide + bend * y * y * (3 - 2 * y) + vib * Math.sin(t * tau * 5.6 / rate) * clamp(t / rate * 4 - .35, 0, 1);
    const hz = clamp(pitch * 2 ** (move / 12), 65, 1400);
    const step = rate / hz;
    // Raise the resonances gently on high notes so the fundamental does
    // not climb out of the first vowel resonance.
    const stride = scale * formant * clamp((hz / 420) ** .38, 1, 1.48);
    const radius = width / stride;
    const gain = Math.min(1.45, Math.sqrt(step / radius));
    const lo = Math.max(0, Math.ceil(center - radius)), hi = Math.min(size, Math.ceil(center + radius));
    for (let i = lo; i < hi; i++) {
      const d = i - center;
      const envelope = clamp((Math.min(i - onset, end - i) + overlap) / (2 * overlap), 0, 1);
      const window = .5 + .5 * Math.cos(Math.PI * d / radius);
      out[i] += read(x, pulse + d * stride) * window * envelope * gain;
    }
    center += step;
  }
  // Match loudness across vowels, including soprano notes whose harmonics
  // fall between formants. Smooth both ends before reversing or retriggering.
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

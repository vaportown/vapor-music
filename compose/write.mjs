// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Small tools shared by the writers: turning placed notes into clip text,
// Euclidean rhythms, and squeezing repeated bars out of a clip.

/** Steps of a bar from placed notes [{at, len, tok}] on a grid. Overlaps are cut at the next onset. */
export function barText(notes, grid) {
  const sorted = notes.filter(n => n.at >= 0 && n.at < grid).sort((a, b) => a.at - b.at);
  if (!sorted.length) return '.';
  let out = '', step = 0;
  for (let i = 0; i < sorted.length; i++) {
    const note = sorted[i], next = sorted[i + 1]?.at ?? grid;
    if (note.at < step) continue;
    out += '.'.repeat(note.at - step);
    const len = Math.max(1, Math.min(note.len ?? 1, next - note.at));
    out += note.tok + '-'.repeat(len - 1);
    step = note.at + len;
  }
  out += '.'.repeat(Math.max(0, grid - step));
  return /^\.+$/.test(out) ? '.' : out;
}

/** A drum lane bar from levels per step: 0 rest, or a character (x X o 1–9 r t f). */
export function laneText(cells) {
  const text = cells.map(c => c || '.').join('');
  return /^\.+$/.test(text) ? '.' : text;
}

/** Join bars, dropping a repeat of the whole: `a,b,a,b` is written `a,b`. A clip repeats to fill its scene. */
export function joinBars(bars) {
  for (const period of [1, 2, 4]) {
    if (bars.length % period || bars.length === period) continue;
    if (bars.every((bar, i) => bar === bars[i % period])) return bars.slice(0, period).join(',');
  }
  // Runs of the same bar are written once with a count: x---*3.
  const out = [];
  for (let i = 0; i < bars.length;) {
    let n = 1;
    while (bars[i + n] === bars[i] && n < 99) n++;
    out.push(n > 1 ? bars[i] + '*' + n : bars[i]);
    i += n;
  }
  return out.join(',');
}

/** Euclidean rhythm: k hits spread as evenly as possible over n steps, rotated. */
export function euclid(k, n, rotate = 0) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.floor((i * k) / n) !== Math.floor(((i - 1) * k) / n) || i === 0 && k > 0);
  const r = ((rotate % n) + n) % n;
  return [...out.slice(n - r), ...out.slice(0, n - r)];
}

/** A seeded random source with helpers. */
export function rng(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    let t = (state = (state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.pick = list => list[Math.floor(next() * list.length)];
  next.range = ([lo, hi]) => Math.round(lo + next() * (hi - lo));
  next.chance = p => next() < p;
  next.weighted = entries => {
    let total = 0;
    for (const [, weight] of entries) total += weight;
    let x = next() * total;
    for (const [value, weight] of entries) if ((x -= weight) <= 0) return value;
    return entries.at(-1)[0];
  };
  next.fork = salt => rng(Math.imul((state ^ salt) >>> 0, 2654435761) + salt);
  return next;
}

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const mod = (n, m) => ((n % m) + m) % m;

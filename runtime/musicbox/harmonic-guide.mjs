// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mod} from './forms.mjs';

// Roots, basses and fingers are semitones from the key. The bass supplies
// roots omitted from a shell voicing. An upper finger can stay put while
// the bass changes the function of its note.
function chord(degree, root, quality, hand, role, extra) {
  return {degree, root, quality, hand, role, ...extra};
}
function tonal(key, form, span, level) {
  const third = key.minor ? 3 : 4, sixth = key.minor ? 8 : 9;
  const left = span - form.local;
  if (left > 1 && left <= (level ? 4 : 3)) {
    if (level && left > 2) return chord(4, 7, 'sus4', [7, 12, 14], 'Suspended dominant');
    return chord(4, 7, '', level ? [7, 11, 14] : [7, 11], 'Dominant');
  }
  if ((level || form.section % 2) && left > (level ? 4 : 3) && left <= (level ? 8 : 6))
    return chord(3, 5, key.minor ? 'm' : '', level ? [0, 5, sixth] : [0, 5], 'Subdominant');
  if (level && form.section % 2 && left > 8)
    return chord(5, sixth, key.minor ? '' : 'm', [sixth, 12, 12 + third], 'Relative triad');
  return chord(0, 0, key.minor ? 'm' : '', level ? [0, third, 7] : [0, 7], 'Tonic pedal');
}
function middle(m, form, span) {
  const {key, harmony} = m, third = key.minor ? 3 : 4, sixth = key.minor ? 8 : 9;
  const left = span - form.local, atRest = form.local < Math.max(8, Math.floor(span * .52));
  if (harmony.language === 'Modal jazz') {
    const field = key.minor ? [0, 2, 3, 5, 7, 9, 10] : [0, 2, 4, 5, 7, 9, 10];
    if (left > 2 && left <= 6) return chord(0, 0, key.minor ? 'm6' : '6',
      [third, 7, 9], 'Sixth over pedal', {scale: field});
    return chord(0, 0, key.minor ? 'm7' : '7', [third, 7, 10], 'Tonic vamp', {scale: field});
  }
  if (harmony.language === 'Impressionist') {
    if (!atRest && left > 2) return chord(3, 5, key.minor ? 'm7' : 'maj7',
      [0, key.minor ? 3 : 4, sixth], 'Upper structure over pedal', {bass: 0, bassDegree: 0});
    return chord(0, 0, key.minor ? 'm(add9)' : 'add9', [2, third, 7], 'Added ninth over pedal');
  }
  if (harmony.language === 'Romantic') {
    if (left < 2 || atRest) return chord(0, 0, key.minor ? 'm' : '', [0, third, 7], 'Tonic pedal');
    if (left <= 3) return chord(4, 7, '', [7, 11, 14], 'Dominant');
    if (left <= 6) return chord(3, 5, 'm', [0, 5, 8], 'Borrowed minor subdominant', {bass: 8, bassDegree: 5});
    return chord(3, 5, '', [0, 5, 9], 'Subdominant in first inversion', {bass: 9, bassDegree: 5});
  }
  if (left === 1) return chord(0, 0, key.minor ? 'm' : '', [third, 7, 12], 'Cadential arrival');
  if (left === 2) return chord(4, 7, '7sus4', [2, 5, 11], '4–3 suspension', {suspension: [12, 11]});
  if (left <= 4) return chord(1, 2, key.minor ? 'ø7' : 'm7', [2, 5, 12], 'Preparation');
  if (!atRest && left <= 8) return chord(3, 5, key.minor ? 'm' : '', [0, 5, sixth], 'Predominant');
  return chord(0, 0, key.minor ? 'm' : '', [0, third, 7], 'Tonic pedal');
}
export function guideSonority(m, form, level, write) {
  const span = m.design.sectionBars;
  if (level < 2) return tonal(m.key, form, span, level);
  if (level === 2) return middle(m, form, span);

  // A richer vocabulary can still sit on one harmony. At level three the
  // changes answer in two-bar units, preserving the cadence's preparation.
  const local = level === 3 && span - form.local > 3 ? form.local - form.local % 2 : form.local;
  const s = write(m.key, {...form, local}, span, m.harmony);
  if (level === 3) {
    if (s.role === 'Chromatic descent' || s.role === 'Applied dominant of IV')
      return chord(0, 0, m.key.minor ? 'm' : '', [0, m.key.minor ? 3 : 4, 7], 'Tonic prolongation');
    if (s.quality === '9' || s.quality === 'm9') {
      s.quality = s.quality === '9' ? '7' : 'm7';
      s.hand = s.hand.slice(0, 3);
    } else if (['6/9', 'm6/9'].includes(s.quality)) {
      s.quality = s.quality === '6/9' ? '6' : 'm6';
      s.hand = [s.root + (m.key.minor ? 3 : 4), s.root + 7, s.root + 9];
    }
  }
  return s;
}

// Find distinct, uncrossed pitches for these chord members. Retaining an
// actual finger matters more than repeating the same shape in a new octave.
// The bass has its own voice, so the keyboard is free to choose its inversion.
export function closeHand(written, previous = [], top) {
  const count = written.length;
  const home = count === 2 ? [57, 65] : count === 3 ? [55, 61, 67] : [53, 58, 63, 69];
  const anchors = previous.length >= 2
    ? home.map((_, i) => previous[Math.round(i * (previous.length - 1) / (count - 1))])
    : home;
  let best, bestCost = Infinity;
  function place(i, hand) {
    if (i < count) {
      for (let p = 50 + mod(written[i] - 50, 12); p <= 76; p += 12)
        if (!hand.includes(p)) place(i + 1, [...hand, p]);
      return;
    }
    const sorted = [...hand].sort((a, b) => a - b);
    if (top !== undefined && sorted.at(-1) !== top) return;
    let cost = 0, up = 0, down = 0;
    for (const [j, p] of sorted.entries()) {
      const change = p - anchors[j], distance = Math.abs(change);
      up += change > 0;
      down += change < 0;
      cost += distance + Math.max(0, distance - 4) ** 2 * .62 + .18 * Math.abs(p - home[j]);
      if (previous.includes(p)) cost -= 3.1;
      if (j) {
        const gap = p - sorted[j - 1];
        cost += Math.max(0, gap - 9) * .85 + Math.max(0, (p < 61 ? 4 : 2) - gap) * 2.2;
      }
    }
    if (up === count || down === count) cost += 2.5;
    if (cost < bestCost) { best = sorted; bestCost = cost; }
  }
  place(0, []);
  return best ?? [...written];
}

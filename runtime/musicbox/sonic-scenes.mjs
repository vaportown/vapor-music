// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor} from './forms.mjs';

const waterAndAir = ['wind', 'brook', 'insects', 'wind', 'brook', 'surf'];
const drumColours = new Set([37, 38, 39, 40, 42, 44, 46, 49, 51, 53, 54, 56, 59]);
const resonantSeats = new Set([2, 4, 5, 7, 8]);

function entrance(bar, duration) {
  // Prefer the hole after a line has spoken. A held drone isn't a new attack.
  const notes = bar.notes.filter(n => n.voice !== 14 && n.voice !== 3 && n.voice !== 13);
  const limit = bar.beats - duration, starts = [.13, .48, .84].map(f => f * limit);
  const weight = at => notes.reduce((sum, n) => sum + (
    n.at >= at && n.at < at + duration ? n.velocity / 80 :
    n.at < at && n.at + n.length > at ? .3 : 0
  ), 0);
  return starts.reduce((best, at) => weight(at) < weight(best) ? at : best);
}

function placeEnvironment(bar, seed, movement) {
  const mode = bar.atmosphere;
  if (!(mode >= 1 && mode <= 3)) return;
  const block = Math.floor(bar.position / 4);
  const r = randomFor(seed, movement, block, 'open air');
  const slot = 1 + Math.floor(r() * 3);
  const chance = mode === 3 ? .75 : mode === 2 ? .47 : .29;
  if (bar.position % 4 !== slot || r() >= chance) return;
  const habitat = randomFor(seed, movement, Math.floor(block / 4), 'landscape');
  const first = Math.floor(habitat() * waterAndAir.length);
  const kind = waterAndAir[(first + (r() < .6 ? 0 : 1 + Math.floor(r() * 4))) % waterAndAir.length];
  const seconds = kind === 'insects' ? .54 + r() * .5 : kind === 'brook' ? .84 + r() * .65 : 1.25 + r() * .88;
  const length = Math.min(.76 * bar.beats, seconds * bar.qpm / 60);
  const at = entrance(bar, length);
  const level = (mode === 3 ? .79 : mode === 2 ? .69 : .61) * (.77 + .23 * r());
  bar.environment = {kind, at, length, level, pan: .84 * (r() - .5), seed: Math.floor(4294967296 * r())};
}

function placeGrains(bar, seed, movement) {
  const phrase = Math.floor(bar.position / 4), local = bar.position % 4;
  const r = randomFor(seed, movement, phrase, 'grain sends');
  const slot = 1 + Math.floor(3 * r());
  if (slot !== local || bar.bridge || bar.writing === 'counterpoint') return;
  const rhythmic = bar.writing === 'breakbeat' || bar.writing === 'phase';
  if (r() > (rhythmic ? .83 : .62)) return;
  const notes = bar.notes.filter(n => (n.mix ?? 1) > 0 && !n.counterpointRole && !n.upperPluck);
  const struck = notes.filter(n => n.voice === 6 && drumColours.has(n.pitch));
  const pitched = notes.filter(n => resonantSeats.has(n.voice) && n.pitch < 90);
  const drumsFirst = r() < (bar.writing === 'breakbeat' ? .83 : rhythmic ? .56 : .25);
  const primary = drumsFirst ? struck : pitched;
  const candidates = primary.length ? primary : drumsFirst ? pitched : struck;
  if (!candidates.length) return;
  // Let the attack speak first. Favor a released note with space after it,
  // especially the final pitched answer or the backbeat before a hand rests.
  const time = bar.beats * (.42 + .45 * r());
  function cost(n) {
    const gap = notes.filter(next => next.voice === n.voice && next.at > n.at + .015)
      .reduce((end, next) => Math.min(end, next.at), bar.beats + .25) - n.at;
    const ghost = n.voice === 6 ? .041 * Math.max(0, 66 - n.velocity) : 0;
    return Math.abs(n.at - time) - .32 * Math.min(1.3, gap) + (n.at < .13 ? .4 : 0) + ghost;
  }
  const note = candidates.reduce((best, n) => cost(n) < cost(best) ? n : best);
  const motion = note.voice === 6 ? (r() < .57 ? 'repeat' : 'reverse') :
    (r() < .38 ? 'lift' : r() < .62 ? 'repeat' : 'reverse');
  note.grain = {motion, seed: Math.floor(4294967296 * r()),
    amount: clamp((note.voice === 6 ? .59 : .66) + .20 * r() - (bar.density === 4 ? .09 : 0), 0, 1)};
}

export function arrangeSonicScenes(bar, movement, seed) {
  if (!(bar.edition >= 16)) return;
  // The old Ambient shore had one continuous loop throughout the movement.
  // Here even a coast has stretches of silence between individual breakers.
  delete bar.shoreSeed;
  if (bar.atmosphere === 4 || bar.writing === 'drone') return;
  placeEnvironment(bar, seed, movement.index);
  placeGrains(bar, seed, movement.index);
}

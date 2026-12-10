// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const seed = n => Number.isInteger(n) && within(n, 0, 0xffffffff);

export function validBend(curve, edition) {
  if (curve === undefined) return true;
  const ordered = edition >= 16;
  return Array.isArray(curve) && (!ordered || curve.length > 0) &&
    curve.every((point, i) => Array.isArray(point) && point.length === 2 &&
      within(point[0], 0, 1) && Number.isFinite(point[1]) &&
      (!ordered || (i ? point[0] > curve[i-1][0] : point[0] === 0)));
}

export function checkGrain(grain, edition) {
  if (grain === undefined) return;
  if (!(edition >= 16) || !grain || !['repeat', 'lift', 'reverse'].includes(grain.motion) ||
      !seed(grain.seed) || !within(grain.amount, 0, 1))
    throw new RangeError('Invalid granular delay gesture');
}

export function checkPhraseAutomation(note, edition) {
  if (note.bassBodyDb !== undefined && (edition < 17 || note.voice !== 3 || !within(note.bassBodyDb, -6, 0)))
    throw new RangeError('Invalid bass body shelf');
  const curve = note.bedEnvelope;
  if (curve === undefined) return;
  if (edition < 17 || !Array.isArray(curve) || !curve.length ||
      !curve.every((p, i) => Array.isArray(p) && p.length === 2 && within(p[0], 0, note.length) &&
        within(p[1], 0, 1) && (i === 0 || p[0] >= curve[i-1][0])))
    throw new RangeError('Invalid foreground gain envelope');
}

export function checkEnvironment(event, edition, beats) {
  if (event === undefined) return;
  if (!(edition >= 16) || !event || !['wind', 'brook', 'insects', 'surf'].includes(event.kind) ||
      !seed(event.seed) || !within(event.level, 0, 1) || !within(event.pan, -1, 1) ||
      !within(event.at, 0, beats) || !Number.isFinite(event.length) || event.length <= 0 ||
      event.at + event.length > beats + 1e-8)
    throw new RangeError('Invalid environmental sound gesture');
}

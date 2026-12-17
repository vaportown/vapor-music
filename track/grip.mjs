// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Standard tuning, low E to high E. Use adjacent strings so a single
// stroke can sound the chord in the order its V digits name the notes.
const tuning = [40, 45, 50, 55, 59, 64];
const lastFret = 15;
const cache = new Map();
const bit = pitch => 1 << (pitch % 12);

// One index barre can cover several strings on the lowest fret. A
// higher finger can stop a string above it, but an open string splits it.
function fingers(frets, lowest) {
  let stops = 0, run = 0, barre = 1;
  for (const fret of frets) {
    if (!fret) run = 0;
    else {
      stops++;
      if (fret === lowest) barre = Math.max(barre, ++run);
    }
  }
  return stops - barre + 1;
}

// Cache shapes by their ordered pitch classes. The register, previous
// hand, and other parts can change on every chord, so score those later.
export function guitarGrips(classes, root, bass, count) {
  const key = [count, root, bass, ...classes].join(',');
  if (cache.has(key)) return cache.get(key);
  const mask = classes.reduce((bits, pc) => bits | bit(pc), 0);
  const first = bass !== root || count === 1 ? bit(bass) : mask;
  const shapes = [], hand = Array(count), frets = Array(count);
  // Keep the guide tones together. Allow the loss of one lower-priority
  // note (a fifth or second colour) to avoid an awkward change.
  const weight = classes.map((pc, i) => {
    if (i < 2) return 6;
    if (i === 2) return 3;
    if (count >= 4 && pc === root) return 2;
    return 1;
  });
  let minLoss = Infinity;
  function consider(low, high, heard) {
    let loss = 0;
    for (let i = 0; i < classes.length; i++) if (!(heard & bit(classes[i]))) loss += weight[i];
    if (loss > minLoss + 1) return;
    const stops = fingers(frets, low);
    if (stops > 4) return;
    minLoss = Math.min(minLoss, loss);
    const spread = Math.max(0, high - low);
    let cost = 6 * loss + .6 * stops + .25 * spread * spread;
    // Six-string shapes have only one choice of bass string. An inversion
    // can keep the fretting hand near the nut for the next open chord.
    if (count >= 4 && hand[0] % 12 !== bass) cost += count === 6 ? 3 : 8;
    for (let i = 1; i < count; i++) {
      const gap = hand[i] - hand[i - 1];
      if (gap < 3 && hand[i] < 55) cost += 4;
      if (gap > 8) cost += 3 * (gap - 8);
    }
    shapes.push({hand: hand.slice(), cost, loss});
  }
  function extend(string, i, low, high, heard) {
    if (i === count) return consider(low, high, heard);
    const open = tuning[string], allowed = i ? mask : first;
    for (let fret = 0; fret <= Math.min(lastFret, low + 3); fret++) {
      if (fret && fret < high - 3) continue;
      const pitch = open + fret;
      if (!(allowed & bit(pitch))) continue;
      if (i && (pitch <= hand[i - 1] || pitch > hand[i - 1] + 10)) continue;
      hand[i] = pitch;
      frets[i] = fret;
      extend(string + 1, i + 1, fret ? Math.min(low, fret) : low, Math.max(high, fret), heard | bit(pitch));
    }
  }
  // Comp on strings 4–2 or 3–1. A written bass can also take string 5.
  const start = count === 3 ? (bass === root ? 2 : 1) : 0;
  for (let from = start; from <= tuning.length - count; from++) extend(from, 0, lastFret, 0, 0);
  const best = shapes.filter(shape => shape.loss <= minLoss + 1).sort((a, b) => a.cost - b.cost);
  if (cache.size >= 64) cache.clear();
  cache.set(key, best);
  return best;
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The arrangement determines what gets the listener's attention. These
// decisions operate on the performed notes, after the instrumental voicings
// and before the sampler balances the actual patches.
const isHead = n => n.motifRole === 'subject' || n.motifRole === 'answer';
const isLow = n => n.voice === 3 || n.voice === 13 || (n.voice === 6 && n.pitch === 36);
const isHold = n => [7, 8, 9, 10, 12].includes(n.voice) && n.length >= .6;

function bedEnvelope(note, heads, qpm) {
  const beat = qpm / 60;
  const windows = [];
  for (const head of heads) {
    const start = Math.max(0, head.at - note.at - .016 * beat);
    const end = Math.min(note.length, head.at - note.at + Math.min(.24 * beat, head.length));
    const previous = windows.at(-1);
    if (previous && start - previous[1] < .14 * beat) previous[1] = Math.max(previous[1], end);
    else windows.push([start, end]);
  }
  const points = [];
  for (const [start, end] of windows) {
    if (end <= start) continue;
    points.push([start, start === 0 ? .76 : 1]);
    if (start > 0) points.push([Math.min(start + .018 * beat, end), .76]);
    points.push([end, .76], [Math.min(end + .125 * beat, note.length), 1]);
  }
  return points;
}

function openLowRegister(bar, movement) {
  // One two- or four-measure withdrawal per eligible movement. The written
  // upper players carry it across the join. The next downbeat restores the
  // original kick pattern and weight without boosting the master.
  const {total, rotation} = movement.design;
  const landing = 8 * Math.floor(total * (.48 + .045 * (rotation % 4)) / 8);
  const distance = landing - bar.position;
  if (distance <= 0 && movement.lowWithdrawal === landing - 1 && bar.notes.some(isLow)) {
    delete movement.lowWithdrawal;
    return 'return';
  }
  if (bar.atmosphere >= 3 || !['phase', 'breakbeat', 'dialogue'].includes(bar.writing)) return;
  if (distance < 1 || distance > (rotation % 2 ? 2 : 4) || landing < 8) return;
  const upper = bar.notes.filter(n => n.voice !== 6 && !isLow(n) && n.voice !== 14);
  if (upper.length < 3 || !bar.notes.some(isLow)) return;
  bar.notes = bar.notes.filter(n => {
    if (n.voice === 6 && n.pitch === 36) return false;
    if (n.voice === 13) return distance > 1 && n.at < .1;
    return true;
  });
  for (const n of bar.notes) if (n.voice === 3 || n.voice === 13) {
    n.mix = (n.mix ?? 1) * (n.motifRole === 'bass' ? .76 : .46);
    if (n.voice === 13) n.length = Math.min(n.length, .65);
  }
  movement.lowWithdrawal = bar.position;
  return 'withdrawal';
}

export function producePhrase(bar, movement) {
  if (bar.edition < 17 || bar.bridge || bar.atmosphere === 4) return;
  const low = openLowRegister(bar, movement);
  const heads = bar.notes.filter(isHead).sort((a, b) => a.at - b.at);
  // As in a split-bass patch, the low oscillator keeps its level while the
  // upper harmonics open over several bars. The shelf only attenuates.
  const phase = (bar.position + movement.design.rotation) % 8;
  for (const n of bar.notes) {
    if (n.voice === 13 || n.voice === 6 && n.pitch === 36) {
      n.room = 0;
      n.taps = [];
      n.drive = 0;
    } else if (n.voice === 3 && !n.bassToneHz && bar.atmosphere < 3) {
      n.bassBodyDb = [-4, -4, -3, -3, -2, -1, -2, -3][phase];
    } else if (n.voice === 6 && (n.pitch === 42 || n.pitch === 46) && bar.writing === 'breakbeat') {
      // The contact changes, then the pedal stops the plate. Keep the kick
      // and the hand pattern intact across the eight-measure arc.
      n.strike = phase === 5 || phase === 6 ? 'edge' : 'center';
      if (phase < 4 && n.pitch === 46) n.length = Math.min(n.length, .28);
    }
  }
  if (!heads.length && !low) return;
  const secondsPerBeat = 60 / bar.qpm;
  // A held key, reed or bowed note near a subject attack can obscure the
  // first interval. Lower the backing only for that actual overlap. A solo
  // sustain keeps its original colour and level.
  for (const n of bar.notes) {
    if (isHead(n) || !isHold(n) || n.motifRole === 'cadence') continue;
    const covered = heads.filter(h => h.at >= n.at - .025 && h.at < n.at + n.length &&
      Math.abs(h.pitch - n.pitch) <= 8 && h.voice !== n.voice);
    if (!covered.length) continue;
    n.bedEnvelope = bedEnvelope(n, covered, bar.qpm);
    n.room = Math.min(n.room ?? .19, .24);
  }

  let echo = false;
  for (const [i, n] of heads.entries()) {
    const gap = (heads[i + 1]?.at ?? bar.beats) - n.at - n.length;
    if (n.motifRole === 'subject') {
      n.room = Math.min(n.room ?? .19, bar.atmosphere >= 2 ? .29 : .20);
      if (gap * secondsPerBeat < .36) {
        n.taps = [];
        if (n.grain) n.grain = {...n.grain, amount: n.grain.amount * .5};
      }
      continue;
    }
    // A quiet throw crosses the dry stereo seat and dies before the next
    // foreground entrance. Fixed heads are shared by every eligible note.
    if (echo || gap < 1.2 || (bar.position + movement.design.rotation) % 3 !== 1) continue;
    n.taps = [[.5, .15, -.46], [1, .077, .56]];
    n.room = Math.min(n.room ?? .19, .23);
    echo = true;
  }
  if (low || echo) bar.production = {...(low ? {low} : {}), ...(echo ? {answerEcho: true} : {})};
}

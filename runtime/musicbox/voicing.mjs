// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Evaluate the replaceable accompaniment against the already composed subject,
// canons, cadences and tuned string parts. Passing tones keep their timing.
import {peakFor, releaseFloor, releaseFor, usesPedal} from './production.mjs';
import {markPianoKeys, pedalMarks} from './pedaling.mjs';
// End the scored resonance when the performed release falls to twelve percent
// of the key-down amplitude. Longer quiet ambience remains in the effects bus.
const audibleRelease = (n) =>
  releaseFor(n) * Math.min(1, Math.log(0.12) / Math.log(releaseFloor / peakFor(n)));
const atRegister = (p, target) => p + 12 * Math.round((target - p) / 12);
function exposure(n, other, beats) {
  if (n.voice === 6 || other.voice === 6 || other === n) return 0;
  const overlap = Math.min(n.at + n.length, other.at + other.length) - Math.max(n.at, other.at);
  if (overlap < Math.max(0.23, beats * 0.105)) return 0;
  const gap = Math.abs(n.pitch - other.pitch);
  if (![1, 13].includes(gap)) return 0;
  return (
    (overlap / beats) *
    (n.voice === 0 || other.voice === 0 ? 3 : 1.3) *
    (Math.min(n.velocity, other.velocity) / 65)
  );
}
export function inspectVoicing(notes, beats, qpm) {
  if (qpm)
    notes = notes.map((n) => {
      if (n.voice !== 7 && n.voice !== 8) return n;
      let length = n.length + (n.tailSeconds ? 0 : (n.ringBeats ?? 0) + (audibleRelease(n) * qpm) / 60);
      for (const next of notes) {
        if (
          next.voice === n.voice &&
          next.pitch === n.pitch &&
          (next.at > n.at || (n.tailSeconds && !next.tailSeconds && next.at === n.at))
        )
          length = Math.min(length, next.at - n.at);
      }
      return {...n, length};
    });
  let clash = 0,
    empty = 0;
  for (let i = 0; i < notes.length; i++)
    for (let j = 0; j < i; j++) {
      const a = notes[i],
        b = notes[j];
      if ([1, 7, 8].includes(a.voice) || [1, 7, 8].includes(b.voice)) clash += exposure(a, b, beats);
    }
  const support = notes.filter((n) => [2, 3, 4, 7, 8].includes(n.voice));
  for (let i = 0; i < 4; i++) {
    const lo = (i * beats) / 4,
      hi = lo + beats / 4;
    if (!support.some((n) => n.at < hi && n.at + n.length > lo)) empty++;
  }
  return {clash, empty};
}
function openTriad(chord, variant, addColour) {
  const inversion = variant % 3;
  const low = atRegister(chord[inversion], 53 + variant);
  const middle = atRegister(chord[(inversion + 1) % 3], low + 7);
  const top = atRegister(chord[(inversion + 2) % 3], Math.max(low + 14, middle + 6));
  const pitches = [low, middle, top].sort((a, b) => a - b);
  if (addColour) {
    const colour = atRegister(chord[3], pitches[2] + 4);
    if (colour > pitches[2] + 1 && colour <= 82) pitches.push(colour);
  }
  return pitches;
}
export function voiceKeyboards(bar, m, chord, harmony) {
  const {beats, position, layer} = bar,
    body = layer === 'Afterglow' || layer === 'Bridge';
  const left = m.keyboardLast ?? [55, 65],
    figure = (position + m.design.rotation) % 4;
  const changed = harmony && (harmony.hand.length !== left.length || harmony.hand.some((p, i) => p !== left[i]));
  const prepare = harmony?.info.function === 'Preparation';
  const suspended = harmony?.suspension;
  const guided = bar.edition >= 8;
  const tails = (m.keyboardTail ?? []).map((n) => ({...n, length: (n.tailSeconds * bar.qpm) / 60}));
  const context = [...tails, ...bar.notes];
  const candidates = [];
  const add = (ns, voice, pitch, at, length, velocity) => {
    const onset = Math.round(at * beats * 960) / 960,
      previous = ns.findLast((n) => n.voice === voice && n.pitch === pitch);
    if (previous) previous.length = Math.min(previous.length, onset - previous.at);
    ns.push({
      voice,
      pitch,
      at: onset,
      length: Math.min(1 - at, length) * beats,
      velocity,
      ...(voice === 7 ? {pedal: usesPedal(bar, position)} : {}),
      tone: bar.palette[voice]
    });
  };
  for (let variant = 0; variant < 4; variant++) {
    const ns = [];
    const piano = changed || prepare || suspended || body || layer === 'Overlap' || position === 0 || figure !== 2;
    const answer = body || position === 0 || figure !== 0;
    if (piano && bar.rhythm) {
      // Open triads leave a gap above the bass. A fourth colour tone belongs
      // to the longer answer, and the top finger carries the melodic weight.
      const pitches = harmony?.hand ?? openTriad(chord, variant, body && figure % 2 === 0);
      const r = bar.rhythm;
      const slot =
        body || prepare || suspended || position % 4 === 0
          ? 0
          : (r.accents.find((s) => s >= r.slots * (figure % 2 ? 0.18 : 0.4)) ?? 0);
      const onset = slot / r.slots;
      const firmBeat = slot === 0 || r.accents.indexOf(slot) % 2 === 0;
      const dry = !body && !prepare && !suspended && (r.style === 'motor' || r.style === 'broken') &&
        (figure + variant) % 3 !== 0;
      const roll = dry ? 0 : guided ? (body ? 0.009 : 0.004) : body ? (figure % 2 ? 0.014 : 0.026) : r.style === 'reel' ? 0.008 : 0.012;
      const hold = body ? 0.8 : dry ? 0.17 : guided ? 0.56 : figure === 3 ? 0.25 : 0.4;
      const breath = Math.sin((Math.PI * ((position % 8) + 0.5)) / 8);
      for (const [finger, pitch] of pitches.entries()) {
        const delay = (variant === 3 ? pitches.length - 1 - finger : finger) * roll;
        const velocity = Math.round(
          (body ? 43 : 48) +
            (finger === pitches.length - 1 ? (guided ? 7 : 12) : 0) +
            7 * breath +
            (firmBeat ? 3 : 0) +
            (dry ? 3 : 0)
        );
        add(ns, 7, pitch, onset + delay, hold - delay * 0.5, velocity);
        const n = ns.at(-1);
        n.technique = dry ? 'blocked' : variant === 3 ? 'downstroke' : 'rolled';
        n.hammer = velocity < 51 ? 'felt' : velocity < 58 ? 'soft' : velocity < 66 ? 'clear' : 'bright';
      }
      // In a spacious phrase let the upper finger lean on a diatonic
      // neighbour, then resolve while the lower fingers hold their chord.
      // Leave two unornamented inversions available to the voicing editor.
      if (prepare) {
        const top = ns.at(-1);
        top.length = beats - top.at;
      } else if (suspended) {
        const top = ns.at(-1);
        const turn = Math.round(beats * 0.42 * 960) / 960;
        ns.splice(ns.length - 1, 0, {...top, at: 0, pitch: suspended[0], length: turn, technique: 'lean'});
        top.at = turn;
        top.pitch = suspended[1];
        top.length = beats * 0.9 - turn;
        top.technique = 'resolution';
      } else if (!harmony && m.edition >= 4 && !dry && !bar.bridge && position % 4 === 3 && variant < 2) {
        const topNote = ns.at(-1);
        const degree = (topNote.pitch - bar.key.pc + 120) % 12;
        const scale = bar.key.minor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
        const step = scale.find((pc) => pc > degree) - degree;
        const turn = Math.min(topNote.length * 0.43, beats * (body ? 0.19 : 0.12));
        if (step <= 2 && turn >= 0.16 && topNote.pitch + step <= 85) {
          const lead = {...topNote, pitch: topNote.pitch + step, length: turn, technique: 'lean'};
          topNote.at += turn;
          topNote.length -= turn;
          topNote.velocity -= 6;
          topNote.hammer = topNote.velocity < 58 ? 'soft' : 'clear';
          topNote.technique = 'resolution';
          ns.splice(ns.length - 1, 0, lead);
        }
      }
      // A staccato shell chord can answer the backbeat once in an eight-bar
      // statement. Its top finger answers the first chord and leaves the next
      // cadence room to breathe.
      if (dry && position % 8 === 3 && !r.restraint && onset < 0.61) {
        const later = r.accents.find((x) => x / r.slots >= Math.max(0.68, onset + 0.22));
        if (later !== undefined)
          for (const [i, pitch] of pitches.slice(-2).entries()) {
            add(ns, 7, pitch, later / r.slots, 0.11, i ? 62 : 49);
            ns.at(-1).technique = 'blocked';
            ns.at(-1).hammer = i ? 'clear' : 'felt';
          }
      }
    } else if (piano) {
      const inversion = variant % 3,
        base = atRegister(chord[inversion], 53 + variant * 1.6);
      let upper = atRegister(chord[(inversion + 2) % 3], base + 12);
      if (upper - base < 7) upper += 12;
      const at = body ? 0 : figure === 3 ? 0.375 : figure === 1 ? 0.125 : 0;
      const hold = body ? 0.78 : figure === 3 ? 0.39 : 0.48;
      add(ns, 7, base, at, hold, body ? 58 : 51);
      add(ns, 7, upper, at + 0.018, hold * 0.86, body ? 54 : 47);
    }
    if (bar.groove?.depth >= 0.5) {
      const pulse = bar.meter[1] === 8 ? 1.5 : 1;
      const first = (pulse * bar.groove.swing) / beats;
      const at = bar.groove.style === 'Broken relay' && position % 2 ? first + 0.25 : first;
      const hold = Math.min(0.22, (pulse / beats) * 0.48);
      const low = atRegister(chord[variant % 3], 58);
      add(ns, 8, low, at, hold, 64);
      add(ns, 8, atRegister(chord[(variant + 2) % 3], low + 9), at, hold, 56);
    } else if (answer) {
      const at = body ? 0.51 : figure === 2 ? 0.23 : 0.66;
      const high = atRegister(chord[(variant + figure) % chord.length], 69 + variant);
      add(ns, 8, high, at, body ? 0.43 : 0.23, body ? 63 : 54);
      if ((figure === 2 || layer === 'Lift') && at < 0.7)
        add(ns, 8, atRegister(chord[(variant + 1) % 3], high - 4), 0.84, 0.14, 46);
    }
    const keys = ns.filter((n) => n.voice === 7);
    const hand =
      m.edition >= 4
        ? [...new Set(keys.filter((n) => n.technique !== 'lean').map((n) => n.pitch))].sort((a, b) => a - b)
        : keys.map((n) => n.pitch);
    if (m.edition >= 4) markPianoKeys(keys, pedalMarks(bar, keys));
    const scan = inspectVoicing([...context, ...ns], beats, bar.qpm);
    const travel = hand.reduce((sum, pitch, i) => sum + Math.abs(pitch - (left[i] ?? left.at(-1))), 0);
    const cost = scan.clash * 12 + scan.empty * 4 + travel * 0.033 + variant * 0.016;
    candidates.push({ns, scan, hand, cost});
  }
  const selected = candidates.reduce((a, b) => (a.cost <= b.cost ? a : b));
  bar.notes.push(...selected.ns);
  if (selected.hand.length) m.keyboardLast = selected.hand;
  // A long dissonance in the independent reply can move to its closest chord
  // tone. The explicit prepared 4–3 suspension and its resolution are retained.
  let edits = 0;
  for (const n of bar.notes.filter((n) => n.voice === 1 && n.length > beats * 0.17)) {
    const resolves = bar.notes.some(
      (x) =>
        x.voice === 1 &&
        x.at >= n.at + n.length - 0.03 &&
        x.at < n.at + n.length + 0.13 * beats &&
        [1, 2].includes(n.pitch - x.pitch)
    );
    if (resolves) continue;
    const others = [...tails, ...bar.notes.filter((x) => x.voice !== 1)];
    const conflict = (p) => others.reduce((sum, x) => sum + exposure({...n, pitch: p}, x, beats), 0);
    if (conflict(n.pitch) > 0.12) {
      const options = chord
        .slice(0, 3)
        .map((p) => atRegister(p, n.pitch))
        .filter((p) => p >= 49 && p <= 74);
      const best = [n.pitch, ...options].reduce((a, b) =>
        conflict(a) + 0.025 * Math.abs(a - n.pitch) <= conflict(b) + 0.025 * Math.abs(b - n.pitch) ? a : b
      );
      if (best !== n.pitch) {
        n.pitch = best;
        edits++;
      }
    }
  }
  const final = inspectVoicing([...tails, ...bar.notes], beats, bar.qpm);
  // Include audible keyboard resonance at the next downbeat. These analysis
  // events are never replayed. The physical envelope owns the actual release.
  if (!guided) m.keyboardTail = keyboardTails(bar, bar.notes.filter(n => n.voice === 7 || n.voice === 8));
  bar.lint = {
    before: candidates[0].scan.clash,
    after: final.clash,
    empty: final.empty,
    edits,
    voicing: candidates.indexOf(selected)
  };
  m.feedback = final.empty ? 'anchor' : final.clash > 0.4 ? 'space' : body ? 'ring' : 'weave';
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice || a.pitch - b.pitch);
  return tails;
}
function keyboardTails(bar, notes) {
  const {beats} = bar;
  return notes.flatMap((n) => {
    const elapsed = ((beats - n.at - n.length - (n.ringBeats ?? 0)) * 60) / bar.qpm;
    const tailSeconds = audibleRelease(n) - elapsed;
    const remaining = (releaseFloor / peakFor(n)) ** (Math.max(0, elapsed) / releaseFor(n));
    return tailSeconds > 0.015
      ? [{...n, at: 0, tailSeconds, velocity: Math.round(n.velocity * remaining)}]
      : [];
  });
}
export function rememberVoicing(bar, m, previous, harmony, tails) {
  const written = {clash: bar.lint.after, empty: bar.lint.empty, feedback: m.feedback};
  const performed = inspectVoicing([...tails, ...bar.notes], bar.beats, bar.qpm);
  bar.lint.written = written;
  bar.lint.after = performed.clash;
  bar.lint.empty = performed.empty;
  // A quartet dropping out to make room for a voice or answer is part of
  // the orchestration. Only a gap already present in a fuller written
  // accompaniment should ask the conductor to bring back a ground.
  const needsGround = bar.density > 2 && !bar.breakStage && written.empty && performed.empty;
  const body = bar.layer === 'Afterglow' || bar.layer === 'Bridge';
  m.feedback = performed.clash > .4 ? 'space' : needsGround ? 'anchor' : body ? 'ring' : 'weave';
  const keys = bar.notes.filter(n => n.voice === 7 && n.technique !== 'lean' && n.pitch !== harmony?.suspension?.[0]);
  m.keyboardLast = keys.length ? [...new Set(keys.map(n => n.pitch))].sort((a, b) => a - b) : previous;
  // Only the acoustic piano and tines leave the physical resonances recorded
  // in a movement origin. A replacement patch has its own envelope.
  m.keyboardTail = keyboardTails(bar, bar.notes.filter(n => (n.voice === 7 && n.tone === 18) ||
    (n.voice === 8 && n.tone === 19)));
}

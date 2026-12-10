// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Two upper voices in a tonal texture. Pitches are MIDI notes, and all times are quarter notes.
import {mod, pick, randomFor, timbres} from './forms.mjs';

const starts = [
  [0, 0.25, 0.375, 0.625],
  [0, 0.25, 0.5, 0.75],
  [0, 0.375, 0.5, 0.75],
  [0, 0.125, 0.375, 0.625]
];
const shapes = [
  [0, 2, 1, 3],
  [0, 1, 3, 2],
  [0, -1, 1, 2],
  [0, 2, 3, 1],
  [0, 1, -1, -2],
  [0, -2, -1, 1]
];
const consonant = new Set([0, 3, 4, 7, 8, 9]);
const limits = [
  [60, 84],
  [45, 72]
];
const grid = (x) => Math.round(x * 960) / 960;
const nearest = (pc, target) => target + mod(pc - target + 6, 12) - 6;

export function counterpointSubject(seed) {
  const r = randomFor(seed, 'invention subject');
  const degrees = [...pick(shapes, r)],
    onsets = [...pick(starts, r)];
  if (r() < 0.32) {
    degrees.push(degrees.at(-1) + (degrees.at(-1) > 0 ? -1 : 1));
    onsets.push(0.875);
  } else if (r() < 0.4)
    degrees.forEach((d, i) => {
      degrees[i] = -d;
    });
  return {degrees, onsets};
}

function motion(prev, upper, lower) {
  const a = upper - prev[0],
    b = lower - prev[1];
  if (!a && !b) return 'held';
  if (!a || !b) return 'oblique';
  return Math.sign(a) === Math.sign(b) ? 'similar' : 'contrary';
}
function perfectMotion(prev, upper, lower) {
  if (!prev || motion(prev, upper, lower) !== 'similar') return;
  const size = mod(upper - lower, 12);
  if (size !== 0 && size !== 7) return;
  if (size === mod(prev[0] - prev[1], 12)) return 'parallel';
  if (Math.abs(upper - prev[0]) > 2) return 'direct';
}

// This reading uses the sounding intervals at actual onsets, including held notes.
// A fourth may ring against a moving lower voice if its prepared upper note then descends by step.
export function inspectCounterpoint(notes, {upperVoice = 0, lowerVoice = 1} = {}) {
  const lines = [upperVoice, lowerVoice].map((v) =>
    notes.filter((n) => n.voice === v).sort((a, b) => a.at - b.at)
  );
  const r = {
    contrary: 0,
    oblique: 0,
    similar: 0,
    parallelPerfects: 0,
    directPerfects: 0,
    crossed: 0,
    wide: 0,
    outOfRange: 0,
    overlapping: 0,
    strongDissonances: 0,
    suspensions: 0,
    independentAttacks: 0
  };
  lines.forEach((line, part) =>
    line.forEach((n, i) => {
      if (n.pitch < limits[part][0] || n.pitch > limits[part][1]) r.outOfRange++;
      if (i && n.at < line[i - 1].at + line[i - 1].length - 0.002) r.overlapping++;
    })
  );
  const times = [...new Set(lines.flat().map((n) => n.at))].sort((a, b) => a - b);
  let prev, suspended;
  for (const at of times) {
    const [a, b] = lines.map((line) => line.findLast((n) => n.at <= at && n.at + n.length > at + 0.001));
    if (!a || !b) {
      prev = suspended = undefined;
      continue;
    }
    if ((a.at === at) !== (b.at === at)) r.independentAttacks++;
    const gap = a.pitch - b.pitch,
      ic = mod(gap, 12);
    if (gap <= 0) r.crossed++;
    if (gap > 19) r.wide++;
    const pitches = [a.pitch, b.pitch];
    if (prev) {
      const kind = motion(prev.pitches, ...pitches);
      if (kind !== 'held') r[kind]++;
      const perfect = perfectMotion(prev.pitches, ...pitches);
      if (perfect) r[perfect === 'parallel' ? 'parallelPerfects' : 'directPerfects']++;
    }
    if (suspended) {
      if (
        b === suspended.b &&
        a.pitch < suspended.a.pitch &&
        suspended.a.pitch - a.pitch <= 2 &&
        (ic === 3 || ic === 4)
      ) {
        r.suspensions++;
        r.strongDissonances--;
      }
      suspended = undefined;
    }
    if (!consonant.has(ic)) {
      r.strongDissonances++;
      if (
        ic === 5 &&
        prev &&
        prev.a === a &&
        prev.b !== b &&
        consonant.has(mod(prev.pitches[0] - prev.pitches[1], 12))
      )
        suspended = {a, b};
    }
    prev = {a, b, pitches};
  }
  return r;
}

function note(part, pitch, at, end, tones, gesture, strength) {
  const tone = tones[part];
  return {
    voice: part,
    tone,
    pitch,
    at,
    length: grid(end - at),
    velocity: strength,
    counterpointRole: part ? 'answer' : 'subject',
    counterpointGesture: gesture,
    technique: tone === 23 || tone === 24 ? 'legato' : [18, 19, 38].includes(tone) ? 'keys' : 'pluck',
    room: part ? 0.21 : 0.16,
    drive: 0,
    mix: part ? 0.74 : 0.84,
    taps: []
  };
}
function suspension(beats, root, third, scale, tones) {
  const anchor = nearest(root, 60),
    lower = anchor < 57 ? anchor + 12 : anchor,
    held = lower + 5;
  const prep = scale.includes(mod(lower - 3, 12)) ? lower - 3 : lower - 4;
  const change = grid(beats * 0.375),
    resolve = grid(beats * 0.68);
  return [
    note(0, held, 0, resolve, tones, 'prepare', 62),
    note(1, prep, 0, change, tones, 'prepare', 55),
    note(1, lower, change, grid(beats * 0.95), tones, 'suspend', 56),
    note(0, lower + third, resolve, grid(beats * 0.95), tones, 'resolve', 61)
  ].sort((a, b) => a.at - b.at || a.voice - b.voice);
}
function scaleTone(scale, root, degree, centre) {
  const pitchClasses = scale.map((pc) => mod(pc - root, 12)).sort((a, b) => a - b);
  return (
    nearest(root, centre) +
    pitchClasses[mod(degree, pitchClasses.length)] +
    12 * Math.floor(degree / pitchClasses.length)
  );
}

export function composeCounterpoint({
  subject,
  key,
  chord,
  beats = 4,
  position = 0,
  density = 3,
  development = 'return',
  previous = [],
  tones = [18, 23],
  scale
}) {
  const validPitches = (xs) => Array.isArray(xs) && xs.length > 0 && xs.every(Number.isInteger);
  const ds = subject?.degrees,
    ts = subject?.onsets;
  if (
    !validPitches(ds) ||
    !Array.isArray(ts) ||
    ts.length !== ds.length ||
    ts[0] !== 0 ||
    ts.some((t, i) => !Number.isFinite(t) || t < 0 || t >= 1 || (i > 0 && t <= ts[i - 1]))
  )
    throw new RangeError('A subject needs matching scale steps and increasing fractional onsets from zero');
  if (
    !validPitches(chord) ||
    (scale !== undefined && !validPitches(scale)) ||
    !Number.isInteger(key?.pc) ||
    key.pc < 0 ||
    key.pc > 11 ||
    typeof key.minor !== 'boolean'
  )
    throw new RangeError('Provide a key and a sounding chord');
  if (
    !Number.isFinite(beats) ||
    beats < 0.125 ||
    beats > 128 ||
    !Number.isInteger(position) ||
    position < 0 ||
    !Number.isInteger(density) ||
    density < 0 ||
    density > 4
  )
    throw new RangeError('Invalid musical position, density or bar length');
  if (
    !Array.isArray(tones) || tones.length !== 2 ||
    tones.some(
      (t) => !Number.isInteger(t) || !timbres[t] || ['kit', 'analogDrone'].includes(timbres[t].family)
    )
  )
    throw new RangeError('Choose two pitched instruments');
  const root = mod(chord[0], 12),
    pcs = [...new Set(chord.map((p) => mod(p, 12)))];
  const degrees = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const scalePitches = scale ?? degrees.map(degree => key.pc + degree);
  const field = [...new Set([...scalePitches.map(pitch => mod(pitch, 12)), root])];
  const phase = mod(position, 8),
    third = pcs.includes(mod(root + 3, 12)) ? 3 : 4;
  if (phase === 6 && (pcs.includes(mod(root + 3, 12)) || pcs.includes(mod(root + 4, 12))))
    return suspension(beats, root, third, field, tones);
  // First state the subject alone. Its fifth-answer takes the same rhythm in
  // the lower register; intervening long notes supply the countersubject.
  const themePart = [1, 3, 4].includes(phase) ? 1 : 0;
  const anchors = [70, 56],
    slots = new Map();
  function voice(part, times, degrees, gesture) {
    for (let i = 0; i < times.length; i++) {
      const at = grid(times[i] * beats);
      const end = Math.min(
        beats,
        grid((times[i + 1] ?? Math.max(times[i] + 0.001, phase === 7 ? 0.56 : 0.95)) * beats)
      );
      if (end <= at) continue;
      const candidates = slots.get(at) ?? [null, null];
      candidates[part] = {
        at,
        end,
        gesture,
        ideal: scaleTone(field, phase === 1 && part === 1 ? key.pc : root, degrees[i], anchors[part])
      };
      slots.set(at, candidates);
    }
  }
  if (phase === 7) {
    voice(0, [0], [2], 'cadence');
    voice(1, [0], [0], 'cadence');
  } else {
    const entries = density === 0 ? 2 : density === 1 ? 3 : subject.degrees.length;
    const degrees = subject.degrees.slice(0, entries).map((d) => {
      const inversion = phase >= 2 && (development === 'mirror' || phase === 5);
      const episode = phase >= 2 && (development === 'climb' || phase === 3) ? 1 : 0;
      return (inversion ? -d : d) + episode + (phase === 1 ? 4 : 0);
    });
    const times = subject.onsets.slice(0, entries);
    voice(themePart, times, degrees, phase === 0 ? 'statement' : phase === 1 ? 'fifth-answer' : 'episode');
    if (phase !== 0 && !(development === 'pause' && phase === 5)) {
      const echo = density <= 1 ? [0.25] : [0.125, 0.5];
      voice(1 - themePart, echo, themePart ? [4, 2] : [-1, 1], 'countersubject');
    }
  }
  const pool = limits.map(([lo, hi]) =>
    Array.from({length: hi - lo + 1}, (_, i) => i + lo).filter(
      (p) => field.includes(mod(p, 12)) || pcs.includes(mod(p, 12))
    )
  );
  const previousPitch = [0, 1].map((v) => previous.findLast((n) => n.voice === v)?.pitch);
  const sounding = [null, null],
    notes = [];
  let prior;
  for (const at of [...slots.keys()].sort((a, b) => a - b)) {
    const intents = slots.get(at);
    const held = sounding.map((n) => (n && n.at + n.length > at + 0.001 ? n.pitch : null));
    const options = intents.map((ev, v) =>
      ev ? pool[v].filter((p) => previousPitch[v] == null || Math.abs(p - previousPitch[v]) <= 7) : [held[v]]
    );
    const supportingPart = 1 - themePart;
    const heldCounter = intents[supportingPart];
    const nextTheme = heldCounter
      ? [...slots.entries()]
          .filter(([time, next]) => time > at && time < heldCounter.end - 0.001 && next[themePart])
          .map(([, next]) => next[themePart].ideal)
      : [];
    let best,
      bestCost = Infinity;
    for (const top of options[0])
      for (const bottom of options[1]) {
        if (
          top != null &&
          bottom != null &&
          (top - bottom < 3 ||
            top - bottom > 19 ||
            !consonant.has(mod(top - bottom, 12)) ||
            perfectMotion(prior, top, bottom))
        )
          continue;
        const pair = [top, bottom];
        let cost = 0;
        for (const [v, ev] of intents.entries())
          if (ev) {
            const delta = Math.abs(pair[v] - ev.ideal);
            cost += delta * (v === themePart ? 2.25 : 0.75) + 0.16 * Math.abs(pair[v] - anchors[v]);
            if (previousPitch[v] != null) cost += 0.25 * Math.abs(pair[v] - previousPitch[v]);
            if (at === 0 && !pcs.includes(mod(pair[v], 12))) cost += 7;
          }
        // Choose a countersubject that will also fit the next attacks of
        // the stated theme. Otherwise today's consonance can flatten tomorrow's answer.
        for (const future of nextTheme) {
          const gap = themePart === 0 ? future - bottom : top - future;
          if (gap < 3 || gap > 19 || !consonant.has(mod(gap, 12))) cost += 13;
        }
        if (top != null && bottom != null) {
          cost += Math.abs(top - bottom - 10) * 0.1;
          if (prior && motion(prior, top, bottom) === 'similar') cost += 2;
        }
        if (cost < bestCost) {
          best = pair;
          bestCost = cost;
        }
      }
    if (!best) continue;
    for (const [v, ev] of intents.entries())
      if (ev) {
        const n = note(
          v,
          best[v],
          at,
          ev.end,
          tones,
          ev.gesture,
          (v === themePart ? 66 : 57) - (density === 0 ? 5 : 0)
        );
        sounding[v] = n;
        previousPitch[v] = n.pitch;
        notes.push(n);
      }
    prior = best.every((p) => p != null) ? best : undefined;
  }
  return notes;
}

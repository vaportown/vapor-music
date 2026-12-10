// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, pulseQuarters} from './forms.mjs';
import {scoreClubParts} from './machine-groove.mjs';

// Integer steps keep a performed transition exact across movement bookmarks.
// A club movement has a long floor passage. The middle form features the
// interlocking strings, and the chamber form spends more time on its ground.
export function pulseStep(m, form, phase, blend, previous, bridge) {
  let target;
  if (blend !== 'auto') target = blend * 8;
  else if (phase) {
    const ramp = Math.min(1, (phase.age + 2) / 9, (phase.bars - phase.age) / 9);
    target = phase.stripped ? 12 : 11 + 18 * ramp;
  } else if (form.process === 'Afterglow') target = m.pulseStyle === 'mixed' ? 6 : 0;
  else if (m.pulseStyle === 'mixed') target = form.letter === 'A' ? 14 : 19;
  else target = m.pulseStyle === 'club' ? 6 : form.process === 'Cross rhythm' ? 7 : 0;
  if (bridge) target = Math.min(target, blend === 'auto' ? 8 : 16);
  target = Math.round(target);
  return previous === undefined ? target : previous + clamp(target - previous, -3, 3);
}

// The cadence can slow to one chord per eight bars. At the club end a longer
// tonic pedal gives way to a four-bar answer, then resolves under the same riff.
export function pulseRoot(m, bar, chamberRoot, depth) {
  if (depth >= 0.72) {
    if (bar % 4 && m.pulseRoot !== undefined) return m.pulseRoot;
    return bar % 32 >= 24 && bar % 32 < 28 ? (m.design.ground[1] || 3) : 0;
  }
  const span = depth < 0.56 ? 4 : 8;
  return bar % span && m.pulseRoot !== undefined ? m.pulseRoot : chamberRoot;
}

// Both ends use the same two-bar left-hand cell and the same six strings.
// Bring the answer in after it, let it drift, then count its independent
// five-, seven- or nine-step cycle. The stable left hand survives all three.
export function pickingForm(m, form) {
  const processes = ['Interlock', 'Phase', 'Cross rhythm', 'Phase'];
  const process = processes[Math.floor(m.bar / 8) % processes.length];
  return {...form, process, local: 3 + (m.bar % 8)};
}

// The drum machine counts in four even under a minuet or gigue. Read the
// slice of its cycle that actually falls inside this bar. The chamber hands,
// bass and piano can all respond to those accents before swing is performed.
export function machineReading(m, beats, form, phase, chord, plan, palette, depth) {
  if (depth < 0.125) return;
  const unit = pulseQuarters(m.dance.meter);
  const from = m.bar * (beats / unit), to = from + beats / unit;
  const notes = [];
  for (let cycle = Math.floor(from / 4); cycle * 4 < to; cycle++) {
    const age = cycle % 32;
    const name = phase?.name ?? (age < 4 ? 'Build' : age < 16 ? 'Groove' : 'Drop');
    const pattern = {palette: [...palette]};
    const cyclePhase = {age: cycle, name, weight: 1, stripped: !!phase?.stripped, returnBeat: age === 16};
    scoreClubParts(pattern, m.machine, cyclePhase, chord, plan);
    for (const n of pattern.notes) {
      const at = (cycle * 4 + n.at - from) * unit;
      if (at < 0 || at >= beats || ![3, 6, 13].includes(n.voice)) continue;
      notes.push({...n, at, length: Math.min(beats - at, n.length * unit)});
    }
  }
  const anchors = notes.filter(
    (n) => n.voice === 6 && (n.pitch === 36 || (n.pitch === 38 && n.velocity >= 75))
  );
  const slots = anchors.map((n) => Math.round((n.at * m.design.slots) / beats));
  const accents = [...new Set(slots)].sort((a, b) => a - b);
  return {notes, accents, name: phase?.name ?? form.process};
}

function drumFamily(pitch) {
  if (pitch === 38 || pitch === 39) return 'backbeat';
  if (pitch === 42 || pitch === 46) return 'hat';
  return pitch;
}
function drumShare(pitch, depth) {
  // The listener first hears a few electronic hats peeking through the
  // acoustic kit, then a firmer kick and finally the snare and cymbals.
  const entry = pitch === 42 || pitch === 46 ? 0.02 : pitch === 36 ? 0.13 : 0.24;
  return clamp((depth - entry) / 0.56, 0, 1);
}

export function playPulse(bar, m, reading, depth) {
  const machine = [];
  const floorBass = !bar.bridge && (depth >= 0.63 || (depth >= 0.42 && bar.position % 4 >= 2));
  const drums = new Map(), pitched = [];
  const unit = pulseQuarters(bar.meter);
  const leadEntrance = bar.notes.find((n) => n.voice === 0);
  function strike(n, electronic) {
    const amount = drumShare(n.pitch, depth);
    let weight = electronic ? amount : 1 - amount;
    if (n.pitch === 36) {
      // Hand a whole beat to one kick player. Adding two syncopated kick
      // patterns here would make the middle busier than either end.
      const beat = Math.floor((bar.position * bar.beats + n.at) / unit) % 4;
      if (electronic !== (depth >= [0.25, 0.59, 0.41, 0.71][beat])) return;
      weight = 0.75 + 0.25 * weight;
    }
    const key = drumFamily(n.pitch) + '/' + Math.round(n.at * 96);
    const part = drums.get(key) ?? {};
    const side = electronic ? 'machine' : 'chamber';
    if ((part[side]?.level ?? 0) < n.velocity * weight) part[side] = {n, level: n.velocity * weight};
    drums.set(key, part);
  }
  for (const n of bar.notes) {
    if (n.voice === 6) strike(n, false);
    else if ((n.voice !== 3 && n.voice !== 13) || !floorBass) {
      // Give the arpeggio the tune between statements of the upper subject.
      // The answering hand stays audible when the kick and bass are strongest.
      if (n.voice === 0 || n.voice === 1 || n.voice === 12) {
        const space = clamp((depth - 0.36) / 0.64, 0, 1);
        if (space > 0.35 && bar.position % 4 === 2 && n.at > 0 && n !== leadEntrance && !bar.bridge) continue;
        n.velocity = Math.max(28, Math.round(n.velocity * (1 - space * (n.voice === 0 ? 0.39 : 0.26))));
      }
      pitched.push(n);
    }
  }
  for (const n of reading.notes) {
    if (n.voice === 6) strike(n, true);
    else if (floorBass) {
      pitched.push(n);
      machine.push(n);
    }
  }
  for (const {machine: a, chamber: b} of drums.values()) {
    const winner = (a?.level ?? 0) > (b?.level ?? 0) ? a : b;
    const velocity = Math.round((a?.level ?? 0) + (b?.level ?? 0));
    if (!winner || velocity < 26) continue;
    winner.n.velocity = Math.min(127, velocity);
    pitched.push(winner.n);
    if (winner === a) machine.push(winner.n);
  }
  if (floorBass) {
    bar.palette[3] = 28;
    bar.rhythm.layered = true;
    bar.bassStyle = 'Pedal ostinato';
  }
  if (depth >= 0.625) {
    bar.club = {style: m.machine.name, phase: bar.bridge ? 'Handoff' : reading.name};
    bar.arrangement = m.machine.name;
  }
  bar.notes = pitched.sort((a, b) => a.at - b.at || a.voice - b.voice || a.pitch - b.pitch);
  return machine;
}

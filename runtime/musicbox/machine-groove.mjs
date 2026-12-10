// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// An electronic movement has a long pedal, a two-bar drum and bass cell and
// eight-bar changes of instrumentation. Its place and colours survive replay.
import {pick, randomFor} from './forms.mjs';
import {settleMix} from './dance-floor.mjs';
import {dress} from './production.mjs';

export function movementStyle(seed, index) {
  const block = Math.floor((index - 1) / 3);
  const rotation = randomFor(seed, 'club movement', block);
  return ['club', 'mixed', 'chamber'][((index - 1) % 3 - Math.floor(rotation() * 3) + 3) % 3];
}
export function clubMovement(seed, index) {
  if (movementStyle(seed, index) !== 'club') return;
  return clubPalette(seed, index);
}
export function clubPalette(seed, index) {
  const block = Math.floor((index - 1) / 3);
  const r = randomFor(seed, 'sound system', index);
  const broken = (block + Math.floor(randomFor(seed, 'floor or breaks')() * 2)) % 2 === 1;
  return {
    broken,
    name: broken ? 'Cut breaks' : 'Warehouse techno',
    tempo: broken ? pick([134, 136, 138, 142, 144], r) : pick([124, 126, 128, 130, 132], r),
    start: pick([0, 0, 0, 8, 16], r),
    span: pick([40, 48, 56, 64], r),
    bassCell: Math.floor(r() * 3),
    stabCell: Math.floor(r() * 3),
    hatCell: Math.floor(r() * 3),
    swing: (broken ? 0.524 : 0.5) + Math.round(r() * (broken ? 20 : 9)) / 1000
  };
}

export function clubPhase(m) {
  const club = m.club;
  if (!club) return;
  const bars = Math.min(club.span, m.design.total - club.start - 4);
  const age = (m.bar ?? 0) - club.start;
  if (age < 0 || age >= bars) return;
  const remaining = bars - age;
  const drop = Math.max(16, Math.floor(bars / 16) * 8);
  const stripped = age === drop - 2 || age === drop - 1;
  return {
    age,
    bars,
    name:
      age < 4
        ? 'Build'
        : remaining <= 4
          ? 'Release'
          : stripped
            ? 'Breakdown'
            : age < drop
              ? 'Groove'
              : 'Drop',
    weight: Math.min(1, (age + 1) / 4, remaining / 4),
    stripped,
    returnBeat: age === drop
  };
}

// Keep beat two and four audible through the cuts. The syncopated bass drum
// changes shape over four bars, while the accent and ghost are separate strikes.
const brokenKicks = [
  [0, 7, 10],
  [0, 3, 9, 14],
  [0, 6, 10, 15],
  [0, 3, 8, 13]
];
const brokenHats = [
  [0, 2, 5, 6, 8, 10, 13, 14],
  [0, 2, 3, 6, 8, 11, 14, 15]
];
const floorBass = [
  [2, 6, 10, 14],
  [2, 7, 10, 14],
  [2, 6, 11, 14]
];
const brokenBass = [
  [2, 8, 13],
  [2, 6, 11],
  [2, 8, 12],
  [2, 6, 10, 15]
];
const register = (pitch, center) => pitch + 12 * Math.round((center - pitch) / 12);

export function scoreClubParts(bar, club, phase, chord, plan) {
  const {age, weight, stripped, returnBeat} = phase;
  const phrase = age % 4;
  const half = age % 2;
  const pulse = club.broken ? 'broken' : 'motor';
  const turn = (phrase + club.bassCell) % 4;
  const kicks = club.broken ? brokenKicks[turn] : [0, 4, 8, 12];
  const notes = [];
  const add = (voice, pitch, slot, gate, velocity, properties) => {
    const at = slot / 4;
    notes.push({
      voice,
      pitch,
      tone: bar.palette[voice],
      at,
      length: Math.min(4 - at, gate / 4),
      velocity: Math.round(velocity),
      ...properties
    });
  };
  const shell = club.broken ? 'circuit-breaks' : 'circuit-floor';
  const drum = (pitch, slot, gate, velocity) => add(6, pitch, slot, gate, velocity, {kitShell: shell});
  bar.rhythm = {
    name: club.name,
    style: pulse,
    shell,
    quiet: stripped,
    layered: true,
    restraint: false,
    compound: false,
    slots: 16,
    start: age * 16,
    swing: club.swing + ({straight: 0, gentle: 0.006, loose: 0.013}[plan.timing] ?? 0),
    accents: [...new Set([...kicks, 4, 12])].sort((a, b) => a - b),
    response: club.stabCell
  };
  bar.pedals = [];
  bar.palette[3] = 28;
  bar.bassStyle = 'Pedal ostinato';
  bar.production = 'Drum machine and acoustic shells';

  for (const slot of kicks) {
    if (stripped || (weight < 0.7 && slot !== 0 && slot !== 8)) continue;
    drum(36, slot, club.broken ? 1.1 : 1.65, (slot === 0 ? 114 : 104) * (0.7 + 0.3 * weight));
  }
  if (weight >= 0.5) {
    for (const slot of [4, 12]) {
      if (stripped && (age % 2 || slot === 4)) continue;
      drum(38, slot, club.broken ? 1.4 : 1.65, (slot === 12 ? 103 : 99) * (0.78 + 0.22 * weight));
    }
  }
  if (club.broken && !stripped && weight >= 0.75) {
    for (const slot of [
      [3, 9, 14],
      [2, 7, 11],
      [3, 6, 13],
      [7, 10]
    ][turn])
      drum(38, slot, 0.45, 40 + ((slot + club.hatCell) % 3) * 5);
  }
  // Return small changes to the same pocket every eight bars. The conductor's
  // answer controls the last sixteenth of a break, not every downbeat.
  if (age % 8 === 7 && weight >= 0.75) {
    drum(38, 14.5, 0.35, 60);
    if (plan.answer !== 'rest') drum(38, 15.4, 0.38, plan.figure === 'run' ? 82 : 69);
  }
  const hats = club.broken ? brokenHats[half] : [2, 6, 10, 14];
  for (const slot of hats) {
    if ((stripped || weight < 0.65) && slot !== 2 && slot !== 10) continue;
    const open = !stripped && slot === (club.broken ? 14 : 6 + 8 * half) && age >= 2;
    drum(
      open ? 46 : 42,
      slot,
      open ? 2.7 : 0.48,
      (open ? 72 : slot % 4 === 2 ? 65 : 49) * (0.76 + 0.24 * weight)
    );
  }
  if (!club.broken && !stripped && age >= 8 && age % 16 < 12 && weight === 1) {
    for (const slot of [3, 7, 11, 15])
      if ((slot + age + club.hatCell) % 3) drum(42, slot, 0.35, 40 + ((age + slot) % 4) * 2);
  }
  if (returnBeat) drum(49, 0, 4.5, 74);
  if (phase.name === 'Drop' && age % 8 < 4 && age % 2 === 0)
    for (const slot of [0, 8]) drum(51, slot, 2.2, slot ? 57 : 64);

  const root = register(chord[0], 43),
    fifth = register(chord[2], root + 7);
  const bass = club.broken ? brokenBass[turn] : floorBass[club.bassCell];
  for (const [i, slot] of bass.entries()) {
    if (stripped || weight < 0.5 || (weight < 0.85 && i % 2)) continue;
    const turnaround = phrase === 3 && i === bass.length - 1 && plan.bass !== 'hold';
    const pitch = turnaround ? (club.bassCell === 1 ? fifth : root + 12) : root;
    const nextKick = kicks.find((k) => k > slot) ?? 16;
    const gate = Math.min(nextKick - slot - 0.12, turnaround ? 0.75 : club.broken ? 1.8 : 1.25);
    add(3, pitch, slot, gate, (i === 0 ? 84 : 72) * (0.78 + 0.22 * weight), {technique: 'mute'});
    if (!turnaround && (i % 2 === 0 || club.broken))
      add(13, pitch - 12, slot, Math.min(gate, 1.45), i === 0 ? 75 : 64, {technique: 'finger'});
  }

  // Dub stabs share a voicing for the entire pedal. Long spaces expose the
  // kick's decay. Leave two beats clear after each chord for its tape returns.
  const stabSlot = [6, 10, 14][club.stabCell];
  if ((!stripped && age % 4 === 1 && weight >= 0.75) || (stripped && !half)) {
    const pitch = register(chord[1], 59);
    for (const [i, p] of [pitch, register(chord[2], pitch + 6)].entries())
      add(
        8,
        p,
        stripped ? 2 : stabSlot,
        stripped ? 3.25 : plan.answer === 'hold' ? 1.05 : 0.58,
        i ? 57 : 63,
        {technique: 'strike'}
      );
  }
  if (phase.name === 'Build' || phase.name === 'Release' || stripped) {
    if (age % 2 === 0)
      add(9, register(chord[2], 57), 0, 13.5, 45 + 7 * (1 - weight), {technique: 'flautando'});
  }

  bar.notes = notes.sort((a, b) => a.at - b.at || a.voice - b.voice || a.pitch - b.pitch);
}

export function writeClubBar(bar, club, phase, chord, plan) {
  scoreClubParts(bar, club, phase, chord, plan);
  dress(bar, bar.position, club.hatCell);
  settleMix(bar);
  finishClubParts(bar.notes, plan);
  return bar;
}

export function finishClubParts(notes, plan) {
  for (const n of notes) {
    if (n.voice === 6) {
      // Preserve the dry leading edge of the kick, snare and sixteenth hats.
      n.room = n.pitch === 36 ? 0.012 : n.pitch === 38 ? 0.095 : 0.065;
      n.drive = n.pitch === 36 ? 0.052 : n.pitch === 38 ? 0.075 : 0.018;
      n.taps = [];
    } else if (n.voice === 8) {
      n.room = 0.16;
      const depth = plan.space === 'dry' ? 0.15 : 0.32;
      n.taps = [
        [0.75, depth, -0.42, 0],
        [1.5, depth * 0.48, 0.52, 0]
      ];
    } else if (n.voice === 3) {
      n.mix = 0.61;
      n.room = 0.025;
      n.taps = [];
    }
  }
}

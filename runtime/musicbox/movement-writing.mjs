// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {pipeLow, pipeHigh} from './panpipes.mjs';
import {clamp, mod, pick, randomFor} from './forms.mjs';
import {composeCounterpoint, counterpointSubject, inspectCounterpoint} from './counterpoint.mjs';
import {writeInterlockingArps} from './interlocking-arps.mjs';
import {orchestrateBallad} from './ballad-orchestration.mjs';
import {exchangeClock, writeTheme, closeThematicPhrase, inventionSubject} from './thematic-phrases.mjs';
import {isPopWriting, popDesign, popSelection, preparePopBar, writePopEnsemble} from './pop-writing.mjs';

import {writingWords} from './writing-words.mjs';
const families = writingWords.slice(1);
const names = {
  phase: 'Phasing arpeggios',
  nocturne: 'Harp nocturne',
  breakbeat: 'Broken-beat variations',
  dialogue: 'Antiphonal song',
  chorale: 'Slow-moving chorale',
  counterpoint: 'Two-part invention',
  'city-pop': 'City-pop ensemble',
  'electro-pop': 'Electronic pop sequence',
  drone: 'Sustained drone'
};
const tempo = {
  phase: [101, 147],
  nocturne: [64, 89],
  breakbeat: [104, 166],
  dialogue: [75, 115],
  chorale: [54, 85],
  counterpoint: [72, 121],
  'city-pop': [88, 114],
  'electro-pop': [104, 137]
};
const homeWeights = {
  phase: 1.15,
  nocturne: 1.02,
  breakbeat: 1.1,
  dialogue: 1.12,
  chorale: 0.87,
  counterpoint: 0.47
};
const chamber = {
  phase: 0.8,
  nocturne: 1.4,
  breakbeat: 0.36,
  dialogue: 1.35,
  chorale: 1.1,
  counterpoint: 1.48
};
const club = {phase: 1.3, nocturne: 0.83, breakbeat: 1.85, dialogue: 0.83, chorale: 0.68, counterpoint: 0.54};
const grid = (n) => Math.round(n * 960) / 960;
const nearest = (pc, target) => target + mod(pc - target + 6, 12) - 6;

export function writingDesign(seed, index, edition = 16) {
  const r = randomFor(seed, index, 'ensemble music');
  const ranks = {};
  for (const letter of ['A', 'B', 'C', 'D'])
    ranks[letter] = families.map(() => -Math.log(Math.max(0.00001, r())));
  return {
    ranks,
    ...(edition >= 18 ? {pop: popDesign(seed, index)} : {}),
    speed: r(),
    colour: r(),
    subject: counterpointSubject(Math.floor(r() * 0x100000000)),
    centre: 66 + Math.floor(r() * 6),
    offbeat: Math.floor(r() * 3),
    quietBar: pick([3, 5, 7], r),
    inventionTones: pick(
      [
        [18, 23],
        [19, 15],
        [51, 24],
        [49, 18]
      ],
      r
    ),
    dialogueTones: pick(
      [
        [31, 19],
        [18, 51],
        [19, 24],
        [51, 18]
      ],
      r
    )
  };
}

function weight(family, blend, density, mood, atmosphere, language) {
  if (atmosphere === 3 && !['dialogue', 'nocturne', 'chorale'].includes(family)) return 0;
  let w = homeWeights[family] * (chamber[family] + ((club[family] - chamber[family]) * blend) / 4);
  const active = family === 'phase' || family === 'breakbeat';
  const held = family === 'nocturne' || family === 'chorale';
  w *= 1 + (density - 2) * (active ? 0.14 : held ? -0.11 : 0);
  if (mood === 'Still') w *= held ? 1.45 : active ? 0.72 : 1;
  if (mood === 'Bright') w *= active ? 1.29 : held ? 0.83 : 1;
  if (family === 'counterpoint' && language === 'Baroque') w *= 2.3;
  if (atmosphere === 2 && family === 'chorale') w *= 1.3;
  return w;
}

// Repeated A sections share their weighted draws. A B or C can choose a
// different ensemble; a guide change changes the weights, never the seed.
export function writingAt(design, letter, {blend, density, mood, atmosphere, edition}, plan, language) {
  if (atmosphere === 4) return 'drone';
  const chosen = plan?.writing;
  if (edition >= 18 && atmosphere < 3 && isPopWriting(chosen)) return chosen;
  if (families.includes(chosen) && (atmosphere !== 3 || ['dialogue', 'nocturne', 'chorale'].includes(chosen)))
    return chosen;
  if (edition >= 18) {
    const additional = popSelection(design.pop, letter, {blend, density, mood, atmosphere});
    if (additional) return additional;
  }
  const ranks = design.ranks[letter] ?? design.ranks.A,
    b = Number.isInteger(blend) ? blend : 2;
  let best = Infinity,
    family;
  families.forEach((id, i) => {
    const gravity = edition >= 17 && atmosphere < 3 ?
      (id==='phase' ? 4.6 : id==='nocturne' ? 4.2 : id==='counterpoint' ? .76 : 1) : 1;
    const draw = ranks[i] / (gravity * weight(id, b, density ?? 2, mood, atmosphere, language));
    if (draw < best) {
      family = id;
      best = draw;
    }
  });
  return family;
}

export function writingTempo(design, family, unit, mood, atmosphere, target) {
  if (family === 'drone') return target;
  const [slow, fast] = tempo[family];
  let pulse = slow + (fast - slow) * design.speed + (mood === 'Still' ? -4 : mood === 'Bright' ? 4 : 0);
  if (atmosphere === 3) pulse = Math.min(pulse, 61 + design.speed * 21);
  return (pulse * 0.88 + (target / unit) * 0.12) * unit;
}

function attack(bar, voice, tone, pitch, at, end, velocity, extra) {
  at = grid(at);
  end = grid(Math.min(bar.beats, end));
  if (end <= at) return;
  bar.palette[voice] = tone;
  bar.notes.push({
    voice,
    tone,
    pitch,
    at,
    length: grid(end - at),
    velocity,
    mix: 0.78,
    room: 0.17,
    drive: 0,
    taps: [],
    ...extra
  });
}
function chordNotes(bar, harmony) {
  return harmony?.chord ?? [0, bar.key.minor ? 3 : 4, 7].map((d) => 60 + bar.key.pc + d);
}
function airyBass(bar) {
  const bass = bar.notes.find((n) => n.voice === 3) ?? bar.notes.find((n) => n.voice === 13);
  bar.notes = bar.notes.filter((n) => n.droneRole);
  if (bass && bar.position % 4 !== 3) {
    const tone = 52;
    attack(
      bar,
      3,
      tone,
      bass.pitch,
      0,
      bar.beats * (bar.position % 2 ? 0.67 : 0.92),
      Math.min(66, bass.velocity),
      {bassTie: false, technique: 'legato', mix: 0.68, room: 0.07, writingRole: 'pedal'}
    );
  }
}
const closeTone = (classes, center) =>
  classes.map((pc) => nearest(pc, center)).sort((a, b) => Math.abs(a - center) - Math.abs(b - center))[0];
function trace(bar) {
  return bar.notes
    .filter((n) => [0, 1, 7, 8, 9, 10, 12].includes(n.voice) && !n.upperPluck)
    .sort((a, b) => a.at - b.at)
    .at(-1);
}
function harpReply(bar, m, harmony) {
  const phrase = bar.position % 8;
  if (bar.density === 0 || (phrase !== m.writing.quietBar && !(phrase === 1 && m.writing.colour > 0.64)))
    return;
  const source = trace(bar);
  if (!source || bar.notes.some((n) => n.voice === 4 || n.upperPluck)) return;
  const at = grid(Math.max(0.71 * bar.beats, source.at + Math.min(source.length, 0.23 * bar.beats)));
  if (at > bar.beats * 0.92) return;
  const p = closeTone(chordNotes(bar, harmony), Math.min(80, source.pitch));
  if (Math.abs(p - source.pitch) > 3) return;
  attack(bar, 4, 51, p, at, Math.min(bar.beats, at + 0.23 * bar.beats), 43, {
    technique: 'pluck',
    room: 0.23,
    mix: 0.58,
    writingRole: 'harp echo'
  });
}
function putLine(bar, voice, tone, pitch, from, to, velocity, role) {
  if (tone === 31 && pitch < pipeLow) pitch += 12;
  if (tone === 31 && pitch > pipeHigh) pitch -= 12;
  const gesture =
    tone === 31
      ? {technique: 'tongue', pipe: pitch - pipeLow}
      : {technique: [23, 24].includes(tone) ? 'legato' : [18, 19, 38].includes(tone) ? 'keys' : 'pluck'};
  const exposed = bar.atmosphere === 3 && (role === 'question' || role === 'reply');
  attack(bar, voice, tone, pitch, from * bar.beats, to * bar.beats, velocity, {
    ...gesture,
    writingRole: role,
    ...(exposed ? {ambientColour: true, ambientRole: role === 'question' ? 'melody' : 'answer'} : {})
  });
}
function dialogue(bar, m, harmony, dev, ambient) {
  if (ambient) bar.notes = bar.notes.filter((n) => n.droneRole);
  else airyBass(bar);
  const phase = bar.position % 8;
  if (phase === 7 || ((dev === 'pause' || bar.density <= 1) && phase === 3)) return;
  const upper = phase % 4 === 0 || phase % 4 === 3,
    voice = upper ? 0 : 1;
  const tone = m.writing.dialogueTones[upper ? 0 : 1];
  const chord = chordNotes(bar, harmony),
    field = harmony?.scale ?? chord;
  const centre = upper ? m.writing.centre + 3 : m.writing.centre - 5;
  const subject = m.writing.subject,
    n = ambient ? (phase % 2 ? 1 : 2) : Math.min(4, 2 + Math.floor(bar.density / 2));
  for (let i = 0; i < n; i++) {
    const raw =
      subject.degrees[i] * (dev === 'mirror' || !upper ? -1 : 1) + (dev === 'climb' ? phase % 3 : 0);
    const desired = centre + raw * 2 + (i === 0 ? 0 : m.theme[i % m.theme.length] % 3);
    const pitch = closeTone(i === 0 || i === n - 1 ? chord : field, desired);
    const start = (upper ? 0 : 0.12) + subject.onsets[i] * (ambient ? 0.85 : 1);
    const end =
      i === n - 1
        ? Math.min(0.92, start + (ambient ? 0.43 : 0.3))
        : start + (subject.onsets[i + 1] - subject.onsets[i]) * 0.79;
    putLine(
      bar,
      voice,
      tone,
      pitch,
      start,
      end,
      (upper ? 66 : 58) - (i % 2) * 3,
      upper ? 'question' : 'reply'
    );
  }
  harpReply(bar, m, harmony);
}
function chorale(bar, m, harmony, ambient, dev) {
  if (ambient) bar.notes = bar.notes.filter((n) => n.droneRole);
  else airyBass(bar);
  const chord = chordNotes(bar, harmony),
    pcs = [...new Set(chord.map((p) => mod(p, 12)))];
  const phase = bar.position % 8;
  const home = [51, 61, 71],
    previous = m.choraleHand ?? home;
  const hand = home.map((p, i) => closeTone(pcs, clamp(previous[i], p - 3, p + 3)));
  // The outer voices have distinct chord members whenever the register allows.
  if (mod(hand[2] - hand[0], 12) === 0 && pcs.length > 1)
    hand[2] = closeTone(
      pcs.filter((pc) => pc !== mod(hand[0], 12)),
      home[2]
    );
  if (dev === 'climb' && phase >= 2 && phase <= 5) {
    const next = closeTone(pcs, Math.min(home[2] + 5, previous[2] + 2));
    if (next - hand[1] >= 3) hand[2] = next;
  } else if (dev === 'mirror' && phase % 4 === 2) {
    hand[0] = closeTone(pcs, home[0] - 3);
    hand[2] = closeTone(pcs, home[2] + 2);
  }
  m.choraleHand = hand;
  const bands = [
    [9, 23],
    [8, 19],
    [10, 24]
  ];
  for (let i = 0; i < 3; i++) {
    if (
      ((phase === 7 || (dev === 'pause' && phase === 3)) && i !== 1) ||
      (bar.density < 2 && i === 2) ||
      (ambient && phase % 2 && i === 0)
    )
      continue;
    const [seat, tone] = bands[i];
    const at = i === 0 ? 0 : ((phase + i) % 3) * 0.1;
    const end = phase === 7 ? 0.42 : [0.96, 0.81, 0.91][i];
    putLine(bar, seat, tone, hand[i], at, end, 49 + i * 3, 'chorale');
  }
  harpReply(bar, m, harmony);
}
const breaks = [
  [0, 0.375, 0.625],
  [0, 0.31, 0.81],
  [0, 0.4375, 0.75]
];
function breakbeat(bar, m, harmony, dev) {
  const phase = bar.position % 8,
    density = bar.density,
    chord = chordNotes(bar, harmony);
  const originals = bar.notes;
  bar.notes = originals.filter(
    (n) =>
      n.voice !== 6 &&
      ![2, 4, 5].includes(n.voice) &&
      (n.droneRole ||
        n.voice === 3 ||
        n.voice === 13 ||
        (n.voice === 0 && phase % 4 !== 3) ||
        ((n.voice === 7 || n.voice === 8) && phase % 2 === 0))
  );
  const kit = (pitch, pos, velocity) => {
    const stored = originals.find((n) => n.voice === 6 && n.pitch === pitch);
    attack(bar, 6, 11, pitch, pos * bar.beats, (pos + 0.065) * bar.beats, velocity, {
      kitShell: stored?.kitShell ?? bar.rhythm?.shell,
      technique: 'strike',
      mix: pitch === 42 ? 0.61 : 0.83,
      room: 0.1,
      writingRole: 'broken beat'
    });
  };
  const breath = phase === 7 || (dev === 'pause' && phase === 3);
  const hits = breaks[m.writing.offbeat];
  if (!breath || density > 2) kit(36, 0, 78);
  if (!breath) {
    if (density >= 2) kit(36, hits[1 + (phase % 2)], 69);
    if (density > 0) kit(38, phase % 4 === 2 ? 0.625 : 0.5, 75);
    if (density >= 3 && phase % 4 === 1) kit(37, 0.875, 49);
    if (density >= 2) for (const at of phase % 2 ? [0.125, 0.625] : [0.25, 0.75]) kit(42, at, 50);
  }
  const rhythm = breath ? [] : phase % 2 ? [0.25, 0.6875] : [0.1875, 0.5625, 0.875];
  for (const [i, at] of rhythm.slice(0, density === 0 ? 1 : density < 3 ? 2 : 3).entries()) {
    const degree = mod(
      m.writing.subject.degrees[(i + (phase % 2)) % 4] * (dev === 'mirror' ? -1 : 1),
      chord.length
    );
    putLine(bar, 2, 48, nearest(chord[degree], 58), at, at + 0.08, 52 + i * 2, 'offbeat');
  }
  harpReply(bar, m, harmony);
}

function ambientArpeggio(bar, m, harmony) {
  // A returning three-note window leaves several complete measures of air.
  // The harp/synth borrows the actual pedal and supporting voices at this
  // entrance. Its place and colour stay recognizable across repetitions.
  const phase = mod(bar.position + m.writing.offbeat, 12);
  if (
    bar.density === 0 ||
    phase >= Math.min(4, bar.density) ||
    (bar.density === 1 && Math.floor(bar.position / 12) % 2)
  )
    return;
  const seat = [4, 2].find((v) => bar.notes.every((n) => n.voice !== v));
  if (seat === undefined) return;
  const pedal = bar.notes.find((n) => n.droneRole === 'pedal');
  if (!pedal) return;
  const root = mod(pedal.pitch, 12);
  const fifth = bar.notes.find((n) => n.droneRole === 'fifth');
  const chord = chordNotes(bar, harmony).map((p) => mod(p, 12));
  const third =
    chord.find((p) => [3, 4].includes(mod(p - root, 12))) ?? mod(root + (bar.key.minor ? 3 : 4), 12);
  const classes = [root, third, mod(fifth?.pitch ?? root + 7, 12)];
  const retained = bar.notes.filter((n) => n.length > 0.24 * bar.beats && n.voice !== 6);
  const pitches = classes.map((pc, i) => {
    const options = Array.from({length: 24}, (_, j) => 57 + j).filter(
      (p) => mod(p, 12) === pc && retained.every((n) => Math.abs(p - n.pitch) !== 1)
    );
    return options.sort(
      (a, b) => Math.abs(a - (m.writing.centre - 3 + i * 2)) - Math.abs(b - (m.writing.centre - 3 + i * 2))
    )[0];
  });
  if (pitches.some((p) => p === undefined) || new Set(pitches).size < 2) return;
  const tone = m.writing.colour < 0.54 ? 51 : 49;
  const rhythm = m.writing.offbeat === 0 ? [0.12, 0.39, 0.68] : [0.1, 0.43, 0.7];
  const contour = m.writing.colour < 0.65 ? [0, 2, 1] : [1, 0, 2];
  const count = bar.density === 1 ? 2 : 3;
  for (let i = 0; i < count; i++) {
    const start = rhythm[i] * bar.beats,
      pitch = pitches[contour[i]];
    const nearLead = retained.some(
      (n) =>
        (n.ambientRole === 'melody' || n.writingRole === 'question' || n.writingRole === 'reply') &&
        Math.abs(n.pitch - pitch) < 3 &&
        n.at <= start &&
        n.at + n.length > start
    );
    if (!nearLead)
      attack(bar, seat, tone, pitch, start, start + bar.beats * 0.13, i === 0 ? 49 : 44, {
        arpHand: 'answer',
        writingRole: 'ambient arpeggio',
        technique: 'pluck',
        mix: 0.63,
        room: 0.24
      });
  }
}

export function writeMovementEnsemble(bar, m, seed, harmony, plan, thematic) {
  const family = bar.writing,
    ambient = bar.atmosphere === 3;
  bar.arrangement = names[family];
  if (family === 'drone' || bar.bridge) {
    m.inventionPrevious = [];
    return;
  }
  const changed = m.lastWriting !== family;
  if (changed) {
    m.inventionPrevious = [];
    m.choraleHand = undefined;
    m.balladPad = m.balladBass = null;
    if (m.writing.pop) {
      m.popHand = undefined;
      m.popPickup = undefined;
    }
    m.lastWriting = family;
  }
  const dev = plan.development ?? 'return';
  if (isPopWriting(family)) {
    preparePopBar(bar, m);
    writeTheme(bar, m, harmony, thematic);
    writePopEnsemble(bar, m, harmony, plan);
  } else if (family === 'phase' || family === 'nocturne') {
    writeInterlockingArps(bar, m, seed, harmony);
    if (thematic && !ambient) {
      exchangeClock(bar,m,thematic);
      writeTheme(bar,m,harmony,thematic);
    }
    orchestrateBallad(bar, m, seed, harmony);
    if (
      !ambient &&
      family === 'nocturne' &&
      (bar.position % 8 === m.writing.quietBar || (dev === 'pause' && bar.position % 4 === 3))
    )
      bar.notes = bar.notes.filter((n) => n.arpHand !== 'ground');
  } else if (family === 'breakbeat') breakbeat(bar, m, harmony, dev);
  else if (family === 'dialogue') dialogue(bar, m, harmony, dev, ambient);
  else if (family === 'chorale') chorale(bar, m, harmony, ambient, dev);
  else if (family === 'counterpoint') {
    airyBass(bar);
    const pair = composeCounterpoint({
      subject: thematic ? inventionSubject(m,thematic) : m.writing.subject,
      key: bar.key,
      chord: chordNotes(bar, harmony),
      scale: harmony?.scale,
      beats: bar.beats,
      position: bar.position % bar.sectionBars,
      density: bar.density,
      development: dev,
      previous: m.inventionPrevious,
      tones: m.writing.inventionTones
    });
    if (thematic) for (const voice of [0,1]) {
      const theme=pair.filter(n=>n.voice===voice && ['statement','fifth-answer','episode'].includes(n.counterpointGesture));
      theme.forEach((n,index)=>{ n.motifRole=voice ? 'answer' : 'subject'; n.motifIndex=index; });
    }
    for (const n of pair) bar.palette[n.voice] = n.tone;
    bar.notes.push(...pair);
    const clashes = bar.notes.filter(
      (n) => n.droneRole === 'colour' && pair.some((p) => Math.abs(p.pitch - n.pitch) === 1)
    );
    if (clashes.length) bar.notes = bar.notes.filter((n) => !clashes.includes(n));
    bar.counterpoint = inspectCounterpoint(pair);
    m.inventionPrevious = pair;
  }
  if (ambient) ambientArpeggio(bar, m, harmony);
  if (thematic && !isPopWriting(family)) {
    if (ambient || family!=='phase' && family!=='nocturne') writeTheme(bar,m,harmony,thematic);
    closeThematicPhrase(bar,m,harmony,thematic);
  }
  if (!bar.notes.some((n) => n.voice === 7) && bar.pedals?.length) bar.pedals = [[0, 0]];
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mod, randomFor} from './forms.mjs';
import {closeHand} from './harmonic-guide.mjs';
import {formAt} from './ground.mjs';

export const isPopWriting = family => family === 'city-pop' || family === 'electro-pop';
// Two adjacent grooves can share the downbeat while using radically different
// kick weights. Let the drummer hand over the pulse before the new band opens.
export function easePopEntrance(bar, movement) {
  const previous = movement.previousPulse;
  if (bar.bridge || bar.atmosphere >= 3) {
    movement.previousPulse = undefined;
    return;
  }
  let kick = 0;
  for (const n of bar.notes) if (n.voice === 6 && n.pitch === 36)
    kick = Math.max(kick, (n.mix ?? 1) * (n.velocity / 100) ** 1.5);
  let entry = previous?.entry;
  if (previous?.family !== bar.writing) {
    entry = undefined;
    if (previous?.kick && kick && (isPopWriting(previous.family) || isPopWriting(bar.writing))) {
      const gap = 20 * Math.log10(previous.kick / kick);
      if (Math.abs(gap) > 4) entry = {bar: bar.number,
        db: Math.sign(gap) * Math.min(gap > 0 ? 3 : 5, Math.abs(gap) - 2)};
    }
  }
  if (entry && bar.number - entry.bar >= 2) entry = undefined;
  if (entry) for (const n of bar.notes) {
    const phase = (bar.number - entry.bar + n.at / bar.beats) / 2;
    // A smooth two-measure fade keeps the first backbeat near its downbeat
    // and meets the full groove with zero slope at the far end.
    const ride = entry.db * (1 - phase * phase * (3 - 2 * phase));
    if (n.voice === 6) {
      // Velocity has a 1.5-power amplitude curve. The same light-to-firm
      // strikes and their exact times go into MIDI and the local performance.
      n.velocity = Math.max(1, Math.min(127, Math.round(n.velocity * 10 ** (ride / 30))));
    } else if (ride < 0 && n.voice >= 7 && n.voice <= 10 && !n.motifRole && !n.arpHand && !n.ambientRole) {
      n.mix = (n.mix ?? 1) * 10 ** (.65 * ride / 20);
    }
  }
  movement.previousPulse = {family: bar.writing, kick, entry};
}
const kit = 6, keys = 7, bass = 3;
const contourBass = 56, chorusPoly = 57, bellKeys = 58, circuitKit = 59;
const grid = t => Math.round(t * 960) / 960;
const near = (pitch, target) => target + mod(pitch - target + 6, 12) - 6;
const phrasePlace = bar => (bar.position % bar.sectionBars) % 8;
const cells = [
  [0, null, 1, 2, null],
  [0, 1, null, 2, null, 1, null],
  [0, null, 2, null, 1, 2, null]
];
const answers = [[1], [2, 6], [1, 3]];

// Separate section draws keep every older movement's random sequence intact.
// Returning to the same letter recalls its ensemble and the original cell.
export function popDesign(seed, movement) {
  const r = randomFor(seed, movement, 'pop ensemble');
  return {
    sections: Object.fromEntries(['A', 'B', 'C', 'D'].map(letter => [letter, r()])),
    turn: Math.floor(r() * 3), pocket: .018 + .015 * r(), comp: Math.floor(r() * 3),
    cell: Math.floor(r() * cells.length), lead: r() < .55 ? 0 : 1,
    register: 57 + Math.floor(r() * 5), reverse: r() < .5
  };
}

export function popSelection(design, letter, {blend, density = 2, mood, atmosphere}) {
  if (!design || atmosphere >= 3) return;
  const balance = Number.isInteger(blend) ? blend : 2;
  const motion = (mood === 'Still' ? .64 : mood === 'Bright' ? 1.08 : 1) * (.82 + density * .06);
  const city = (.075 + .012 * balance) * motion, electronic = (.032 + .02 * balance) * motion;
  const ticket = design.sections[letter] ?? design.sections.A;
  if (ticket < city) return 'city-pop';
  if (ticket >= 1 - electronic) return 'electro-pop';
}

// These intervals are relative to the moving root. The bass supplies the
// foundation. The keyboard carries the third and seventh (or sixth) and can
// retain the ninth as the other fingers resolve the dominant by a semitone.
const shells = {
  '': [0, 4, 7], m: [0, 3, 7], '6': [4, 7, 9], m6: [3, 7, 9],
  '6/9': [4, 9, 14], 'm6/9': [3, 9, 14], maj7: [4, 7, 11], m7: [3, 7, 10],
  maj9: [4, 11, 14], m9: [3, 10, 14], '7': [4, 7, 10], '9': [4, 10, 14],
  '7♭9': [4, 10, 13], 'ø7': [3, 6, 10], add9: [2, 4, 7], 'm(add9)': [2, 3, 7], sus4: [0, 5, 7]
};
function harmony(degree, root, quality, name, level, extra = {}) {
  const members = shells[quality];
  const hand = (level === 0 ? [members[0], members.at(-1)] : members).map(p => root + p);
  if (level === 4 && members[0] && !members.includes(7) && !members.includes(6)) hand.push(root + 7);
  return {degree, root, quality, hand, role: name, ...extra};
}

// A reusable eight-measure reading. Roots and hand members are semitone
// offsets from the tonic; harmonicAt transposes and voices them for the score.
// Basic harmony keeps its tonic for longer. Higher settings can tonicize ii/iv
// and hear the tritone guide tones resolve before the tonic itself returns.
export function popHarmony(family, key, position, {level = 2, variation = 0, section = 'A', cadence = 'resolve'} = {}) {
  if (!isPopWriting(family)) return;
  const place = mod(position, 8), minor = !!key.minor;
  const chord = (degree, root, quality, name, extra) => harmony(degree, root, quality, name, level, extra);
  const triad = minor ? 'm' : '';
  const colour = minor ? 'm6/9' : '6/9';
  if (family === 'electro-pop') {
    const pedal = {bass: 0, bassDegree: 0, language: 'Synth pop'};
    if (level && (place === 3 || place === 4 || section === 'B' && place === 5)) {
      const raised = variation === 1 && level >= 2;
      return chord(raised ? 6 : 3, raised ? 10 : 5, level < 2 ? '' : 'add9',
        'Upper chord over the tonic pedal', pedal);
    }
    if (place === 6 && level >= 2) return chord(4, 7, 'sus4', 'Suspended turn over pedal', pedal);
    return chord(0, 0, level < 2 ? triad : minor ? 'm(add9)' : 'add9',
      place === 7 ? 'Cell returns to the pedal' : 'Sequencer pedal', pedal);
  }
  const jazz = {language: 'Jazz pop'};
  const city = (degree, root, quality, name) => chord(degree, root, quality, name, jazz);
  const home = (name, seventh = false) => city(0, 0,
    level < 1 ? triad : level < 3 ? (minor ? 'm6' : '6') : seventh && !minor ? 'maj9' : colour, name);
  if (level === 0) {
    if (place >= 4 && place <= 5) return city(3, 5, minor ? 'm' : '', 'Subdominant');
    if (place === 6) return city(4, 7, '', 'Dominant');
    return home('Tonic');
  }
  if (place < 2) return home(place ? 'Held tonic colour' : 'Tonic colour', variation !== 1);
  if (place === 2) {
    if (variation === 1 || (section !== 'A' && variation === 0))
      return city(3, 5, minor ? 'm7' : level >= 3 ? 'maj9' : 'maj7', 'Subdominant colour');
    if (variation === 2) return home('Held tonic colour', true);
    return city(minor ? 2 : 5, minor ? 3 : 9, minor ? 'maj7' : 'm7', 'Relative colour');
  }
  if (place === 3 && level >= 2)
    return city(minor ? 0 : 5, minor ? 0 : 9, level >= 3 ? '9' : '7',
      minor ? 'Secondary dominant of iv' : 'Secondary dominant of ii');
  if (minor && (place === 3 || place === 4)) return city(3, 5, level >= 3 ? 'm9' : 'm7', 'Subdominant reply');
  if (place <= 5) return city(1, 2, minor ? 'ø7' : level >= 3 ? 'm9' : 'm7', 'Predominant');
  if (place === 6 || cadence === 'linger')
    return city(4, 7, level < 2 ? '' : level < 3 ? '7' : minor ? '7♭9' : '9',
      place === 7 ? 'Half cadence' : 'Dominant approach');
  if (cadence === 'interrupt') return city(5, minor ? 8 : 9, minor ? 'maj7' : 'm7', 'Deceptive arrival');
  return home('Tonic arrival');
}

export function preparePopBar(bar, movement) {
  bar.notes = bar.notes.filter(n => n.droneRole);
  bar.pedals = [];
  const machine = bar.writing === 'electro-pop';
  const swing = machine ? .5 : .5 + movement.writing.pop.pocket;
  if (bar.rhythm) bar.rhythm = {...bar.rhythm, swing, name: machine ? 'Straight sequencer' : 'Syncopated pocket'};
  if (bar.groove) bar.groove = {...bar.groove, swing};
}

// Use the same tilt and pulse landmarks for every recurrence of the groove.
// Time remains in quarter beats, including a three-beat or compound measure.
function add(bar, voice, tone, pitch, at, length, velocity, popRole, extra) {
  const start = grid(at), end = grid(Math.min(bar.beats, at + length));
  if (start < 0 || end <= start) return;
  bar.palette[voice] = tone;
  bar.notes.push({voice, tone, pitch, at: start, length: grid(end - start), velocity,
    mix: .76, room: .13, drive: 0, taps: [], popRole, ...extra});
}

function writeKit(bar, m, electronic, breath) {
  const design = m.writing.pop, density = bar.density;
  const patch = electronic ? circuitKit : 11;
  const hit = (p, at, v, role = 'kit') => add(bar, kit, patch, p, at, .16, v, role, {mix: .84, room: .035});
  const place = phrasePlace(bar);
  hit(36, 0, electronic ? 74 : 77);
  if (density === 0 || breath) return;
  for (let beat = 0; beat < bar.beats; beat++) {
    const last = beat + 1 >= bar.beats;
    if (beat && beat % 2) hit(electronic ? 39 : 38, beat + (electronic ? 0 : design.pocket), 70);
    else if (beat === 2 && density >= 2) hit(36, beat + (electronic ? 0 : -.25), 67);
    if (density < 2 && beat % 2) continue;
    if (!electronic || density >= 3) hit(42, beat, beat % 2 ? 48 : 53);
    if (density >= 2 && !(last && place % 4 === 3))
      hit(42, beat + .5 + (electronic ? 0 : design.pocket / 2), beat % 2 ? 45 : 48);
  }
  // The kit takes one short response in a gap left by the synth cell. The
  // next downbeat returns on the identical master clock.
  if (electronic && place === 6 && density >= 2) {
    hit(45, bar.beats - .75, 57, 'kit answer');
    hit(47, bar.beats - .25, 52, 'kit answer');
  }
}

function cityBass(bar, m, sonority, density, breath) {
  const d = m.writing.pop, place = phrasePlace(bar);
  const root = near(sonority.bass, 39 + (d.comp % 2) * 2);
  const tied = m.popPickup?.at === bar.number && m.popPickup.pitch === root;
  const play = (pitch, at, gate, v, extra = {}) => add(bar, bass, contourBass, pitch, at, gate, v, 'bass',
    {technique: 'hold', mix: .83, room: .035, ...extra});
  // The second bar of the current written pair is known. An uncommitted
  // future pair may instead switch ensemble, harmony guide or movement.
  const pickup = !breath && place % 2 === 0 && density >= 2;
  const fifth = !breath && density >= 3 && place % 4 === 1 && bar.beats > 2;
  const lastAttack = pickup ? bar.beats - .5 : fifth ? bar.beats - .75 : bar.beats;
  const middle = !breath && density >= 2 && bar.beats >= 3 ? (d.comp === 1 ? 1.5 : 1.75) : undefined;
  const firstGate = breath ? bar.beats * .64 : density < 2 ? bar.beats * .83 :
    Math.min(1.55, (middle ?? lastAttack) - .055);
  play(root, 0, firstGate,
    71, tied ? {bassTie: true} : {});
  m.popPickup = null;
  if (breath || density === 0) return;
  const up = near(sonority.chord[2], root + 6);
  if (middle !== undefined) {
    play(place % 2 ? up : root, middle, Math.min(.68, lastAttack - middle - .055), 60);
  }
  if (pickup) {
    const form = formAt(m, bar.position + 1);
    const next = popHarmony(bar.writing, bar.key, form.local,
      {level: bar.harmonyLevel, variation: d.turn, section: form.letter, cadence: bar.motif.cadential});
    const target = near(bar.key.pc + (next.bass ?? next.root), 39 + (d.comp % 2) * 2);
    play(target, bar.beats - .5, .5, 64, {popRole: 'bass anticipation'});
    m.popPickup = {at: bar.number + 1, pitch: target};
  } else if (fifth) play(up, lastAttack, .48, 57);
}

function cityKeys(bar, m, sonority, heads, breath) {
  const d = m.writing.pop;
  let hand = closeHand(sonority.hand, m.popHand ?? m.keyboardLast);
  if (bar.density < 2 && hand.length > 2) {
    // The third and seventh define ii–V even when the arranger takes the added
    // ninth out. Two arbitrarily chosen outer notes need not carry either.
    const root = sonority.chord[0], third = sonority.chord[1];
    const guide = [third, root + (sonority.name.includes('maj') ? 11 : sonority.name.includes('6') ? 9 : 10)];
    const voices = hand.filter(p => guide.some(g => mod(p - g, 12) === 0));
    hand = voices.length === 2 ? voices : [hand[0], hand.at(-1)];
  }
  const place = phrasePlace(bar);
  const comp = breath || bar.density === 0 ? [breath ? .5 : .75] :
    place % 2 ? [.5, bar.beats - (d.comp === 2 ? .75 : .5)] :
    [d.comp === 1 ? .75 : .5, ...(bar.density >= 3 && bar.beats >= 3 ? [1.5] : []), bar.beats - .5];
  let touched = false;
  for (const [index, nominal] of [...new Set(comp)].entries()) {
    const at = nominal + d.pocket, next = heads.find(h => h.voice === keys && h.at >= at);
    const gate = Math.min(breath ? bar.beats * .44 : place % 2 && index === 0 ? .72 : .34,
      next ? next.at - at - .045 : Infinity);
    if (gate < .15 || heads.some(h => h.voice === keys && h.at <= at && at < h.at + h.length + .055)) continue;
    for (const pitch of hand) {
      const arrival = place === 7 && pitch === hand.at(-1);
      add(bar, keys, bellKeys, pitch, at, gate, index ? 53 : 60, 'comp', {
        technique: 'pluck', mix: .69, room: .15, ...(arrival ? {motifRole: 'cadence'} : {})
      });
    }
    touched = true;
  }
  // If the pianist's melody occupies every comping window, the synth takes
  // one quiet shell in a different register instead of retriggering the keys.
  if (!touched && heads.length && bar.density >= 2) {
    const at = .5 + d.pocket, gate = Math.min(.86, bar.beats - at);
    const active = heads.filter(n => n.at < at + gate && n.at + n.length > at);
    for (const pitch of hand) {
      const low = active.some(n => Math.abs(n.pitch - pitch) < 4) ? pitch - 12 : pitch;
      if (low < 47) continue;
      add(bar, 10, chorusPoly, low, at, gate, 44, 'comp', {technique: 'hold', mix: .60, room: .19});
      touched = true;
    }
  }
  if (touched) m.popHand = hand;
}

function electronicParts(bar, m, sonority, heads, plan, breath) {
  const d = m.writing.pop, cell = cells[d.cell], replies = answers[d.cell];
  const density = bar.density, place = phrasePlace(bar);
  const slots = Math.round(bar.beats * 4), phase = (bar.position % bar.sectionBars) * slots;
  const center = d.register;
  const pitch = (index, up) => near(sonority.chord[index], center + (up ? 9 : 0) + (index === 1 ? 1 : 0));
  const pedal = near(sonority.bass, 39);
  add(bar, bass, contourBass, pedal, 0, breath ? bar.beats * .55 : (density < 2 ? 1.26 : .69), 71, 'bass',
    {technique: 'hold', mix: .82, room: .025});
  if (!breath && density >= 2 && bar.beats > 2)
    add(bar, bass, contourBass, place % 2 ? pedal : pedal + 12, 2, .48, 61, 'bass', {mix: .78, room: .025});
  // The sequence restarts at its eight-measure refrain. Inside the refrain
  // its five/seven-step pitch cycle travels across the metrical barline.
  for (let i = 0; i < slots; i++) {
    if (breath && i >= slots * .48 || place === 6 && i >= slots - 4) continue;
    const step = mod((phase % (8 * slots)) + i, cell.length), member = cell[step];
    const answer = member === null;
    if (density < 2 && i % 2 || answer && (density < 2 || !replies.includes(step))) continue;
    if (answer && plan.interplay === 'hold' && place % 2) continue;
    const late = answer && step === replies[0] ? d.pocket : 0;
    const at = i / 4 + late;
    const index = answer ? (plan.interplay === 'turn' ? 1 : 2) : d.reverse ? [0, 2, 1][member] : member;
    const note = pitch(index, answer);
    if (heads.some(h => Math.abs(h.pitch - note) < 4 && at < h.at + h.length && h.at < at + .19)) continue;
    add(bar, answer ? 4 : 2, answer ? 49 : 48, note, at, answer ? .10 : step === 0 ? .23 : .15,
      answer ? 53 : step === 0 ? 62 : 56, answer ? 'hocket' : 'clock',
      {arpHand: answer ? 'answer' : 'ground', arpStep: step, mix: answer ? .66 : .74, room: answer ? .20 : .07});
  }
  if (!breath && density >= 2 && (place === 0 || place === 3 || place === 4)) {
    const hand = closeHand(sonority.hand, m.popHand);
    for (const p of hand.filter((_,i) => i === 0 || i === hand.length - 1))
      add(bar, 10, chorusPoly, p, .5, bar.beats - .66, 45, 'pad', {technique: 'hold', mix: .61, room: .21});
    m.popHand = hand;
  }
}

export function writePopEnsemble(bar, m, sonority, plan) {
  const electronic = bar.writing === 'electro-pop';
  const heads = bar.notes.filter(n => n.motifRole === 'subject' || n.motifRole === 'answer');
  for (const n of heads) n.popRole = n.motifRole === 'answer' ? 'answer' : 'melody';
  const place = phrasePlace(bar);
  const breath = place === 7 || plan.development === 'pause' && place === 3;
  if (electronic) electronicParts(bar, m, sonority, heads, plan, breath);
  else {
    cityBass(bar, m, sonority, bar.density, breath);
    cityKeys(bar, m, sonority, heads, breath);
  }
  writeKit(bar, m, electronic, breath);
  // The fifth of a held tonic can keep sounding through a turnaround. Release
  // any upper bed a semitone from a newly voiced comping or foreground player.
  const played = bar.notes.filter(n => n.popRole === 'comp' || n.popRole === 'melody' || n.popRole === 'answer');
  bar.notes = bar.notes.filter(n => !n.droneRole || !played.some(p => Math.abs(n.pitch - p.pitch) === 1));
}

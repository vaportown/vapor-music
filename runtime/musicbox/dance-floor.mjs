// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, pick, randomFor} from './forms.mjs';

// Five sustained rhythmic dialects. Slots are sixteenths in simple meter and
// six subdivisions of the dotted pulse in compound meter. The accent cycle
// can cross a notated bar; the cadence and the downbeat still have a home.
const kits = {reel: 'frame', broken: 'breaks', motor: 'club', ribbon: 'frame', tide: 'brush'};
const grooves = {
  reel: {
    name: 'Heel and toe',
    period: 12,
    accents: [0, 3, 6, 10],
    kick: [0, 6],
    snare: [3, 9],
    ghost: [8, 11],
    hat: [0, 2, 4, 6, 8, 10]
  },
  broken: {
    name: 'Broken steps',
    period: 16,
    accents: [0, 3, 7, 10, 14],
    kick: [0, 7, 10],
    snare: [4, 12],
    ghost: [3, 11, 14],
    hat: [0, 2, 5, 6, 8, 10, 13, 14]
  },
  motor: {
    name: 'Night motor',
    period: 16,
    accents: [0, 3, 6, 8, 12, 14],
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    ghost: [6, 15],
    hat: [2, 6, 10, 14]
  },
  ribbon: {
    name: 'Ribbon round',
    period: 16,
    accents: [0, 3, 6, 10, 13],
    kick: [0, 6, 13],
    snare: [4, 12],
    ghost: [2, 9, 15],
    hat: [2, 5, 8, 11, 14]
  },
  tide: {
    name: 'Half-time tide',
    period: 16,
    accents: [0, 6, 8, 14],
    kick: [0, 11],
    snare: [8],
    ghost: [7, 14],
    hat: [2, 6, 10, 14]
  }
};
export function rhythmForBar(seed, m, form, plan, bridge, pocket) {
  const compound = m.dance.meter[1] === 8;
  const chapter = Math.floor(m.bar / 16);
  const r = randomFor(seed, 'feet', m.index, chapter);
  if (!m.rhythmCell || m.bar % 16 === 0) {
    const choice = {
      step: ['motor', 'reel', 'ribbon'],
      skip: ['broken', 'broken', 'ribbon'],
      circle: ['reel', 'ribbon', 'motor'],
      float: ['tide', 'ribbon', 'broken']
    }[plan.rhythm] ?? ['reel', 'tide'];
    const style = compound && r() < 0.48 ? 'reel' : pick(choice, r);
    m.rhythmCell = {
      style,
      counter: pick([5, 7, 9], r),
      phase: Math.floor(r() * 3),
      response: Math.floor(r() * 3),
      shell: kits[style]
    };
  }
  const {style, counter, phase, response, shell} = m.rhythmCell,
    cell = grooves[style];
  const target = {straight: 0.502, gentle: 0.525, loose: 0.55}[plan.timing] ?? 0.52;
  m.swing = (m.swing ?? target) + clamp(target - (m.swing ?? target), -0.0045, 0.0045);
  const slots = compound ? m.dance.meter[0] * 2 : m.dance.meter[0] * 4;
  const quiet = !!bridge || form.process === 'Afterglow';
  const start = m.bar * slots;
  let accents = Array.from({length: slots}, (_, i) => i).filter((i) =>
    cell.accents.includes((start + i) % cell.period)
  );
  const restraint = !m.studio?.active && (m.paletteId + chapter) % 4 === 1 && form.letter === 'A';
  // A studio passage keeps its original arrival, central groove, and release.
  // The pianist and the answering hand anticipate its actual kick and backbeat.
  const inPocket = pocket?.depth >= 0.6;
  if (inPocket) {
    const pulse = compound ? 6 : 4,
      pulses = slots / pulse,
      hits = [];
    for (let i = 0; i < pulses; i++) {
      const beat = pocket.age * pulses + i,
        base = i * pulse;
      if (pocket.style === 'Broken relay' && beat % 4 === 2) hits.push(base + Math.round(0.74 * pulse));
      else hits.push(base);
      if (beat % 2 === 1) hits.push(base + Math.round(pulse * 0.5));
    }
    accents = hits.filter((s) => s < slots);
  }
  return {
    style,
    name: inPocket ? pocket.style : restraint ? 'Chamber ground' : cell.name,
    quiet,
    compound,
    slots,
    counter,
    phase,
    accents,
    start,
    response,
    shell: inPocket ? (pocket.style === 'Broken relay' ? 'breaks' : 'club') : shell,
    restraint,
    swing: Math.round(m.swing * 10000) / 10000,
    layered: !bridge && (chapter + m.paletteId) % 4 !== 2 && (form.letter !== 'A' || chapter % 3 === 0)
  };
}
export function danceKit(bar, rhythm, form) {
  if (rhythm.restraint && !bar.groove) {
    for (const n of bar.notes) if (n.voice === 6) n.kitShell = 'brush';
    return;
  }
  const {slots, start, style, quiet, counter, phase} = rhythm,
    cell = grooves[style];
  bar.notes = bar.notes.filter((n) => n.voice !== 6);
  const step = bar.beats / slots,
    tones = new Map();
  function hit(pitch, slot, velocity, gate = 0.6) {
    if (slot < 0 || slot >= slots) return;
    const at = Math.round(slot * step * 960) / 960,
      k = pitch * 20000 + Math.round(at * 960);
    if ((tones.get(k)?.velocity ?? 0) >= velocity) return;
    tones.set(k, {
      voice: 6,
      tone: 11,
      pitch,
      at,
      kitShell: rhythm.shell,
      length: Math.min(bar.beats - at, gate * step),
      velocity
    });
  }
  // A sparse break keeps an identifiable fragment of the foot pattern. The
  // snare ghosts enter first on exit, then the upper subdivisions return.
  const half = quiet || rhythm.restraint || (form.process === 'Re-entry' && form.build < 0.55);
  for (let i = 0; i < slots; i++) {
    const age = start + i,
      j = age % cell.period,
      accent = cell.accents.includes(j);
    if (i === 0 || (cell.kick.includes(j) && (!half || (i >= slots / 2 && bar.position % 2))))
      hit(36, i, half ? 71 : i === 0 ? 94 : 83, 1.1);
    if (cell.snare.includes(j) && (!half || (bar.position + i) % 3 === 0))
      hit(
        style === 'reel' || half ? 37 : style === 'motor' && bar.position % 4 === 3 ? 39 : 38,
        i,
        half ? 55 : 79,
        0.9
      );
    if (cell.hat.includes(j) && (!half || j === cell.hat[1] || (form.breakStage === 'Gather' && accent))) {
      const open = !half && j === cell.hat.at(-1) && bar.position % 2 === 1;
      hit(open ? 46 : 42, i, (half ? 41 : accent ? 66 : 55) + (age % 3), open ? 1.65 : 0.46);
    }
    if (!half && cell.ghost.includes(j) && (bar.position + phase) % 3 !== 0)
      hit(style === 'reel' ? 70 : 38, i, 38 + (age % 3) * 3, 0.45);
    if (!half && (age + phase) % counter === 0)
      hit(style === 'reel' || style === 'ribbon' ? 70 : 37, i, 49 + (accent ? 7 : 0));
  }
  if (half && bar.position % 4 === 1) hit(51, slots / 2 + 0.5, 50, 2);
  if (!half && bar.position % 8 === 7) {
    if (rhythm.response === 0) {
      hit(38, slots - 1.5, 48, 0.38);
      hit(38, slots - 1, 57, 0.38);
      hit(37, slots - 0.5, 43, 0.38);
    } else if (rhythm.response === 1) {
      hit(36, slots - 3, 71, 0.8);
      hit(37, slots - 2, 63, 0.55);
      hit(46, slots - 0.5, 54, 0.9);
    } else {
      hit(70, slots - 3, 49, 0.48);
      hit(70, slots - 2.33, 43, 0.4);
      hit(70, slots - 1.67, 52, 0.51);
      hit(style === 'reel' ? 37 : 38, slots - 1, 65, 0.67);
    }
  }
  if (!half && style === 'broken' && bar.position % 4 === 2) {
    hit(36, slots - 2.5, 61, 0.72);
    hit(38, slots - 1.25, 43, 0.4);
  }
  if (!half && bar.position > 0 && bar.position % 16 === 0) hit(49, 0, 66, 2.5);
  bar.notes.push(...tones.values());
}
const register = (p, target) => p + 12 * Math.round((target - p) / 12);
export function windAndSub(bar, m, chord, bass) {
  const r = bar.rhythm,
    phrase = Math.floor(bar.position / 4),
    turn = (phrase + m.design.rotation) % 6;
  const note = (voice, pitch, at, length, velocity, other) => {
    at = Math.round(at * 960) / 960;
    if (at < bar.beats)
      bar.notes.push({
        voice,
        tone: bar.palette[voice],
        pitch,
        at,
        length: Math.min(length, bar.beats - at),
        velocity,
        ...other
      });
  };
  if (r.layered) {
    const upper = bar.notes.find((n) => n.voice === 3)?.pitch ?? register(bass, 46);
    const sub = Math.min(register(bass, 32), upper - 12);
    const period = r.style === 'broken' || r.style === 'motor' ? (bar.position % 2 ? 2 : 1) : 1;
    for (let j = 0; j < period; j++)
      note(
        13,
        sub,
        (bar.beats * j) / period,
        (bar.beats * (r.quiet ? 0.83 : 0.61)) / period,
        r.quiet ? 59 : j ? 56 : 65,
        {technique: 'finger', bassStyle: 'Foundation'}
      );
  }
  // Reserve a melodic window for each breath. Choose a pipe against notes
  // actually sounding in that window, with a preference for stepwise answers.
  if (bar.bridge === 2 || (!r.quiet && (turn === 2 || turn === 5 || bar.position % 4 === 0))) return;
  const count = r.quiet ? (bar.position % 2 ? 2 : 1) : turn === 0 || turn === 3 ? 3 : 1;
  let last = m.pipePitch ?? register(chord[2], 76);
  const opening = r.quiet ? 0.08 : (r.accents.find((i) => i >= r.slots * 0.24) ?? r.slots / 2) / r.slots;
  for (let j = 0; j < count; j++) {
    const at = (opening + ((1 - opening) * j) / count) * bar.beats;
    const length = ((bar.beats * (1 - opening)) / count) * (j === count - 1 ? 0.77 : 0.84);
    const sounding = bar.notes.filter((n) => n.voice !== 6 && n.at < at + length && n.at + n.length > at);
    const contour = m.theme[(phrase + j) % m.theme.length];
    const target = clamp(last + (j || bar.position % 2 ? contour : -contour), 70, 84);
    const pitches = [...new Set(chord.flatMap((p) => [register(p, 74), register(p, 82)]))].filter(
      (p) => p >= 67 && p <= 86
    );
    function penalty(p) {
      let cost = Math.abs(target - p) * 0.15 + Math.abs(77 - p) * 0.06 + (p === last && j ? 0.7 : 0);
      for (const n of sounding) {
        const gap = Math.abs(n.pitch - p);
        if (gap === 1 || gap === 13) cost += 3.5;
        if (gap === 0 && n.voice === 0) cost += 2;
      }
      return cost;
    }
    const pitch = pitches.reduce((a, b) => (penalty(a) <= penalty(b) ? a : b));
    if (penalty(pitch) > 5) continue;
    note(12, pitch, at, length, (r.quiet ? 58 : 62) + (j === 0 ? 4 : 0), {
      technique: j === 0 ? 'tongue' : 'breath',
      pipe: pitch - 67,
      phraseEnd: j === count - 1
    });
    last = pitch;
  }
  m.pipePitch = last;
}
// Each pair of sixteenths keeps exactly its original duration. Compound
// dances take less of the displacement because the base pulse is already lilting.
export function swingAt(t, r) {
  const unit = 0.5,
    pairs = Math.floor(t / unit),
    phase = t / unit - pairs,
    s = r.compound ? 0.5 + (r.swing - 0.5) * 0.55 : r.swing;
  return (
    Math.round((pairs + (phase < 0.5 ? phase * s * 2 : s + (phase - 0.5) * (1 - s) * 2)) * unit * 960) / 960
  );
}
export function interlockHands(raw, r, form, slots) {
  if (!r || r.quiet || r.restraint || form.process === 'Phase' || form.process === 'Cross rhythm') return raw;
  // Leave the ostinato hand and its measured phase process intact. The answering
  // hand can catch a drum accent or spill just after it. Its pitches keep order.
  const amount = {reel: 0.57, broken: 0.85, ribbon: 0.7, motor: 0.5, tide: 0.32}[r.style];
  const shift = ((r.response === 1 ? 0.47 : 0) * slots) / r.slots;
  const taken = new Set();
  return raw
    .flatMap((n) => {
      if (n.hand !== 4 || n.turn || n.slot === 0) return [n];
      const nearest = r.accents.reduce((best, slot) => {
        const target = (slot * slots) / r.slots + shift;
        return Math.abs(target - n.slot) < Math.abs(best - n.slot) ? target : best;
      }, Infinity);
      const delta = Number.isFinite(nearest) ? clamp(nearest - n.slot, -1.25, 1.25) : 0;
      const slot = Math.min(slots - 0.4, Math.max(0.4, Math.round((n.slot + delta * amount) * 24) / 24));
      const key = slot + '/' + n.degree;
      if (taken.has(key)) return [];
      taken.add(key);
      return [{...n, slot, accent: n.accent || Math.abs(delta) < 0.51}];
    })
    .sort((a, b) => a.slot - b.slot || a.hand - b.hand);
}
export function settleMix(bar) {
  const r = bar.rhythm;
  for (const n of bar.notes) {
    const end = Math.min(bar.beats, swingAt(n.at + n.length, r));
    n.at = swingAt(n.at, r);
    n.length = Math.max(1 / 960, end - n.at);
    if (n.voice === 3) {
      n.mix = r.layered ? 0.44 : 0.59;
      n.upperBass = r.layered;
    }
    if (n.voice === 13) {
      n.mix = 0.76;
      n.room = 0;
      n.drive = 0;
      n.taps = [];
    }
    if (n.voice === 6)
      n.mix = n.pitch === 36 ? 1.35 : n.pitch === 38 || n.pitch === 39 ? 1.51 : n.pitch === 37 ? 1.39 : 1.33;
    if (n.voice === 12) n.mix = r.quiet ? 0.66 : 0.74;
    if (n.voice >= 9 && n.voice <= 11) n.mix = n.voice === 11 ? 1.38 : 1.43;
    if (n.bend) n.bend = n.bend.map(([t, c]) => [t, Math.round(c * (n.voice === 6 ? 0.17 : 0.19))]);
    for (const tap of n.taps) tap[3] = Math.min(0.00042, tap[3] ?? 0);
    if ((n.voice === 11 || n.voice === 12) && !n.treatment) {
      const send = n.voice === 12 ? (n.phraseEnd ? 0.3 : 0.1) : r.quiet ? 0.22 : 0.12;
      n.room = r.quiet ? 0.49 : 0.32;
      n.taps = [
        [0.75, send, -0.42, 0],
        [1.5, send * 0.42, 0.48, 0]
      ];
    }
  }
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice || a.pitch - b.pitch);
}

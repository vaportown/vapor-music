// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, mod, pick, randomFor, touchesFor} from './forms.mjs';

// A subject, bass ground and phase clocks belong to the whole movement.
// TinyStories can alter their treatment without rewriting the ostinato on every call.
const grounds = [
  [0, 0, 5, 4],
  [0, 3, 1, 4],
  [0, 5, 3, 4],
  [0, 2, 3, 4],
  [0, 4, 5, 3]
];
const pitchCells = [
  [0, 2, 1, 3, 2, 1],
  [0, 1, 2, 1, 3, 2],
  [0, 2, 3, 1, 2, 0],
  [0, 1, 3, 2, 1, 2]
];
export const touchNames = {
  pluck: 'Finger pluck',
  mute: 'Palm mute',
  chime: 'Touched harmonic',
  snap: 'Snap pizzicato',
  edge: 'Near the bridge',
  bend: 'Bend and release',
  slide: 'Finger slide'
};
export const spaceNames = {
  dry: 'Close',
  room: 'Chamber',
  echo: 'Dub echo',
  drive: 'Driven room',
  bloom: 'Long plate',
  flutter: 'Tape flutter'
};
function sectionHandoffs(r, count) {
  const options = ['Carry', 'Lift', 'Overlap'];
  const turns = [];
  let recent;
  for (let i = 0; i < count; i++) {
    const available = options.filter((n) => n !== recent);
    const kind = pick(available, r);
    turns.push({kind, bars: 2 + Math.floor(r() * 2)});
    recent = kind;
  }
  return turns;
}
// Plan whole four-bar phrases. Paired movements explore opposite proportions
// while their dance, harmony, tempo and position of the orchestral peaks vary.
function orchestration(seed, index, total) {
  const r = randomFor(seed, 'orchestration', index);
  const atmospheric =
    randomFor(seed, 'paired forms', Math.floor((index - 1) / 2))() < 0.5 === (index % 2 === 1);
  const phrases = total / 4,
    breaks = [];
  function add(start, length, build) {
    breaks.push({start: start * 4, end: (start + length) * 4, build: build * 4});
  }
  if (atmospheric) {
    const intro = Math.max(3, Math.round(phrases * (0.22 + r() * 0.07)));
    add(0, intro, 2);
    add(Math.round(phrases * (0.44 + r() * 0.04)), Math.max(3, Math.round(phrases * (0.22 + r() * 0.05))), 2);
    if (phrases >= 23) add(phrases - 4, 2, 1);
  } else {
    add(Math.round(phrases * (0.24 + r() * 0.12)), 2 + Math.floor(r() * 3), 1);
    if (phrases >= 22 && r() < 0.65) add(Math.round(phrases * 0.69), 2 + Math.floor(r() * 2), 1);
  }
  return {arrangement: atmospheric ? 'Atmospheric' : 'Pulse-led', breaks};
}
export function designGround(seed, m) {
  const r = randomFor(seed, 'ground score', m.index, m.base, m.rhythm);
  const seconds = (m.dance.meter[0] * 60) / (m.pace * (m.dance.meter[1] === 8 ? 3 : 1));
  const target = 172 + r() * 65;
  const sectionBars = 4 * clamp(Math.round(target / seconds / m.form.length / 4), 4, 10);
  const slots = m.dance.meter[1] === 8 ? 12 : m.dance.meter[0] * 4;
  const length = slots * 2;
  const cell = [];
  const shape = pick(pitchCells, r),
    rotation = Math.floor(r() * shape.length);
  // The first player plays this same two-bar part under all the processes.
  const syncopation = r() < 0.52 ? [0, 3, 6] : [0, 2, 5];
  for (let i = 0; i < length; i++)
    if (syncopation.includes(i % 8) || (i === length - 2 && r() < 0.65))
      cell.push({slot: i, degree: shape[(cell.length + rotation) % shape.length]});
  const period = pick([5, 7, 9], r);
  return {
    sectionBars,
    total: sectionBars * m.form.length,
    slots,
    cell,
    period,
    shape,
    ground: pick(grounds, r),
    rotation,
    drift: r() < 0.5 ? 1 : -1,
    pulse: pick([0, 1, 2], r),
    handoffs: sectionHandoffs(r, m.form.length - 1),
    ...orchestration(seed, m.index, sectionBars * m.form.length)
  };
}
export function formAt(m, at = m.bar ?? 0) {
  const d = m.design,
    section = Math.floor(at / d.sectionBars),
    local = at % d.sectionBars;
  const letter = m.form[section],
    last = section === m.form.length - 1;
  let process = 'Ground';
  if (letter === 'A' && section > 0) process = 'Reprise';
  else if (letter === 'B')
    process =
      m.form[section - 1] === 'B' || (local >= 12 && !m.form.includes('C')) ? 'Cross rhythm' : 'Phase';
  else if (letter === 'C') process = 'Cross rhythm';
  if (letter === 'A' && local >= 8 && !last) process = 'Addition';
  const handoff = d.handoffs?.[section];
  if (!last && handoff && local >= d.sectionBars - handoff.bars) process = handoff.kind;
  const span = d.breaks?.find((b) => at >= b.start && at < b.end + b.build);
  let breakStage, build;
  if (span && at < span.end) {
    process = 'Afterglow';
    const progress = (at - span.start) / (span.end - span.start);
    breakStage = progress < 0.32 ? 'Settle' : progress < 0.7 ? 'Suspend' : 'Gather';
  } else if (span) {
    process = 'Re-entry';
    build = (at - span.end + 1) / span.build;
  }
  const harmonicIndex = Math.min(3, Math.floor((local * 4) / d.sectionBars));
  return {section, local, letter, last, process, breakStage, build, root: d.ground[harmonicIndex]};
}
export function performance(m, form, plan, bridge) {
  // Keep the opening statements dry and legible. Timbre changes occupy a
  // four-bar phrase, and extended touches ornament the upper line selectively.
  if (!m.performance || m.bar % 4 === 0)
    m.performance = {
      touch: touchesFor(m.edition).includes(plan.touch) ? plan.touch : 'pluck',
      space: Object.hasOwn(spaceNames, plan.space) ? plan.space : 'room',
      pickup: ['neck', 'bridge', 'pair'].includes(plan.pickup) ? plan.pickup : 'neck'
    };
  const play = m.performance;
  return {
    touch: play.touch,
    pickup: play.pickup,
    space:
      form.process === 'Afterglow'
        ? 'bloom'
        : bridge
          ? 'echo'
          : form.process === 'Lift' && play.space === 'dry'
            ? 'flutter'
            : play.space
  };
}
export function phaseAt(m, local) {
  const ramp = clamp((local - 4) / 4, 0, 1);
  const release = clamp((m.design.sectionBars - 2 - local) / 3, 0, 1);
  return m.design.drift * Math.min(ramp, release) * 2;
}
// All times below are sixteenth-note slots, before conversion to the bar's meter.
export function stringPattern(m, form, bridge) {
  const d = m.design,
    start = m.bar * d.slots,
    end = start + d.slots,
    period = 2 * d.slots;
  const events = [];
  const quiet = bridge || form.process === 'Afterglow';
  for (const [i, n] of d.cell.entries()) {
    const local = mod(n.slot - start, period);
    if (local < d.slots && (!quiet || i % (form.breakStage === 'Settle' ? 3 : 2) === 0 || n.slot === 0))
      events.push({hand: 2, slot: local, degree: n.degree, accent: i === 0});
  }
  const add = (slot, degree, accent = false) => {
    if (slot >= 0 && slot < d.slots) events.push({hand: 4, slot, degree, accent});
  };
  if (quiet) {
    add(d.slots * 0.375, 2);
    if (m.bar % 2 || form.breakStage === 'Gather') add(d.slots - 2, 3);
    if (form.breakStage === 'Gather' && m.bar % 4 === 3) add(d.slots * 0.625, 1);
  } else if (form.process === 'Re-entry' && form.build < 0.75) {
    add(d.slots * 0.5, 2);
    if (form.build >= 0.5) add(d.slots - 0.75, 1);
  } else if (form.process === 'Interlock') {
    // Answer on the next sixteenth. Spread the reply over both bars of
    // the subject so the second hand keeps playing through its return.
    for (const [i, n] of d.cell.entries()) {
      if ((i + d.rotation) % 3 === 1) continue;
      add(mod(n.slot + 1 - start, period), (n.degree + 2) % 4, n.slot === 0);
    }
  } else if (form.process === 'Phase' || (form.letter === 'B' && form.process === 'Re-entry')) {
    // Locate the original event on the absolute timeline, including adjacent
    // measures. A note crossing the barline therefore sounds exactly once.
    for (let cycle = Math.floor((start - 4) / period); cycle <= Math.floor((end + 4) / period); cycle++)
      for (const n of d.cell) {
        const absolute = cycle * period + n.slot + 1;
        const region = form.local + (absolute - start) / d.slots;
        add(absolute - start + phaseAt(m, region), n.degree);
      }
  } else if (form.process === 'Cross rhythm' || (form.letter === 'C' && form.process === 'Re-entry')) {
    for (let slot = 0; slot < d.slots; slot++) {
      const phase = mod(start + slot + d.rotation, d.period);
      if (phase === 0 || phase === Math.floor(d.period / 2))
        add(slot, d.shape[Math.floor((start + slot + d.rotation) / d.period) % d.shape.length], phase === 0);
    }
  } else {
    const count =
      form.process === 'Addition' ? 2 + Math.floor((form.local - 8) / 4) : form.process === 'Reprise' ? 3 : 2;
    for (const [i, n] of d.cell.entries()) {
      if (i >= count) continue;
      const local = mod(n.slot + 1 + (m.design.pulse === 2 ? 1 : 0) - start, period);
      add(local, (n.degree + 2) % 4, i === 0);
    }
  }
  return events.sort((a, b) => a.slot - b.slot || a.hand - b.hand);
}

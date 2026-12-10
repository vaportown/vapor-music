// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {stringPattern} from './ground.mjs';
import {interlockHands, swingAt} from './dance-floor.mjs';
import {fingerFigure, pickWindow, tunings} from './tuning.mjs';
export {parts} from './seats.mjs';

function inRegister(pitch, target) {
  return pitch + 12 * Math.round((target - pitch) / 12);
}
function percussion(m, form, beats, mood, bridge, emit) {
  const slots = m.design.slots,
    step = beats / slots;
  const compound = m.dance.meter[1] === 8,
    pulse = compound ? 6 : 4;
  const lift = form.process === 'Re-entry' && (form.build ?? 1) >= 0.75,
    sparse = mood === 'Still' || (form.local < 2 && !form.section) || form.build < 0.55;
  const strokes = new Map();
  function hit(pitch, slot, velocity, span = 0.55) {
    const key = pitch + '/' + slot,
      prev = strokes.get(key);
    if (prev) {
      prev.velocity = Math.max(prev.velocity, velocity);
      prev.span = Math.max(prev.span, span);
    } else strokes.set(key, {pitch, slot, span, velocity});
  }
  function perform() {
    const ordered = [...strokes.values()].sort((a, b) => a.slot - b.slot);
    const latest = new Map();
    for (const stroke of ordered) {
      const prev = latest.get(stroke.pitch);
      if (prev) prev.span = Math.min(prev.span, stroke.slot - prev.slot);
      latest.set(stroke.pitch, stroke);
    }
    for (const {pitch, slot, span, velocity} of ordered) emit(6, pitch, slot * step, span * step, velocity);
  }
  if (bridge || form.process === 'Afterglow') {
    hit(36, 0, bridge ? 55 : form.breakStage === 'Settle' ? 52 : 62);
    hit(m.bar % 2 ? 51 : 37, slots * 0.5, 54, 1.4);
    if (m.bar % 2 && form.breakStage !== 'Settle') hit(46, slots - 1.5, 47, 1.3);
    if (form.breakStage === 'Gather') hit(42, slots * 0.25, 48);
    if (form.breakStage === 'Gather' && m.bar % 2) hit(37, slots * 0.75, 52);
    return perform();
  }
  // Keep the kick's clock stable. Ghosts, offbeat hats and an independent rim
  // cycle can cross it without moving the reference beat.
  for (let s = 0; s < slots; s += pulse) {
    const beat = s / pulse;
    if (s === 0 || (!sparse && (lift || m.design.pulse === 1 || beat % 2 === 0)))
      hit(36, s, s === 0 ? 81 : 65);
    if (beat % 2 === 1 && (!sparse || m.bar % 2 === 1)) hit(38, s, beat === 1 ? 73 : 66);
    if (!sparse || beat === 0) {
      const open = !sparse && (m.bar + beat) % 4 === 3;
      hit(open ? 46 : 42, s + pulse / 2, (beat % 2 ? 50 : 56) + (lift ? 5 : 0), open ? 2.5 : 0.48);
    }
  }
  if (!sparse) {
    for (let s = 1; s < slots; s += 2)
      if ((m.bar * slots + s + m.design.rotation) % m.design.period === 0) hit(37, s, 47 + (s % 3) * 4);
    if (m.bar % 4 === 3) hit(38, slots - 0.9, 39);
  }
  if (form.process === 'Lift' || (form.process === 'Cross rhythm' && m.bar % 8 === 5)) {
    const target = m.bar % 2 ? 37 : 42;
    for (const [i, v] of [55, 43, 38].entries()) hit(target, slots - 1.5 + i * 0.5, v, 0.24);
  }
  if (lift && form.local === 0) hit(49, 0, 65, 3);
  else if ((form.process === 'Cross rhythm' || form.process === 'Phase') && m.bar % 2 === 0)
    hit(51, 1.5, 54, 2);
  perform();
}
export function arrange({
  m,
  form,
  handForm = form,
  articulation,
  rhythm,
  root,
  tonic,
  third,
  fifth,
  sixth,
  writtenExtension,
  beats,
  layer,
  cadence,
  mood,
  melody,
  tuning,
  emit
}) {
  const quiet = layer === 'Afterglow' || layer === 'Bridge',
    d = m.design,
    step = beats / d.slots;
  const shade =
    writtenExtension === undefined &&
    !quiet &&
    !cadence &&
    form.letter === 'A' &&
    form.local >= 4 &&
    form.local % 4 === 2 &&
    (third - tonic) % 12 === 4 &&
    (m.key.minor ? [2, 5] : [0, 3]).includes(root) &&
    !melody.some((n) => (n.pitch - tonic + 120) % 12 === 5 && n.length > beats * 0.3);
  const extension = writtenExtension ?? (cadence ? tonic + 12 : d.rotation % 3 === 1 ? sixth : tonic + 14);
  const pool = [tonic, third, fifth, extension];
  const drones = tunings[tuning].strings
    .map((pitch, course) => ({pitch, course}))
    .filter((n) => n.pitch >= 46 && pool.some((p) => (p - n.pitch) % 12 === 0));
  const drone =
    drones.find((n) => n.pitch === m.lastDrone) ??
    drones.reduce(
      (best, n) => (!best || Math.abs(n.pitch - 59) < Math.abs(best.pitch - 59) ? n : best),
      null
    );
  if (drone) m.lastDrone = drone.pitch;
  let raw = interlockHands(stringPattern(m, handForm, layer === 'Bridge'), rhythm, handForm, d.slots);
  if (shade) {
    raw = raw.filter((n) => n.slot < d.slots - 2.3);
    raw.push(
      {hand: 4, slot: d.slots - 2, degree: 0, turn: 6},
      {hand: 4, slot: d.slots - 1, degree: 0, turn: 7}
    );
  }
  const figure = raw.map((n) => {
    const at = n.slot * step,
      playAt = rhythm ? swingAt(at, rhythm) : at;
    const reservedCourses = (m.courseTail ?? []).reduce(
      (mask, pick) => (playAt - pick.at < pickWindow ? mask | (1 << pick.course) : mask),
      0
    );
    const pedal = n.hand === 2 && n.degree === 0 && drone;
    // A course struck just before this downbeat is still occupied. Prefer an
    // equivalent open string, then finger the pedal's pitch on a free course.
    const open =
      pedal && reservedCourses & (1 << drone.course)
        ? drones.find((p) => (p.pitch - drone.pitch) % 12 === 0 && !(reservedCourses & (1 << p.course)))
        : pedal;
    const pitch = n.turn
      ? inRegister(tonic + 6, 69) + (n.turn - 6)
      : pedal
        ? drone.pitch
        : inRegister(pool[n.degree], (n.hand === 2 ? 59 : 68) + (n.degree > 1 ? 4 : 0));
    return {
      ...n,
      pitch,
      at,
      playAt,
      reservedCourses,
      openCourse: open ? open.course : undefined,
      resolve: n.turn === 7
    };
  });
  // The opening grip is part of the subject. Repeating its two bars should
  // sound like repetition, even if the last chord left the hand elsewhere.
  const anchored = form.letter === 'A' && form.local < 4 && layer !== 'Bridge';
  const grips = (m.openingGrips ??= {});
  const gripKey = [
    tuning,
    tonic % 12,
    m.bar % 2,
    figure
      .map((n) =>
        [
          n.pitch,
          n.openCourse ?? '-',
          n.reservedCourses,
          ...(rhythm ? [Math.round(n.playAt * 960)] : [])
        ].join(':')
      )
      .join('.')
  ].join('/');
  const grip =
    (anchored && grips[gripKey]) ||
    fingerFigure(
      rhythm ? figure.map((n) => ({...n, at: n.playAt})) : figure,
      tuning,
      m.gripPosition,
      !!rhythm
    );
  if (anchored) grips[gripKey] = grip;
  m.gripPosition = grip.position;
  const sounding = figure.map((n, i) => {
    const pick = grip.picks[i];
    let technique = n.hand === 4 && !n.turn ? articulation.touch : 'pluck';
    if (technique === 'chime' && pick.pitch + 12 > 85) technique = 'edge';
    const pitch = pick.pitch + (technique === 'chime' ? 12 : 0);
    return {...n, pick, pitch, technique};
  });
  m.courseTail = sounding
    .filter((n) => beats - n.playAt < pickWindow)
    .map((n) => ({at: n.playAt - beats, course: n.pick.course}));
  for (const [i, n] of sounding.entries()) {
    const {pick, pitch, technique} = n;
    const next = sounding.findIndex(
      (e, j) => j > i && (e.pick.course === pick.course || (e.hand === n.hand && e.pitch === pitch))
    );
    const room = (next < 0 ? beats : figure[next].at) - n.at;
    const span = step * (technique === 'mute' ? 0.81 : pick.fret === 0 ? 3.8 : n.hand === 2 ? 2 : 1.65);
    emit(
      n.hand,
      pitch,
      n.at,
      Math.min(room - 0.006, span),
      (n.hand === 2 ? 61 : 57) + (n.accent ? 8 : 0) - (quiet ? 8 : 0),
      {course: pick.course, fret: pick.fret, stoppedPitch: pick.pitch, technique}
    );
  }
  // A struck bar punctuates the tail of a statement. Leave full bars of
  // silence so the material's decay and the answering string stay distinct.
  if (!quiet && (cadence || form.local % 4 === 3 || (form.process === 'Re-entry' && form.local === 0))) {
    const offset = form.process === 'Re-entry' ? 0 : Math.floor(d.slots * 0.62);
    emit(5, inRegister(cadence ? tonic : fifth, 73), offset * step, step * 1.35, 65);
    if (!cadence && offset > 0 && mood !== 'Still')
      emit(5, inRegister(third, 69), (d.slots - 1) * step, step * 0.8, 49);
  } else if (quiet && m.bar % 2) emit(5, inRegister(tonic, 70), beats * 0.52, step * 1.1, 46);
  if (layer === 'Lift' || layer === 'Overlap' || (m.bar % 4 === 1 && !quiet)) {
    emit(5, inRegister(third, 70), beats * 0.36, step * 0.86, 56);
    emit(5, inRegister(fifth, 76), beats * 0.82, step * 0.66, 50);
  }
  percussion(m, form, beats, mood, layer === 'Bridge', emit);
  return shade ? 'Lydian' : cadence ? 'Cadence' : extension === sixth ? 'Added sixth' : 'Added ninth';
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Every cell starts on the structural bass. Its remaining notes describe how
// the player travels through this chord and into the next downbeat.
const courses = [28, 33, 38, 43]; // E1 A1 D2 G2
const direction = {hold: 'Pedal', repeat: 'Ground', walk: 'Walking', drive: 'Motor', bounce: 'Offbeat'};
const homes = {sustain: 'Pedal', rock: 'Ground', ground: 'Ground', dance: 'Offbeat', walk: 'Walking'};
const register = (p, target) => p + 12 * Math.round((target - p) / 12);
export function bassRegister(pc, center) {
  let pitch = register(pc, center);
  if (pitch < 28) pitch += 12;
  return pitch;
}
export function playBass({
  rhythm,
  groove,
  m,
  form,
  layer,
  plan,
  structural,
  beats,
  third,
  fifth,
  scale,
  nextBass,
  cadence,
  prinner,
  emit
}) {
  const home = homes[m.dance.bass],
    phrase = Math.floor(form.local / 8);
  if (form.local % 8 === 0 || !m.bassPattern) {
    const alternate = direction[plan.bass] ?? home;
    if (!phrase && form.letter === 'A') m.bassPattern = home;
    else if (form.letter === 'B' && !phrase) m.bassPattern = m.dance.bass === 'walk' ? 'Offbeat' : 'Walking';
    else if (form.letter === 'C' && !phrase) m.bassPattern = 'Motor';
    else
      m.bassPattern =
        alternate === m.bassPattern && phrase % 2
          ? alternate === 'Ground'
            ? 'Offbeat'
            : 'Ground'
          : alternate;
  }
  let style =
    prinner || cadence || layer === 'Afterglow' || layer === 'Bridge'
      ? 'Pedal'
      : layer === 'Re-entry' && form.build < 0.55
        ? 'Ground'
        : layer === 'Lift' || layer === 'Re-entry'
          ? 'Motor'
          : m.bassPattern;
  const root = rhythm?.layered ? register(structural, 46) : structural,
    thirdNote = register(third, root + 4),
    fifthNote = register(fifth, root + 7);
  const octave = root + 12 <= 55 ? root + 12 : root,
    alternate = (m.bar + m.design.rotation) % 2,
    compound = m.dance.meter[1] === 8;
  const notes = [];
  const put = (at, pitch, gate, velocity, touch = 'pluck', approach) =>
    notes.push({at, pitch, gate, velocity, touch, approach});
  // Pick a diatonic neighbour on the approach side of the next root. The last
  // beat can borrow a chromatic lower neighbour on alternating moving phrases.
  const approach = () => {
    if (nextBass == null) return fifthNote;
    const sign = nextBass <= root ? -1 : 1;
    const diatonic = scale.filter((p) => p >= 28 && p <= 55 && p !== nextBass && Math.abs(p - nextBass) <= 2);
    const step = diatonic.sort(
      (a, b) => Math.abs(a - (nextBass - sign)) - Math.abs(b - (nextBass - sign))
    )[0];
    return m.bar % 4 === 3 && nextBass > 28 ? nextBass - 1 : (step ?? fifthNote);
  };
  if (
    rhythm &&
    !rhythm.quiet &&
    !prinner &&
    !cadence &&
    (rhythm.layered || plan.bass === 'repeat' || rhythm.style === 'motor')
  ) {
    style = rhythm.style === 'tide' ? 'Offbeat pedal' : 'Repeated ground';
    const homePitch = rhythm.layered ? register(root, 46) : root;
    const hits = [...new Set([0, ...rhythm.accents])].sort((a, b) => a - b);
    for (const [i, slot] of hits.entries()) {
      if (rhythm.style === 'tide' && i % 2) continue;
      const next = hits[i + 1] ?? rhythm.slots;
      const lift = i === hits.length - 1 && m.bar % 4 === 3 && rhythm.style !== 'motor';
      const pitch = lift ? register(fifthNote, homePitch + 4) : homePitch;
      put(
        slot / rhythm.slots,
        pitch,
        (Math.min(next - slot, rhythm.style === 'tide' ? 4 : 2.8) * 0.78) / rhythm.slots,
        i === 0 ? 73 : i % 2 ? 62 : 68,
        i === 0 && rhythm.style === 'tide' ? 'pluck' : 'mute'
      );
    }
  } else if (groove?.depth >= 0.5 && !prinner && !cadence) {
    style = groove.style;
    const unit = compound ? 1.5 / beats : 1 / beats;
    if (style === 'Pressure dub') {
      put(0, root, 0.7, 80);
      if (m.bar % 2) put(1 - 0.5 * unit, fifthNote, 0.43 * unit, 63);
    } else {
      const count = Math.round(1 / unit);
      for (let i = 0; i < count; i++) {
        const pickup = i > 0 && (i + m.bar) % 2 !== 0;
        const at = (i + (pickup ? groove.swing : 0)) * unit;
        put(
          at,
          i === 0 || !pickup ? root : alternate ? octave : fifthNote,
          (pickup ? 0.34 : 0.64) * unit,
          pickup ? 66 : 79,
          pickup ? 'mute' : 'pluck'
        );
      }
    }
  } else if (style === 'Pedal') {
    put(0, root, 0.93, 76);
    if (!prinner && !cadence && layer !== 'Bridge' && m.bar % 4 === 3) {
      notes[0].gate = 0.72;
      put(0.83, nextBass == null ? root : approach(), 0.13, 59, 'mute', nextBass);
    }
  } else if (style === 'Ground') {
    put(0, root, compound ? 0.31 : 0.34, 77);
    put(compound ? 1 / 3 : 0.375, alternate ? thirdNote : fifthNote, 0.15, 64, 'mute');
    put(0.625, alternate ? fifthNote : root, 0.3, 70);
    if (alternate) {
      notes[2].gate = 0.15;
      put(0.875, root, 0.1, 57, 'mute');
    }
  } else if (style === 'Walking') {
    // Walk the two dotted beats of 6/8, with an eighth-note pickup. The short
    // duple dances can fit a similar pickup between alternate quarter beats.
    const pulses = m.dance.meter[0];
    const onsets = compound
      ? [0, 0.5, 5 / 6]
      : pulses === 2 && alternate
        ? [0, 0.5, 0.75]
        : Array.from({length: pulses}, (_, i) => i / pulses);
    for (const [i, at] of onsets.entries()) {
      const last = i === onsets.length - 1,
        pitch = i === 0 ? root : last ? approach() : i === 1 ? thirdNote : fifthNote;
      put(
        at,
        pitch,
        (last ? 0.82 : 0.92) * ((onsets[i + 1] ?? 1) - at),
        i === 0 ? 77 : last ? 66 : 70,
        'pluck',
        last ? nextBass : null
      );
    }
  } else if (style === 'Motor') {
    const pulses = compound ? 6 : m.dance.meter[0] * 2;
    for (let i = 0; i < pulses; i++) {
      if (i === pulses - 2 && alternate) continue;
      const accent = i % (compound ? 3 : 2) === 0;
      put(
        i / pulses,
        i === pulses - 1 && alternate ? octave : i === pulses - 2 ? fifthNote : root,
        (accent ? 0.76 : 0.46) / pulses,
        accent ? 75 : 61,
        accent ? 'pluck' : 'mute'
      );
    }
  } else {
    put(0, root, 0.19, 76);
    put(0.375, alternate ? octave : fifthNote, 0.16, 71);
    put(0.625, root, 0.16, 66, 'mute');
    put(0.875, alternate ? fifthNote : root, 0.11, 66);
  }
  // Favour the existing playing position across notes on the four courses.
  let pos = m.bassPosition ?? 3;
  for (const n of notes) {
    let best = Infinity,
      course = 0,
      fret = 0;
    courses.forEach((open, i) => {
      const f = n.pitch - open;
      if (f < 0 || f > 22) return;
      const cost = (f ? Math.abs(f - pos) * 0.42 + f * 0.08 : -0.6) + (i === m.bassCourse ? 0 : 0.25);
      if (cost < best) {
        best = cost;
        course = i;
        fret = f;
      }
    });
    if (fret) pos = fret;
    m.bassCourse = course;
    emit(3, n.pitch, n.at * beats, n.gate * beats, n.velocity, {
      technique: n.touch,
      bassCourse: course,
      fret,
      bassStyle: style,
      ...(n.approach != null ? {approachTo: n.approach} : {})
    });
  }
  m.bassPosition = pos;
  return style;
}

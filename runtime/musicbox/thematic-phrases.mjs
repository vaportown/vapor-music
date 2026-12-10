// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, mod, pick, pulseQuarters, randomFor, timbres} from './forms.mjs';
import {swingAt} from './dance-floor.mjs';

const major = [0, 2, 4, 5, 7, 9, 11],
  minor = [0, 2, 3, 5, 7, 8, 10];
const attacks = [
  [0, 3, 7, 10],
  [0, 4, 6, 11],
  [0, 2, 6, 10],
  [0, 3, 5, 10],
  [0, 4, 7, 9]
];
const grid = (x) => Math.round(x * 960) / 960;
const near = (pitch, centre) => pitch + 12 * Math.round((centre - pitch) / 12);
const head = (n) => n.motifRole === 'subject' || n.motifRole === 'answer';

export function thematicDesign(seed, movement) {
  const r = randomFor(seed, movement.index, 'perform a sentence');
  const shape = movement.writing.subject.degrees.slice(0, 4);
  return {
    form: pick(['period', 'sentence', 'ground'], r),
    degrees: shape,
    onsets: pick(attacks, r),
    anchor: pick([0, 2, 4], r),
    centre: 68 + Math.floor(r() * 6),
    displacement: pick([2, 3], r),
    direction: r() < 0.5 ? -1 : 1,
    innerTone: pick([19, 24, 41], r),
    cadenceOffset: Math.floor(r() * 2),
    cycle: pick([5, 7, 9], r),
    echoLag: pick([2, 3], r)
  };
}

function cadencePosition(m, form) {
  const remaining = m.design.sectionBars - form.local;
  if (remaining <= 3) return 8 - remaining;
  if (remaining <= 7 || (Math.floor(form.local / 8) + m.thematic.cadenceOffset) % 2) return -1;
  const place = form.local % 8;
  return place >= 5 ? place : -1;
}

// Keep the closing decision through the three chords it governs. The form
// returns to its original subject on every A, even after a different ensemble.
export function beginThematicBar(m, form, plan, atmosphere, family) {
  const d = m.thematic,
    place = form.local % 8;
  const phrase = Math.floor(form.local / 8);
  if (!m.sentence || !place || place === 4)
    m.sentence = {technique: plan.technique ?? 'recall', cadential: plan.cadential ?? 'linger'};
  else if (place % 2 === 0) m.sentence.technique = plan.technique ?? 'recall';
  m.sentence.atmosphere = atmosphere;
  const decision = m.sentence;
  const revisit = form.letter === 'A' && (form.section > 0 || phrase > 0);
  let stage = 'space',
    technique = decision.technique,
    half = 0;
  if (!place) {
    stage = revisit ? 'return' : 'statement';
    technique = form.letter === 'A' ? 'recall' : form.letter === 'B' ? 'sequence' : 'displace';
  } else if (place === 1 && (d.form === 'period' || (d.form === 'ground' && phrase % 2 === 0)))
    stage = 'answer';
  else if (place === 2) {
    stage = 'development';
    if (d.form === 'sentence' && technique === 'recall') stage = 'answer';
  } else if (place === 3 && technique === 'stretch') {
    stage = 'development';
    half = 1;
  } else if (place === 4) {
    stage = d.form === 'period' ? 'return' : 'development';
    if (stage === 'return') technique = 'recall';
  } else if (place === 5 && (technique === 'stretch' || d.form === 'sentence')) {
    stage = 'development';
    if (technique === 'stretch' && d.form !== 'period') half = 1;
    else if (technique !== 'stretch') technique = 'fragment';
  } else if (place >= 6) stage = 'cadence';
  const cadencePlace = cadencePosition(m, form);
  if (cadencePlace >= 6) stage = 'cadence';
  if (family === 'counterpoint')
    stage = [
      'statement',
      'answer',
      'development',
      'answer',
      'development',
      'development',
      'cadence',
      'cadence'
    ][place];
  if (family === 'drone') stage = 'space';
  if (family === 'city-pop' && place === 1) stage = 'answer';
  return {form: d.form, stage, technique, cadential: decision.cadential, half, cadencePlace, place};
}

// One upper voice and the bass move through three related sonorities. A
// borrowed minor subdominant is prepared by its major form; the applied
// dominant raises one finger of ii into V. The deceptive cadence saves the
// tonic bass for a future phrase. Other phrases prolong the original field.
export function cadentialReading(m, form, level, family) {
  if (
    !m.thematic ||
    !m.sentence ||
    m.sentence.atmosphere >= 3 ||
    !family ||
    ['counterpoint', 'drone'].includes(family)
  )
    return;
  const place = cadencePosition(m, form);
  if (place < 5 || level < 1) return;
  const isMinor = m.key.minor,
    choice = m.sentence.cadential;
  const row = place - 5;
  let degree, root, quality, finger, name;
  if (choice === 'interrupt') {
    [degree, root, quality, finger, name] = [
      [3, 5, isMinor ? 'm' : '', isMinor ? 8 : 9, 'Predominant'],
      [4, 7, '7', 11, 'Dominant approach'],
      [5, isMinor ? 8 : 9, isMinor ? '' : 'm', 12, 'Deceptive arrival']
    ][row];
  } else if (choice === 'linger') {
    [degree, root, quality, finger, name] = [
      [1, 2, isMinor ? 'ø7' : 'm7', 5, 'Preparing the dominant'],
      [
        1,
        2,
        level >= 3 ? '7' : 'm',
        level >= 3 ? 6 : 5,
        level >= 3 ? 'Applied dominant of V' : 'Predominant'
      ],
      [4, 7, '', 7, 'Half cadence']
    ][row];
  } else {
    [degree, root, quality, finger, name] = [
      [3, 5, isMinor && level < 3 ? 'm' : '', isMinor && level < 3 ? 8 : 9, 'Preparing the subdominant'],
      [
        3,
        5,
        level >= 3 || isMinor ? 'm' : '',
        level >= 3 || isMinor ? 8 : 9,
        level >= 3 ? 'Borrowed subdominant' : 'Subdominant'
      ],
      [0, 0, isMinor ? 'm' : '', 7, 'Plagal arrival']
    ][row];
  }
  const chordThird = quality.startsWith('m') || quality === 'ø7' ? 3 : 4;
  const fifth = quality === 'ø7' ? 6 : 7;
  const hand = [root - 12, root + chordThird - 12, root + fifth - 12, finger];
  return {
    degree,
    root,
    quality,
    role: name,
    hand,
    finger,
    color: name
  };
}

function degreesIn(key, target) {
  const field = key.minor ? minor : major;
  return (degree) => near(key.pc, target) + field[mod(degree, 7)] + 12 * Math.floor(degree / 7);
}

function material(d, reading, bar) {
  const {technique, half} = reading;
  let onsets = [...d.onsets],
    steps = [...d.degrees];
  let reach = 1;
  if (technique === 'displace') onsets = onsets.map((t) => t + d.displacement);
  if (technique === 'fragment') {
    onsets = onsets.slice(0, 2);
    steps = steps.slice(0, 2);
  }
  if (technique === 'sequence') {
    const distance = d.direction * (bar.section === 'C' ? 3 : 2);
    steps = steps.map((s) => s + distance);
  }
  if (technique === 'stretch') {
    onsets = onsets.map((t) => t * 2);
    reach = 2;
  }
  const line = onsets
    .map((on, i) => ({
      on: on - half * 16,
      off: Math.min(16, (onsets[i + 1] ?? on + 4 * reach) - half * 16 - 0.65 * reach),
      degree: d.anchor + steps[i],
      index: i
    }))
    .filter((p) => p.on >= 0 && p.on < 16 && p.off > p.on);
  if (bar.density <= 1 || (bar.atmosphere === 3 && bar.density < 3))
    return line.filter((p) => p.index !== 2 && (bar.density > 0 || p.index < 2));
  return line;
}

export function inventionSubject(m, reading) {
  const base = m.thematic.degrees;
  let degrees = [...base],
    onsets = m.thematic.onsets.map((t) => t / 16);
  if (reading.stage === 'development') {
    if (reading.technique === 'fragment') {
      degrees = degrees.slice(0, 2);
      onsets = onsets.slice(0, 2);
    }
    if (reading.technique === 'stretch') {
      onsets = onsets.map((t) => t * 2).filter((t) => t < 1);
      degrees = degrees.slice(0, onsets.length);
    }
    if (reading.technique === 'sequence') degrees = degrees.map((x) => x + 2 * m.thematic.direction);
    if (reading.technique === 'displace') onsets = onsets.map((t, i) => (i ? t + 0.0625 : 0));
  }
  return {degrees, onsets};
}

function fitTheme(d, bar, sonority, events, centre) {
  const tone = degreesIn(bar.key, centre);
  const original = events.map((e) => tone(e.degree));
  // One common octave for the entire motif retains the shape of its leap.
  const middle = original.reduce((a, p) => a + p, 0) / original.length;
  const shift = 12 * Math.round((centre - middle) / 12);
  const triad = sonority.chord.slice(0, 3).map((p) => mod(p, 12));
  const pcs = new Set(sonority.scale.concat(triad));
  let last;
  return events.map((e, i) => {
    const desired = original[i] + shift;
    let best,
      least = Infinity;
    for (let p = Math.max(55, centre - 12); p <= Math.min(84, centre + 12); p++) {
      if (!pcs.has(mod(p, 12))) continue;
      const anchor = e.index === 0 || e.index === d.degrees.length - 1;
      let cost = Math.abs(p - desired) + (anchor && !triad.includes(mod(p, 12)) ? 3.25 : 0);
      if (last !== undefined) {
        const delta = p - last,
          intended = original[i] - original[i - 1];
        cost += Math.abs(delta - intended) * 0.58 + Math.max(0, Math.abs(delta) - 5) * 1.5;
        if (intended && Math.sign(delta) !== Math.sign(intended)) cost += 2.1;
      }
      if (cost < least) {
        best = p;
        least = cost;
      }
    }
    last = best;
    return {...e, pitch: best};
  });
}

const ids = Object.fromEntries(timbres.map((t, i) => [t.id, i]));
function thematicSeat(bar, m) {
  if (bar.writing === 'city-pop') {
    const lead = (Math.floor(bar.position / 8) + m.writing.pop.lead) % 2;
    const keys = (bar.motif.stage === 'answer') === Boolean(lead);
    return keys ? [7, 58] : [1, m.writing.pop.reverse ? ids['pulse-lead'] : ids['sine-pluck']];
  }
  if (bar.writing === 'electro-pop')
    return bar.motif.stage === 'answer' ? [8, ids['fm-keys']] : [1, ids['pulse-lead']];
  if (bar.atmosphere === 3) {
    const old = bar.notes.find((n) => n.ambientRole === 'melody' || n.ambientRole === 'answer');
    if (old && [0, 1, 4, 8, 10, 12].includes(old.voice)) return [old.voice, old.tone];
    return [4, ids['celestial-harp']];
  }
  if ((bar.writing === 'phase' || bar.writing === 'nocturne') && bar.motif.stage === 'answer')
    return [8, bar.ballad ? 19 : m.thematic.innerTone];
  if (bar.writing === 'phase' || bar.writing === 'nocturne')
    return [
      4,
      bar.writing === 'nocturne'
        ? ids['celestial-harp']
        : m.arpDesign?.swap
          ? ids['pulse-pluck']
          : ids['sine-pluck']
    ];
  if (bar.writing === 'breakbeat') return [2, ids['pulse-pluck']];
  if (bar.writing === 'chorale') return [10, 24];
  const answering = bar.motif.stage === 'answer';
  return [answering ? 1 : 0, m.writing.dialogueTones[answering ? 1 : 0]];
}

function addNote(bar, voice, tone, at, end, pitch, velocity, meta) {
  at = grid(at);
  end = grid(Math.min(bar.beats, end));
  if (end <= at) return;
  bar.palette[voice] = tone;
  const technique =
    tone === 31
      ? 'tongue'
      : [23, 24, 41].includes(tone)
        ? 'legato'
        : [18, 19, 38, 39].includes(tone)
          ? 'keys'
          : 'pluck';
  bar.notes.push({
    voice,
    tone,
    at,
    length: grid(end - at),
    pitch,
    velocity,
    technique,
    room: 0.18,
    drive: 0,
    mix: 0.79,
    taps: [],
    ...(tone === 31 ? {pipe: pitch - 67} : {}),
    ...meta
  });
}

// The lower clock keeps its recurring fingering. A second, odd-length clock
// crosses its barlines. Its four positions advance only when the answering
// player was actually heard; two unused slots in each cycle remain open.
export function exchangeClock(bar, m, reading) {
  const d = m.thematic;
  if (
    bar.atmosphere >= 3 ||
    bar.density < 2 ||
    bar.bridge ||
    (d.form !== 'ground' && Math.floor((bar.position % bar.sectionBars) / 8) % 3 !== 1)
  )
    return;
  const lower = bar.notes.filter((n) => n.arpHand === 'ground');
  if (!lower.length || !m.arpUpper) return;
  const tone = bar.ballad ? ids['celestial-harp'] : ids['sine-pluck'];
  const slots = d.cycle,
    quantum = pulseQuarters(bar.meter) * 0.5,
    slotsPerBar = Math.round(bar.beats / quantum);
  const start = bar.position * slotsPerBar,
    ordinal = m.replyAttacks ?? 0;
  bar.notes = bar.notes.filter((n) => n.arpHand !== 'answer');
  let wrote = 0;
  for (let tick = start; tick < start + slotsPerBar; tick++) {
    const slot = mod(tick, slots);
    if (slot !== 1 && slot !== slots - 2 && !(slots === 9 && slot === 4 && bar.density === 4)) continue;
    const at = swingAt((tick - start) * quantum, bar.rhythm);
    if (lower.some((n) => Math.abs(n.at - at) < quantum * 0.18)) continue;
    if (reading.place === 7 && at > bar.beats * 0.55) continue;
    const ordinalNow = ordinal + wrote,
      row = Math.floor(ordinalNow / 4) % 4;
    const i = mod((row % 2 ? -1 : 1) * (ordinalNow % 4) + Math.floor(row / 2), 4);
    const pitch = m.arpUpper[mod(d.degrees[i], 3)],
      end = Math.min(bar.beats, at + quantum * (bar.ballad ? 0.82 : 0.64));
    if (
      bar.notes.some(
        (n) =>
          [0, 1, 7, 8, 9, 10, 12].includes(n.voice) &&
          Math.abs(n.pitch - pitch) <= 1 &&
          n.at < end &&
          n.at + n.length > at
      )
    )
      continue;
    addNote(bar, 4, tone, at, end, pitch, bar.ballad ? 48 : 53, {
      arpHand: 'answer',
      arpStep: i,
      relaySlot: slot,
      relayOrdinal: ordinalNow,
      mix: 0.73,
      room: bar.ballad ? 0.24 : 0.16
    });
    wrote++;
  }
}

// A second player recalls the last *sounding* head after a short delay. Its
// diatonic third responds to the current chord, so the two hands keep the
// inflection and spacing of the question across a harmonic change.
function quote(bar, m, sonority) {
  const prior = m.lastThematicHead;
  if (!prior || prior.bar !== bar.number - 1 || prior.notes.length < 2) return;
  const field = bar.key.minor ? minor : major;
  const pcs = new Set(sonority.scale);
  const lag = m.thematic.echoLag,
    quiet = bar.density <= 1 || bar.atmosphere === 3;
  return prior.notes
    .slice(0, quiet ? 2 : 4)
    .map((n, i) => {
      const at = n.on + lag,
        end = Math.min(15.5, n.off + lag);
      const degree = field.indexOf(mod(n.pitch - bar.key.pc, 12));
      const third = degree < 0 ? 4 : mod(field[degree] - field[mod(degree - 2, 7)], 12);
      const ideal = n.pitch - third;
      const allowed = [ideal, ideal + 1, ideal - 1, ideal + 2, ideal - 2].find((p) => pcs.has(mod(p, 12)));
      return {on: at, off: end, pitch: allowed ?? ideal, index: i, source: n.pitch};
    })
    .filter((n) => n.on < 15.5 && n.off > n.on);
}

export function writeTheme(bar, m, sonority, reading) {
  if (!sonority || bar.bridge || bar.atmosphere === 4 || bar.writing === 'counterpoint') return;
  const d = m.thematic,
    ambient = bar.atmosphere === 3;
  if (['space', 'cadence'].includes(reading.stage) || (ambient && (bar.density === 0 || reading.place === 5)))
    return;
  const [voice, tone] = thematicSeat(bar, m);
  const events = material(d, reading, bar);
  if (!events.length) return;
  let centre = d.centre;
  if (tone === 31) centre = 76;
  else if (bar.writing === 'breakbeat') centre -= 5;
  else if (bar.writing === 'chorale') centre -= 2;
  const response = reading.stage === 'answer' && quote(bar, m, sonority);
  const line = response || fitTheme(d, bar, sonority, events, centre);
  bar.notes = bar.notes.filter(
    (n) =>
      n.voice !== voice &&
      !(bar.writing === 'dialogue' && (n.writingRole === 'question' || n.writingRole === 'reply')) &&
      !(ambient && ['melody', 'answer', 'ornament'].includes(n.ambientRole))
  );
  const arp = [2, 4].includes(voice);
  const feel = (x) => swingAt((x * bar.beats) / 16, bar.rhythm);
  for (const e of line) {
    const pitch = tone === 31 ? clamp(e.pitch, 67, 86) : e.pitch;
    const strength = (bar.ballad || ambient ? 65 : 69) + (e.index === 0 ? 3 : e.index === 2 ? -5 : -2);
    // Quotation uses the written times of the performed source, which
    // already include its swing. Apply the nominal delay once.
    const on = response ? (e.on * bar.beats) / 16 : feel(e.on),
      off = response ? (e.off * bar.beats) / 16 : feel(e.off);
    addNote(bar, voice, tone, on, off, pitch, strength, {
      motifRole: reading.stage === 'answer' ? 'answer' : 'subject',
      motifIndex: e.index,
      ...(e.source !== undefined ? {motifSourcePitch: e.source} : {}),
      ...(arp ? {arpHand: 'answer', arpStep: e.index} : {}),
      ...(ambient ? {ambientRole: 'melody'} : {})
    });
  }
  // The theme borrows the foreground when it speaks. Other players can
  // answer its rests. The pulse and held low pedals retain their own rhythm.
  const melody = bar.notes.filter(head);
  bar.notes = bar.notes.filter(
    (n) =>
      head(n) ||
      n.droneRole ||
      n.arpHand ||
      ![0, 1, 5, 7, 8, 9, 10, 12].includes(n.voice) ||
      !melody.some((p) => Math.abs(n.pitch - p.pitch) < 4 && n.at < p.at + p.length && n.at + n.length > p.at)
  );
}

export function rememberThematicBar(m, bar) {
  m.replyAttacks = (m.replyAttacks ?? 0) + bar.notes.filter((n) => n.relayOrdinal !== undefined).length;
  const played = bar.notes.filter((n) => n.motifRole === 'subject');
  if (played.length)
    m.lastThematicHead = {
      bar: bar.number,
      notes: played.map((n) => ({
        pitch: n.pitch,
        on: (n.at / bar.beats) * 16,
        off: ((n.at + n.length) / bar.beats) * 16
      }))
    };
}

export function closeThematicPhrase(bar, m, sonority, reading) {
  if (!sonority || bar.bridge || bar.atmosphere >= 3 || bar.writing === 'counterpoint') return;
  if (sonority.cadenceFinger !== undefined) {
    const bass = near(sonority.bass, 39),
      finger = near(sonority.cadenceFinger, 64);
    const previous = m.cadenceBass,
      closing = reading.cadencePlace === 7;
    const end = bar.beats * (closing ? (reading.cadential === 'interrupt' ? 0.4 : 0.69) : 0.97);
    bar.notes = bar.notes.filter((n) => ![3, 8, 13].includes(n.voice));
    // The same inner player keeps the common register through all three
    // chords. Two neighbouring semitones never jump an octave at C or F♯.
    const pitch = previous?.bar === bar.number - 1 ? near(finger, previous.finger) : finger;
    addNote(bar, 8, m.thematic.innerTone, 0, end, pitch, 57, {motifRole: 'cadence', mix: 0.72});
    const tie = previous?.bar === bar.number - 1 && previous.bass === bass && previous.full;
    const bassEnd = closing ? end : bar.beats;
    addNote(bar, 3, ids['muted-synth-bass'], 0, bassEnd, bass, 61, {
      technique: 'hold',
      bassRole: 'pedal',
      ...(tie ? {bassTie: true} : {}),
      motifRole: 'bass',
      mix: 0.8,
      room: 0.055
    });
    m.cadenceBass = {bar: bar.number, finger: pitch, bass, full: !closing};
    m.balladBass = {bar: bar.number, pitch: bass, velocity: 61, full: !closing};
    if (closing) {
      const breath = grid(end);
      const foreground = (n) => n.arpHand || [0, 1, 5, 12].includes(n.voice);
      bar.notes = bar.notes.filter(
        (n) =>
          n.droneRole ||
          (n.voice === 6 && bar.writing === 'breakbeat') ||
          n.at < breath - (foreground(n) ? (0.025 * bar.qpm) / 60 : 0)
      );
      for (const n of bar.notes) if (foreground(n)) n.length = Math.min(n.length, grid(breath - n.at));
    }
  }
}

function contour(notes, beats) {
  const first = notes[0];
  return notes
    .map((n) => n.pitch - first.pitch + '/' + Math.round(((n.at - first.at) / beats) * 32))
    .join(',');
}

export function hearThematicPair(m, bars) {
  const notes = bars.map((b) =>
    b.notes.filter(
      (n) => head(n) || n.counterpointGesture === 'statement' || n.counterpointGesture === 'fifth-answer'
    )
  );
  const chosen = notes[1].length ? 1 : 0,
    line = notes[chosen],
    bar = bars[chosen],
    last = bars[1];
  let relation = 'silent';
  if (line.length) {
    if (m.heardMotif === undefined) {
      const first = notes.findIndex((part) => part.length > 0);
      m.heardMotif = contour(notes[first], bars[first].beats);
      relation = 'first';
    } else relation = m.heardMotif === contour(line, bar.beats) ? 'recalled' : 'varied';
  }
  const leads = bars.flatMap((b) =>
    b.notes
      .filter((n) => head(n) || n.counterpointRole || n.ambientRole || [0, 1, 12].includes(n.voice))
      .map((n) => ({...n, at: n.at + (b === last ? bars[0].beats : 0)}))
  );
  const busy = leads.some(
    (n) =>
      new Set(leads.filter((p) => p.at <= n.at && p.at + p.length > n.at + 0.05).map((p) => p.voice)).size >=
      3
  );
  const closure =
    last.notes.some((n) => n.motifRole === 'cadence') &&
    last.motif.stage === 'cadence' &&
    last.position % 4 === 3
      ? {linger: 'open', interrupt: 'interrupted', resolve: 'resolved'}[last.motif.cadential]
      : 'open';
  m.motifFeedback = {
    stage: last.motif.stage,
    relation,
    closure,
    occupancy: busy ? 'crowded' : leads.length > 2 ? 'balanced' : 'sparse'
  };
}

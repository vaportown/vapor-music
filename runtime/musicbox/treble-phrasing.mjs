// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor, timbres} from './forms.mjs';

const sine = timbres.findIndex(p => p.id === 'sine-pluck');
const pulse = timbres.findIndex(p => p.id === 'pulse-pluck');
const glass = timbres.findIndex(p => p.id === 'glass-pluck');
const plucked = n => n.tone === sine || n.tone === pulse || n.tone === glass;
const leading = n => n.voice === 0 || n.voice === 1 || n.voice === 12 || Boolean(n.ambientRole);
const cadence = ['Preparation', '4–3 suspension', 'Cadential arrival'];
const pc = n => n % 12;

function design(m, seed) {
  if (m.treblePhrase) return m.treblePhrase;
  const r = randomFor(seed, m.index, 'treble answers');
  return m.treblePhrase = {first: r() < .5 ? 0 : 1, tone: r() < .52 ? sine : pulse,
    breath: .08 + .055 * r(), register: 92 + Math.floor(5 * r())};
}

// A pluck taking over a written melody keeps its contour. A single high
// note surrounded by lower notes can stay in their octave when neither a
// passing melodic step nor a ringing part establishes its high register.
function ordinaryLine(bar, previous, sonority) {
  if (!sonority) return;
  for (const voice of [0, 1, 2, 4, 5]) {
    const line = bar.notes.filter(n => n.voice === voice);
    let last = previous.findLast(n => n.voice === voice)?.pitch;
    for (const [i, n] of line.entries()) {
      const after = line[i + 1]?.pitch;
      if (!n.arpHand && plucked(n) && n.pitch >= 78 && last !== undefined && n.pitch - last > 5 &&
        (after === undefined || n.pitch - after > 5)) {
        const established = bar.notes.some(p => p.voice !== voice && p.voice !== 6 &&
          p.at <= n.at && p.at + p.length + (p.ringBeats ?? 0) >= n.at &&
          (pc(p.pitch) === pc(n.pitch) || Math.abs(p.pitch - n.pitch) <= 3));
        if (!established && (voice > 1 || !sonority.tones.includes(pc(n.pitch)))) n.pitch -= 12;
      }
      last = n.pitch;
    }
  }
}

function sounds(bar) {
  return bar.notes.filter(n => n.voice !== 6 && !n.upperPluck).map(n => ({
    voice: n.voice, pitch: n.pitch, on: n.at / bar.beats,
    off: (n.at + n.length + (n.ringBeats ?? 0)) / bar.beats,
    lead: leading(n) || [7, 8, 9, 10].includes(n.voice) && n.pitch >= 77 && n.length >= .40 * bar.beats,
    velocity: n.velocity
  }));
}

function answer(bar, all, classes, chord, d, last, preferred) {
  const ambient = bar.atmosphere === 3;
  const close = last && bar.position - last.position <= 8;
  const voiced = all.filter(s => s.on >= -1 && s.pitch >= 60);
  const maxGate = Math.min(.14, .25 * bar.qpm / (60 * bar.beats));
  let best, least = Infinity;
  for (const s of voiced) {
    if (![0, 1, 2, 4, 5, 7, 8, 12].includes(s.voice) || s.pitch > 86) continue;
    // Rest on the nearest twelfth of the measure. The final note of a
    // triplet, a swung answer or a straight line keeps its own release.
    const earliest = Math.ceil((s.off + d.breath) * 12 - 1e-7) / 12;
    const at = Math.max(.25, earliest, preferred ?? 0);
    if (at - s.off > .52 || s.off > at - .055) continue;
    let until = .98;
    for (const n of all) if (n.lead && n.off > at - .045) until = Math.min(until, n.on - .045);
    const duration = Math.min(maxGate, until - at);
    if (duration * bar.beats * 60 / bar.qpm < .10) continue;
    const ringing = all.filter(n => n.on <= at + .035 && n.off > at - .055);
    const target = close ? last.pitch + clamp(s.pitch - last.source, -4, 4) : d.register - (ambient ? 7 : 0);
    // Echo the note itself or let its neighbour resolve into a pitch that
    // is still sounding underneath. Avoid an unprepared colour at the top.
    for (const step of [0, -1, 1, -2, 2]) for (const octave of [12, 24]) {
      const resolved = s.pitch + step, pitch = resolved + octave;
      if (!classes.includes(pc(resolved)) || pitch < (ambient ? 78 : 89) || pitch > 105 ||
        close && Math.abs(pitch - last.pitch) > 5) continue;
      const supported = ringing.some(n => pc(n.pitch) === pc(resolved));
      if ((!chord.includes(pc(resolved)) || step) && !supported) continue;
      if (ringing.some(n => n.pitch >= 60 && [1, 11].includes((n.pitch - resolved + 120) % 12))) continue;
      // An exceptional second octave needs an audible upper neighbour. Do
      // not fly directly from the bottom of an arpeggio into that register.
      if (octave === 24 && !close && !voiced.some(n => n.on < at && n.off > at - .72 && n.pitch >= pitch - 17)) continue;
      const cost = Math.abs(pitch - target) * .22 + (s.lead ? 0 : .64) +
        Math.abs(step) * .72 + (at - s.off) * 2 + (close ? Math.abs(at - last.at) * .8 : 0) - s.on * .12;
      if (cost < least) { least = cost; best = {pitch, at, duration, source: s.pitch, velocity: s.velocity}; }
    }
  }
  return best;
}

// A separate accent player answers an audible phrase. Leave the two hands
// of the ostinato in their actual registers. An occupied accent chair and
// an unresolved cadence both take precedence over the optional reply.
export function phraseTreble(bar, m, seed, sonority) {
  const ambient = bar.atmosphere === 3, d = design(m, seed);
  const mode = bar.atmosphere >= 3 ? bar.atmosphere : bar.ballad ? 1 : 0;
  const previous = m.trebleMode === mode ? m.trebleTrail : [];
  if (m.trebleMode !== mode) m.trebleLast = null;
  m.trebleMode = mode;
  if (!ambient) ordinaryLine(bar, previous, sonority);
  const ornament = ambient && bar.notes.find(n => n.ambientRole === 'ornament' && plucked(n));
  if (ornament) bar.notes = bar.notes.filter(n => n !== ornament);
  const here = sounds(bar), all = previous.concat(here);
  m.trebleTrail = here.map(n => ({...n, on: n.on - 1, off: n.off - 1}));
  const busyHands = bar.edition >= 15 && !ambient &&
    (bar.ballad || bar.notes.some(n => n.malletEcho) || bar.notes.filter(n => n.arpHand === 'answer').length > 2);
  if (bar.bridge || bar.atmosphere === 4 || busyHands || cadence.includes(bar.harmony?.function)) {
    m.trebleLast = null;
    return;
  }
  const phase = bar.position % 8 - d.first;
  if (ambient ? !ornament : !sonority || ![0, 1, 2, 4, 5].includes(phase) ||
    bar.position - (m.trebleLast?.position ?? -2) < 2 ||
    (bar.density < 2 && phase !== 2) || bar.notes.some(n => n.voice === 5)) return;
  const held = ambient ? bar.notes.filter(n => n.droneRole).map(n => pc(n.pitch)) : null;
  const line = answer(bar, all, held ?? sonority.tones, held ?? sonority.chord.slice(0,3).map(pc),
    d, m.trebleLast, ornament ? ornament.at / bar.beats : undefined);
  if (!line) return;
  const {pitch, at, duration, source, velocity} = line;
  const voice = ambient ? ornament.voice : 5, tone = ambient ? ornament.tone : d.tone;
  bar.palette[voice] = tone;
  bar.notes.push({voice, tone, pitch, at: Math.round(at * bar.beats * 960) / 960,
    length: duration * bar.beats, velocity: clamp(Math.round(velocity - 19), 39, 51),
    ...(pitch >= 89 ? {upperPluck: true} : {}), technique: 'pluck', mix: .62, room: .21, drive: 0, taps: [],
    ...(ambient ? {ambientColour: true, ambientRole: 'ornament'} : {})});
  m.trebleLast = {position: bar.position, pitch, source, at};
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

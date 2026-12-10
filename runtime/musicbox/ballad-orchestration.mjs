// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, mod, randomFor, timbres} from './forms.mjs';

const bass = timbres.findIndex(t => t.id === 'muted-synth-bass');
const harp = timbres.findIndex(t => t.id === 'celestial-harp');
const mallets = ['tine', 'ceramic', 'crotales'].map(family => timbres.findIndex(t => t.family === family));
const cadence = new Set(['Preparation', '4–3 suspension', 'Cadential arrival']);
const pc = pitch => mod(pitch, 12);
const nearest = (pitch, centre) => pitch + 12 * Math.round((centre - pitch) / 12);

function bassLine(bar, m, sonority) {
  const beat = bar.beats / 4, phase = bar.position % 8;
  const old = bar.notes.filter(n => n.voice === 3 || n.voice === 13);
  const prior = m.balladBass, ballad = bar.ballad;
  const structural = sonority?.bass ?? old[0]?.pitch ?? bar.harmony?.bass ?? bar.key.pc;
  const pitch = nearest(structural, prior ? clamp(prior.pitch, 36, 42) : 39);
  const protectedBass = bar.bridge || cadence.has(bar.harmony?.function);
  // A walking or sliding synth is an occasional contrasting register. The
  // held bass takes the whole low chair in ballads, with no doubled sub.
  if (!ballad && (protectedBass || bar.interplay === 'turn' && phase >= 4 ||
      bar.density >= 3 && phase === 7)) { m.balladBass = null; return; }
  bar.notes = bar.notes.filter(n => n.voice !== 3 && n.voice !== 13);
  if (bar.breakStage === 'Suspend' || ballad && phase === 7 && !protectedBass ||
      !ballad && bar.density < 2 && phase === 3) { m.balladBass = null; return; }
  const pickup = !protectedBass && !prior && phase >= 3 && phase % 2 ? .5 * beat : 0;
  const space = !protectedBass && (phase === 3 || phase === 6 && bar.interplay !== 'hold');
  const end = bar.beats - (space ? (ballad ? .82 : .55) * beat : 0);
  const tied = pickup === 0 && prior?.bar === bar.number - 1 && prior.full && prior.pitch === pitch;
  const velocity = tied ? prior.velocity : (ballad ? 59 : 62) + (protectedBass ? 3 : 0);
  const mix = ballad ? .77 : .84;
  const note = {voice: 3, tone: bass, pitch, at: pickup, length: end - pickup, velocity,
    technique: 'hold', bassRole: 'pedal', mix, room: .055, drive: .006, taps: [], ...(tied ? {bassTie: true} : {})};
  bar.palette[3] = bass;
  bar.bassStyle = 'Muted pedal';
  bar.notes.push(note);
  const reply = !ballad && !protectedBass && bar.density >= 2 && phase % 4 === 2 &&
    bar.interplay !== 'hold';
  if (reply) {
    const arrival = bar.interplay === 'meet' ? pitch : nearest(sonority?.chord[2] ?? pitch + 7, pitch + 4);
    note.length = 2.45 * beat;
    bar.notes.push({...note, pitch: arrival, at: 3 * beat, length: .76 * beat, velocity: velocity - 4,
      bassRole: 'answer', bassTie: undefined});
  }
  m.balladBass = {bar: bar.number, pitch, velocity, full: !reply && end === bar.beats};
}

function bed(bar, m, sonority) {
  const layers = bar.notes.filter(n => n.droneRole);
  if (!layers.length) { m.balladPad = null; return; }
  const lower = layers.find(n => n.droneRole === 'pedal');
  const phrase = bar.position % 8, quiet = phrase === 3 || phrase === 7;
  if (bar.ballad && bar.atmosphere === 1 && lower && sonority && !bar.bridge && !quiet) {
    // The Light guide owns the silences; an upper common tone unfolds only
    // while its authored pedal is sounding. Avoid doubling the moving bass.
    const role = layers.some(n => n.droneRole === 'fifth') ? 'colour' : 'fifth';
    if (!layers.some(n => n.droneRole === role) && [1, 2, 4, 5, 6].includes(phrase)) {
      const occupied = new Set(layers.map(n => pc(n.pitch)));
      const options = [...new Set(sonority.chord.map(pc))].filter(p => !occupied.has(p));
      if (options.length) {
        const last = m.balladPad?.[role];
        const centre = last ?? lower.pitch + (role === 'fifth' ? 10 : 17);
        const tones = options.flatMap(p => {
          const close = nearest(p, centre);
          return [close, close - 12, close + 12];
        }).filter(p => p >= lower.pitch + 5 && p <= 81 && !bar.notes.some(n =>
          (n.arpHand || [0, 1, 12].includes(n.voice)) && Math.abs(n.pitch - p) <= 1));
        if (tones.length) {
          const pitch = tones.reduce((a, b) => Math.abs(a - centre) <= Math.abs(b - centre) ? a : b);
          const upper = {...lower, droneRole: role, pitch, velocity: lower.velocity - (role === 'fifth' ? 2 : 5)};
          layers.push(upper); bar.notes.push(upper);
        }
      }
    }
  }
  const arrival = bar.notes.some(p => p.arpHand === 'answer' && p.at / bar.beats < .42);
  for (const n of layers) {
    // The upper bed blooms into a hand's rest and eases under a new phrase.
    const upper = n.droneRole !== 'pedal';
    if (bar.ballad) {
      n.mix = Math.min(1.08, n.mix * (bar.atmosphere === 1 ? 1.35 : 1.17) * (upper && arrival ? .92 : 1));
      n.room = Math.min(.28, n.room + (upper ? .085 : .045));
    } else if (upper && !arrival && !quiet) n.room += .035;
  }
  m.balladPad = Object.fromEntries(layers.map(n => [n.droneRole, n.pitch]));
}

function malletEcho(bar, hands, seed) {
  const phase = bar.position % 8, ballad = bar.ballad;
  if (!hands.length || bar.bridge || bar.breakStage || cadence.has(bar.harmony?.function) ||
      ![2, 6].includes(phase) || bar.density < 1 || (!ballad && phase === 2 && bar.density < 3)) return;
  const r = randomFor(seed, bar.movement, Math.floor(bar.position / 8), 'upper mallet');
  if (r() > (ballad ? .77 : .55) || phase === 6 && r() > .48) return;
  const lead = bar.notes.filter(n => n.voice === 0 || n.voice === 1 || n.voice === 12);
  const span = .12 * bar.beats;
  for (const src of [...hands].sort((a,b) => b.at - a.at)) {
    const off = src.at + src.length;
    if (off < .28 * bar.beats) continue;
    const at = Math.round((off + .064 * bar.beats) * 960) / 960;
    const length = Math.min(span, .95 * bar.beats - at);
    if (length * 60 / bar.qpm < .10 || hands.some(n => Math.abs(n.at-at) < .055 * bar.beats) ||
        lead.some(n => n.at < at + length && n.at + n.length > at)) continue;
    const high = src.pitch + 24;
    // A distant second octave needs an upper note that was actually heard
    // recently. Otherwise keep the reply in the next octave, or leave air.
    const neighbour = src.pitch < 72 && bar.notes.some(n => n.voice !== 6 && n.pitch >= high - 17 &&
      n.at < at && n.at + n.length + (n.ringBeats ?? 0) > at - .72 * bar.beats);
    const pitch = src.pitch + (neighbour ? 24 : 12);
    if (pitch < 77 || pitch > 95 || bar.notes.some(n => n.pitch >= 65 && n.voice !== 6 &&
        n.at <= at && n.at + n.length > at && [1,11].includes(pc(n.pitch - pitch)))) continue;
    const tone = mallets[Math.floor(r() * mallets.length)];
    bar.palette[5] = tone;
    bar.notes.push({voice: 5, tone, pitch, at, length, velocity: ballad ? 42 : 45,
      technique: 'strike', strike: 'center', mix: ballad ? .52 : .56, room: .27, drive: 0, taps: [], malletEcho: true});
    return;
  }
}

function giveSpace(bar, hands) {
  const ballad = bar.ballad, phase = bar.position % 8, density = bar.density;
  const harmonicArrival = cadence.has(bar.harmony?.function) || bar.bridge;
  const melody = bar.notes.some(n => n.voice === 0), support = bar.notes.filter(n => [1, 7, 8, 9, 10, 12].includes(n.voice));
  const seats = [...new Set(support.map(n => n.voice))];
  const preferred = phase < 4 ? [7, 9, 8, 10, 1, 12] : [10, 1, 12, 8, 7, 9];
  if (harmonicArrival) preferred.unshift(7);
  const keep = preferred.filter(v => seats.includes(v)).slice(0, ballad ? (density === 4 ? 2 : 1) :
    Math.min(4, Math.max(1, density - Number(hands.length > 8))));
  bar.notes = bar.notes.filter(n => {
    if (n.voice === 5) return !hands.length && !ballad;
    if (n.arpHand || n.droneRole || n.voice === 3 || n.voice === 13 || bar.edition >= 17 && n.motifRole) return true;
    if (n.voice === 6 && ballad) {
      // A few low heartbeats frame a phrase. Leave whole measures without
      // percussion; the two hands can carry the intervening subdivisions.
      return n.pitch === 36 && (phase === 0 || density >= 3 && phase === 4) &&
        (n.at < .08 * bar.beats || density === 4 && n.at > .46 * bar.beats && n.at < .55 * bar.beats);
    }
    if (n.voice === 0 && ballad && !harmonicArrival) return phase === 0 || phase === 4 ||
      ![3, 7].includes(phase) && n.length >= .25 * bar.beats;
    if (preferred.includes(n.voice)) return keep.includes(n.voice);
    return true;
  });
  if (ballad) for (const n of bar.notes) {
    if (n.voice === 6) { n.velocity = Math.min(57, n.velocity); n.mix = (n.mix ?? 1) * .79; }
    else if (n.voice === 0 || preferred.includes(n.voice)) {
      n.mix = (n.mix ?? 1) * (n.voice === 0 || !melody ? .81 : .72);
    }
  }
  if (!bar.notes.some(n => n.voice === 7) && bar.pedals?.length) bar.pedals = [[0, 0]];
}

export function orchestrateBallad(bar, movement, seed, sonority) {
  if (bar.edition < 15) return;
  if (bar.atmosphere >= 3) {
    movement.balladBass = movement.balladPad = null;
    // In some Ambient movements the existing solo/answering phrase is played
    // on the harp. Its written breath, note lengths and final empty bar survive.
    if (bar.atmosphere === 3 && randomFor(seed, bar.movement, 'ambient harp')() < .52) {
      const plucks = bar.notes.filter(n => n.voice === 4 && n.ambientRole && timbres[n.tone].role === 'pluck');
      if (plucks.length && plucks.every(n => n.ambientRole !== 'ornament')) {
        bar.palette[4] = harp;
        for (const n of plucks) n.tone = harp;
      }
    }
    return;
  }
  const hands = bar.notes.filter(n => n.arpHand);
  giveSpace(bar, hands);
  bassLine(bar, movement, sonority);
  bed(bar, movement, sonority);
  malletEcho(bar, hands, seed);
  bar.notes.sort((a,b) => a.at - b.at || a.voice - b.voice);
}

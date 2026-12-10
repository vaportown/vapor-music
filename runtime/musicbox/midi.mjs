// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {touchNames, spaceNames} from './ground.mjs';
import {tunings} from './tuning.mjs';
import {timbres} from './forms.mjs';

import {parts} from './seats.mjs';
import {bendAt, portamentoVoice} from './production.mjs';
import {guitarExpression} from './guitar-midi.mjs';
import {ensemblePatchGain} from './ensemble-mix.mjs';
import {chopSlices, ribbonCents, vocalGate} from './studio-patches.mjs';
import {atmosphereStops} from './guide-preferences.mjs';
import {droneModeGain} from './analog-drone.mjs';

const ppq = 480,
  encoder = new TextEncoder();
const be = (n, size) => Array.from({length: size}, (_, i) => (n >>> (8 * (size - 1 - i))) & 255);
function variable(n) {
  const out = [n & 127];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) out.unshift((n & 127) | 128);
  return out;
}
function meta(type, bytes) {
  return [255, type, ...variable(bytes.length), ...bytes];
}
const text = (type, s) => meta(type, encoder.encode(s));
const electronicPluck = patch => patch?.role === 'pluck' && patch.group === 0;

// MIDI volume belongs to the channel. Independent plucks can take their own
// register trim; overlapping notes share one volume for their whole chord.
function pluckLevels(notes, end, gainOf) {
  const groups = [];
  for (const n of [...notes].sort((a, b) => a.at - b.at)) {
    const tick = Math.round(n.at * ppq);
    if (tick >= end) continue;
    const off = Math.min(end, Math.max(tick + 1, Math.round((n.at + n.length) * ppq)));
    let group = groups.at(-1);
    if (!group || tick >= group.off) {
      group = {tick, off, gain: 0, count: 0};
      groups.push(group);
    }
    group.off = Math.max(group.off, off);
    group.gain += gainOf(n);
    group.count++;
  }
  return groups;
}
function track(events, end) {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const bytes = [];
  let previous = 0;
  for (const event of events) {
    bytes.push(...variable(event.tick - previous), ...event.bytes);
    previous = event.tick;
  }
  bytes.push(...variable(end - previous), 255, 47, 0);
  return [...encoder.encode('MTrk'), ...be(bytes.length, 4), ...bytes];
}
// A custom rendered patch records its GM fallback in the performed data.
// Validate simultaneous program ownership before emitting a channel-wide change.
function customPrograms(bar) {
  let changes;
  for (const n of bar.notes) {
    if (!n.patch || n.midiProgram === undefined) continue;
    if (!Number.isInteger(n.midiProgram) || n.midiProgram < 0 || n.midiProgram > 127)
      throw new RangeError('Invalid custom MIDI program');
    changes ??= new Map();
    if (changes.has(n.voice) && changes.get(n.voice) !== n.midiProgram)
      throw new RangeError('Each voice has one MIDI program per bar');
    changes.set(n.voice, n.midiProgram);
  }
  if (changes) for (const n of bar.notes) {
    if (changes.has(n.voice) && n.midiProgram === undefined &&
        timbres[n.tone ?? bar.palette[n.voice]]?.program !== changes.get(n.voice))
      throw new RangeError('Each voice has one MIDI program per bar');
  }
  return changes;
}
export function midiFile(bars) {
  const voices = parts.slice(0, Math.max(4, ...bars.map((b) => b.palette.length)));
  const active = voices.map((_, i) => !bars.length || bars.some(bar => bar.palette[i] != null));
  const tracks = Array.from({length: voices.length + 1}, () => []),
    programs = [],
    instruments = [],
    directions = [],
    levels = [],
    rooms = [],
    heldNotes = new Map(),
    bendRanges = new Map();
  let time = 0,
    lastTempo,
    lastKey,
    lastMeter,
    lastMovement,
    lastTuning,
    lastPerformance,
    lastHarmony,
    lastAtmosphere,
    circuitSelected = false,
    bassBrightness = 64,
    pedal = 0;
  const event = (track, tick, order, bytes) => tracks[track].push({tick, order, bytes});
  function note(voice, pitch, velocity, on, off) {
    const channel = voices[voice].channel;
    event(voice + 1, on, 2, [144 + channel, pitch, velocity]);
    event(voice + 1, off, 0, [128 + channel, pitch, 0]);
  }
  // The browser holds each oscillator through adjacent measures. Keep its
  // MIDI key down through tempo changes and still close it at the export end.
  function heldNote(role, n, on, off, join) {
    const held = heldNotes.get(role);
    if (join && held && held.pitch === n.pitch && held.off === on) {
      held.off = off;
      return;
    }
    if (held) note(held.voice, held.pitch, held.velocity, held.on, held.off);
    heldNotes.set(role, {voice: n.voice, pitch: n.pitch, velocity: n.velocity, on, off});
  }
  function setBendRange(channel, track, tick, range) {
    if (bendRanges.get(channel) === range) return;
    for (const [control, value] of [[101,0],[100,0],[6,range],[38,0],[101,127],[100,127]])
      event(track, tick, 1, [176 + channel, control, value]);
    bendRanges.set(channel, range);
  }
  function pitchBend(n, bar, on, off) {
    // A pitch wheel moves the entire MIDI channel, including a ringing chord.
    if (!n.bend || bar.notes.some(other => {
      if (other === n || other.voice !== n.voice) return false;
      if (bar.edition >= 10) return Math.round(other.at * ppq) < Math.round((n.at + n.length) * ppq) &&
        Math.round((other.at + other.length) * ppq) > Math.round(n.at * ppq);
      return other.at < n.at + n.length && other.at + other.length > n.at;
    })) return;
    const channel = voices[n.voice].channel, track = n.voice + 1;
    const range = bar.edition >= 16 && timbres[n.tone ?? bar.palette[n.voice]]?.id === 'glide-synth' ? 12 : 2;
    setBendRange(channel, track, on, range);
    let previous = 8192;
    function wheel(tick, cents, order = 1) {
      const value = Math.max(0, Math.min(16383, Math.round(8192 + 8192 * cents / (100 * range))));
      if (value !== previous) event(track, tick, order, [224 + channel, value & 127, value >> 7]);
      previous = value;
    }
    const ticks = n.length * ppq;
    const inTicks = n.bend.map(([phase, cents]) => [Math.round(phase * ticks), range === 12 ? ribbonCents(cents) : cents]);
    const instants = new Set(inTicks.map(([tick]) => on + tick));
    const step = bar.edition >= 10 ? 3 : 12;
    for (let tick = on; tick < off; tick += step) instants.add(tick);
    for (const tick of [...instants].sort((a, b) => a - b)) {
      if (tick >= on && tick < off) wheel(tick, bar.edition >= 10
        ? bendAt(inTicks, tick - on) : bendAt(n.bend, (tick - on) / ticks));
    }
    wheel(off, 0, .5);
  }
  event(0, 0, -4, text(3, 'Musicbox'));
  for (const [voice, part] of voices.entries()) {
    if (!active[voice]) continue;
    const name = voice === 5 && bars.some(b => b.edition >= 11 &&
      b.notes.some(n => n.voice === voice && electronicPluck(timbres[n.tone ?? b.palette[voice]]))) ? 'Accents' : part.name;
    event(voice + 1, 0, -4, text(3, name));
    event(voice + 1, 0, -3, [176 + part.channel, 10, Math.round(64 + part.pan * 63)]);
  }
  for (const bar of bars) {
    const begin = time,
      end = begin + Math.round(bar.beats * ppq),
      tempo = Math.round(60e6 / bar.qpm);
    const meter = bar.meter.join('/');
    if (lastMovement !== bar.movement) event(0, begin, 0, text(6, bar.title + ' / ' + bar.dance));
    if (lastTempo !== tempo) event(0, begin, 0, meta(81, be(tempo, 3)));
    if (lastMeter !== meter)
      event(0, begin, 0, meta(88, [bar.meter[0], Math.log2(bar.meter[1]), bar.meter[1] === 8 ? 36 : 24, 8]));
    if (lastKey !== bar.keyLabel) {
      const relativeMajor = (bar.key.pc + (bar.key.minor ? 3 : 0)) % 12;
      const sf = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5][relativeMajor];
      event(0, begin, 0, meta(89, [sf & 255, Number(bar.key.minor)]));
    }
    if (bar.tuning && lastTuning !== bar.tuning) {
      const t = tunings[bar.tuning];
      for (const track of [3, 5]) event(track, begin, 0, text(1, t.name + ' / ' + t.label));
      lastTuning = bar.tuning;
    }
    if (bar.articulation) {
      const direction = touchNames[bar.articulation.touch] + ' / ' + spaceNames[bar.articulation.space];
      if (lastPerformance !== direction) event(0, begin, 1, text(1, direction));
      lastPerformance = direction;
    }
    if (bar.groove && bar.groove.age % 4 === 0)
      event(0, begin, 1, text(1, bar.groove.style + ' / ' + bar.groove.phase));
    if (bar.rhythm && !(bar.atmosphere >= 3) && bar.position % 2 === 0)
      event(0, begin, 1, text(1, bar.rhythm.name + ' / swing ' + (bar.rhythm.swing * 100).toFixed(1) + '%'));
    if (bar.atmosphere !== undefined && bar.atmosphere !== lastAtmosphere) {
      event(0, begin, 1, text(1, 'Atmosphere / ' + atmosphereStops[bar.atmosphere]));
      lastAtmosphere = bar.atmosphere;
    }
    if (bar.production && bar.position % 8 === 0) event(0, begin, 1, text(1, bar.production));
    if (bar.harmony) {
      const harmony = bar.chord + ' / ' + bar.harmony.function;
      if (harmony !== lastHarmony) event(0, begin, 1, text(6, harmony));
      lastHarmony = harmony;
    }
    for (const [at, depth] of bar.pedals ?? []) {
      if (at > bar.beats || depth === pedal) continue;
      event(8, begin + Math.round(at * ppq), -1, [176 + voices[7].channel, 64, depth]);
      pedal = depth;
    }
    lastMovement = bar.movement;
    lastTempo = tempo;
    lastKey = bar.keyLabel;
    lastMeter = meter;
    // General MIDI volume follows a squared control curve. Preserve the original
    // strike velocities for hammer and beater articulation in a receiving synth.
    if (bar.rhythm) {
      const byPart = Array.from({length: voices.length}, () => []);
      for (const n of bar.notes) byPart[n.voice].push(n);
      for (const [i, notes] of byPart.entries()) {
        if (!notes.length) continue;
        const gainOf = n => {
          if (n.droneRole) return (n.mix ?? 1) * droneModeGain(bar.atmosphere, bar.edition);
          const trim = bar.edition >= 9 ? ensemblePatchGain(n.tone ?? bar.palette[i], bar.edition, n.pitch) : 1;
          return (n.mix ?? 1) * trim;
        };
        const meanRoom = notes.reduce((sum, n) => sum + (n.room ?? 0.19), 0) / notes.length;
        const room = Math.min(127, Math.round(112 * meanRoom));
        const cc = 176 + voices[i].channel;
        function volume(tick, gain, order) {
          const level = Math.min(127, Math.round(94 * Math.sqrt(gain)));
          if (levels[i] !== level) event(i + 1, tick, order, [cc, 7, level]);
          levels[i] = level;
        }
        if (bar.edition >= 11 && notes.every(n => electronicPluck(timbres[n.tone ?? bar.palette[i]]))) {
          for (const g of pluckLevels(notes, end - begin, gainOf)) volume(begin + g.tick, g.gain / g.count, .5);
        } else volume(begin, notes.reduce((sum, n) => sum + gainOf(n), 0) / notes.length, -2);
        if (rooms[i] !== room) event(i + 1, begin, -2, [cc, 91, room]);
        rooms[i] = room;
      }
    }
    const overrides = customPrograms(bar);
    for (const [i, id] of bar.palette.entries()) {
      if (id == null) continue;
      // The electric player's performed mode chooses a clean or driven GM
      // program at its first actual attack, including changes within a bar.
      if (bar.edition >= 8 && timbres[id].id === 'shoegaze-guitar' && !overrides?.has(i)) continue;
      // The electronic GM2 drum program is channel-wide. Restore the
      // standard kit when a later passage switches back to its acoustic kit.
      const standardKit = i === 6 && circuitSelected ? 0 : undefined;
      const program = overrides?.get(i) ?? timbres[id].program ?? standardKit;
      if (program !== undefined && program !== programs[i])
        event(i + 1, begin, 1, [192 + voices[i].channel, program]);
      programs[i] = program;
      if (i === 6) circuitSelected = bar.edition >= 18 && timbres[id].id === 'circuit-kit' && !overrides?.has(i);
    }
    if (bar.edition >= 8) {
      const swells = bar.notes.filter(n => !n.patch && (bar.edition >= 10 || n.guitarMode === 'swell') &&
        timbres[n.tone ?? bar.palette[n.voice]]?.id === 'shoegaze-guitar');
      for (const voice of new Set(swells.map(n => n.voice))) {
        const channel = voices[voice].channel;
        const notes = bar.notes.filter(n => n.voice === voice);
        for (const [tick, value] of guitarExpression(notes, swells.filter(n => n.voice === voice), bar, ppq))
          event(voice + 1, begin + tick, 1.5, [176 + channel, 11, value]);
      }
    }
    for (const n of bar.notes) {
      const {voice, pitch, at, length, velocity} = n;
      const on = begin + Math.round(at * ppq);
      if (on >= end) continue;
      if (n.syllable) event(voice + 1, on, 1, text(5, n.syllable));
      const patch = timbres[n.tone ?? bar.palette[voice]];
      const channel = voices[voice].channel;
      if (bendRanges.get(channel) === 12 && patch?.id !== 'glide-synth')
        setBendRange(channel, voice + 1, on, 2);
      if (bar.edition >= 13 && voice === 3) {
        // CC74 is the receiving synth's tone control. Centre it again when
        // the same channel returns to the electronic bass.
        const baseBrightness = bar.edition >= 15 && patch.id === 'muted-synth-bass' ? 39 :
          n.bassToneHz ? Math.round(37 + 14 * Math.log2(n.bassToneHz / 400)) : 64;
        const brightness = bar.edition >= 17 && Number.isFinite(n.bassBodyDb)
          ? Math.max(0, Math.round(baseBrightness + 2 * n.bassBodyDb)) : baseBrightness;
        if (brightness !== bassBrightness)
          event(voice + 1, on, 1.5, [176 + voices[voice].channel, 74, brightness]);
        bassBrightness = brightness;
      }
      if (bar.edition >= 11 && [0, 1, 2, 4, 5].includes(voice) && patch?.name !== instruments[voice]) {
        event(voice + 1, on, 1, text(4, patch.name));
        instruments[voice] = patch.name;
      }
      const guitar = !n.patch && bar.edition >= 8 && patch?.id === 'shoegaze-guitar';
      const cleanGuitar = guitar && (bar.edition >= 10 || n.guitarMode === 'swell');
      const portamento = bar.edition >= 10 && n.technique === 'portamento' && portamentoVoice(n, patch);
      if (guitar) {
        const program = cleanGuitar ? 27 : patch.program;
        if (programs[voice] !== program) event(voice + 1, on, 1, [192 + voices[voice].channel, program]);
        programs[voice] = program;
      }
      const direction =
        guitar ? ['Shoegaze guitar', cleanGuitar ? 'volume swell' : 'fuzz', (n.pickup ?? 'pair') + ' pickup',
          bar.edition >= 10 && ['bend', 'slide', 'glide'].includes(n.technique) ? undefined : n.technique].filter(Boolean).join(' / ')
          : bar.edition >= 16 && n.strumDirection ? patch.name + ' / ' + n.strumDirection + (n.technique === 'mute' ? ' palm mute' : 'stroke')
          : portamento ? patch.name + ' / portamento'
          : bar.rhythm && voice === 7
          ? [n.technique, n.hammer].filter(Boolean).join(' / ')
          : bar.rhythm && voice === 12
            ? n.technique
            : voice === 11
              ? n.vowels?.join(' to ')
              : voice === 9 || voice === 10
                ? n.technique
                : voice === 3
                  ? timbres[n.tone ?? bar.palette[voice]]?.name
                  : undefined;
      if (direction && directions[voice] !== direction) event(voice + 1, on, 1, text(1, direction));
      directions[voice] = direction;
      const off = Math.min(end, Math.max(on + 1, begin + Math.round((at + length) * ppq)));
      if (guitar && bar.edition < 10 || portamento) pitchBend(n, bar, on, off);
      if (n.droneRole) heldNote(n.droneRole, n, on, off, true);
      else if (bar.edition >= 15 && voice === 3 && patch.id === 'muted-synth-bass')
        heldNote('bass', n, on, off, n.bassTie);
      else if (bar.edition >= 18 && voice === 3 && patch.id === 'contour-bass' && !n.patch)
        heldNote('contour-bass', n, on, off, n.bassTie);
      else if (bar.edition >= 7 && timbres[n.tone ?? bar.palette[voice]]?.id === 'vocal-chop') {
        const secondsPerBeat = 60 / bar.qpm;
        const plan = chopSlices(n.chop, vocalGate(length * secondsPerBeat));
        const tick = seconds => begin + Math.round((at + seconds / secondsPerBeat) * ppq);
        for (const [i, slice] of plan.entries()) {
          const start = tick(slice.start);
          if (start >= off) continue;
          const stop = i === plan.length - 1 ? off : Math.min(off, Math.max(start + 1, tick(slice.end)));
          const transposed = Math.min(127, pitch + Math.round(12 * Math.log2(Math.abs(slice.speed))));
          if (slice.speed < 0) event(voice + 1, start, 1, text(1, 'Reverse vocal slice'));
          note(voice, transposed, velocity, start, stop);
        }
      } else note(voice, pitch, velocity, on, off);
    }
    time = end;
  }
  for (const [voice, part] of voices.entries())
    if (bendRanges.get(part.channel) === 12) setBendRange(part.channel, voice + 1, time, 2);
  for (const held of heldNotes.values()) note(held.voice, held.pitch, held.velocity, held.on, held.off);
  if (pedal) event(8, time, 3, [176 + voices[7].channel, 64, 0]);
  // Keep the original part indices and MIDI channels while writing, then
  // omit any unassigned seat from the exported track list.
  const chunks = tracks.filter((_, i) => i === 0 || active[i - 1]).map(events => track(events, time));
  const header = [...encoder.encode('MThd'), 0, 0, 0, 6, 0, 1, ...be(chunks.length, 2), ...be(ppq, 2)];
  const bytes = new Uint8Array(header.length + chunks.reduce((n, c) => n + c.length, 0));
  bytes.set(header);
  let offset = header.length;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

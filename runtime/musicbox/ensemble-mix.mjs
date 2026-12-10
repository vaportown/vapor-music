// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {timbres} from './forms.mjs';
import {guitarPedalFor} from './guitar-pickup.mjs';
import {ceilings, measureZone, patchTrim, section, zoneBlock} from './mix-levels.mjs';
import {chokeGroup, chokeTime} from './production.mjs';
import {presencePower, sustainedTone, clearToneTargets, shapeHeldVoices} from './sustained-tone.mjs';

// Patch gain belongs to the instrument. The note velocity still describes
// how hard a keyboard was struck, a reed blown or a string plucked.
export function ensemblePatchGain(tone, edition = 9, pitch = 72) {
  const patch = typeof tone === 'number' ? timbres[tone] : tone;
  const id = patch?.id;
  if (edition >= 13 && patch?.family === 'bass' && patch.variant === 'pick') return .78;
  if (edition >= 18 && id === 'chorus-poly') return .78;
  if (edition >= 18 && id === 'fm-bell-keys') return .87;
  if (id === 'poly-brass') return .49;
  if (id === 'drawbar-keys') return .66;
  if (edition >= 10 && id === 'shoegaze-guitar') return .80;
  if (edition >= 11 && (id === 'pulse-pluck' || id === 'sine-pluck')) {
    // Keep a pitched answer audible, with a gentler level where the ear is
    // most sensitive. Both dry audio and the effects take this same trim.
    const upper = Math.max(0, Math.min(1, (pitch - 82) / 22));
    return (id === 'pulse-pluck' ? .82 : .90) * (1 - .23 * upper);
  }
  return 1;
}

const step = .045;
const allowance = {bass: 1.17, bows: .98, plucks: 1.08, keys: 1.02, pad: .86, voice: 1.26, drums: 1.15};

function competingForegrounds(patches, melody) {
  if (patches.size < 3) return;
  const powers = [...patches.values()].filter(p => p > .003 ** 2).sort((a, b) => a - b);
  // Two equally hot foregrounds should not count each other as their backing.
  // Listen for a clear level gap above two or more independent players; a
  // true solo or duet always retains the whole available reference.
  // In a trio the two backing instruments can also mask the only melody.
  // An incidental quiet drum beneath two foreground parts is a different mix.
  const trio = powers.length === 3 && patches.get(melody) === powers[0] && powers[2] <= 4 * powers[1];
  for (let i = trio ? 0 : 1; i < powers.length - 2; i++) {
    const floor = powers[i], high = powers[i + 1];
    if ((!trio && powers.length - i - 1 > i + 1) || high < 5 * floor) continue;
    const cap = 1.5 * floor;
    const excess = powers.slice(i + 1).reduce((sum, p) => sum + p - cap, 0);
    return {high, cap, excess};
  }
}

function reading(n, t) {
  if (t < n.start || t >= n.end) return 0;
  const age = t - n.start;
  const block = zoneBlock(n, age);
  const body = n.power[block] ?? 0;
  const release = t > n.lift ? Math.exp(-7 * (t - n.lift) / n.release) : 1;
  let gain = n.amplitude * release;
  if (n.swell && age < n.swell) {
    const phase = age / n.swell;
    const {knee, kneeLevel} = n.pedal;
    gain *= phase < knee ? kneeLevel * phase / knee : kneeLevel + (1 - kneeLevel) * (phase - knee) / (1 - knee);
  }
  return body * gain * gain;
}

export function createEnsembleLeveler(ctx) {
  const measured = new WeakMap(), stems = new Map(), dampers = new Map();
  let notes = [];
  function measure(buffer, edition) {
    if (!measured.has(buffer)) measured.set(buffer, measureZone(buffer.getChannelData(0), buffer.sampleRate));
    const profile = measured.get(buffer);
    if (edition >= 14 && !profile.presence)
      profile.presence = presencePower(buffer.getChannelData(0), buffer.sampleRate);
    return profile;
  }
  function note(n, source, peak, start, lift, end, keyOff = lift, edition = 9, sourceOffset = 0) {
    const tone = timbres[n.tone], role = section(n, tone) ?? 'drums';
    // Separate the actual kit players. A loud cymbal must not turn down the
    // kick, and a heavy kick must not close a snare's independent release.
    const seat = n.voice === 6 ? 14 + n.pitch : n.voice;
    if (!stems.has(seat)) {
      const control = ctx.createConstantSource();
      control.offset.value = 1; control.start();
      stems.set(seat, {control, events: []});
    }
    const {control} = stems.get(seat), profile = measure(source.buffer, edition);
    const trim = ensemblePatchGain(tone, edition, n.pitch) * patchTrim(n, tone, role, profile.body);
    const atmosphere = edition >= 10 && tone.id === 'shoegaze-guitar';
    const sends = Math.hypot(atmosphere ? .62 : 1, .65 * (n.room ?? .19), ...(n.taps ?? []).map(t => .75 * t[1])) +
      (atmosphere ? 0 : 1.25 * (n.drive ?? .025));
    const amp = !atmosphere && tone.id === 'shoegaze-guitar' && n.guitarMode === 'fuzz' ? 1.75 : 1;
    const pedal = atmosphere || n.guitarMode === 'swell' ? guitarPedalFor(edition) : undefined;
    const hold = edition >= 14 ? sustainedTone(ctx, n, tone, keyOff - start) : undefined;
    const entry = {seat, role, patch: n.voice === 6 ? -1 - n.pitch : n.tone,
      start, keyOff, lift, end, hold, presence: profile.presence,
      release: Math.max(.001, end - lift), rate: source.playbackRate.value,
      ...(source.loop && {loopStart: source.loopStart, loopEnd: source.loopEnd, sourceOffset}),
      amplitude: peak * trim * sends * amp, power: profile.power,
      pedal, swell: pedal ? pedal.rise(keyOff - start) : 0,
      lead: n.voice === 0 || n.voice === 1, brass: tone.id === 'poly-brass'};
    const choke = chokeGroup(n);
    if (choke !== null) {
      const previous = dampers.get(choke);
      if (previous) previous.end = Math.min(previous.end, start + chokeTime);
      dampers.set(choke, entry);
    }
    notes.push(entry);
    const gain = ctx.createGain(); gain.gain.value = 0;
    control.connect(gain.gain);
    if (hold) gain.connect(hold.shelf);
    return {trim, gain, control, hold};
  }
  function schedule(start, nativeBacking) {
    notes = notes.filter(n => n.end > start);
    for (const [key, n] of dampers) if (n.end <= start) dampers.delete(key);
    const end = Math.max(start, ...notes.map(n => n.end));
    for (const stem of stems.values()) {
      const before = stem.events.findLast(e => e.at < start);
      stem.events = before ? [before] : [];
      stem.control.offset.cancelScheduledValues(start);
    }
    function target(stem, at, value, attack) {
      const previous = stem.events.at(-1)?.value ?? 1;
      if (Math.abs(previous - value) < .012 && !(value === 1 && previous < 1)) return;
      stem.control.offset.setTargetAtTime(value, at, value < previous ? attack : .32);
      stem.events.push({at, value});
    }
    // Estimate each independent source before summing. Reversed phases or
    // opposing stereo channels cannot cancel the accompanying energy here.
    const power = new Float64Array(14 + 128), strongest = power.slice(), settings = new Array(power.length);
    const holds = notes.filter(n => n.hold && n.keyOff > start);
    const levels = holds.length ? new Float64Array(power.length) : null;
    for (const n of holds) clearToneTargets(n.hold, Math.max(start, n.start));
    for (let at = start; at < end; at += step) {
      power.fill(0); strongest.fill(0); settings.fill(undefined);
      const family = new Map(), patches = new Map(), t = at + .5 * step;
      let total = 0;
      for (const n of notes) {
        const p = reading(n, t);
        if (levels) n.currentPower = p;
        if (!p) continue;
        power[n.seat] += p; total += p;
        if (p > strongest[n.seat]) { strongest[n.seat] = p; settings[n.seat] = n; }
        family.set(n.role, (family.get(n.role) ?? 0) + p);
        patches.set(n.patch, (patches.get(n.patch) ?? 0) + p);
      }
      const foreground = competingForegrounds(patches, (settings[0] ?? settings[1])?.patch);
      for (const [seat, stem] of stems) {
        const n = settings[seat];
        if (!n) { target(stem, at, 1, .085); continue; }
        const patch = patches.get(n.patch), own = Math.sqrt(patch);
        const excess = foreground && patch >= foreground.high ? foreground.excess - (patch - foreground.cap) : 0;
        const others = Math.sqrt(Math.max(0, total - patch - excess));
        const ceiling = ceilings[n.role] ?? .20;
        const sectionPower = n.role === 'drums' || power[seat] < .2 * family.get(n.role) ? power[seat] : family.get(n.role);
        const familyGain = Math.min(1, Math.max(.56, (ceiling / Math.sqrt(sectionPower)) ** .74));
        const roleRoom = n.brass ? .78 : n.lead ? 1.35 : allowance[n.role];
        const room = patches.size < 3 ? Math.max(1, roleRoom) : roleRoom;
        // A quiet floor leaves room for short accents and air around a solo.
        // When a second player is actually audible, size the loud stem to the
        // rest of the ensemble. Never boost the background to fill the space.
        const relative = others < .003 ? 1 : Math.min(1, Math.max(.10, ((room * others + .0065) / own) ** .97));
        const amount = Math.min(familyGain, relative);
        target(stem, at, amount, n.role === 'drums' ? .135 : .074);
        if (levels) levels[seat] = amount;
      }
      if (levels) shapeHeldVoices(notes, holds, levels, at, t, nativeBacking?.(t));
    }
    for (const stem of stems.values()) target(stem, end, 1, .08);
  }
  // A sustained backing pad follows the other players without sending its
  // own sustained energy back into their attack and release controls.
  function backingRms(at) {
    let power = 0;
    for (const n of notes) power += reading(n, at) * (n.role === 'drums' ? .32 : 1);
    return Math.sqrt(power);
  }
  return {measure, note, schedule, backingRms, close() {
    for (const {control} of stems.values()) { control.stop(); control.disconnect(); }
    stems.clear(); dampers.clear(); notes = [];
  }};
}

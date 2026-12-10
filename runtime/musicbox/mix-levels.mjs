// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {stringFamilies, timbres} from './forms.mjs';
import {chokeGroup, chokeTime} from './production.mjs';

// RMS ceilings at the existing, pre-pan instrument levels. The kit keeps its
// independent transients and the kick still ducks the bass and room downstream.
const ceilings = {bass: 0.053, bows: 0.052, plucks: 0.105, keys: 0.13, pad: 0.09, voice: 0.115};
const blockSeconds = 0.08;
export {blockSeconds, ceilings, patchTrim, section};

export function zoneBlock(n, age) {
  let position = age * n.rate + (n.sourceOffset ?? 0);
  if (n.loopEnd && position >= n.loopEnd)
    position = n.loopStart + (position - n.loopStart) % (n.loopEnd - n.loopStart);
  return Math.floor(position / blockSeconds);
}

function section(note, tone) {
  if (note.voice === 6) return;
  if (tone.role === 'bass' || note.voice === 3 || note.voice === 13) return 'bass';
  if (tone.family === 'cello' || tone.family === 'viola') return 'bows';
  if (tone.role === 'guitar' || tone.role === 'pluck' || stringFamilies.has(tone.family)) return 'plucks';
  if (['pad', 'texture', 'chords'].includes(tone.role)) return 'pad';
  if (tone.role === 'voice' || note.voice === 11 || note.voice === 12) return 'voice';
  return 'keys';
}

// All zones have unit peaks, but an open bass string can carry several
// times the energy of a felt stroke. Measure each actual zone once. Keep
// its changing energy so a release, a breath and a crescendo count differently.
export function measureZone(samples, rate) {
  const size = Math.round(rate * blockSeconds);
  const power = new Float32Array(Math.ceil(samples.length / size));
  for (let block = 0; block < power.length; block++) {
    const start = block * size, end = Math.min(start + size, samples.length);
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    power[block] = sum / size;
  }
  // Leave the pick, bow attack and short consonants out of the body reference.
  const body = power.slice(1, 5);
  return {power, body: Math.sqrt(body.reduce((sum, x) => sum + x, 0) / Math.max(1, body.length))};
}

function patchTrim(note, tone, group, body) {
  let reference;
  if (group === 'bass' && note.technique !== 'mute' && !note.baffleHz && tone.variant !== 'damp')
    reference = tone.family === 'bass' ? 0.22 : 0.18;
  if (group === 'bows') reference = 0.37;
  if (group === 'plucks' && note.technique !== 'mute') reference = 0.31;
  if (!reference || body <= reference) return 1;
  return Math.max(group === 'bass' ? 0.60 : 0.74, (reference / body) ** 0.74);
}

function targetAt(group, time) {
  let sum = 0;
  for (const n of group.notes) {
    if (time < n.start || time >= n.end) continue;
    const block = Math.floor((time - n.start) * n.rate / blockSeconds);
    const energy = n.power[block] ?? 0;
    const release = time <= n.lift ? 1 : Math.exp(-7 * (time - n.lift) / n.release);
    sum += energy * (n.amplitude * release) ** 2;
  }
  const ratio = group.ceiling / Math.sqrt(sum);
  return Math.min(1, Math.max(0.56, ratio ** 0.74));
}

export function createMixLeveler(ctx) {
  const measured = new WeakMap(), groups = new Map(), chokes = new Map();
  function measure(buffer) {
    if (!measured.has(buffer)) measured.set(buffer, measureZone(buffer.getChannelData(0), buffer.sampleRate));
    return measured.get(buffer);
  }
  return {
    measure,
    note(n, source, peak, start, lift, end) {
      const tone = timbres[n.tone], name = section(n, tone);
      if (!name) return;
      if (!groups.has(name)) {
        const control = ctx.createConstantSource();
        control.offset.value = 1;
        control.start();
        groups.set(name, {control, ceiling: ceilings[name], notes: []});
      }
      const group = groups.get(name), profile = measure(source.buffer);
      const trim = patchTrim(n, tone, name, profile.body);
      const send = Math.hypot(1, n.room ?? 0.19, ...(n.taps ?? []).map((tap) => tap[1])) + (n.drive ?? 0.025);
      // Felt and palm-muted strokes lose most of their body in one block.
      // Their short leading edges can sit above the sustained bass budget.
      const transient = name === 'bass' && (n.technique === 'mute' || n.baffleHz || tone.variant === 'damp');
      const note = {
        start, lift, end, release: end - lift, rate: source.playbackRate.value,
        amplitude: peak * trim * send * (transient ? 0.65 : 1), power: profile.power
      };
      const choke = chokeGroup(n);
      if (choke !== null) {
        const old = chokes.get(choke);
        if (old) old.end = Math.min(old.end, start + chokeTime);
        chokes.set(choke, note);
      }
      group.notes.push(note);
      // This single linked gain precedes pan, pickup drive, pedal, room and
      // every tape send. Stereo placement and wet/dry proportions stay intact.
      const gain = ctx.createGain();
      gain.gain.value = 0;
      group.control.connect(gain.gain);
      return {trim, gain, control: group.control};
    },
    schedule(start) {
      for (const group of groups.values()) {
        group.notes = group.notes.filter((n) => n.end > start);
        if (!group.notes.length) continue;
        const param = group.control.offset;
        param.cancelScheduledValues(start);
        const end = Math.max(...group.notes.map((n) => n.end));
        let previous = targetAt(group, start - blockSeconds / 2);
        for (let at = start; at < end; at += blockSeconds) {
          const target = targetAt(group, at + blockSeconds / 2);
          if (at === start || Math.abs(target - previous) > 0.012) {
            param.setTargetAtTime(target, at, target < previous ? 0.085 : 0.48);
            previous = target;
          }
        }
        param.setTargetAtTime(1, end, 0.48);
      }
    },
    close() {
      for (const group of groups.values()) {
        group.control.stop();
        group.control.disconnect();
      }
      groups.clear();
      chokes.clear();
    }
  };
}

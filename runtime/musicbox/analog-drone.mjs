// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {peakFor} from './production.mjs';
import {createShoreWash} from './shore-wash.mjs';
import {hasShore} from './environment-timeline.mjs';
export {hasShore};

const release = 0.62,
  roomTime = 5.1,
  controlStep = 0.3;
const scale = [0, 0.47, 0.62, 1.05, 1.17];
const wet = [0, 0.09, 0.13, 0.34, 0.44];
const roles = {pedal: 1, fifth: 0.55, colour: 0.34};
// Each layer has its own register in the score. Leave the foundation close
// to centre, spread the two reed oscillators, and float an octave above the
// softer triangle colour. All pitches share their written harmonic series.
const padTones = {
  pedal: [['triangle', 0, .79, 0], ['sawtooth', -2.5, .24, -.23], ['sine', 2, .12, .27]],
  fifth: [['triangle', 0, .37, -.06], ['sawtooth', -4.5, .42, -.65], ['sawtooth', 3.6, .34, .63]],
  colour: [['triangle', 0, .65, -.29], ['sine', -2.8, .33, .56, 2], ['triangle', 3.1, .19, .71]]
};
const padRoleGain = {pedal: .81, fifth: .61, colour: .49};
const motionRate = {pedal: .19, fifth: .36, colour: .26};
const clip = Float32Array.from({length: 1025}, (_, i) => Math.tanh(1.35 * (i / 512 - 1)) / 1.35);
const frequency = pitch => 440 * 2 ** ((pitch - 69) / 12);
export const droneModeGain = (mode, edition) => mode === 2 && edition >= 13 ? .91 : scale[mode] ?? 0;

export function droneFilterRange(note) {
  const pedal = note.droneRole === 'pedal';
  const dark = Math.max(pedal ? 220 : 350, frequency(note.pitch) * 1.35);
  return [dark, Math.max(dark * 1.35, pedal ? 1100 : 1300)];
}

function figureSpace(bar, start, sec) {
  const spans = bar.notes.filter(n => n.ambientRole).map(n => ({
    on: start + n.at * sec, off: start + (n.at + n.length) * sec,
    weight: n.ambientRole === 'melody' ? 1 : n.ambientRole === 'answer' ? .77 : .40
  }));
  return t => {
    let focus = 0;
    for (const {on, off, weight} of spans) {
      const envelope = Math.max(0, Math.min(1, (t - on + .22) / .22, (off + .65 - t) / .65));
      focus = Math.max(focus, envelope * weight);
    }
    return focus;
  };
}

// One finite, diffuse stereo room. High reflections decay sooner than low
// reflections; the low cut leaves the pedal's weight in the centre.
function impulse(ctx) {
  const rate = ctx.sampleRate,
    buffer = ctx.createBuffer(2, Math.ceil(rate * roomTime), rate);
  const damping = 1 - Math.exp((-2 * Math.PI * 1800) / rate),
    bass = 1 - Math.exp((-2 * Math.PI * 85) / rate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let seed = 82561 + side * 89517,
      low = 0,
      dc = 0,
      energy = 0;
    for (let i = Math.round((0.023 + side * 0.004) * rate); i < data.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1,
        t = i / rate;
      low += damping * (noise - low);
      dc += bass * (low - dc);
      data[i] =
        Math.min(1, (t - 0.023) / 0.052) *
        ((low - dc) * Math.exp(-1.23 * t) + 0.13 * (noise - low) * Math.exp(-2.7 * t));
      energy += data[i] ** 2;
    }
    const norm = 0.55 / Math.sqrt(energy);
    for (let i = 0; i < data.length; i++) data[i] *= norm;
  }
  return buffer;
}

export function createAnalogDrone(ctx, destination) {
  const held = new Map(),
    voices = new Set();
  let prepared = new WeakMap();
  let room, roomImpulse, shore,
    roomUntil = 0,
    pureSince,
    previousEnd = -1,
    latestMode = 0;
  function roomInput() {
    if (!room) {
      room = ctx.createConvolver();
      room.normalize = false;
      roomImpulse ??= impulse(ctx);
      room.buffer = roomImpulse;
      room.connect(destination);
    }
    return room;
  }
  function dispose(v) {
    if (!voices.delete(v)) return;
    for (const osc of v.oscillators) osc.onended = null;
    for (const node of v.nodes) node.disconnect();
    if (v.sub) {
      v.sub.osc.disconnect();
      v.sub.gain.disconnect();
    }
    if (held.get(v.role) === v) held.delete(v.role);
  }
  function voice(n, at, since, layered) {
    const freq = frequency(n.pitch),
      role = n.droneRole;
    const first = ctx.createBiquadFilter(),
      second = ctx.createBiquadFilter(),
      drive = ctx.createWaveShaper();
    const level = ctx.createGain(),
      send = ctx.createGain();
    level.gain.value = 0;
    for (const filter of [first, second]) filter.type = 'lowpass';
    first.Q.value = -3.4;
    second.Q.value = -0.9;
    drive.curve = clip;
    drive.oversample = '2x';
    first.connect(second).connect(drive).connect(level);
    level.connect(destination);
    level.connect(send).connect(roomInput());
    const v = {
      role,
      layered,
      pitch: n.pitch,
      since,
      born: at,
      end: at,
      freq,
      first,
      second,
      level,
      send,
      amplitude: 0,
      nodes: [first, second, drive, level, send],
      oscillators: [],
      pans: []
    };
    function oscillator(type, detune, weight, pan, ratio = 1) {
      const osc = ctx.createOscillator(),
        g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq * ratio;
      osc.detune.value = detune;
      if (layered) osc.detune.setValueAtTime(detune, at);
      g.gain.value = weight;
      osc.connect(g);
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        if (layered) p.pan.setValueAtTime(pan, at);
        g.connect(p).connect(first);
        v.nodes.push(p);
        if (layered) v.pans.push(p);
      } else g.connect(first);
      v.oscillators.push(osc);
      v.nodes.push(osc, g);
      osc.start(at);
      return osc;
    }
    if (layered) {
      for (const stop of padTones[role]) oscillator(...stop);
    } else if (role === 'pedal') {
      oscillator('sawtooth', -5, 0.66, -0.15);
      v.detuned = oscillator('sawtooth', 6, 0.37, 0.19);
    } else oscillator(role === 'fifth' ? 'sawtooth' : 'triangle', 0, 0.94, role === 'fifth' ? 0.19 : -0.26);
    v.oscillators[0].onended = () => dispose(v);
    voices.add(v);
    held.set(role, v);
    return v;
  }
  function subFor(v, at, end, mode) {
    const active = mode === 4 && v.role === 'pedal' && v.pitch >= 32 && v.pitch <= 52 && at < pureSince + 10.5;
    if (!active) {
      if (v.sub && v.sub.until > at) {
        v.sub.gain.gain.cancelScheduledValues(at + 0.000001);
        v.sub.gain.gain.setTargetAtTime(0, at, 0.07);
        v.sub.osc.stop(at + 0.42);
        v.sub.until = at + 0.42;
      }
      return;
    }
    if (!v.sub || v.sub.entrance !== pureSince) {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = v.freq / 2;
      osc.connect(gain).connect(v.first);
      gain.gain.value = 0;
      osc.start(at);
      const sub = (v.sub = {osc, gain, entrance: pureSince, until: at});
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
        if (v.sub === sub) v.sub = null;
      };
    }
    const sub = v.sub,
      until = Math.min(end + release, pureSince + 10.5),
      atLevel = t =>
        0.15 *
        Math.min(1, Math.max(0, (t - pureSince) / 0.65)) *
        Math.max(0, Math.min(1, (pureSince + 10.5 - t) / 8.8));
    // Preserve the previous ramp up to the barline when replacing its
    // scheduled release. Otherwise a tied bar could briefly hold the sub
    // at its old level and step down on the next downbeat.
    sub.gain.gain.cancelScheduledValues(at + 0.000001);
    sub.gain.gain.setValueAtTime(atLevel(at), at);
    for (const t of [pureSince + 0.65, pureSince + 1.7, end, until].sort((a, b) => a - b))
      if (t > at && t <= until) sub.gain.gain.linearRampToValueAtTime(atLevel(t), t);
    sub.osc.stop(until);
    sub.until = until;
  }
  function schedule(n, at, end, mode, backing, edition, layered, focus) {
    const old = held.get(n.droneRole),
      joined = old && Math.abs(old.end - at) < 0.003;
    const v = joined && old.pitch === n.pitch && old.layered === layered ? old : voice(n, at, joined ? old.since : at, layered);
    const peak = peakFor(n) * (layered ? padRoleGain : roles)[n.droneRole] * droneModeGain(mode, edition);
    // The bed yields to quieter accompaniment. The exposed pedal and its
    // upper voices retain their written relationship in Ambient and Drone.
    const allowance = layered && mode === 2 ? .014 + .40 * backing : .01 + .32 * backing;
    const roomForBed =
      mode < 3 && backing > 0.002
        ? Math.min(1, Math.max(0.38, allowance / Math.max(0.001, 0.37 * peak)))
        : 1;
    const gain = peak * roomForBed,
      prior = v.amplitude;
    const changingLevel = v === old && (v.gainTarget !== gain || v.mode !== mode);
    const pedal = v.role === 'pedal',
      fifth = v.role === 'fifth';
    const [dark, bright] = droneFilterRange(n);
    const motion = t => (t - v.since) * motionRate[v.role] + (pedal ? .3 : fifth ? 2.1 : 4.0);
    const level = t => {
      const age = t - v.since;
      const bloom = 1 - Math.exp(-age / (fifth ? (mode >= 3 ? 2.6 : 1.0) : pedal ? 0.55 : 1.1));
      const attack = Math.min(1, (t - v.born) / 0.55);
      const body = gain * bloom * Math.sin((Math.max(0, attack) * Math.PI) / 2);
      if (!layered) return body;
      const breath = 1 + (pedal ? .025 : .095) * Math.sin(motion(t));
      return body * breath * (1 - (pedal ? .15 : fifth ? .29 : .38) * focus(t));
    };
    // A foreground estimate can read the same finite automation that is sent
    // to this oscillator. Do not feed that estimate into the pad's own gain.
    const reference = edition >= 14 && mode < 4 ? [{at, gain: prior}] : undefined;
    v.reference = reference;
    v.level.gain.cancelScheduledValues(at + 0.000001);
    v.level.gain.setValueAtTime(prior, at);
    const sendLevel = n.room ?? wet[mode];
    if (v.end === v.born) v.send.gain.setValueAtTime(sendLevel, at);
    else v.send.gain.setTargetAtTime(sendLevel, at, 0.24);
    function color(t) {
      const age = t - v.since;
      if (layered) {
        const phase = motion(t), opening = 1 - Math.exp(-age / (pedal ? 5.2 : fifth ? 3.9 : 6.8));
        const sweep = opening * (.72 + .21 * Math.sin(phase) + .07 * Math.sin(phase * .59 + 1));
        return {hz: dark + (bright - dark) * sweep * (1 - .12 * focus(t))};
      }
      const hz =
        dark +
        (bright - dark) * (1 - Math.exp(-age / 7.4)) +
        42 * (1 - Math.exp(-age / 3)) * Math.sin(age * 0.31 + (fifth ? 0.8 : 0));
      return {hz: Math.min(bright, hz), cents: 6 + 6.4 * (1 - Math.exp(-age / 2.7)) + 0.7 * Math.sin(age * 0.29)};
    }
    const onset = color(at);
    v.first.frequency.setValueAtTime(onset.hz, at);
    v.second.frequency.setValueAtTime(onset.hz, at);
    v.detuned?.detune.setValueAtTime(onset.cents, at);
    function control(t) {
      const {hz, cents} = color(t),
        blend = Math.min(1, (t - at) / 0.55);
      const amplitude = changingLevel ? prior + (level(t) - prior) * blend : level(t);
      v.level.gain.linearRampToValueAtTime(amplitude, t);
      reference?.push({at: t, gain: amplitude});
      v.first.frequency.linearRampToValueAtTime(hz, t);
      v.second.frequency.linearRampToValueAtTime(hz, t);
      v.detuned?.detune.linearRampToValueAtTime(cents, t);
      if (layered) {
        const phase = motion(t);
        for (let i = 1; i < v.oscillators.length; i++) {
          const [, base, , pan] = padTones[v.role][i], drift = Math.sin(phase * (i === 1 ? .83 : 1.17) + i);
          v.oscillators[i].detune.linearRampToValueAtTime(base + (pedal ? .95 : 2.5) * drift, t);
          v.pans[i]?.pan.linearRampToValueAtTime(pan + (pedal ? .03 : .105) * Math.sin(phase + 2 * i), t);
        }
      }
      v.amplitude = amplitude;
    }
    const nextStep = Math.floor((at - v.since) / controlStep + 1e-7) + 1;
    for (let t = v.since + nextStep * controlStep; t < end - 0.001; t += controlStep) control(t);
    control(end);
    v.level.gain.linearRampToValueAtTime(0, end + release);
    reference?.push({at: end + release, gain: 0});
    for (const osc of v.oscillators) osc.stop(end + release + 0.005);
    subFor(v, at, end, mode);
    v.end = end;
    v.gainTarget = gain;
    v.mode = mode;
    roomUntil = Math.max(roomUntil, end + release + roomTime + 0.03);
  }
  function retire() {
    shore?.retire();
    for (const v of voices) if (ctx.currentTime > v.end + release + 0.02) dispose(v);
    if (room && ctx.currentTime >= roomUntil) {
      room.disconnect();
      room = null;
    }
    if (!room) roomImpulse = null;
  }
  return {
    prepare(bar, hasNotes) {
      // A queued bar keeps its PCM even if another pair is prepared before it
      // plays. The convolver and wave sources still start on the audio clock.
      const reverb = hasNotes && bar.atmosphere ? (roomImpulse ??= impulse(ctx)) : undefined;
      let water;
      if (hasShore(bar)) {
        shore ??= createShoreWash(ctx, destination);
        water = shore.bufferFor(bar.shoreSeed);
      }
      prepared.set(bar, {reverb, water});
    },
    bar(bar, start, notes, backingRms) {
      const ready = prepared.get(bar);
      prepared.delete(bar);
      if (ready?.reverb) roomImpulse = ready.reverb;
      const mode = bar.atmosphere ?? 0,
        sec = 60 / bar.qpm,
        end = start + bar.beats * sec;
      if (mode === 4 && (latestMode !== 4 || Math.abs(previousEnd - start) > 0.003)) pureSince = start;
      latestMode = mode;
      previousEnd = end;
      const layered = bar.edition >= 13 && mode > 0 && mode < 4;
      const focus = layered ? figureSpace(bar, start, sec) : undefined;
      if (hasShore(bar)) {
        shore ??= createShoreWash(ctx, destination);
        shore.schedule(bar.shoreSeed, start, end, focus, ready?.water);
      }
      if (!notes.length || !mode) return;
      let backing = 0,
        count = 0;
      if (mode < 3)
        for (let t = start + 0.08; t < end; t += 0.3) {
          backing += backingRms(t) ** 2;
          count++;
        }
      backing = Math.sqrt(backing / Math.max(1, count));
      for (const n of notes)
        if (Object.hasOwn(roles, n.droneRole))
          schedule(n, start + n.at * sec, start + (n.at + n.length) * sec, mode, backing, bar.edition, layered, focus);
    },
    // Approximate the RMS under the sampled players at the actual oscillator
    // gain. Saw and triangle upper harmonics thin out above their fundamental
    // and are darkened further by the two low-pass filters.
    backingPower(time) {
      let full = 0, edge = 0;
      for (const v of voices) {
        const points = v.reference;
        if (!points || time < points[0].at || time >= points.at(-1).at) continue;
        const i = points.findIndex(p => p.at > time);
        const a = points[i-1], b = points[i];
        const gain = a.gain + (b.gain - a.gain) * (time - a.at) / (b.at - a.at);
        const power = (.42 * gain) ** 2;
        full += power;
        edge += power * Math.min(.75, .14 * (v.freq / 440) ** 2);
      }
      return {full, edge};
    },
    retire,
    environmentAt: time => shore?.readings(time) ?? [],
    diagnostics() {
      let oscillators = 0;
      for (const v of voices) oscillators += v.oscillators.length + Number(!!v.sub);
      return {droneVoices: voices.size, droneOscillators: oscillators, droneRoom: Number(!!room),
        ...(shore ? {shoreScenes: shore.count()} : {})};
    },
    close() {
      shore?.close();
      shore = null;
      for (const v of voices) {
        for (const osc of v.oscillators) osc.stop();
        if (v.sub) v.sub.osc.stop();
        dispose(v);
      }
      room?.disconnect();
      room = null;
      roomImpulse = null;
      prepared = new WeakMap();
      held.clear();
    }
  };
}

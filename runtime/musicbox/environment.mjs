// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {clamp, randomFor} from './forms.mjs';
import {controlPair, fieldLevels, fieldRegion} from './environment-timeline.mjs';

// The outdoor room in Tunebuild inspired the choice of wind, water and tiny
// callers. These original seeded sources use no recordings or imported DSP.
const rate = 16000, seconds = 2.7, tau = 2 * Math.PI;
export const environmentKinds = Object.keys(fieldLevels);

function noise(seed) {
  let x = seed || 1;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return (x >>> 0) / 2147483648 - 1;
  };
}

function waterOrWind(kind, variant, channel) {
  const seed = randomFor(variant, channel, kind, 'weather detail');
  const white = noise(Math.floor(4294967296 * seed()));
  const phase = tau * seed(), spread = .94 + .12 * seed();
  const surf = kind === 'surf';
  const smooth = hz => 1 - Math.exp(-tau * hz / rate);
  const lower = smooth(surf ? 148 : 235), body = smooth((surf ? 480 : 820) * spread);
  const air = smooth((surf ? 1350 : 2200) * spread);
  let bottom = 0, middle = 0, upper = 0;
  return t => {
    const x = white();
    bottom += lower * (x - bottom); middle += body * (x - middle); upper += air * (x - upper);
    const drift = .69 + .15 * Math.sin(t * 5.1 + phase) + .13 * Math.sin(t * 2.4 - phase);
    const foam = surf ? .25 + .42 * (.5 + .5 * Math.sin(t * 2.8 + phase)) ** 2 :
      .39 + .25 * Math.sin(t * 8.4 + phase);
    return drift * (1.3 * (middle - bottom) + foam * (upper - middle));
  };
}

function brook(variant, channel) {
  const r = randomFor(variant, channel, 'water pockets');
  let next = .018 + .075 * r(), phase = 0, freq = 670, level = 0, decay = .996;
  const wash = waterOrWind('brook', variant, channel);
  return t => {
    if (t >= next) {
      freq = 450 + 830 * r(); level = .13 + .19 * r();
      decay = Math.exp(-1 / (rate * (.011 + .023 * r())));
      next = t + .047 + .155 * r();
    }
    phase += tau * (freq * (1 - .22 * level)) / rate;
    level *= decay;
    return .39 * wash(t) + level * Math.sin(phase);
  };
}

function insects(variant, channel) {
  const r = randomFor(variant, 'reeds at dusk'), detune = channel ? 1.009 : 1;
  const freq = (2120 + r() * 610) * detune, pulse = 22 + 8 * r();
  const tempo = 2.7 + r(), phase = r() * .28;
  return t => {
    const bout = Math.sin(Math.PI * Math.min(1, ((t * tempo + phase) % 1) / .63)) ** 2;
    const teeth = (.5 + .5 * Math.sin(tau * pulse * t)) ** 2;
    const carrier = tau * freq * t + .85 * Math.sin(tau * 14 * t);
    return .27 * bout * teeth * (Math.sin(carrier) + .15 * Math.sin(1.31 * carrier));
  };
}

export function environmentChannel(kind, variant, channel) {
  const source = kind === 'brook' ? brook(variant, channel) : kind === 'insects' ? insects(variant, channel) :
    waterOrWind(kind, variant, channel);
  return Float32Array.from({length: rate * seconds}, (_, i) => source(i / rate));
}

export function createEnvironment(ctx, destination) {
  const buffers = new Map(), sources = new Map();
  let reservedUntil = -Infinity;
  function prepare(event) {
    if (!event || !environmentKinds.includes(event.kind)) return;
    const variant = event.seed >>> 0 & 3, key = event.kind + variant;
    if (!buffers.has(key)) {
      const buffer = ctx.createBuffer(2, rate * seconds, rate);
      for (let ch = 0; ch < 2; ch++) buffer.copyToChannel(environmentChannel(event.kind, variant, ch), ch);
      buffers.set(key, buffer);
    }
    return buffers.get(key);
  }
  function play(event, bar, start, backing) {
    const region = fieldRegion(event, bar, start, reservedUntil);
    if (!region) return;
    const when = region.start, length = Math.min(2.35, event.length * (60 / bar.qpm));
    const source = ctx.createBufferSource(), shape = ctx.createGain();
    const stereo = ctx.createStereoPanner?.() ?? ctx.createGain();
    const r = randomFor(event.seed, 'field position');
    source.buffer = prepare(event);
    source.playbackRate.value = .96 + .08 * r();
    if (stereo.pan) stereo.pan.value = region.pan;
    const peak = fieldLevels[event.kind] * clamp(event.level, 0, 1);
    const crest = event.kind === 'surf' ? .48 : event.kind === 'wind' ? .54 : .28;
    // A single tide rises and drains. The measured surrounding parts shade
    // each point smoothly, so even isolated surf has an absolute ceiling.
    shape.gain.value = 0;
    shape.gain.setValueAtTime(0, when);
    const steps = Math.max(8, Math.ceil(length / .11));
    const points = [{at: when, gain: 0}];
    for (let i = 1; i <= steps; i++) {
      const f = i / steps, at = when + length * f;
      const arc = f <= crest ? Math.sin(.5 * Math.PI * f / crest) ** 2 :
        Math.cos(.5 * Math.PI * (f - crest) / (1 - crest)) ** 2;
      const depth = Math.max(.40, 1 / (1 + 10 * (backing?.(at) ?? 0)));
      const gain = i === steps ? 0 : peak * arc * depth;
      shape.gain.linearRampToValueAtTime(gain, at);
      points.push({at, gain});
    }
    source.connect(shape).connect(stereo).connect(destination);
    sources.set(source, {kind: event.kind, points, pan: stereo.pan ? region.pan : 0});
    source.onended = () => {
      source.onended = null; source.disconnect(); shape.disconnect(); stereo.disconnect(); sources.delete(source);
    };
    source.start(when, .15 * r());
    source.stop(when + length + .005);
    reservedUntil = when + length;
  }
  return {prepare, play, get buffers() { return buffers.size; }, get voices() { return sources.size; },
    readings(time) {
      const result = [];
      for (const {points, kind, pan} of sources.values()) {
        const pair = controlPair(points, time);
        if (!pair) continue;
        const {a, b, f} = pair, gain = a.gain + f * (b.gain - a.gain);
        if (gain > 0) result.push({kind, gain, pan});
      }
      return result;
    },
    close() {
      for (const source of sources.keys()) { source.stop(); source.onended(); }
      buffers.clear();
    }};
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {tunedPitch} from './acoustic-tuning.mjs';

// An adapter owns the recordings. The score and the renderer options hold no
// paths or channel data, and an untrusted object cannot register a callback.
const packs = new WeakMap();

export function registerSamples(bindings) {
  const pack = Object.freeze({});
  packs.set(pack, bindings);
  return pack;
}

function sliceFor(binding, part, event) {
  const name = part.kind === 'kit' ? event.lane : part.inst === 'emma' ? event.word ?? 'oh' : 'default';
  const slice = binding.slices.get(name) ?? binding.slices.get('default');
  if (!slice) throw new RangeError('Missing slice “' + name + '” for part “' + part.id + '”');
  return slice;
}

export function sampleBindings(performance, samples) {
  if (samples === undefined) return;
  const bindings = packs.get(samples);
  if (!bindings) throw new TypeError('Load a sample pack with readSamplePack() or createSamplePack()');
  const parts = new Map(performance.parts.filter(part => !part.hidden).map(part => [part.id, part]));
  for (const [id, binding] of bindings) {
    if (!parts.has(id)) throw new RangeError('Unknown sample part “' + id + '”');
    binding.verify?.(performance);
  }
  for (const event of performance.events) {
    const part = performance.parts[event.part], binding = !part.hidden && bindings.get(part.id);
    if (binding?.slices) sliceFor(binding, part, event);
  }
  return bindings;
}

export function hasTake(samples) {
  for (const binding of packs.get(samples)?.values() ?? []) if (binding.take) return true;
  return false;
}

// Integrate the K-weighted energy once per recording. Two lookups give the
// energy of any interval, even when many notes reuse overlapping slices.
const profiles = new WeakMap();
function profile(audio, hopEnergy) {
  let power = profiles.get(audio);
  if (!power) {
    const {left, right, rate} = audio, step = Math.round(rate * .01);
    const hops = hopEnergy(right ? [left, right] : left, rate, step);
    const sum = new Float64Array(hops.length + 1);
    for (let i = 0; i < hops.length; i++) sum[i + 1] = sum[i] + hops[i];
    power = frame => {
      const i = Math.floor(frame / step);
      if (i >= hops.length) return sum[hops.length];
      return sum[i] + hops[i] * (frame - i * step) / Math.min(step, left.length - i * step);
    };
    profiles.set(audio, power);
  }
  return power;
}

// A Blackman-windowed sinc interpolates both channels at the same phase.
// Narrow the passband for pitch-up and downsampling. Never read past a cut.
const radius = 10, phases = 1024;
let kernel;
function reader(audio, lo, hi, step, reverse, attack, release) {
  const {left, right = left} = audio;
  const cutoff = Math.min(1, 1 / step), support = Math.min(128, radius / cutoff);
  if (step !== 1) kernel ??= Float64Array.from({length: radius * phases + 1}, (_, i) => {
    const x = Math.PI * i / phases;
    return i ? Math.sin(x) / x * (.42 + .5 * Math.cos(x / radius) + .08 * Math.cos(2 * x / radius)) : 1;
  });
  return function read(voice, L, R, from, n, position, gl, gr) {
    const end = Math.min(n, from + voice.frames - voice.at);
    const fadeIn = Math.min(attack, voice.frames * .2), fadeOut = Math.min(release, voice.frames * .2);
    for (let i = from; i < end; i++) {
      const age = voice.at++;
      let level = fadeIn ? Math.min(1, age / fadeIn, (voice.frames - 1 - age) / fadeOut) : 1;
      if (voice.choke && position + i >= voice.chokeAt) {
        voice.fade *= voice.choke;
        if (voice.fade < 1e-4) return true;
        level *= voice.fade;
      }
      const at = reverse ? hi - 1 - age * step : lo + age * step;
      if (step === 1) {
        L[i] += left[at] * gl * level; R[i] += right[at] * gr * level;
      } else {
        const start = Math.max(lo, Math.ceil(at - support)), last = Math.min(hi - 1, Math.floor(at + support));
        let l = 0, r = 0;
        for (let j = start; j <= last; j++) {
          const weight = kernel[Math.round(Math.abs(j - at) * cutoff * phases)];
          l += left[j] * weight; r += right[j] * weight;
        }
        L[i] += l * cutoff * gl * level; R[i] += r * cutoff * gr * level;
      }
    }
    return voice.at >= voice.frames;
  };
}

// A fixed one-shot can be transposed once, before its first attack.
// The stereo reader uses the same interpolation and boundary handling as
// the sampler. Send the mono signal to one side and leave the other at zero.
export function resampleMono(left, step) {
  const frames = Math.round(left.length / step);
  const out = new Float32Array(frames);
  reader({left}, 0, left.length, step, false, 0, 0)({at: 0, frames}, out, out, 0, frames, 0, 1, 0);
  return out;
}

// Read directly from the recording at the requested frame. Keep readers local
// to one part and output rate so the shared synth cache never retains a take.
export function sampleVoices(binding, part, events, rate, total, hop, hopEnergy) {
  const readers = new Map(), kit = part.kind === 'kit', hopFrames = hop * rate;
  function add(slice, event) {
    const {audio, reverse, gain = 1} = slice;
    const lo = Math.round(slice.start * audio.rate), hi = Math.round(slice.end * audio.rate);
    const speed = !event || kit ? 1 : 2 ** ((tunedPitch(part.patchFor[event.section], event.pitch) - slice.root) / 12);
    const step = speed * audio.rate / rate, start = Math.round((event?.t ?? 0) * rate);
    const natural = Math.round((hi - lo) / step);
    const frames = !event || kit || event.ring ? natural : Math.min(natural, Math.round(event.d * rate));
    if (frames <= 0 || start >= total) return;
    if (!readers.has(slice)) readers.set(slice, new Map());
    const pitches = readers.get(slice);
    if (!pitches.has(speed)) pitches.set(speed, reader(audio, lo, hi, step, reverse, event ? rate * (kit ? .00025 : .002) : 0, rate * .003));
    const velocity = event?.vel ?? 1;
    part.voices.push({start, frames, read: pitches.get(speed), gain: gain * velocity, pan: part.seat, lane: event?.lane});

    // Keep the explicit slice gain outside calibration so it changes the mix.
    const power = profile(audio, hopEnergy), audible = Math.min(frames, total - start);
    let previous = power(reverse ? hi : lo);
    for (let h = Math.floor(start / hopFrames); h < part.timeline.length; h++) {
      const age = Math.min(audible, (h + 1) * hopFrames - start);
      const offset = Math.min(hi - lo, age * step);
      const next = power(reverse ? hi - offset : lo + offset);
      part.timeline[h] += Math.abs(next - previous) * velocity ** 2 / speed;
      if (age === audible) break;
      previous = next;
    }
  }
  if (binding.take) {
    const audio = binding.take;
    add({audio, start: 0, end: audio.left.length / audio.rate});
  } else for (const event of events) add(sliceFor(binding, part, event), event);
}

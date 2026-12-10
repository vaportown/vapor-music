// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {definePatch, patchControls} from '../performance.mjs';
import {randomFor, stringFamilies, timbres} from './forms.mjs';
import {
  roomSeconds,
  releaseFor,
  releaseFloor,
  peakFor,
  portamentoVoice,
  chokeGroup,
  chokeTime,
  bowEnvelope
} from './production.mjs';
import {isBowed} from './bowed.mjs';
import {parts} from './seats.mjs';
import {resonator, sampleRate} from './resonators.mjs';
import {heldLevel, pianoStringBank} from './pedaling.mjs';
import {ribbonCents, studioZone} from './studio-patches.mjs';
import {strummed, strumZone} from './strummed-strings.mjs';
import {guitarPedalFor, guitarZone} from './guitar-pickup.mjs';
import {atmosphericGuitar, guitarAmp, reverseRoom} from './guitar-amp.mjs';
import {createMixLeveler} from './mix-levels.mjs';
import {createEnsembleLeveler} from './ensemble-mix.mjs';
import {createAnalogDrone, hasShore} from './analog-drone.mjs';
import {createEnvironment} from './environment.mjs';
import {createGrainDelay} from './granular-delay.mjs';
import {polyChorus} from './poly-chorus.mjs';

const droneNote = (bar, n) => bar.edition >= 12 && n.voice === 14 && timbres[n.tone]?.family === 'analogDrone';

export function makeInstrument(ctx, destination = ctx.destination, patches = {}) {
  const renderers = new Map();
  const entries = Array.isArray(patches) ? patches.map(p => [p.id, p]) : Object.entries(patches);
  for (const [id, value] of entries) {
    if (!id || renderers.has(id)) throw new TypeError('Missing or duplicate PCM patch id: ' + id);
    if (typeof value === 'function') renderers.set(id, {render: value});
    else {
      const descriptor = definePatch(value);
      if (descriptor.id !== id) throw new TypeError('Mismatched PCM patch id: ' + id);
      renderers.set(id, descriptor);
    }
  }
  const gain = (level, target) => {
    const node = ctx.createGain();
    node.gain.value = level;
    if (target) node.connect(target);
    return node;
  };
  const master = gain(0.78, destination),
    limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.knee.value = 12;
  limiter.ratio.value = 3;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.19;
  limiter.connect(master);
  const mix = gain(0.94, limiter);
  const panner = (pan, target) => {
    if (!ctx.createStereoPanner) return gain(1, target);
    const node = ctx.createStereoPanner();
    node.pan.value = pan;
    node.connect(target);
    return node;
  };
  const buses = parts.slice(0,14).map((p) => panner(p.pan, mix));
  let pianoBank, leveler, ensemble, drone;
  let environment, grains;
  function levelerFor(edition) {
    if (edition >= 9) return ensemble ??= createEnsembleLeveler(ctx);
    if (edition >= 7) return leveler ??= createMixLeveler(ctx);
  }
  const eq = (type, hz, to) => {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.connect(to);
    return filter;
  };
  // A clean, centred fundamental and a band-limited parallel pickup drive keep
  // the performance legible through both full-range and smaller loudspeakers.
  const bassDip = gain(1, buses[3]),
    bassIn = eq('highpass', 29, bassDip);
  const cab = ctx.createWaveShaper();
  cab.curve = Float32Array.from(
    {length: 1025},
    (_, i) => Math.tanh(2.8 * (i / 512 - 1) + 0.24) - Math.tanh(0.24)
  );
  cab.oversample = '2x';
  bassIn.connect(cab);
  cab.connect(eq('highpass', 140, eq('lowpass', 970, gain(0.23, bassDip))));
  const direct = [...buses];
  direct[3] = bassIn;
  direct[9] = eq('highpass', 146, buses[9]);
  direct[10] = eq('highpass', 185, buses[10]);
  direct[11] = eq('highpass', 170, buses[11]);
  const upperBass = eq('highpass', 114, bassIn);
  const subDip = gain(1, buses[13]);
  direct[13] = eq('highpass', 28, eq('lowpass', 108, subDip));
  direct[12] = eq('highpass', 305, buses[12]);
  const padRoutes = new Map();
  const electronicBuses = new Map();
  const guitars = new Map();
  const polyBuses = new Map(), choruses = new Set();
  let guitarRoom;
  function guitarFor(voice, edition) {
    const atmospheric = edition >= 10;
    const key = atmospheric ? 'swell/' + voice : voice;
    if (!guitars.has(key)) {
      const cabinet = atmospheric ? atmosphericGuitar : guitarAmp;
      const amp = cabinet(ctx, direct[voice], guitarRoom ??= reverseRoom(ctx));
      guitars.set(key, {amp, end: ctx.currentTime});
    }
    return guitars.get(key);
  }
  function output(n, bar, family) {
    if (bar.edition >= 17 && n.voice === 6 && n.pitch === 36) return mix;
    // Electronic plucks and guitar zones with a rendered pickup or body
    // use the seat's pan and sends without a second acoustic soundboard.
    if (bar.edition >= 11 && (family === 'studioSynth' || strummed(family)) && (n.voice === 2 || n.voice === 4)) {
      if (!electronicBuses.has(n.voice)) electronicBuses.set(n.voice, panner(parts[n.voice].pan, mix));
      return electronicBuses.get(n.voice);
    }
    if (n.upperBass) return upperBass;
    if (!n.pocket) return direct[n.voice];
    const key = n.voice + '/' + n.pocket;
    if (!padRoutes.has(key)) {
      const filter = eq('peaking', n.pocket, direct[n.voice]);
      filter.Q.value = 0.85;
      filter.gain.value = -2.8;
      padRoutes.set(key, filter);
    }
    return padRoutes.get(key);
  }
  const returns = gain(0.89, mix),
    room = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * roomSeconds), ctx.sampleRate),
    random = randomFor(73, 'plate chamber');
  for (let ch = 0; ch < 2; ch++) {
    const xs = impulse.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < xs.length; i++) {
      low += 0.19 * (random() * 2 - 1 - low);
      const t = i / ctx.sampleRate;
      xs[i] = t < 0.017 ? 0 : low * Math.exp(-3.25 * t) + (random() - 0.5) * 0.43 * Math.exp(-7.8 * t);
    }
    for (const [ms, amp] of [
      [18, 0.88],
      [31, -0.66],
      [47, 0.5],
      [69, -0.38],
      [92, 0.25]
    ])
      xs[Math.round(((ms + ch * 3.1) * ctx.sampleRate) / 1000)] += amp * 3;
  }
  room.buffer = impulse;
  room.connect(eq('highpass', 190, returns));
  const saturate = ctx.createWaveShaper();
  saturate.curve = Float32Array.from(
    {length: 1025},
    (_, i) => Math.tanh(3.2 * (i / 512 - 1)) / Math.tanh(3.2)
  );
  saturate.oversample = '2x';
  saturate.connect(eq('lowpass', 4300, gain(0.66, mix)));
  const echoReturn = eq('highpass', 174, eq('lowpass', 2870, returns));
  const heads = new Map();
  function retire(h) {
    h.motor?.stop();
    h.motor?.disconnect();
    h.depth?.disconnect();
    h.line.disconnect();
    h.panNode.disconnect();
  }
  function tape(tempo, tap, end) {
    const [beat, , pan, flutter = 0] = tap,
      key = [tempo, beat, pan, flutter].join('/');
    let h = heads.get(key);
    if (!h) {
      const line = ctx.createDelay(3);
      line.delayTime.value = (beat * 60) / tempo;
      const panNode = panner(pan, echoReturn);
      line.connect(panNode);
      let motor, depth;
      if (flutter) {
        motor = ctx.createOscillator();
        motor.frequency.value = flutter > 0.001 ? 4.35 : 0.57;
        depth = gain(flutter, line.delayTime);
        motor.connect(depth);
        motor.start();
      }
      h = {line, motor, depth, panNode, end: 0};
      heads.set(key, h);
    }
    h.end = Math.max(h.end, end + h.line.delayTime.value + 0.1);
    return h.line;
  }
  // The two sets of strings excite the same soundboard. Its resonances
  // stay fixed as the fingers change pitch and the open strings ring.
  const board = gain(0.23);
  for (const [hz, q, level] of [
    [191, 3.6, 0.55],
    [408, 5.7, 0.36],
    [735, 7.2, 0.19]
  ]) {
    const mode = ctx.createBiquadFilter();
    mode.type = 'bandpass';
    mode.frequency.value = hz;
    mode.Q.value = q;
    board.connect(mode);
    mode.connect(gain(level, mix));
  }
  buses[2].connect(board);
  buses[4].connect(board);
  const samples = new Map();
  let sampleBytes = 0;
  // A zone is shared by neighbouring notes, with separate open and stopped
  // strings. A worker builds the PCM before the scheduler chooses its downbeat.
  const waiting = new Map();
  let worker,
    retryAt = 0,
    failures = 0,
    synchronousZones = 0,
    renderedZones = 0,
    progressAt = 0,
    closed = false,
    localQueue;
  function zone(n, bar) {
    if (timbres[n.tone]?.since > (bar.edition ?? 1)) throw new RangeError('Instrument requires a later musical edition');
    if (n.patch !== undefined) {
      if (!renderers.has(n.patch)) throw new RangeError('Unknown PCM patch: ' + n.patch);
      const frames = Math.max(1, Math.round(n.length * 60 / bar.qpm * sampleRate));
      const descriptor = renderers.get(n.patch);
      const controls = descriptor.controls ? patchControls(descriptor, n.pitch, n.controls) : {};
      return {family: 'custom', root: n.pitch, patch: n.patch, velocity: n.velocity, frames, controls,
        key: JSON.stringify([n.patch, n.pitch, n.velocity, frames, controls])};
    }
    const family = n.voice === 6 ? 'kit' : timbres[n.tone].family;
    if (strummed(family)) return strumZone(n, timbres[n.tone], n.length * 60 / bar.qpm);
    if (family === 'shoegazeGuitar') return guitarZone(n, n.length * 60 / bar.qpm);
    if (family === 'syllable' || family === 'studioSynth')
      return studioZone(timbres[n.tone], n, n.length * 60 / bar.qpm);
    const bowed = isBowed(family),
      held = bowed || ['choir', 'vocalTract', 'panpipe'].includes(family);
    const gate = held ? Math.round(((n.length * 60) / bar.qpm) * 1000) / 1000 : 0;
    const root = family === 'kit' || held ? n.pitch : 3 * Math.round(n.pitch / 3);
    const firm = n.velocity >= (held ? 52 : n.voice === 0 ? 78 : n.voice === 6 ? 60 : 62);
    const open = stringFamilies.has(family) && n.fret === 0;
    const touch =
      family === 'panpipe'
        ? n.technique
        : bowed
          ? (n.technique ?? 'legato')
          : stringFamilies.has(family) && !['bend', 'slide'].includes(n.technique)
            ? (n.technique ?? 'pluck')
            : 'pluck';
    const pickup = n.pickup ?? 'body',
      strike = n.strike ?? 'center',
      variant = family === 'kit' && timbres[n.tone].id === 'circuit-kit' ? 'circuit-kit'
        : n.pedalDepth !== undefined ? 'action/' + n.hammer
        : n.vowels?.join('/') ?? n.kitShell ?? n.hammer ?? timbres[n.tone].variant ?? '';
    return {
      family,
      root,
      firm,
      open,
      touch,
      pickup,
      strike,
      gate,
      variant,
      key: [family, root, firm, open, touch, pickup, strike, gate, variant].join('/')
    };
  }
  function save(key, data) {
    const buffer = ctx.createBuffer(1, data.length, sampleRate);
    buffer.copyToChannel(data, 0);
    if (samples.has(key)) sampleBytes -= samples.get(key).length * 4;
    samples.set(key, buffer);
    sampleBytes += data.byteLength;
  }
  function synthesize(z) {
    synchronousZones++;
    if (z.family === 'custom') {
      const data = renderers.get(z.patch).render({pitch: z.root, velocity: z.velocity, controls: z.controls, sampleRate,
        seconds: z.frames / sampleRate, random: randomFor(z.root, 'PCM patch', z.key)});
      if (!(data instanceof Float32Array) || !data.length ||
          data.some(v => !Number.isFinite(v) || Math.abs(v) > 1))
        throw new TypeError('PCM patch must return finite mono Float32Array samples in [-1, 1]');
      save(z.key, data);
      return;
    }
    save(z.key, resonator(z.family, z.root, z.firm, z.open, z.touch, z.pickup, z.strike, z.gate, z.variant));
  }
  function finishLocally() {
    if (localQueue || !waiting.size) return;
    const channel = new MessageChannel();
    localQueue = channel;
    // On a cold or disconnected worker the same physical model runs one
    // short batch at a time. The transport and camera get a turn between them.
    channel.port1.onmessage = () => {
      const since = performance.now();
      while (waiting.size) {
        const job = waiting.values().next().value;
        waiting.delete(job.z.key);
        try {
          synthesize(job.z);
          job.resolve();
        } catch (error) {
          job.reject(error);
        }
        if (performance.now() - since >= 6) break;
      }
      if (waiting.size) channel.port2.postMessage(0);
      else {
        channel.port1.close();
        channel.port2.close();
        localQueue = null;
      }
    };
    channel.port2.postMessage(0);
  }
  function failed(event) {
    event?.preventDefault?.();
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      worker = null;
    }
    failures++;
    retryAt = performance.now() + Math.min(20000, 1500 * 2 ** Math.min(4, failures - 1));
    finishLocally();
  }
  function load(z) {
    // An application callback runs during preparation in its original realm.
    if (z.family === 'custom') {
      return Promise.resolve().then(() => {
        if (closed) throw new DOMException('Instrument closed', 'AbortError');
        if (!samples.has(z.key)) synthesize(z);
      });
    }
    if (waiting.has(z.key)) return waiting.get(z.key).promise;
    let resolve, reject;
    const promise = new Promise((done, fail) => {
      resolve = done;
      reject = fail;
    });
    waiting.set(z.key, {promise, resolve, reject, z});
    if (!worker && !localQueue && performance.now() >= retryAt) {
      try {
        const current = new Worker(new URL('./resonator-worker.mjs', import.meta.url), {type: 'module'});
        worker = current;
        current.onerror = current.onmessageerror = (e) => {
          if (worker === current) failed(e);
        };
        current.onmessage = ({data}) => {
          if (worker !== current || !waiting.has(data.key)) return;
          save(data.key, data.samples);
          renderedZones++;
          progressAt = performance.now();
          failures = 0;
          waiting.get(data.key).resolve();
          waiting.delete(data.key);
        };
      } catch {
        failed();
      }
    }
    if (worker) {
      try {
        worker.postMessage(z);
      } catch {
        failed();
      }
    } else finishLocally();
    return promise;
  }
  // A prepared pair retains its own buffers until both bars are submitted.
  // LRU eviction between them therefore cannot move DSP onto the audio clock.
  let preparedBars = new WeakMap();
  function sampleSource(z, pitch, prepared, heldBuffer) {
    let buffer = prepared?.get(z.key) ?? samples.get(z.key);
    if (!buffer) {
      synthesize(z);
      buffer = samples.get(z.key);
    }
    if (samples.delete(z.key)) samples.set(z.key, buffer);
    const source = ctx.createBufferSource();
    source.buffer = heldBuffer ?? buffer;
    if (z.loop) {
      source.loop = true;
      [source.loopStart, source.loopEnd] = z.loop;
    }
    source.playbackRate.value = 2 ** ((pitch - z.root) / 12);
    return source;
  }
  const ringing = new Map(), activeSources = new Set();
  function play(n, when, seconds, prepared, bar) {
    const z = zone(n, bar);
    const group = chokeGroup(n), old = group === null ? null : ringing.get(group);
    const mutedBass = bar.edition >= 15 && n.voice === 3 && z.variant === 'muted-synth-bass';
    const contour = bar.edition >= 18 && n.voice === 3 && z.variant === 'contour-bass-loop';
    const joined = (mutedBass || contour) && n.bassTie && old?.bass?.pitch === n.pitch && old.bass.tone === n.tone &&
      Math.abs(when - old.bass.keyOff) < .003;
    const source = sampleSource(z, n.pitch, prepared, contour && joined ? old.source.buffer : undefined);
    const atmospheric = bar.edition >= 10 && z.family === 'shoegazeGuitar';
    const release = releaseFor(n);
    const length = Math.max(.018, strummed(z.family) ? Math.min(seconds, z.gate - release) : seconds);
    const playBend = !(bar.edition >= 10) || (n.technique === 'portamento' && portamentoVoice(n));
    if (n.bend && playBend)
      for (const [i, [phase, written]] of n.bend.entries()) {
        const cents = timbres[n.tone]?.id === 'glide-synth' ? ribbonCents(written) : written;
        if (!i) source.detune.setValueAtTime(cents, when);
        else source.detune.linearRampToValueAtTime(cents, when + phase * length);
      }
    const keyOff = when + length,
      lift = keyOff + (n.ringBeats ?? 0) * 60 / bar.qpm,
      end = lift + release,
      env = gain(0);
    // Reenter the already ringing waveform in the same phase. Each bar can
    // keep its bounded PCM zone even when the pedal lasts through many bars.
    let offset = 0;
    if (joined) {
      const elapsed = (when - old.bass.since) * source.playbackRate.value;
      if (contour) {
        // The struck velocity sets the filter envelope. Continue this same
        // recorded cycle; the incoming written dynamic controls gain only.
        offset = elapsed < source.loopEnd ? elapsed :
          source.loopStart + (elapsed - source.loopStart) % (source.loopEnd - source.loopStart);
      } else {
        const period = 1 / (440 * 2 ** ((z.root - 69) / 12));
        offset = .88 + ((elapsed - .88) % period + period) % period;
      }
    }
    const writtenPeak = peakFor(n);
    const balance = levelerFor(bar.edition)?.note(n, source, writtenPeak, when, lift, end, keyOff, bar.edition, contour ? offset : 0);
    const peak = writtenPeak * (balance?.trim ?? 1);
    if (joined) {
      // Complement the previous exponential key-off. A cue opened halfway
      // through a tie has no preceding source and receives the normal attack.
      const cross = Math.min(old.bass.release, length);
      env.gain.setValueAtTime(releaseFloor, when);
      for (const fraction of [.08, .22, .45, .72, 1]) {
        const elapsed = cross * fraction;
        const remaining = (releaseFloor / Math.max(releaseFloor, old.bass.peak)) ** (elapsed / old.bass.release);
        env.gain.linearRampToValueAtTime(Math.max(releaseFloor, peak * (1 - remaining)), when + elapsed);
      }
      env.gain.setValueAtTime(peak, keyOff);
    } else if (z.family === 'shoegazeGuitar' && (atmospheric || n.guitarMode === 'swell')) {
      const pedal = guitarPedalFor(bar.edition), rise = pedal.rise(length);
      env.gain.setValueAtTime(releaseFloor, when);
      env.gain.linearRampToValueAtTime(peak * pedal.kneeLevel, when + rise * pedal.knee);
      env.gain.linearRampToValueAtTime(peak, when + rise);
      env.gain.setValueAtTime(peak, keyOff);
    } else if (isBowed(z.family) || ['choir', 'vocalTract', 'panpipe'].includes(z.family)) {
      const curve = bowEnvelope(n, length);
      env.gain.setValueAtTime(peak * curve[0][1], when);
      for (const [offset, level] of curve.slice(1))
        env.gain.linearRampToValueAtTime(peak * level, when + offset);
    } else {
      env.gain.setValueAtTime(releaseFloor, when);
      const attack = n.bassToneHz ? Math.min(length * .45, z.variant === 'pick' ? .014 : .008) : .0025;
      env.gain.exponentialRampToValueAtTime(peak, when + attack);
      env.gain.setValueAtTime(peak, keyOff);
      if (lift > keyOff) {
        env.gain.exponentialRampToValueAtTime(peak * heldLevel(n.pedalDepth, lift - keyOff), lift);
      }
    }
    env.gain.exponentialRampToValueAtTime(releaseFloor, end);
    let damper;
    if (group !== null) {
      if (old && !joined && old.end > when + chokeTime) {
        old.damper.gain.setValueAtTime(1, when);
        old.damper.gain.exponentialRampToValueAtTime(0.0001, when + 0.012);
        old.source.stop(when + chokeTime);
      }
      damper = gain(1);
      ringing.set(group, {source, damper, end, ...(mutedBass || contour ? {
        bass: {tone: n.tone, pitch: n.pitch, keyOff, peak, release, since: joined ? old.bass.since : when}
      } : {})});
    }
    const post = balance?.hold?.gain ?? balance?.gain ?? damper ?? env, sends = [];
    let input = source;
    if (bar.edition >= 17 && n.bedEnvelope?.length) {
      const ride = gain(1);
      ride.gain.setValueAtTime(1, when);
      for (const [at, gain] of n.bedEnvelope)
        ride.gain.linearRampToValueAtTime(gain, when + at * 60 / bar.qpm);
      input.connect(ride);
      input = ride;
      sends.push(ride);
    }
    if (bar.edition >= 17 && Number.isFinite(n.bassBodyDb)) {
      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = Math.max(185, 2.6 * 440 * 2 ** ((n.pitch - 69) / 12));
      shelf.gain.value = Math.max(-6, Math.min(0, n.bassBodyDb));
      input.connect(shelf);
      input = shelf;
      sends.push(shelf);
    }
    if (n.bassToneHz) {
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = n.bassToneHz;
      tone.Q.value = -3;
      input.connect(tone);
      input = tone;
      sends.push(tone);
    }
    if (n.filterHz) {
      const gate = ctx.createBiquadFilter();
      gate.type = 'lowpass';
      gate.Q.value = 1.8;
      gate.frequency.setValueAtTime(n.filterHz, when);
      gate.frequency.exponentialRampToValueAtTime(
        Math.max(155, n.filterHz * 0.11),
        when + Math.min(length + 0.035, 0.34)
      );
      input.connect(gate).connect(env);
      sends.push(gate);
    } else if (n.baffleHz) {
      const felt = ctx.createBiquadFilter();
      felt.type = 'highshelf';
      felt.frequency.value = n.baffleHz;
      felt.gain.value = -12;
      input.connect(felt).connect(env);
      sends.push(felt);
    } else if (n.tremolo || n.ringRatio) {
      const mod = gain(n.tremolo ? 0.72 : 0.56),
        depth = gain(n.tremolo ? 0.27 : 0.64);
      const carrier = ctx.createOscillator();
      carrier.frequency.value = n.tremolo
        ? (n.tremolo * bar.qpm) / 60
        : 440 * 2 ** ((n.pitch - 69) / 12) * n.ringRatio;
      carrier.connect(depth).connect(mod.gain);
      input.connect(mod).connect(env);
      carrier.start(when);
      carrier.stop(end);
      sends.push(carrier, depth, mod);
    } else input.connect(env);
    if (damper) env.connect(damper);
    if (balance) (damper ?? env).connect(balance.gain);
    let sendSource = post;
    if (z.family === 'shoegazeGuitar') {
      const rig = guitarFor(n.voice, bar.edition);
      rig.end = Math.max(rig.end, end + .55);
      if (atmospheric) sendSource = rig.amp.pickup(post, sends);
      else post.connect(n.guitarMode === 'swell' ? rig.amp.swell : rig.amp.fuzz);
    } else post.connect(output(n, bar, z.family));
    if (bar.edition >= 18 && timbres[n.tone]?.id === 'chorus-poly' && !n.patch) {
      let chorus = polyBuses.get(n.voice);
      if (!chorus || when >= chorus.until) {
        chorus = polyChorus(ctx, mix, parts[n.voice].pan, when, rig => {
          choruses.delete(rig);
          if (polyBuses.get(n.voice) === rig) polyBuses.delete(n.voice);
        });
        polyBuses.set(n.voice, chorus); choruses.add(chorus);
      }
      chorus.extend(end);
      post.connect(chorus.input);
    }
    if (pianoBank && n.pedalDepth !== undefined) post.connect(pianoBank.input);
    const send = (level, target) => {
      if (level > 0) {
        const node = gain(level, target);
        sendSource.connect(node);
        sends.push(node);
      }
    };
    send(n.room ?? 0.19, room);
    if (!atmospheric) send(n.drive ?? 0.025, saturate);
    for (const tap of n.taps ?? []) send(tap[1], tape(bar.qpm, tap, end));
    if (bar.edition >= 16 && n.grain?.amount > 0) {
      grains ??= createGrainDelay(ctx, mix);
      const capture = grains.write(sendSource, n.grain, bar.qpm, when, end - when, n.voice === 6);
      if (capture) sends.push(capture);
    }
    if (n.voice === 6 && n.pitch === 36) {
      if (n.mix) {
        subDip.gain.setTargetAtTime(0.62, when, 0.006);
        subDip.gain.setTargetAtTime(1, when + 0.055, 0.064);
      }
      bassDip.gain.setTargetAtTime(0.82, when, 0.009);
      bassDip.gain.setTargetAtTime(1, when + 0.047, 0.055);
      returns.gain.setTargetAtTime(0.67, when, 0.012);
      returns.gain.setTargetAtTime(0.96, when + 0.076, 0.12);
    }
    source.onended = () => {
      source.onended = null;
      activeSources.delete(source);
      if (ringing.get(group)?.source === source) ringing.delete(group);
      source.disconnect();
      env.disconnect();
      damper?.disconnect();
      if (balance) {
        balance.control.disconnect(balance.gain.gain);
        balance.gain.disconnect();
        balance.hold?.shelf.disconnect();
        balance.hold?.gain.disconnect();
      }
      for (const node of sends) node.disconnect();
    };
    activeSources.add(source);
    try {
      if (joined) source.start(when, offset);
      else source.start(when);
      source.stop(end + 0.003);
    } catch (error) {
      source.onended();
      throw error;
    }
  }
  return {
    environmentAt(time = ctx.currentTime) {
      return [...(environment?.readings(time) ?? []), ...(drone?.environmentAt(time) ?? [])];
    },
    diagnostics() {
      return {
        ...(drone?.diagnostics() ?? {droneVoices:0,droneOscillators:0,droneRoom:0}),
        environmentBuffers: environment?.buffers ?? 0,
        environmentVoices: environment?.voices ?? 0,
        grainHeads: grains?.headCount ?? 0,
        workerZones: renderedZones,
        fallbackZones: synchronousZones,
        cacheMiB: sampleBytes / 1048576,
        tapeHeads: heads.size,
        guitarAmps: guitars.size,
        polyChoruses: choruses.size,
        activeSources: activeSources.size,
        chokeGroups: ringing.size
      };
    },
    async prepare(bars, waitMs = 800, opening = false) {
      if (closed) throw new DOMException('Instrument closed', 'AbortError');
      drone?.retire();
      if (grains && grains.end < ctx.currentTime) { grains.close(); grains = null; }
      const missing = new Map(), guitarParts = new Set();
      const needed = bars.map((bar) => {
        const keys = new Set();
        if (bar.edition >= 16 && bar.environment) {
          environment ??= createEnvironment(ctx, mix);
          environment.prepare(bar.environment);
        }
        let hasDrone = false;
        for (const note of bar.notes) {
          if (droneNote(bar, note)) {
            hasDrone = true;
            continue;
          }
          const z = zone(note, bar);
          if (z.family === 'shoegazeGuitar') guitarParts.add(guitarFor(note.voice, bar.edition));
          keys.add(z.key);
          if (!samples.has(z.key)) missing.set(z.key, z);
        }
        if (hasDrone || hasShore(bar)) {
          drone ??= createAnalogDrone(ctx, mix);
          drone.prepare(bar, hasDrone);
        }
        return keys;
      });
      for (const [key, rig] of guitars) {
        if (guitarParts.has(rig) || rig.end > ctx.currentTime) continue;
        rig.amp.close();
        guitars.delete(key);
      }
      if (missing.size) {
        const start = performance.now(),
          rendered = renderedZones;
        const work = Array.from(missing.values(), load);
        // A long queue can still be making steady progress. Only borrow
        // time from the known audio reserve, and keep a motionless worker
        // bounded even when many seconds of audio are scheduled.
        const budget = opening ? 3400 : waitMs;
        const firstCheck = opening ? 1250 : Math.min(1500, budget);
        let deadline;
        const check = () => {
          if (!worker || !waiting.size) return;
          const now = performance.now(),
            left = start + budget - now;
          if (left > 25 && renderedZones > rendered && now - progressAt < 900)
            deadline = setTimeout(check, Math.min(430, left));
          else failed();
        };
        deadline = setTimeout(check, firstCheck);
        try {
          await Promise.all(work);
        } finally {
          clearTimeout(deadline);
        }
      }
      if (closed) throw new DOMException('Instrument closed', 'AbortError');
      bars.forEach((bar, i) => {
        const buffers = new Map([...needed[i]].map((key) => [key, samples.get(key)]));
        const leveler = levelerFor(bar.edition);
        if (leveler) for (const buffer of buffers.values()) leveler.measure(buffer, bar.edition);
        preparedBars.set(bar, buffers);
      });
    },
    close() {
      if (closed) return;
      closed = true;
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        worker.terminate();
        worker = null;
      }
      localQueue?.port1.close();
      localQueue?.port2.close();
      localQueue = null;
      for (const job of waiting.values()) job.reject(new DOMException('Instrument closed', 'AbortError'));
      waiting.clear();
      for (const source of activeSources) {
        try { source.stop(); } finally { source.onended(); }
      }
      ringing.clear();
      drone?.close();
      drone = null;
      environment?.close(); environment = null;
      grains?.close(); grains = null;
      leveler?.close();
      ensemble?.close();
      for (const h of heads.values()) retire(h);
      heads.clear();
      pianoBank?.disconnect();
      for (const rig of guitars.values()) rig.amp.close();
      guitars.clear();
      for (const chorus of choruses) chorus.close();
      for (const bus of electronicBuses.values()) bus.disconnect();
      electronicBuses.clear();
      guitarRoom = null;
      master.disconnect();
      padRoutes.clear();
      preparedBars = new WeakMap();
      samples.clear();
      sampleBytes = 0;
    },
    bar(bar, start) {
      if (closed) throw new DOMException('Instrument closed', 'AbortError');
      for (const [key, h] of heads)
        if (h.end < ctx.currentTime) {
          retire(h);
          heads.delete(key);
        }
      const sec = 60 / bar.qpm;
      if (bar.pedals?.length) {
        pianoBank ??= pianoStringBank(ctx, buses[7]);
        pianoBank.schedule(bar.pedals, start, sec);
      }
      const prepared = preparedBars.get(bar);
      const drones = [];
      for (const n of bar.notes) {
        if (droneNote(bar, n)) drones.push(n);
        else play(n, start + n.at * sec, n.length * sec, prepared, bar);
      }
      const leveler = levelerFor(bar.edition);
      const useNativeBacking = bar.edition >= 14;
      if (!useNativeBacking) leveler?.schedule(start);
      if (drones.length || hasShore(bar))
        drone ??= createAnalogDrone(ctx, mix);
      drone?.bar(bar, start, drones, leveler?.backingRms);
      if (useNativeBacking) leveler?.schedule(start, drone?.backingPower);
      if (bar.edition >= 16 && bar.environment) {
        environment ??= createEnvironment(ctx, mix);
        environment.play(bar.environment, bar, start, t =>
          Math.hypot(leveler?.backingRms(t) ?? 0, Math.sqrt(drone?.backingPower(t).full ?? 0)));
      }
      preparedBars.delete(bar);
      while (sampleBytes > 24 * 1024 * 1024) {
        const oldest = samples.keys().next().value;
        sampleBytes -= samples.get(oldest).length * 4;
        samples.delete(oldest);
      }
    },
    volume(level) {
      master.gain.setTargetAtTime(Math.max(0, Math.min(1, level)), ctx.currentTime, 0.035);
    }
  };
}

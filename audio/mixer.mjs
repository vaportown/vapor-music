// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {calibrationProfiles, calibrationTrims} from './calibration.mjs';
import {tunedPitch} from './acoustic-tuning.mjs';
import {barAtBeat} from '../track/pulse.mjs';
import {biquad, clamp, dbToGain, gainToDb, section} from './dsp.mjs';
import {mixEdits} from './edits.mjs';
import {ringTimeline} from './color.mjs';
import {rotaryTimeline} from './rotary.mjs';
import {sampleBindings, sampleVoices} from './sources.mjs';
import {keyReturn} from './engines/piano-action.mjs';
import {isBayan} from './engines/tabla.mjs';
import {pianoPedal} from './engines/piano-pedal.mjs';
import {amplifier} from './engines/amplifier.mjs';
import {bankId} from './engines/guide.mjs';
import {engines, patches, renderNote, sectionPatch} from './patches.mjs';
import {createCloud, createEcho, createInserts, createMaster, createSpace, insertNames, spaces} from './fx.mjs';
import {effectTables, settings} from './describe.mjs';
import {lanes} from '../track/catalog.mjs';

// The mixer turns a performance (track/perform.mjs) into stereo audio. It
// renders each note once, keeps it, and sums the notes a block at a time
// through each part's effects, the shared space, echo and cloud, and the
// master. Nothing here touches Web Audio, so the same code runs in a worker,
// in Node and in a test, and always produces the same samples.
//
// Balance is automatic. The mixer predicts how loud each part will read on a
// meter while it plays (from a few reference notes laid along the part's own
// timeline), sets it to the level that suits its role, and trims the sum so
// every score plays back at the same loudness. A composer who cannot hear the
// result still gets a mix where nothing dominates, and moves a part with `vol`.

/** Loudness each role sits at, in dB relative to full scale, before the master. */
export const roleLevels = Object.freeze({drums: -17, bass: -21, melody: -21, chords: -23.5, arp: -22.5, texture: -38});
// Sustained and bright families read louder than their meter says; they sit a little further back.
export const familyTrims = Object.freeze({pad: -3, bowed: -2, brass: -2.5, voice: -2, lead: -1.5, winds: -1, bass: 0, keys: 0,
  mallets: 0, plucked: 0, pluck: 0, drums: 0, field: 0});

/** Where each kit piece sits against the kick, and across the stereo field. */
export const kitMix = Object.freeze({
  k: [0, 0], s: [-1, 0], c: [-3, .05], r: [-7, -.1], h: [-9, -.22], o: [-9, -.22], p: [-12, -.22],
  lt: [-5, .35], mt: [-5, .05], ht: [-5, -.3], rd: [-9, .3], rb: [-10, .3], cr: [-8, -.35],
  sh: [-15, .4], tb: [-13, -.4], cb: [-11, .2], cl: [-10, -.3], wb: [-10, .3], tr: [-15, .45],
  cgl: [-7, .25], cgh: [-7, .15], bgl: [-8, -.2], bgh: [-8, -.3], gu: [-13, -.4], sn: [-8, .1], tk: [-3, 0],
  rise: [-12, 0], fall: [-12, 0], imp: [-5, 0], rev: [-11, 0], nz: [-11, 0]
});
const keySpread = {keys: .3, mallets: .38, plucked: .22, pluck: .3};
export const programmeLevel = -17.5;        // where the dry sum of all parts is set before the master; finished mixes land near -14.5 LUFS
const reference = -18;                      // every patch is trimmed so one firm note measures this

// The loudest stretch of a note, K-weighted. Pitched notes are judged over 400 ms, the span the ear
// integrates loudness over, so a pluck and a held pad that measure the same also sound the same;
// kit pieces are compared with each other over 100 ms.
function noteLoudness(out, rate, seconds = .4) {
  const stereo = Array.isArray(out);
  const L = stereo ? out[0] : out, R = stereo ? out[1] : out;
  const [sb0, sb1, sb2, sa1, sa2] = biquad('highshelf', 1500, rate, .707, 4);
  const [hb0, hb1, hb2, ha1, ha2] = biquad('highpass', 60, rate, .5);
  const window = Math.round(rate * seconds), invWin = 1 / window;
  let best = 1e-12, sum = 0, count = 0;
  let sz1L = 0, sz2L = 0, hz1L = 0, hz2L = 0;
  if (!stereo) {
    for (let i = 0; i < L.length; i++) {
      const x = L[i];
      const sl = sb0 * x + sz1L; sz1L = sb1 * x - sa1 * sl + sz2L; sz2L = sb2 * x - sa2 * sl;
      const l = hb0 * sl + hz1L; hz1L = hb1 * sl - ha1 * l + hz2L; hz2L = hb2 * sl - ha2 * l;
      sum += l * l;
      if (++count === window) { const avg = sum * invWin; if (avg > best) best = avg; sum = 0; count = 0; }
    }
  } else {
    let sz1R = 0, sz2R = 0, hz1R = 0, hz2R = 0;
    for (let i = 0; i < L.length; i++) {
      const xl = L[i], xr = R[i];
      const sl = sb0 * xl + sz1L; sz1L = sb1 * xl - sa1 * sl + sz2L; sz2L = sb2 * xl - sa2 * sl;
      const l = hb0 * sl + hz1L; hz1L = hb1 * sl - ha1 * l + hz2L; hz2L = hb2 * sl - ha2 * l;
      const sr = sb0 * xr + sz1R; sz1R = sb1 * xr - sa1 * sr + sz2R; sz2R = sb2 * xr - sa2 * sr;
      const r = hb0 * sr + hz1R; hz1R = hb1 * sr - ha1 * r + hz2R; hz2R = hb2 * sr - ha2 * r;
      sum += (l * l + r * r) * .5;
      if (++count === window) { const avg = sum * invWin; if (avg > best) best = avg; sum = 0; count = 0; }
    }
  }
  if (sum * invWin > best) best = sum * invWin;
  return 10 * Math.log10(best);
}

// A note left to ring ignores its written length only on engines (and house voices) that decay on their own.
const patchRings = patch => patch.engine === 'modal' || patch.engine === 'string' || patch.engine === 'piano'
  || (patch.engine === 'house' && engines.house.rings(patch.voice));

/**
 * A cache of synthesized notes that forgets the ones used longest ago once it holds `megabytes` of sound.
 * Shared between renderers (pass it as `cache`) so that a note is synthesized once however often a score changes.
 */
export function noteCache(megabytes = 192) {
  const notes = new Map(), limit = megabytes * 1048576;
  let bytes = 0;
  const size = pcm => pcm.L.byteLength + (pcm.R?.byteLength ?? 0);
  return {
    get(key) {
      const pcm = notes.get(key);
      if (pcm) { notes.delete(key); notes.set(key, pcm); }       // most recently used last
      return pcm;
    },
    set(key, pcm) {
      if (notes.has(key)) { bytes -= size(notes.get(key)); notes.delete(key); }
      notes.set(key, pcm); bytes += size(pcm);
      for (const [oldest, old] of notes) {
        if (bytes <= limit || oldest === key) break;
        notes.delete(oldest); bytes -= size(old);
      }
    },
    values: () => notes.values(),
    clear() { notes.clear(); bytes = 0; },
    get size() { return notes.size; },
    get bytes() { return bytes; }
  };
}

function rememberCalibration(map, key, value, limit = 2048) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
  return value;
}

/**
 * A renderer for one performance.
 *   rate    sample rate (44100)
 *   from    where to begin, in seconds; notes already sounding at that moment are picked up mid-flight
 *   solo    render only this part index through the master (for metering)
 *   cache   a Map shared between renderers so a note is only ever synthesized once
 */
export function createRenderer(performance, options) {
  return mixer(performance, options, sampleBindings(performance, options?.samples));
}

// Live playback can warm only the buses the score uses. Reuse the
// mixer's resolved effects, including patch defaults and scene ramps.
export function createCueRenderer(performance, options, history) {
  return mixer(performance, options, sampleBindings(performance, options.samples), null, history);
}

function mixer(performance, {rate = 44100, tail = 4, solo = null, from = 0, cache = noteCache(), voiceBank, fader} = {}, bindings, capture, history) {
  if (!Number.isSafeInteger(rate) || rate < 1) throw new RangeError('Use a positive integer sample rate.');
  const voiceId = bankId(voiceBank);
  const {track, sections, events} = performance;
  const total = Math.ceil((performance.seconds + tail) * rate);
  const hop = .1;

  // ---- parts: patch, effect words, level
  const tables = effectTables(performance);
  const parts = performance.parts.map((part, index) => {
    const base = patches[part.inst], perSection = tables[index];
    const patchFor = sections.map(sec => sectionPatch(part, sec));
    return {...part, base, perSection, patchFor, ring: ringTimeline(performance, perSection, rate), rotary: rotaryTimeline(performance, perSection),
      voices: [], next: 0, active: [], inserts: createInserts(rate, 11 + part.index * 7),
      L: null, R: null, gain: 1, meter: 0};
  });

  // ---- notes
  // Round the held span once for both synthesis and reuse. Moving a note
  // between grid positions must not change its gate by a sample.
  function gateFor(patch, e) {
    if (e.free) return 'pedal' + e.d;
    if (patch.engine === 'drums' && !engines.drums.usesDuration(e.lane)) return 'hit';
    if (patch.engine === 'field') return 'loop';
    // A damped piano key uses the pedal buffer above. Other keys ring freely.
    if (patch.engine === 'piano' || (e.ring && patchRings(patch))) return 'ring';
    return Math.max(1, Math.round(e.d * rate));
  }
  const secondsHeld = (gate, e) => typeof gate === 'number' ? gate / rate : e.d;
  // Unmodified patches have no _key. Keep the serialized value local to
  // the renderer so a later edit or a custom patch cannot outlive its key.
  const names = new WeakMap();
  function patchName(patch) {
    if (patch._key) return patch._key;
    let name = names.get(patch);
    if (!name) {
      name = JSON.stringify(patch);
      names.set(patch, name);
    }
    return name;
  }
  function note(voice, e) {
    const {patch, rr} = voice;
    // Explicit finger dynamics and transcriptions need all 127 steps.
    // Keep the smaller cache for the default variation between strokes.
    const steps = e.velocity == null ? 12 : 127;
    const vel = Math.max(1, Math.round(e.vel * steps)) / steps;
    const gate = gateFor(patch, e);
    const key = patch.engine === 'emma'
      ? ['emma', voiceId, e.word, patch._key, e.pitch, e.glideFrom, gate, vel, rate].join('|')
      : [patch.engine, patchName(patch),
        e.lane ?? e.pitch, vel, gate, e.glideFrom ?? '', e.short ? 'q' + rr : rr, rate].join('|');
    // A recorded replacement has its own reader and never enters this path.
    const spinning = patch.rotor && patch.tremRate > 0 && patch.tremolo > 0;
    if (spinning) {
      const hz = 440 * 2 ** ((tunedPitch(patch, e.pitch) - 69) / 12);
      voice.read = engines.modal.vibraphone(patch, {pitch: e.pitch, hz, vel, ring: e.ring, dur: secondsHeld(gate, e)}, rate);
    }
    let pcm = cache.get(key);
    if (!pcm) {
      const dur = secondsHeld(gate, e);
      const out = renderNote(patch, {pitch: e.pitch, hz: 440 * 2 ** ((e.pitch - 69) / 12), vel, dur, free: e.free, ring: e.ring, short: e.short, glideFrom: e.glideFrom, word: e.word, voiceBank,
        stroke: rr >= 3 ? rr - 3 : undefined,
        lane: e.lane, direct: spinning || (patch.engine === 'string' && !!patch.drive), seed: 1009 + e.pitch * 31 + rr * 7919}, rate);
      pcm = Array.isArray(out) ? {L: out[0], R: out[1]} : {L: out, R: null};
      cache.set(key, pcm);
    }
    return pcm;
  }
  // One firm note at the instrument's home pitch sets its trim.
  function trim(part, patch, lane) {
    const key = rate + '|' + part.inst + '|' + (lane ?? '') + '|' + (patch === part.base ? '' : patchName(patch));
    let cached = calibrationTrims.get(key);
    if (cached === undefined) {
      const pitch = lane ? lanes[lane].gm : part.center ?? 60;
      const out = renderNote(patch, {pitch, hz: 440 * 2 ** ((pitch - 69) / 12), vel: .8, dur: lane ? .5 : .9, lane, seed: 1009}, rate);
      cached = rememberCalibration(calibrationTrims, key, {
        db: reference - noteLoudness(out, rate, lane ? .1 : .4),
        shape: lane ? hopEnergy(out) : null,
      });
    }
    return cached;
  }

  // ---- loudness before sound. To set levels the mixer needs to know how loud each part will be
  // while it plays, before rendering it. It measures a few reference notes per part (low, middle and
  // high in the range the part uses; short and long), keeps each as K-weighted energy in 100 ms hops,
  // lays those along the part's timeline note by note, and reads the result the way a loudness meter
  // would (400 ms windows, gated), so sparse ringing lines and dense sustained ones are judged alike.
  function hopEnergy(out, hz = rate, hopSize = Math.round(hop * hz)) {
    const [hopSb0, hopSb1, hopSb2, hopSa1, hopSa2] = biquad('highshelf', 1681, hz, .707, 4);
    const [hopHb0, hopHb1, hopHb2, hopHa1, hopHa2] = biquad('highpass', 38, hz, .5);
    const invRate = 1 / hz;
    const stereo = Array.isArray(out);
    const L = stereo ? out[0] : out, R = stereo ? out[1] : out;
    const len = L.length, nHops = Math.ceil(len / hopSize), hops = new Float64Array(nHops);
    let sz1L = 0, sz2L = 0, hz1L = 0, hz2L = 0;
    if (!stereo) {
      for (let h = 0, start = 0; h < nHops; h++, start += hopSize) {
        const end = start + hopSize < len ? start + hopSize : len;
        let sum = 0;
        for (let i = start; i < end; i++) {
          const x = L[i];
          const sl = hopSb0 * x + sz1L; sz1L = hopSb1 * x - hopSa1 * sl + sz2L; sz2L = hopSb2 * x - hopSa2 * sl;
          const l = hopHb0 * sl + hz1L; hz1L = hopHb1 * sl - hopHa1 * l + hz2L; hz2L = hopHb2 * sl - hopHa2 * l;
          sum += l * l;
        }
        hops[h] = sum * 2 * invRate;
      }
    } else {
      let sz1R = 0, sz2R = 0, hz1R = 0, hz2R = 0;
      for (let h = 0, start = 0; h < nHops; h++, start += hopSize) {
        const end = start + hopSize < len ? start + hopSize : len;
        let sum = 0;
        for (let i = start; i < end; i++) {
          const xl = L[i], xr = R[i];
          const sl = hopSb0 * xl + sz1L; sz1L = hopSb1 * xl - hopSa1 * sl + sz2L; sz2L = hopSb2 * xl - hopSa2 * sl;
          const l = hopHb0 * sl + hz1L; hz1L = hopHb1 * sl - hopHa1 * l + hz2L; hz2L = hopHb2 * sl - hopHa2 * l;
          const sr = hopSb0 * xr + sz1R; sz1R = hopSb1 * xr - hopSa1 * sr + sz2R; sz2R = hopSb2 * xr - hopSa2 * sr;
          const r = hopHb0 * sr + hz1R; hz1R = hopHb1 * sr - hopHa1 * r + hz2R; hz2R = hopHb2 * sr - hopHa2 * r;
          sum += l * l + r * r;
        }
        hops[h] = sum * invRate;
      }
    }
    return hops;
  }
  const total_ = hops => { let sum = 0; for (const h of hops) sum += h; return sum; };
  // A reference note never slides. The analog engine reads the glide
  // time only for a note that slides in, so patches that differ in
  // portamento alone share one set of references. The fretless bass
  // is left out: its string model reads the glide time for every note.
  const references = new WeakMap();
  function referenceName(part, patch) {
    if (patch === part.base) return '';
    if (patch.engine !== 'va' || patch.electric) return patchName(patch);
    let name = references.get(patch);
    if (name === undefined) {
      name = JSON.stringify({...patch, glide: part.base.glide});
      if (name === patchName(part.base)) name = '';
      references.set(patch, name);
    }
    return name;
  }
  // A profile holds only the references some note has needed. A note
  // held past one second reads the one-second reference alone, so the
  // 150 ms reference waits for the first shorter note.
  function profile(part, patch, pitch, ring, marked, needsShort) {
    const key = rate + '|' + part.inst + '|' + pitch + '|' + (ring ? 'r' : marked ? 'q' : '') + '|' + referenceName(part, patch);
    let cached = calibrationProfiles.get(key);
    if (cached && (!needsShort || cached.shortShape)) return cached;
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    if (ring) {
      // A note left to ring sounds the same however long it was written.
      const shape = hopEnergy(renderNote(patch, {pitch, hz, vel: .8, dur: .5, ring: true, seed: 1009}, rate)), energy = total_(shape);
      return rememberCalibration(calibrationProfiles, key, {short: energy, long: energy, shape, ring: true});
    }
    const measure = dur => hopEnergy(renderNote(patch, {pitch, hz, vel: .8, dur, short: marked, seed: 1009}, rate));
    if (!cached) {
      const shape = measure(1);
      cached = rememberCalibration(calibrationProfiles, key, {long: total_(shape), shape});
    }
    if (needsShort) {
      const shape = measure(.15);
      cached.short = total_(shape);
      cached.shortShape = shape;
    }
    return cached;
  }
  /** Lay one note's energy along a timeline of hops. */
  function deposit(timeline, at, shape, energy, held) {
    // The held part of the note follows the reference's first second (repeating its last hop for longer notes); then its release.
    const hold = held === null ? shape.length : Math.max(1, Math.round(held / hop)), release = held === null ? 0 : Math.max(0, shape.length - 10), count = hold + release;
    if (held === null) {
      const sum = total_(shape);
      if (!(sum > 0)) return;
      const first = Math.floor(at / hop), scale = energy / sum;
      for (let j = 0; j < count && first + j < timeline.length; j++) timeline[first + j] += shape[j] * scale;
      return;
    }
    // `energy` is that of the note's first eight seconds at most; a longer note carries on at the level it had reached.
    const measured = Math.min(hold, 80);
    let sum = 0;
    for (let j = 0; j < measured + release; j++) sum += shape[j < measured ? Math.min(9, j) : 10 + j - measured] ?? 0;
    if (!(sum > 0)) return;
    const first = Math.floor(at / hop), scale = energy / sum;
    for (let j = 0; j < count && first + j < timeline.length; j++) timeline[first + j] += (shape[j < hold ? Math.min(9, j) : 10 + j - hold] ?? 0) * scale;
  }
  /** Gated loudness of a timeline of hop energies, as a meter would read it. */
  function gated(timeline) {
    const powers = [];
    for (let i = 0; i + 4 <= timeline.length; i++) powers.push((timeline[i] + timeline[i + 1] + timeline[i + 2] + timeline[i + 3]) / (4 * hop));
    const lufs = power => -0.691 + 10 * Math.log10(Math.max(1e-12, power));
    const loud = powers.filter(power => lufs(power) > -60);
    if (!loud.length) return -Infinity;
    const mean = list => list.reduce((x, y) => x + y, 0) / list.length;
    const gate = lufs(mean(loud)) - 10;
    return lufs(mean(loud.filter(power => lufs(power) > gate)));
  }
  const hopCount = Math.ceil((performance.seconds + tail) / hop) + 4;

  // ---- the stage. Kick, snare, bass and the first melody hold the centre; the instruments that
  // accompany are placed alternately left and right of it, as a band would stand, unless the score pans them.
  {
    const sides = [-.3, .3, -.5, .5, -.16, .16], seconds = [.22, -.22, .38, -.38];
    let side = 0, melody = 0;
    for (const part of parts) {
      part.seat = 0;
      if ((fader?.pan && part.index === fader.part) || part.params.has('pan') || part.kind !== 'pitched' || part.family === 'pad' || part.family === 'bass') continue;
      if (part.role === 'chords' || part.role === 'arp') part.seat = sides[side++ % sides.length];
      else if (part.role === 'melody' && melody++ > 0) part.seat = seconds[(melody - 2) % seconds.length];
    }
  }

  // ---- seat every event as a voice
  const kicks = [];
  const byPart = parts.map(() => []);
  for (const e of events) byPart[e.part].push(e);
  // Under a bass line the accompaniment gives up the bottom octave it does not need, so the bass
  // and kick own the low end; every pitched part loses what lies well below its lowest note.
  const isBass = part => part.role === 'bass' || part.family === 'bass';
  const hasBass = parts.some((part, index) => part.kind === 'pitched' && isBass(part) && byPart[index].length);
  parts.forEach((part, index) => {
    const list = byPart[index], binding = !part.hidden && bindings?.get(part.id);
    if (!list.length && !binding?.take) return;
    // Level. A kit is anchored on its kick and a texture on one reference; a pitched part is set
    // so that its loudness while it plays lands on the target for its role, however many notes that takes.
    const percussive = part.base.engine === 'string' || part.base.engine === 'modal' || part.base.engine === 'piano';
    const role = part.family === 'pad' && part.role !== 'bass' ? 'chords' : part.role;
    part.target = (roleLevels[role] ?? -23) + (familyTrims[part.family] ?? 0);
    if (binding) {
      part.sampled = true;
      part.timeline = new Float64Array(hopCount);
      sampleVoices(binding, part, list, rate, total, hop, hopEnergy);
      part.loudness = gated(part.timeline);
      part.gain = dbToGain(clamp(part.target - part.loudness, -40, 30));
      for (const e of list) if (e.lane === 'k') kicks.push(e.t);
      return;
    }
    // One harp string per pitch. Place the fingertip ahead of a
    // repeated stroke. Leave other strings and the score untouched.
    if (part.base.harp) {
      const next = new Map();
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i], gap = next.get(e.pitch) - e.t;
        if (e.ring && gap > 0) {
          list[i] = {...e, d: gap - Math.min(.051, gap * .24), ring: false};
        }
        next.set(e.pitch, e.t);
      }
    }
    if (part.base.engine === 'piano') part.dampers = pianoPedal(part.pedal, rate);
    // Calibrate with the complete sound of a struck note. At playback
    // keep pickup voltages in the cache and drive one amp per guitar.
    if (part.base.engine === 'string' && part.base.drive) {
      part.amp = amplifier(part.base, rate);
      part.ampLeft = Math.cos((part.seat + 1) * Math.PI / 4) * Math.SQRT2;
      part.ampRight = Math.sin((part.seat + 1) * Math.PI / 4) * Math.SQRT2;
    }
    if (part.kind === 'kit' || part.kind === 'field') part.gain = dbToGain(part.target - reference);
    else {
      let low = 127, high = 0;
      for (const e of list) { if (e.pitch < low) low = e.pitch; if (e.pitch > high) high = e.pitch; }
      // A single tabla part can play both drums. Averaging their
      // pitches would calibrate the pair to the level of one head.
      const pair = part.base.skin && isBayan(low) && !isBayan(high);
      const anchors = pair ? [low, high] : high - low < 5 ? [Math.round((low + high) / 2)]
        : [low, Math.round((low + high) / 2), high];
      const timeline = part.timeline = new Float64Array(hopCount);
      // There are at most three anchor pitches per patch, with separate
      // envelopes for gated notes, ringing notes, and q strokes. Avoid rebuilding
      // the cross-song cache keys for every attack.
      const anchorsByPatch = new Map();
      for (const e of list) {
        const patch = part.patchFor[e.section] ?? part.base;
        // Blend the two reference pitches either side of this note.
        let i = 0;
        while (i < anchors.length - 2 && e.pitch > anchors[i + 1]) i++;
        const rings = !!(e.ring && patchRings(patch));
        let row = anchorsByPatch.get(patch);
        if (!row) anchorsByPatch.set(patch, row = []);
        const w = pair ? Number(!isBayan(e.pitch))
          : anchors.length > 1 ? clamp((e.pitch - anchors[i]) / (anchors[i + 1] - anchors[i]), 0, 1) : 0;
        // Only a note of at most one second reads the 150 ms reference.
        const needsShort = !rings && e.d <= 1;
        // A note on a reference pitch gives the other reference a weight
        // of zero, so that neighbour is never measured for it.
        const at = w === 1 ? i + 1 : i, slot = (rings ? 3 : e.short ? 6 : 0) + at;
        let a = row[slot], b = a;
        if (!a || (needsShort && !a.shortShape)) b = a = row[slot] = profile(part, patch, anchors[at], rings, e.short, needsShort);
        if (w > 0 && w < 1) {
          b = row[slot + 1];
          if (!b || (needsShort && !b.shortShape)) b = row[slot + 1] = profile(part, patch, anchors[at + 1], rings, e.short, needsShort);
        }
        const energyAt = p => p.ring ? p.long : e.d <= 1 ? Math.max(p.short * .5, p.short + (p.long - p.short) * (e.d - .15) / .85)
          : p.long + (Math.min(e.d, 8) - 1) * (p.shape[9] ?? 0) / hop;
        const chosen = w < .5 ? a : b, brief = !rings && e.d < .35;
        deposit(timeline, e.t, brief ? chosen.shortShape : chosen.shape, (e.vel / .8) ** 1.6 * (energyAt(a) * (1 - w) + energyAt(b) * w), rings || brief ? null : e.d);
      }
      part.loudness = gated(timeline);
      part.gain = dbToGain(clamp(part.target - part.loudness, -40, 30));
      if (part.kind === 'pitched' && !isBass(part)) {
        const accompanies = part.role === 'chords' || part.role === 'arp' || part.role === 'texture' || part.family === 'pad';
        const hz = Math.min(accompanies ? 160 : 120, Math.max(440 * 2 ** ((low - 69) / 12) * .5, accompanies && hasBass ? 90 : 0));
        if (hz >= 35) part.cut = [section(biquad('highpass', hz, rate, .6)), section(biquad('highpass', hz, rate, .6))];
      }
    }
    // Rotate attacks per pitch. A global three-note cycle would give
    // each member of a repeated triad the same stroke on every chord.
    const {guitar, board, electric, bow, reed, singing, skin, membrane, engine} = part.base;
    const strokes = guitar || board || electric || bow || reed || singing || skin || membrane || part.base.tube || engine === 'piano' ? new Map() : null;
    const tremolo = engine === 'string' ? engines.string.tremoloStrokes(part.base, list) : null;
    const trims = new Map();
    let drumStrokes;
    list.forEach((e, n) => {
      const patch = part.patchFor[e.section] ?? part.base;
      const start = Math.round(e.t * rate);
      if (part.kind === 'kit') {
        let [level, pan] = kitMix[e.lane] ?? [-10, 0];
        // With brushes the cymbals and the snare carry the time; the bass drum is only felt.
        if (patch.style === 'brush') level += e.lane === 'k' ? -4 : ['rd', 'rb', 'p', 'h', 's'].includes(e.lane) ? 5 : 0;
        let row = trims.get(patch);
        if (!row) trims.set(patch, row = Object.create(null));
        const {db, shape} = row[e.lane] ??= trim(part, patch, e.lane);
        const gain = dbToGain(db + level) * clamp(e.vel / .8, .05, 1.4) ** 1.4;
        // Interleaving a kick and snare must not make the hat repeat the same stroke.
        let rr = n % 3;
        if (engines.drums.rotatesByLane(patch.style, e.lane)) {
          drumStrokes ??= new Map();
          rr = drumStrokes.get(e.lane) ?? 0;
          drumStrokes.set(e.lane, (rr + 1) % 3);
        }
        const voice = {e, patch, rr, start, gain, pan, lane: e.lane};
        part.voices.push(voice);
        // The calibration spans the entire hit. Timed sweeps can extend
        // past this reference, so include their written duration too.
        if (from && shape) voice.frames = shape.length * Math.round(hop * rate)
          + (engines.drums.usesDuration(e.lane) ? Math.round(e.d * rate) : 0);
        if (shape && !part.hidden) {
          part.timeline ??= new Float64Array(hopCount);
          const first = Math.floor(e.t / hop), g = gain * gain;
          for (let j = 0; j < shape.length && first + j < hopCount; j++) part.timeline[first + j] += shape[j] * g;
        }
        if (e.lane === 'k') kicks.push(e.t);
      } else if (part.kind === 'field') {
        const voice = {e, patch, rr: 0, start, gain: dbToGain(trim(part, patch).db) * e.vel / .7, pan: 0, loop: Math.round(e.d * rate)};
        engines.field.joinTexture(part.voices.at(-1), voice, rate);
        part.voices.push(voice);
      } else {
        const spread = keySpread[part.family] ?? 0;
        const pan = part.amp ? 0 : clamp((spread ? clamp((e.pitch - (part.center ?? 60)) / 26, -1, 1) * spread : 0) + part.seat, -1, 1);
        const rr = strokes ? strokes.get(e.pitch) ?? 0 : percussive ? n % 3 : 0;
        if (strokes) strokes.set(e.pitch, (rr + 1) % 3);
        // Keep the tremolo attacks separate from ordinary strokes 0–2 in the cache.
        const stroke = tremolo?.get(e);
        const voice = {e, patch, rr: stroke == null ? rr : 3 + stroke, start, gain: 1, pan};
        if (part.dampers) {
          voice.damper = part.dampers.plan(e, patch);
          const release = keyReturn(e, patch, rr, pan, rate);
          if (release) part.voices.push(release);
        }
        part.voices.push(voice);
      }
    });
    part.voices.sort((a, b) => a.start - b.start);
  });
  kicks.sort((a, b) => a - b);

  // ---- the programme. With every part's loudness known, so is the whole mix's; one trim before the
  // master brings every score, sparse or dense, to the same playback level.
  // What a part sends to the room and the echo comes back on top of it (each returns about a third
  // of the energy sent, the echo less), and a part ducked under the kick plays quieter on average.
  const programme = new Float64Array(hopCount);
  const spb = 60 / (sections[0]?.tempo ?? 120);
  let kickGap = Infinity;
  if (kicks.length > 1) { let sum = 0, count = 0; for (let i = 1; i < kicks.length; i++) { const gap = kicks[i] - kicks[i - 1]; if (gap < 2) { sum += gap; count++; } } if (count) kickGap = sum / count; }
  const averageOver = (index, word) => { let sum = 0; for (const sec of tables[index]) sum += word(sec); return sum / Math.max(1, tables[index].length); };
  for (const [index, part] of parts.entries()) {
    if (!part.timeline || (solo !== null && part.index !== solo)) continue;
    const send = name => averageOver(index, sec => clamp((sec.get(name)?.ramp[0]?.[0] ?? 0) / 100, 0, 1.5) ** 2);
    const ducked = averageOver(index, sec => {
      const depth = clamp((sec.get('duck')?.ramp[0]?.[0] ?? 0) / 100, 0, 1) * .88, division = sec.get('duck')?.ramp[1]?.[0];
      const period = division ? spb * 4 / division : kickGap;
      if (!depth || !Number.isFinite(period)) return 1;
      const r = clamp(spb * .8 / period, 0, .95);
      return 1 - 2 * depth * .54 * r + depth * depth * .425 * r;
    });
    const g = (part.gain * dbToGain(clamp(Number(part.params.get('vol')?.[0]) || 0, -60, 18))) ** 2 * (1 + send('rev') * .33 + send('dly') * .12) * ducked;
    for (let i = 0; i < hopCount; i++) programme[i] += part.timeline[i] * g;
  }
  const estimate = gated(programme);
  const programmeTrim = solo === null && Number.isFinite(estimate) ? dbToGain(clamp(programmeLevel - estimate, -9, 6)) : 1;

  // ---- buses
  const usesEffect = name => parts.some((part, index) => (solo === null || part.index === solo) && tables[index].some(sec => {
    const entry = sec.get(name)?.ramp[0];
    return entry && entry.some(v => v > 0);
  }));
  const hasEcho = usesEffect('dly'), hasCloud = usesEffect('grain');
  const space = createSpace(rate, settings(track.space, spaces));
  const echo = hasEcho ? createEcho(rate, settings(track.echo)) : null;
  const grains = hasCloud ? settings(track.cloud) : null;
  const master = createMaster(rate, settings(track.master));
  const edits = mixEdits(sections, rate);
  const prints = capture && [...capture.stems.values(), capture.returns].map(stem =>
    ({...stem, edits: edits && mixEdits(sections, rate)}));
  const rampScratch = [0, 0], singleScratch = [0];

  const blockSize = 256;
  const buffers = () => [new Float32Array(blockSize), new Float32Array(blockSize)];
  const [mixL, mixR] = buffers(), [revL, revR] = buffers(), [dlyL, dlyR] = buffers(), [grnL, grnR] = buffers(), [busL, busR] = buffers();
  for (const part of parts) [part.L, part.R] = buffers();

  const boundaries = sections.map(sec => Math.round(sec.start * rate));
  if (history && from) from = Math.max(0, from - history(performance, from, space.settings, echo?.settings, grains));
  const requested = Math.max(0, Math.min(total, Math.round(from * rate)));
  // Anchor the DSP to the export clock. After priming the limiter, each
  // second and each scene starts a block. A seek includes the beginning
  // of its block so automation sees the same time as a continuous render.
  const start = edits?.start(requested) ?? requested;
  // Fill both cabinet paths and the crossover before returning the seek frame.
  const first = start && usesEffect('rotary') ? Math.max(0, start - Math.ceil(rate * .006)) : start;
  let sectionIndex = 0, kickIndex = -1;
  while (sectionIndex < sections.length - 1 && first >= boundaries[sectionIndex + 1]) sectionIndex++;
  const secondStart = master.latency + Math.floor((first - master.latency) / rate) * rate;
  const anchor = Math.max(secondStart, sectionIndex ? boundaries[sectionIndex] : 0);
  let position = first - (first - anchor) % blockSize, nextSecond = secondStart + rate;
  const cloud = grains ? createCloud(rate, grains, track.seed + 3, position) : null;
  const echoToSpace = echo ? clamp((echo.settings.rev ?? 25) / 100, 0, 1) : 0, cloudToSpace = cloud ? clamp((cloud.settings.rev ?? 45) / 100, 0, 1) : 0;
  const hasSpace = usesEffect('rev') || (hasEcho && echoToSpace > 0) || (hasCloud && cloudToSpace > 0);
  // Skip a note only when its buffer must have ended. An engine can
  // give an upper bound or leave the decision to the rendered sound.
  function expired(voice) {
    if (voice.damper && position >= voice.damper.end) return true;
    const age = position - voice.start;
    if (voice.frames != null) return age >= voice.frames;
    if (voice.loop) return age >= voice.loop + (voice.fall ?? Math.round(rate * engines.field.fadeOutSeconds));
    const {patch, e} = voice;
    const gate = gateFor(patch, e);
    if (patch.engine === 'emma') return age >= gate;
    const limit = engines[patch.engine].maxFrames;
    if (!limit) return false;
    return age >= limit(patch, {pitch: e.pitch, ring: e.ring, short: e.short, dur: secondsHeld(gate, e)}, rate);
  }
  const ctx = {kicks, time: 0, bar: 0, beat: 0, beatStep: 0, beatsPerBar: 4, secondsPerBeat: .5, lastKick: -10, nextKick: Infinity,
    sinceKick(i) { const t = ctx.time + i / rate; return t >= ctx.nextKick ? t - ctx.nextKick : t - ctx.lastKick; }};

  function editBlock(L, R, n, edit, fadeFrom, fadeTo) {
    if (edit) edit.process(L, R, n, sectionIndex, position);
    if (fadeFrom !== null) for (let i = 0; i < n; i++) {
      const g = (fadeFrom + (fadeTo - fadeFrom) * i / n) ** 2;
      L[i] *= g; R[i] *= g;
    }
  }

  function block(n) {
    const time = position / rate;
    const sec = sections[sectionIndex], spb = 60 / sec.tempo;
    ctx.time = time; ctx.beat = sec.startBeat + (time - sec.start) / spb; ctx.beatStep = 1 / (spb * rate);
    ctx.bar = barAtBeat(sec, ctx.beat);
    ctx.beatsPerBar = sec.beatsPerBar; ctx.secondsPerBeat = spb;
    while (kickIndex < kicks.length - 1 && kicks[kickIndex + 1] <= time) kickIndex++;
    // Before the very first kick it is the upcoming onset, even in a sparse intro.
    ctx.lastKick = kicks[kickIndex] ?? -10;
    ctx.nextKick = kicks[kickIndex + 1] ?? Infinity;
    const inScene = clamp((time - sec.start) / Math.max(.01, sec.end - sec.start), 0, 1), inTrack = clamp(time / Math.max(.01, performance.seconds), 0, 1);

    mixL.fill(0, 0, n); mixR.fill(0, 0, n); revL.fill(0, 0, n); revR.fill(0, 0, n);
    dlyL.fill(0, 0, n); dlyR.fill(0, 0, n); grnL.fill(0, 0, n); grnR.fill(0, 0, n);

    for (const part of parts) {
      if (solo !== null && part.index !== solo) continue;
      // Start the voices that begin inside this block.
      while (part.next < part.voices.length && part.voices[part.next].start < position + n) {
        const voice = part.voices[part.next++];
        // The closing hit can end before the seek. Advance the open
        // hat's decay from that hit for both samples and built-in kits.
        if (voice.lane && lanes[voice.lane].choke && voice.lane !== 'o')
          for (const other of part.active) if (other.lane === 'o' && !other.choke) {
            other.choke = Math.exp(-1 / (.02 * rate)); other.chokeAt = voice.start;
            if (voice.start < position) other.fade = other.choke ** (position - voice.start);
          }
        // A flat palm on the bass head cuts the previous Ge, leaving
        // the other hand and any sample replacement alone.
        if (part.base.skin && !part.sampled && voice.e.short && isBayan(voice.e.pitch))
          for (const other of part.active) if (isBayan(other.e.pitch) && other.start < voice.start && !other.choke) {
            other.choke = Math.exp(-1 / (.009 * rate)); other.chokeAt = voice.start;
            if (voice.start < position) other.fade = other.choke ** (position - voice.start);
          }
        if (voice.start < position && expired(voice)) continue;
        if (!voice.read) {
          const input = voice.damper ? {...voice.e, d: voice.damper.duration, free: true} : voice.e;
          voice.pcm = note(voice, input);
        }
        voice.at = Math.max(0, position - voice.start);
        voice.fade = 1; voice.choke = 0;
        part.active.push(voice);
      }
      if (!part.active.length && part.meter < 1e-5 && !part.inserts.pending && !part.dampers?.body?.pending) {
        // Finish a move during a rest before the next attack.
        if (fader?.part === part.index) fader.advance(n);
        part.meter = 0;
        continue;
      }
      const L = part.L, R = part.R;
      L.fill(0, 0, n); R.fill(0, 0, n);
      for (let v = part.active.length - 1; v >= 0; v--) {
        const voice = part.active[v], {pcm} = voice;
        const from = Math.max(0, voice.start - position), gl = voice.gain * Math.cos((voice.pan + 1) * Math.PI / 4) * 1.414,
          gr = voice.gain * Math.sin((voice.pan + 1) * Math.PI / 4) * 1.414;
        let done = false;
        if (voice.read) done = voice.read(voice, L, R, from, n, position, gl, gr);
        else if (voice.damper) done = part.dampers.mix(voice, L, R, from, n, position, gl, gr);
        else if (voice.loop) done = engines.field.mixTexture(voice, L, R, from, n, rate, gl, gr);
        else {
          const src = pcm.L, srcR = pcm.R ?? pcm.L, end = Math.max(from, Math.min(n, from + src.length - voice.at));
          let at = voice.at;
          if (voice.choke) {
            // The open hat closes from the sample the closing hit lands on, wherever the block boundary falls.
            const closes = Math.max(from, Math.min(end, voice.chokeAt - position));
            for (let i = from; i < closes; i++, at++) { L[i] += src[at] * gl; R[i] += srcR[at] * gr; }
            for (let i = closes; i < end; i++, at++) {
              voice.fade *= voice.choke;
              if (voice.fade < 1e-4) { done = true; break; }
              L[i] += src[at] * gl * voice.fade;
              R[i] += srcR[at] * gr * voice.fade;
            }
          } else for (let i = from; i < end; i++, at++) { L[i] += src[at] * gl; R[i] += srcR[at] * gr; }
          voice.at = at;
          if (at >= src.length) done = true;
        }
        if (done) {
          // The cache owns reusable sounds. Finished voices must not pin evicted audio.
          if (pcm) { voice.pcm = null; voice.read = null; }
          part.active[v] = part.active.at(-1); part.active.pop();
        }
      }
      if (part.amp) {
        part.amp(L, n);
        for (let i = 0; i < n; i++) {
          R[i] = L[i] * part.ampRight;
          L[i] *= part.ampLeft;
        }
      }
      part.dampers?.body?.process(L, R, n, position);
      if (part.cut) { const [cl, cr] = part.cut; for (let i = 0; i < n; i++) { L[i] = cl.run(L[i]); R[i] = cr.run(R[i]); } }
      const table = part.perSection[sectionIndex];
      const value = name => {
        const entry = table.get(name);
        if (!entry) return null;
        const ramp = entry.ramp;
        const x = entry.scope === 'scene' ? inScene : inTrack;
        if (ramp.length === 1) {
          const r0 = ramp[0];
          singleScratch[0] = r0 === null ? undefined : r0.length > 1 ? r0[0] + (r0[1] - r0[0]) * x : r0[0];
          return singleScratch;
        }
        if (ramp.length === 2) {
          const r0 = ramp[0], r1 = ramp[1];
          rampScratch[0] = r0 === null ? undefined : r0.length > 1 ? r0[0] + (r0[1] - r0[0]) * x : r0[0];
          rampScratch[1] = r1 === null ? undefined : r1.length > 1 ? r1[0] + (r1[1] - r1[0]) * x : r1[0];
          return rampScratch;
        }
        return ramp.map(r => r === null ? undefined : r.length > 1 ? r[0] + (r[1] - r[0]) * x : r[0]);
      };
      ctx.ring = part.ring?.[sectionIndex];
      ctx.rotary = part.rotary?.[sectionIndex];
      // An active Studio gesture replaces the last balance operation.
      // Keep the same room, send levels, and master as a written change.
      if (fader?.part === part.index) {
        const pan = value('pan')?.[0] ?? 0;
        part.inserts.process(L, R, n, fader.pan ? name => name === 'pan' ? null : value(name) : value, ctx);
        fader.process(L, R, n, pan);
      } else part.inserts.process(L, R, n, value, ctx);
      const gain = part.gain * dbToGain(clamp(value('vol')?.[0] ?? 0, -60, 18));
      if (prints) {
        const {left, right} = prints[part.index];
        for (let i = 0; i < n; i++) { left[position + i] = L[i] * gain; right[position + i] = R[i] * gain; }
      }
      const send = name => clamp((value(name)?.[0] ?? 0) / 100, 0, 1.5);
      const rev = send('rev'), dly = send('dly'), grain = send('grain');
      let peak = 0;
      for (let i = 0; i < n; i++) {
        const l = L[i] * gain, r = R[i] * gain;
        mixL[i] += l; mixR[i] += r;
        if (rev) { revL[i] += l * rev; revR[i] += r * rev; }
        if (dly) { dlyL[i] += l * dly; dlyR[i] += r * dly; }
        if (grain) { grnL[i] += l * grain; grnR[i] += r * grain; }
        const a = l < 0 ? -l : l;
        if (a > peak) peak = a;
        if (part.sampled && Math.abs(r) > peak) peak = Math.abs(r);
      }
      part.meter = Math.max(peak, part.meter * .9 ** (n / 256));
    }
    // Measure what the send effects add without changing the order of the additions in the mix.
    if (capture) {
      capture.returns.left.set(mixL.subarray(0, n), position);
      capture.returns.right.set(mixR.subarray(0, n), position);
    }
    // Echo and cloud return to the mix and also feed the room, so repeats sit inside the same space.
    if (echo) {
      busL.fill(0, 0, n); busR.fill(0, 0, n);
      echo.process(dlyL, dlyR, busL, busR, n, ctx);
      for (let i = 0; i < n; i++) { mixL[i] += busL[i]; mixR[i] += busR[i]; revL[i] += busL[i] * echoToSpace; revR[i] += busR[i] * echoToSpace; }
    }
    if (cloud) {
      busL.fill(0, 0, n); busR.fill(0, 0, n);
      cloud.process(grnL, grnR, busL, busR, n);
      for (let i = 0; i < n; i++) { mixL[i] += busL[i]; mixR[i] += busR[i]; revL[i] += busL[i] * cloudToSpace; revR[i] += busR[i] * cloudToSpace; }
    }
    if (hasSpace) space.process(revL, revR, mixL, mixR, n, ctx);
    // `into:fade` lets a scene die away over its second half.
    let fadeFrom = null, fadeTo = 0;
    if (sec.into?.split('.').includes('fade') && inScene > .5) {
      fadeFrom = 2 - 2 * inScene;
      fadeTo = Math.max(0, fadeFrom - 2 * n / rate / Math.max(.01, sec.end - sec.start));
    } else if (sectionIndex > 0 && time >= performance.seconds && sections.at(-1).into?.split('.').includes('fade')) fadeFrom = 0;
    if (capture) {
      const {left, right} = capture.returns;
      for (let i = 0; i < n; i++) {
        left[position + i] = mixL[i] - left[position + i];
        right[position + i] = mixR[i] - right[position + i];
      }
      // A repeat can replay a note even when the instrument has fallen silent.
      for (const stem of prints) {
        const L = stem.left.subarray(position, position + n), R = stem.right.subarray(position, position + n);
        editBlock(L, R, n, stem.edits, fadeFrom, fadeTo);
        if (programmeTrim !== 1) for (let i = 0; i < n; i++) { L[i] *= programmeTrim; R[i] *= programmeTrim; }
      }
    }
    editBlock(mixL, mixR, n, edits, fadeFrom, fadeTo);
    // Whatever a score asks for, the output stays finite.
    for (let i = 0; i < n; i++) if (!(Math.abs(mixL[i]) < 64) || !(Math.abs(mixR[i]) < 64)) {
      mixL[i] = 0; mixR[i] = 0;
      if (prints) for (const stem of prints) stem.left[position + i] = stem.right[position + i] = 0;
    }
    if (programmeTrim !== 1) for (let i = 0; i < n; i++) { mixL[i] *= programmeTrim; mixR[i] *= programmeTrim; }
    master.process(mixL, mixR, n, ctx);
  }

  // Keep the unread part of the block in mixL and mixR. Slicing a
  // transfer must not restart a sweep or change a compressor's envelope.
  let cursor = requested, mixStart = position;
  function advance() {
    if (position === nextSecond) nextSecond += rate;
    mixStart = position;
    let n = Math.min(blockSize, nextSecond - position, total + master.latency - position);
    if (position < total && sections.length) {
      while (sectionIndex < sections.length - 1 && position >= boundaries[sectionIndex + 1]) sectionIndex++;
      n = Math.min(n, (boundaries[sectionIndex + 1] ?? total) - position, total - position);
      block(n);
    } else {
      // Flush the limiter without advancing the score, sends, or stems.
      mixL.fill(0, 0, n); mixR.fill(0, 0, n);
      master.process(mixL, mixR, n);
    }
    position += n;
  }
  return {
    rate, length: total, seconds: total / rate, parts, performance, estimate, trim: gainToDb(programmeTrim),
    get position() { return cursor; },
    /** The next `frames` samples as [left, right], or null once the track and its tail are over. */
    render(frames = rate) {
      const count = Math.min(frames, total - cursor);
      if (count <= 0) return null;
      if (!Number.isSafeInteger(count)) throw new RangeError('Request whole audio frames.');
      const L = new Float32Array(count), R = new Float32Array(count);
      for (let offset = 0; offset < count;) {
        const at = cursor + offset + master.latency;
        while (position <= at) advance();
        const index = at - mixStart, n = Math.min(count - offset, position - at);
        L.set(mixL.subarray(index, index + n), offset);
        R.set(mixR.subarray(index, index + n), offset);
        offset += n;
      }
      cursor += count;
      return [L, R];
    },
    /** Each part's current level, 0–1, for meters and visuals. */
    levels: () => parts.map(part => part.meter),
    cacheBytes: () => { let bytes = 0; for (const pcm of cache.values()) bytes += pcm.L.byteLength + (pcm.R?.byteLength ?? 0); return bytes; }
  };
}

/** Render a whole performance at once. Returns {left, right, rate}. */
export function renderAll(performance, options) {
  return whole(createRenderer(performance, options));
}

/** Capture post-fader parts and their shared effects together, before the master. */
export function renderStems(performance, {rate = 44100, tail = 4, solo = null, from = 0, cache = noteCache(), voiceBank, samples} = {}) {
  if (solo !== null || from !== 0) throw new RangeError('To render stems, omit solo and from');
  if (!Number.isInteger(rate) || rate < 8000 || rate > 96000) throw new RangeError('Use an integer sample rate from 8000 to 96000 Hz');
  if (!Number.isFinite(tail) || tail < 0) throw new RangeError('Set tail to a nonnegative number of seconds');
  const frames = Math.ceil((performance.seconds + tail) * rate);
  if (!Number.isSafeInteger(frames) || frames < 0 || frames * 8 * (performance.parts.length + 2) > 2 ** 30)
    throw new RangeError('Stem audio exceeds 1 GiB. Shorten the score or tail, remove parts, or lower the sample rate');
  const bindings = sampleBindings(performance, samples);
  const stereo = () => ({left: new Float32Array(frames), right: new Float32Array(frames), rate});
  const stems = new Map(), returns = stereo();
  for (const part of performance.parts) {
    const id = part.hidden && stems.has(part.id) ? '@' + part.id : part.id;
    if (stems.has(id)) throw new RangeError('Each stem needs a distinct part name');
    stems.set(id, stereo());
  }
  const {left, right} = whole(mixer(performance, {rate, tail, cache, voiceBank}, bindings, {stems, returns}));
  return {left, right, rate, stems, returns};
}

function whole(renderer) {
  const left = new Float32Array(renderer.length), right = new Float32Array(renderer.length);
  for (let at = 0; at < renderer.length;) {
    const chunk = renderer.render(renderer.rate);
    if (!chunk) break;
    left.set(chunk[0], at); right.set(chunk[1], at); at += chunk[0].length;
  }
  return {left, right, rate: renderer.rate, renderer};
}

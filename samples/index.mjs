// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createHash} from 'node:crypto';
import {isFloat32Array} from 'node:util/types';
import {patches, sectionPatch} from '../audio/patches.mjs';
import {tunedPitch} from '../audio/acoustic-tuning.mjs';
import {registerSamples} from '../audio/sources.mjs';
import {reservedPartNames} from '../track/parse.mjs';
import {readManifest, sampleDirectory} from './files.mjs';
import {checkLevel, checkSize, maxBytes} from './wav.mjs';

// take-v1 pins the gesture used when a recording was made. A new
// synthesizer default cannot change an already recorded performance.
const takeVibrato = {
  clean: undefined, jazzgtr: undefined, crunch: undefined,
  violin: 22, viola: 20, cello: 18, strings: 12, trem: 4,
  trumpet: 10, mutetrumpet: 8, trombone: 8, horn: 4,
  flute: 12, oboe: 10, bassoon: 6, sax: 16, altosax: 16, harmonica: 8,
};

/** Identify a dry performance. Changing the mix does not require another take. */
export function takeHash(performance, partId) {
  const part = performance?.parts?.find(p => !p.hidden && p.id === partId);
  if (!part) throw new RangeError('Choose a score part for the take hash');
  const {seconds, sections, events} = performance;
  const sectionPatches = sections.map(section => sectionPatch(part, section));
  const implicit = Object.hasOwn(takeVibrato, part.inst) && !part.params.has('vib');
  const shapes = sectionPatches.map(({glide, formant, vib, bend = 0, flip = 0}, i) => {
    const depth = implicit && !sections[i].params[partId]?.vib ? takeVibrato[part.inst] : vib;
    return [glide, formant, depth, bend, flip];
  });
  const hash = createHash('sha256').update(JSON.stringify(['take-v1', partId, part.inst, seconds]));
  for (const event of events) {
    if (event.part !== part.index) continue;
    const {t, d, pitch, vel, word, glideFrom, lane, ring, section} = event;
    const patch = sectionPatches[section];
    hash.update(JSON.stringify([t, d, tunedPitch(patch, pitch), vel, word, tunedPitch(patch, glideFrom), lane, ring, shapes[section]]));
    if (patch.skin && (event.short || patch.pressure !== patches.tabla.pressure))
      hash.update(JSON.stringify([event.short, patch.pressure]));
  }
  return hash.digest('hex');
}

// Copy only own data properties so the PCM API and JSON path accept the same
// shape. A misspelled control should fail before any recording is opened.
function fields(value, allowed) {
  if (!value || typeof value !== 'object' || ![null, Object.prototype].includes(Object.getPrototypeOf(value)))
    throw new RangeError('Use JSON objects for the sample pack and its entries');
  const result = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !property.enumerable || !('value' in property) || (allowed && !allowed.includes(key)))
      throw new RangeError('Unexpected field in the sample pack');
    result[key] = property.value;
  }
  return result;
}

function digest(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
    throw new RangeError('Write a SHA-256 digest as 64 lowercase hexadecimal digits');
  return value;
}

function plan(input, disk) {
  const {version, parts, sha256} = fields(input, disk ? ['version', 'parts', 'sha256'] : ['version', 'parts']);
  if (version !== 1) throw new RangeError('Use sample pack version 1');
  const entries = Object.entries(fields(parts));
  if (!entries.length || entries.length > 64) throw new RangeError('Use 1 to 64 parts in a sample pack');
  const names = new Set(), bindings = new Map();
  function file(name) {
    if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_. -]{0,123}\.wav$/i.test(name) ||
      /^(?:con|prn|aux|nul|com\d|lpt\d) *\./i.test(name))
      throw new RangeError('Choose a WAV filename beside the sample pack, up to 128 characters');
    names.add(name);
    if (names.size > 64) throw new RangeError('Use at most 64 WAV files per sample pack');
    return name;
  }
  let count = 0;
  for (const [id, binding] of entries) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(id) || reservedPartNames.has(id))
      throw new RangeError('Use a score part name for each recording');
    if (binding && Object.hasOwn(binding, 'take')) {
      const take = fields(binding, ['take', 'hash']);
      bindings.set(id, {take: file(take.take), hash: 'hash' in take ? digest(take.hash) : undefined});
      continue;
    }
    const {slices} = fields(binding, ['slices']);
    const cuts = new Map();
    for (const [word, slice] of Object.entries(fields(slices))) {
      if (++count > 1024) throw new RangeError('Use at most 1024 slices per sample pack');
      if (!/^[a-z]{1,24}$/.test(word)) throw new RangeError('Use 1 to 24 lowercase letters per slice label');
      const data = fields(slice, ['file', 'start', 'end', 'root', 'reverse', 'gain']);
      const {start = 0, end, root = 60, reverse = false, gain = 1} = data;
      if (!Number.isFinite(start) || start < 0 || (end !== undefined && (!Number.isFinite(end) || end <= start)))
        throw new RangeError('Give the slice start and end in increasing seconds');
      if (!Number.isInteger(root) || root < 0 || root > 127 || typeof reverse !== 'boolean' ||
        !Number.isFinite(gain) || gain < 0 || gain > 4)
        throw new RangeError('Use a MIDI root from 0 to 127, a boolean reverse flag, and gain from 0 to 4');
      cuts.set(word, {file: file(data.file), start, end, root, reverse, gain});
    }
    if (!cuts.size) throw new RangeError('Give the part at least one slice');
    bindings.set(id, {slices: cuts});
  }
  const hashes = new Map();
  if (sha256 !== undefined) {
    for (const [name, hash] of Object.entries(fields(sha256))) {
      if (!names.has(name)) throw new RangeError('Remove the SHA-256 entry for the unused file');
      hashes.set(name, digest(hash));
    }
    if (hashes.size !== names.size) throw new RangeError('Supply SHA-256 digests for all referenced WAV files');
  }
  return {names, bindings, hashes};
}

function attach({bindings}, recordings) {
  for (const [id, source] of bindings) {
    if (source.take) {
      const {take, hash} = source;
      const verify = hash ? performance => {
        if (takeHash(performance, id) !== hash)
          throw new RangeError('The performance of “' + id + '” changed. Record a new take and update its hash');
      } : undefined;
      bindings.set(id, {take: recordings.get(take), verify});
    } else {
      for (const [word, cut] of source.slices) {
        const {file, start, root, reverse, gain} = cut;
        const audio = recordings.get(file), {rate, left} = audio;
        const duration = left.length / rate, end = cut.end ?? duration;
        const frames = Math.round(end * rate) - Math.round(start * rate);
        if (end > duration || frames < 4 || frames > 30 * rate)
          throw new RangeError('Keep slice “' + word + '” within ' + file + ' and between 4 frames and 30 seconds');
        source.slices.set(word, {audio, start, end, root, reverse, gain});
      }
    }
  }
  return bindings;
}

const size = audio => audio.left.byteLength + (audio.right?.byteLength ?? 0);

/** Copy referenced channels once, even if several parts share the same take. */
export function createSamplePack(manifest, files) {
  const layout = plan(manifest, false), recordings = new Map();
  if (!(files instanceof Map)) throw new TypeError('Pass decoded audio in a Map keyed by WAV filename');
  let remaining = maxBytes;
  for (const name of layout.names) {
    if (!files.has(name)) throw new RangeError('Missing recording ' + name);
    const {rate, left, right} = fields(files.get(name), ['rate', 'left', 'right']);
    if (!isFloat32Array(left) || (right !== undefined && (!isFloat32Array(right) || left.length !== right.length)))
      throw new RangeError('Use Float32Array channels of equal length');
    checkSize(rate, left.length, right ? 2 : 1, remaining);
    const audio = {rate, left: new Float32Array(left), right: right && new Float32Array(right)};
    checkLevel(audio);
    recordings.set(name, audio);
    remaining -= size(audio);
  }
  return registerSamples(attach(layout, recordings));
}

async function readAudio(layout, load) {
  const recordings = new Map(), sha256 = {};
  let remaining = maxBytes;
  for (const name of layout.names) {
    const {audio, sha256: hash} = await load(name, layout.hashes.get(name), remaining);
    sha256[name] = hash;
    recordings.set(name, audio);
    remaining -= size(audio);
  }
  return {bindings: attach(layout, recordings), sha256};
}

/** Resolve an explicit local pack without consulting a score or a network. */
export async function readSamplePack(manifestPath) {
  const {manifest, load} = await readManifest(manifestPath);
  const {bindings} = await readAudio(plan(manifest, true), load);
  return registerSamples(bindings);
}

/** Verify the recordings and return a manifest pinned to their exact bytes. */
export async function pinSamplePack(manifest, directory) {
  const layout = plan(manifest, true), parts = structuredClone(manifest.parts);
  const {load} = await sampleDirectory(directory);
  const {sha256} = await readAudio(layout, load);
  return {version: 1, parts, sha256};
}

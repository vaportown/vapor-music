// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {currentEdition} from '../edition.mjs';
import {cadenceDirections, developmentWords, motifTechniques, writingFor} from './writing-words.mjs';
import {pickWindow} from './tuning.mjs';
import {contentDigest} from '../content-bytes.mjs';
import {openingGuides, openingHarmony} from './guide-preferences.mjs';
import {interplayWords} from './phrase-direction.mjs';
import {
  steps,
  figures,
  answers,
  colors,
  touches,
  spaces,
  pickups,
  bassDirections,
  bowDirections,
  bassColors,
  vowelDirections,
  moods,
  timingWords,
  rhythmWords
} from './forms.mjs';

// V1 encodes the score's generative instructions. These alphabets and their
// order are part of the replay format. A pair occupies one flag byte plus at
// most four bytes of mixed-radix decisions, independent of the note count.
const choices = {
  a: steps,
  b: steps,
  figure: figures,
  answer: answers,
  color: colors,
  touch: touches,
  space: spaces,
  pickup: pickups,
  bass: bassDirections,
  bow: bowDirections,
  bassColor: bassColors,
  vowel: vowelDirections
};
export {currentEdition};
const digits = Object.entries(choices);
const instrumentalDigits = digits.filter(([key]) => key !== 'vowel');
const radix = digits.reduce((p, [, list]) => p * list.length, 1),
  wordBytes = Math.ceil(Math.log2(radix) / 8);
const tunings = ['auto', 'open-b', 'dadgad', 'open-g'];
const blends = ['auto', 0, 1, 2, 3, 4];
const maxPath = 7600,
  maxOrigin = 3600,
  maxPairs = 128;
const fail = () => {
  throw Error('Invalid Musicbox address');
};
const uint = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const array = (a, min, max, check) =>
  Array.isArray(a) && a.length >= min && a.length <= max && a.every(check);
function checkOrigin(o, edition) {
  if (o === null) return;
  if (!Array.isArray(o) || o.length !== (edition >= 6 ? 12 : 11)) fail();
  const [idx, serial, qpm, motion, voice, history, turns, courses, keys, hand, birthMood, step] = o;
  if (
    (edition >= 6 && !uint(step, 32)) ||
    !uint(idx, 0x7fffffff) ||
    idx < 2 ||
    !uint(serial, 0xffffffff) ||
    !uint(qpm, 260) ||
    qpm < 20 ||
    !Number.isInteger(motion) ||
    Math.abs(motion) > 64 ||
    !array(voice, 4, 7, (v) => v === null || uint(v, 127)) ||
    !voice.slice(0, 4).every((v) => uint(v, 127)) ||
    !array(
      history,
      Math.min(12, idx - 1),
      Math.min(12, idx - 1),
      (v) =>
        Array.isArray(v) &&
        v.length === 6 &&
        uint(v[0], 7) &&
        uint(v[1], 7) &&
        uint(v[2], 11) &&
        uint(v[3], 1) &&
        uint(v[4], 2) &&
        array(v[5], 8, 8, (n) => Number.isInteger(n) && Math.abs(n) <= 8)
    ) ||
    !array(turns, 0, 12, (n) => Number.isInteger(n) && Math.abs(n) <= 7) ||
    !array(
      courses,
      0,
      2,
      (v) =>
        Array.isArray(v) &&
        v.length === 2 &&
        Number.isFinite(v[0]) &&
        v[0] < 0 &&
        v[0] > -pickWindow &&
        uint(v[1], 5)
    ) ||
    new Set(courses.map(([, course]) => course)).size !== courses.length ||
    !array(
      keys,
      0,
      8,
      (v) =>
        Array.isArray(v) &&
        v.length === 5 &&
        [7, 8].includes(v[0]) &&
        uint(v[1], 127) &&
        uint(v[2], 127) &&
        Number.isFinite(v[3]) &&
        v[3] > 0 &&
        v[3] < 2 &&
        uint(v[4], 1)
    ) ||
    !array(hand, 0, edition >= 3 ? 4 : 2, (n) => uint(n, 127)) ||
    !moods.includes(birthMood)
  )
    fail();
}
function pack(plan, fields) {
  let v = 0;
  for (const [k, list] of fields) {
    const d = list.indexOf(plan[k]);
    if (d < 0) fail();
    v = v * list.length + d;
  }
  return v;
}
function unpack(v, fields) {
  const plan = {};
  for (let i = fields.length - 1; i >= 0; i--) {
    const [k, list] = fields[i];
    plan[k] = list[v % list.length];
    v = Math.floor(v / list.length);
  }
  if (v !== 0) fail();
  return plan;
}
function opts(mood, tuning) {
  const a = moods.indexOf(mood),
    b = tunings.indexOf(tuning);
  if (a < 0 || b < 0) fail();
  return a * 4 + b;
}
const b64 = (a) =>
  btoa(String.fromCharCode(...a))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
async function fingerprint(bytes) {
  const hex = await contentDigest(bytes);
  return b64(Uint8Array.from(hex.match(/../g), (v) => parseInt(v, 16)));
}
function scoreBytes({
  edition = 1,
  titleSlot = 0,
  variation = 0,
  legacy = false,
  seed,
  mood = 'Wandering',
  tuning = 'auto',
  blend = edition >= 10 ? openingGuides.blend : edition >= 7 ? 2 : 'auto',
  harmony = openingHarmony(edition),
  density = edition >= 10 ? openingGuides.density : 2,
  atmosphere = openingGuides.atmosphere,
  origin = null,
  birthPlan,
  entries = []
}) {
  if (!uint(seed, 0xffffffff) || !Array.isArray(entries) || entries.length > maxPairs) fail();
  checkOrigin(origin, edition);
  const json = origin ? new TextEncoder().encode(JSON.stringify(origin)) : new Uint8Array();
  if (json.length > maxOrigin) fail();
  if (
    !uint(edition, currentEdition) || edition < 1 ||
    (edition >= 3 && legacy) ||
    !uint(titleSlot, edition >= 3 ? 7 : 5) ||
    !uint(variation, 0xffffffff)
  )
    fail();
  const bytes = [edition];
  function word(n, k) {
    for (let i = 0; i < k; i++) {
      bytes.push(n % 256);
      n = Math.floor(n / 256);
    }
  }
  word(seed, 4);
  bytes.push(opts(mood, tuning));
  const writeBlend = (value = 'auto') => {
    const index = blends.indexOf(value);
    if (index < 0) fail();
    bytes.push(index);
  };
  if (edition >= 6) writeBlend(blend);
  function writeTexture(harmony, density, atmosphere) {
    if (!uint(harmony, 4) || !uint(density, 4)) fail();
    if (edition >= 12 && !uint(atmosphere, 4)) fail();
    bytes.push((edition >= 12 ? atmosphere * 25 : 0) + harmony * 5 + density);
  }
  if (edition >= 8) writeTexture(harmony, density, atmosphere);
  if (edition >= 2) {
    bytes.push(titleSlot + (legacy ? 8 : 0));
    word(variation, 4);
  }
  word(json.length, 2);
  bytes.push(...json);
  function writePlan(plan) {
    word(pack(plan, edition >= 9 ? instrumentalDigits : digits), wordBytes);
    if (edition >= 3) {
      const timing = timingWords.indexOf(plan.timing),
        rhythm = rhythmWords.indexOf(plan.rhythm);
      if (timing < 0 || rhythm < 0) fail();
      const interplay = edition >= 15 ? interplayWords.indexOf(plan.interplay ?? 'hold') : 0;
      if (interplay < 0) fail();
      word((interplay * timingWords.length + timing) * rhythmWords.length + rhythm, 1);
      if (edition >= 16) {
        const writing = writingFor(edition).indexOf(plan.writing ?? 'auto');
        const development = developmentWords.indexOf(plan.development ?? 'return');
        if (writing < 0 || development < 0) fail();
        word(writing * developmentWords.length + development, 1);
      }
      if (edition >= 17) {
        const technique = motifTechniques.indexOf(plan.technique ?? 'recall');
        const cadential = cadenceDirections.indexOf(plan.cadential ?? 'linger');
        if (technique < 0 || cadential < 0) fail();
        word(technique * cadenceDirections.length + cadential, 1);
      }
    }
  }
  if (origin) writePlan(birthPlan);
  let currentBlend = blend, currentHarmony = harmony, currentDensity = density, currentAtmosphere = atmosphere;
  for (const e of entries) {
    bytes.push(opts(e.mood, e.tuning) + (e.skip ? 16 : 0) + (e.plan ? 32 : 0));
    if (edition >= 6) {
      if (e.blend !== undefined) currentBlend = e.blend;
      writeBlend(currentBlend);
    }
    if (edition >= 8) {
      if (e.harmony !== undefined) currentHarmony = e.harmony;
      if (e.density !== undefined) currentDensity = e.density;
      if (e.atmosphere !== undefined) currentAtmosphere = e.atmosphere;
      writeTexture(currentHarmony, currentDensity, currentAtmosphere);
    }
    if (e.plan) writePlan(e.plan);
  }
  return Uint8Array.from(bytes);
}
function readPayload(payload) {
  if (
    typeof payload !== 'string' ||
    !payload.length ||
    payload.length > maxPath - '/music/v3.'.length - 44 ||
    !/^[A-Za-z0-9_-]+$/.test(payload)
  )
    fail();
  const data = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), (x) =>
    x.charCodeAt(0)
  );
  if (b64(data) !== payload || data[0] < 1 || data[0] > currentEdition) fail();
  return data;
}
async function signBytes(data) {
  const path = '/music/v' + data[0] + '.' + b64(data) + '.' + (await fingerprint(data));
  if (path.length > maxPath) fail();
  return path;
}
export async function addressOf(take) {
  return signBytes(scoreBytes(take));
}
// During pagehide the graphics may flush the last notes before Web Crypto
// returns. Save the score bytes now, then finish exactly the same address upon
// reopening. The small check catches damaged local writes before re-signing.
function localCheck(data) {
  let hash = 0x811c9dc5;
  for (const byte of data) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
export function pendingAddress(take) {
  const data = scoreBytes(take);
  return b64(data) + '.' + localCheck(data);
}
export async function finishAddress(pending) {
  if (typeof pending !== 'string' || pending.length > maxPath || pending.at(-9) !== '.') fail();
  const data = readPayload(pending.slice(0, -9));
  if (localCheck(data) !== pending.slice(-8)) fail();
  readScore(data, data[0]);
  return signBytes(data);
}
export async function readAddress(path) {
  if (path.length > maxPath) fail();
  const match = /^\/music(?:box)?\/v([1-9][0-9]?)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(path);
  if (!match || Number(match[1]) > currentEdition) fail();
  const data = readPayload(match[2]);
  if ((await fingerprint(data)) !== match[3]) fail();
  return readScore(data, Number(match[1]));
}
function readScore(data, expectedEdition) {
  let i = 0;
  function word(k) {
    if (i + k > data.length) fail();
    let n = 0;
    for (let j = 0; j < k; j++) n += data[i++] * 256 ** j;
    return n;
  }
  const edition = word(1);
  if (edition !== expectedEdition) fail();
  const seed = word(4),
    flags = word(1);
  if (flags >= moods.length * 4) fail();
  const extra = {};
  function readBlend() {
    const value = blends[word(1)];
    if (value === undefined) fail();
    return value;
  }
  if (edition >= 6) extra.blend = readBlend();
  function readTexture() {
    const value = word(1);
    if (value >= (edition >= 12 ? 125 : 25)) fail();
    return {harmony: Math.floor(value / 5) % 5, density: value % 5,
      ...(edition >= 12 ? {atmosphere: Math.floor(value / 25)} : {})};
  }
  if (edition >= 8) Object.assign(extra, readTexture());
  if (edition >= 2) {
    const t = word(1);
    if (edition >= 3 ? t > 7 : t > 13 || (t & 7) > 5) fail();
    Object.assign(extra, {edition, titleSlot: t & 7, variation: word(4), legacy: !!(t & 8)});
  }
  const size = word(2);
  if (size > maxOrigin || i + size > data.length) fail();
  const json = size ? new TextDecoder('utf-8', {fatal: true}).decode(data.subarray(i, i + size)) : '';
  const origin = size ? JSON.parse(json) : null;
  if (size && (!origin || JSON.stringify(origin) !== json)) fail();
  checkOrigin(origin, edition);
  i += size;
  function readPlan() {
    const plan = unpack(word(wordBytes), edition >= 9 ? instrumentalDigits : digits);
    if (edition >= 3) {
      const value = word(1), stride = timingWords.length * rhythmWords.length;
      if (value >= stride * (edition >= 15 ? interplayWords.length : 1)) fail();
      if (edition >= 15) plan.interplay = interplayWords[Math.floor(value / stride)];
      plan.timing = timingWords[Math.floor(value % stride / rhythmWords.length)];
      plan.rhythm = rhythmWords[value % rhythmWords.length];
      if (edition >= 16) {
        const detail = word(1);
        const writingWords = writingFor(edition);
        if (detail >= writingWords.length * developmentWords.length) fail();
        plan.writing = writingWords[Math.floor(detail / developmentWords.length)];
        plan.development = developmentWords[detail % developmentWords.length];
      }
      if (edition >= 17) {
        const detail = word(1);
        if (detail >= motifTechniques.length * cadenceDirections.length) fail();
        plan.technique = motifTechniques[Math.floor(detail / cadenceDirections.length)];
        plan.cadential = cadenceDirections[detail % cadenceDirections.length];
      }
    }
    return plan;
  }
  const birthPlan = origin ? readPlan() : undefined,
    entries = [];
  while (i < data.length) {
    const f = word(1),
      mode = f % 16;
    if (f >= 64 || mode >= moods.length * 4 || entries.length >= maxPairs) fail();
    entries.push({
      mood: moods[Math.floor(mode / 4)],
      tuning: tunings[mode % 4],
      skip: !!(f & 16),
      ...(edition >= 6 ? {blend: readBlend()} : {}),
      ...(edition >= 8 ? readTexture() : {}),
      plan: f & 32 ? readPlan() : null
    });
  }
  return {
    ...extra,
    seed,
    mood: moods[Math.floor(flags / 4)],
    tuning: tunings[flags % 4],
    origin,
    birthPlan,
    entries
  };
}

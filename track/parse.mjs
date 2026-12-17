// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseKey} from './theory.mjs';
import {instrument, lane as laneId} from './catalog.mjs';
import {table} from './table.mjs';

// The open score is plain text in a URL path. Lines are separated by `/`.
//
//   /music/v19.Night-Bus/tempo=92/key=D.dor/swing=56
//   /drums:kit808.rev8/bass:sub/keys:rhodes.cho30
//   /A=chords:Dm9,G13,Cmaj9,A7b9;drums.k:x---x---x-x-x---;bass:1--1-.5-;keys:x--x--x-
//   /B=A;chords:Fmaj7,Em7,Dm7,G7
//   /form=A.A.B.A
//
// `word=value` sets something about the whole track, `name:instrument` seats a
// part, and `Name=…` (capitalised) writes a scene. Reading is forgiving: a
// line it cannot use becomes a warning and the rest of the score still plays.

export const version = 19;

export const settingAliases = table({t: 'tempo', bpm: 'tempo', k: 'key', m: 'meter', sw: 'swing', sh: 'shuffle', f: 'form',
  hum: 'human', humanize: 'human', reverb: 'space', rev: 'space', delay: 'echo', dly: 'echo', mst: 'master',
  autoplay: 'auto', ap: 'auto', grains: 'cloud'});
export const fieldAliases = table({h: 'chords', harmony: 'chords', len: 'bars', k: 'key', t: 'tempo', tr: 'into'});
// Scene fields that describe the scene itself; a part may not use these names.
export const sceneWords = ['chords', 'bars', 'key', 'tempo', 'into', 'energy'];
export const reservedPartNames = new Set([...sceneWords, ...Object.keys(fieldAliases)]);

// The names a musician would reach for, read as the language's own words.
export const wordAliases = table({chorus: 'cho', reverb: 'rev', verb: 'rev', delay: 'dly', echo: 'dly', phaser: 'pha', flanger: 'fla', lowpass: 'lp', lpf: 'lp',
  filter: 'lp', highpass: 'hp', hpf: 'hp', distortion: 'drive', dist: 'drive', overdrive: 'drive', bitcrush: 'crush', tremolo: 'trem', volume: 'vol',
  level: 'vol', width: 'wide', sidechain: 'duck', compress: 'comp', compressor: 'comp', cutoff: 'cut', resonance: 'res', attack: 'atk', decay: 'dec',
  sustain: 'sus', release: 'rel', detune: 'det', unison: 'uni', vibrato: 'vib', glide: 'port', portamento: 'port', velocity: 'vel', octave: 'oct',
  voicing: 'vo', voices: 'n', grains: 'grain', stutter: 'stut', autopan: 'apan', bass: 'lo', treble: 'hi'});

// A part begins with a lowercase letter and a scene with a capital; after that either may use both (`hornA`, `Break2`).
const partName = /^[a-z][A-Za-z0-9]*$/, sceneName = /^[A-Z][A-Za-z0-9]*$/;

/** Split `rhodes.cho30.rev=hall.dly8d_35` into the instrument and its parameter list. */
export function parseParams(text) {
  const params = [];
  for (const token of text.split('.')) {
    if (!token) continue;
    let match;
    if ((match = /^([a-z][a-z0-9]*?)=(.*)$/i.exec(token))) params.push({name: match[1], args: match[2].split('_')});
    else if ((match = /^([a-z]+?)(-?\d.*)$/i.exec(token))) params.push({name: match[1], args: match[2].split('_')});
    else params.push({name: token, args: []});
  }
  return params;
}
export const formatParams = params => params.map(p => !p.args.length ? p.name
  : p.name + (/^-?\d/.test(p.args[0]) ? '' : '=') + p.args.join('_')).join('.');

/** A numeric argument, or a `from~to` ramp, read with a default. */
export function numberArg(arg, fallback) {
  if (arg === undefined || arg === '') return fallback;
  const value = Number(String(arg).split('~')[0]);
  return Number.isFinite(value) ? value : fallback;
}
export function rampArg(arg) {
  if (typeof arg !== 'string' || !arg.includes('~')) return null;
  const [from, to] = arg.split('~').map(Number);
  return Number.isFinite(from) && Number.isFinite(to) ? [from, to] : null;
}

// Titles and names are kept to what a URL carries unchanged: an accent is dropped and its letter kept.
const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim();
const dashed = text => plain(text).replace(/ /g, '-');

// Editors use the same URL boundaries and grammar as the reader.
export function scoreStart(text) {
  const at = text.search(/(^|\/)v\d+(\.|\/|$)/);
  return at < 0 ? -1 : at + Number(text[at] === '/');
}
export function decodeSegment(segment) {
  try { segment = decodeURIComponent(segment); } catch { /* keep the text as it came */ }
  return segment.replace(/#|♯/g, 's').replace(/♭/g, 'b');
}
export function lineKind(line) {
  const equals = line.indexOf('='), colon = line.indexOf(':');
  if (colon > 0 && (equals < 0 || colon < equals))
    return partName.test(line.slice(0, colon)) ? 'part' : (equals > 0 ? 'setting' : 'invalid-part');
  if (equals > 0) return sceneName.test(line.slice(0, equals)) ? 'scene' : 'setting';
  return 'invalid';
}
function pathText(input) {
  const text = String(input).trim(), at = scoreStart(text);
  if (at < 0) throw new RangeError('A score begins with its version, such as v19.Title');
  return text.slice(at).replace(/\?[^#]*/, '').split('/').filter(Boolean).map(decodeSegment);
}

/** True when a path or URL holds an open text score (edition 19 or later). */
export function isOpenScore(input) {
  const match = /(?:^|\/)v(\d+)(?:\.|\/|$)/.exec(String(input));
  return !!match && Number(match[1]) >= version;
}

export function parseTrack(input, options) {
  const lines = pathText(input);
  const head = /^v(\d+)(?:\.(.*))?$/.exec(lines.shift());
  if (!head || Number(head[1]) < version) throw new RangeError('This reader opens text scores from v' + version);
  const track = {
    version: Number(head[1]), title: plain(head[2] ?? ''),
    tempo: 100, key: parseKey('C'), meter: [4, 4], swing: {grid: 8, amount: 50}, human: 12, seed: 1,
    space: [], echo: [], cloud: [], master: [], auto: [], by: '',
    parts: [], scenes: [], form: [], formWritten: '', extras: [], warnings: []
  };
  let index = 0, formLine = null;
  const warn = (message, where = {line: index}) => {
    track.warnings.push(message);
    options?.onWarning?.(message, where);
  };
  for (const line of lines) {
    index++;
    const equals = line.indexOf('='), colon = line.indexOf(':'), kind = lineKind(line);
    try {
      if (kind === 'part') {
        readPart(track, line.slice(0, colon), line.slice(colon + 1), warn);
      } else if (kind === 'scene') {
        readScene(track, line.slice(0, equals), line.slice(equals + 1), warn);
      } else if (kind === 'setting') {
        const raw = line.slice(0, equals);
        if ((settingAliases[raw] ?? raw) === 'form') formLine = index;
        readSetting(track, line.slice(0, equals), line.slice(equals + 1), warn, line);
      } else if (kind === 'invalid-part') {
        warn('Skipped “' + line + '”: a part is written name:instrument and its name starts with a lowercase letter, such as keys:piano');
      } else warn('Skipped “' + line + '”: write a setting as name=value, a part as name:instrument, a scene as Name=…');
    } catch (error) {
      warn(error.message + ' (in “' + line + '”)');
    }
  }
  if (!track.form.length) track.form = track.scenes.map(scene => scene.name);
  track.form = track.form.filter(name => {
    if (track.scenes.some(scene => scene.name === name)) return true;
    warn('The form names a scene that is not written: ' + name, {line: formLine, reference: name});
    return false;
  });
  return track;
}

function readMeter(value) {
  const match = /^(\d+)[.](\d+)$/.exec(value);
  if (!match || !(match[1] >= 1 && match[1] <= 24) || ![2, 4, 8, 16].includes(Number(match[2])))
    throw new RangeError('Write the meter as beats.unit, such as 3.4 or 6.8');
  return [Number(match[1]), Number(match[2])];
}

// "meter" is a valid part ID. Put changes on the reserved bars field.
export function sceneMeter(track, fields) {
  const value = fields.get('bars.meter')?.value;
  return value === undefined || value === '.' ? track.meter : readMeter(value);
}

function readSetting(track, rawName, value, warn, line) {
  const name = settingAliases[rawName] ?? rawName;
  switch (name) {
    case 'tempo': {
      const tempo = Number(value);
      if (!(tempo >= 20 && tempo <= 300)) throw new RangeError('Tempo runs from 20 to 300');
      track.tempo = tempo;
      break;
    }
    case 'key': track.key = parseKey(value); break;
    case 'meter': track.meter = readMeter(value); break;
    case 'swing': case 'shuffle': {
      const amount = Number(value);
      if (!(amount >= 50 && amount <= 80)) throw new RangeError('Swing runs from 50 (straight) to 80');
      if (track.swing.amount !== 50 && track.swing.grid !== (name === 'swing' ? 8 : 16)) warn('swing and shuffle are one setting on two grids; the later line wins');
      track.swing = {grid: name === 'swing' ? 8 : 16, amount};
      break;
    }
    case 'human': track.human = Math.max(0, Math.min(100, Number(value) || 0)); break;
    case 'seed': track.seed = (Number(value) >>> 0) || 1; break;
    case 'form': {
      const list = value.split('.').filter(Boolean);
      if (list.length > 1000) warn('The form is cut at 1000 scenes');
      track.form = list.slice(0, 1000); track.formWritten = value;
      break;
    }
    case 'space': case 'echo': case 'cloud': case 'master': case 'auto': track[name] = parseParams(value); break;
    case 'by': track.by = plain(value); break;
    default:
      // Keep lines from a later version so a round trip does not lose them.
      track.extras.push(line);
      warn(value.includes(':') ? '“' + rawName + '=…” looks like a scene; scene names start with a capital letter' : 'Kept an unknown setting: ' + rawName);
  }
}

function readPart(track, id, value, warn) {
  if (reservedPartNames.has(id)) throw new RangeError('“' + id + '” is a scene word; name the part something else');
  const [inst, ...rest] = value.split('.');
  if (!inst) throw new RangeError('A part needs an instrument');
  const part = {id, inst, params: parseParams(rest.join('.')).map(p => wordAliases[p.name] ? {...p, name: wordAliases[p.name]} : p)};
  const existing = track.parts.findIndex(p => p.id === id);
  if (existing >= 0) { track.parts[existing] = part; warn('Part “' + id + '” was written twice; the later line wins'); }
  else track.parts.push(part);
}

// A kit's rev field has always been the reverse-cymbal lane. Keep the
// numeric patterns in published scores distinct from a room-send override.
export const kitSend = 'fx.rev';
export const sceneParameter = (sub, kit) => kit && sub === kitSend ? 'rev' : sub;

function readScene(track, name, value, warn) {
  const scene = {name, base: null, fields: []};
  value.split(';').forEach((field, index) => {
    if (!field) return;
    const colon = field.indexOf(':');
    if (colon < 0) {
      if (index === 0 && sceneName.test(field)) scene.base = field;
      else warn('Skipped “' + field + '” in scene ' + name);
      return;
    }
    let target = field.slice(0, colon), sub = null;
    const dot = target.indexOf('.');
    if (dot > 0) { sub = target.slice(dot + 1); target = target.slice(0, dot); }
    target = sub === null ? (fieldAliases[target] ?? target) : target;
    if (sub !== null) sub = wordAliases[sub] ?? sub;
    scene.fields.push({target, sub, value: field.slice(colon + 1)});
  });
  const existing = track.scenes.findIndex(s => s.name === name);
  if (existing >= 0) { track.scenes[existing] = scene; warn('Scene ' + name + ' was written twice; the later line wins'); }
  else track.scenes.push(scene);
}

// Resolved scenes are remembered per track until a scene is added or replaced.
const resolved = new WeakMap();

/**
 * A scene's effective fields after following its `Base;` chain. Later fields replace earlier ones.
 * The map is shared between callers: read it, do not change it.
 */
export function resolveScene(track, name) {
  let memo = resolved.get(track);
  const kitsKey = track.parts.filter(p => instrument(p.inst)?.kind === 'kit').map(p => p.id).join('\0');
  const valid = memo && memo.scenes === track.scenes && memo.count === track.scenes.length && memo.kitsKey === kitsKey
    && track.scenes.every((s, i) => memo.refs[i] === s && memo.names[i] === s.name && memo.bases[i] === s.base
      && memo.fieldsList[i].length === s.fields.length
      && s.fields.every((f, j) => { const m = memo.fieldsList[i][j]; return m && m.ref === f && m.target === f.target && m.sub === f.sub && m.value === f.value; }));
  if (!valid) {
    memo = {
      scenes: track.scenes, count: track.scenes.length, kitsKey,
      kits: new Set(kitsKey ? kitsKey.split('\0') : []),
      refs: track.scenes.slice(), names: track.scenes.map(s => s.name), bases: track.scenes.map(s => s.base),
      fieldsList: track.scenes.map(s => s.fields.map(f => ({ref: f, target: f.target, sub: f.sub, value: f.value}))),
      fields: new Map(), byName: new Map(track.scenes.map(scene => [scene.name, scene]))
    };
    resolved.set(track, memo);
  }
  const start = memo.byName.get(name);
  if (!start) throw new RangeError('Unknown scene: ' + name);
  if (memo.fields.has(start)) return memo.fields.get(start);
  // Walk up the `Base;` chain to a scene already resolved, to one with no base, or to where the chain closes on itself.
  const chain = [], walked = new Set();
  let scene = start, looped = false;
  while (scene && !memo.fields.has(scene)) {
    if (walked.has(scene)) { looped = true; break; }
    walked.add(scene); chain.push(scene);
    scene = scene.base ? memo.byName.get(scene.base) : null;
  }
  let fields = scene && !looped ? memo.fields.get(scene) : new Map();
  for (let i = chain.length - 1; i >= 0; i--) {
    fields = overlay(memo.kits, fields, chain[i], !looped);
    if (!looped) memo.fields.set(chain[i], fields);     // a looped chain reads differently from each of its scenes
  }
  return fields;
}
function overlay(kits, inherited, scene, copy) {
  const fields = copy ? new Map(inherited) : inherited;
  // A whole-part clip replaces what the part inherited. For a drum kit that includes every inherited lane;
  // lanes written in the same scene are added to the clip, whichever comes first on the line.
  for (const field of scene.fields) {
    if (field.sub !== null || !kits.has(field.target)) continue;
    for (const key of [...fields.keys()]) if (key.startsWith(field.target + '.') && laneId(key.slice(field.target.length + 1))) fields.delete(key);
  }
  for (const field of scene.fields) {
    const key = field.sub === null ? field.target : field.target + '.' + field.sub;
    fields.delete(key);                                // reinsert so the map keeps writing order
    fields.set(key, field);
  }
  return fields;
}

export function formatTrack(track, {prefix = ''} = {}) {
  const lines = ['v' + (track.version ?? version) + (track.title && dashed(track.title) ? '.' + dashed(track.title) : '')];
  const defaults = {tempo: 100, human: 12, seed: 1};
  if (track.tempo !== defaults.tempo) lines.push('tempo=' + track.tempo);
  const key = formatKeyText(track.key);
  if (key !== 'C') lines.push('key=' + key);
  if (track.meter[0] !== 4 || track.meter[1] !== 4) lines.push('meter=' + track.meter.join('.'));
  if (track.swing.amount !== 50) lines.push((track.swing.grid === 16 ? 'shuffle=' : 'swing=') + track.swing.amount);
  if (track.human !== defaults.human) lines.push('human=' + track.human);
  if (track.seed !== defaults.seed) lines.push('seed=' + track.seed);
  for (const name of ['space', 'echo', 'cloud', 'master', 'auto']) if (track[name]?.length) lines.push(name + '=' + formatParams(track[name]));
  if (track.by && dashed(track.by)) lines.push('by=' + dashed(track.by));
  lines.push(...track.extras);
  for (const part of track.parts) lines.push(part.id + ':' + [part.inst, formatParams(part.params)].filter(Boolean).join('.'));
  for (const scene of track.scenes) {
    const fields = scene.fields.map(f => (f.sub === null ? f.target : f.target + '.' + f.sub) + ':' + f.value);
    lines.push(scene.name + '=' + [scene.base, ...fields].filter(Boolean).join(';'));
  }
  const order = track.scenes.map(s => s.name);
  if (track.form.length && (track.form.length !== order.length || track.form.some((name, i) => name !== order[i])))
    lines.push('form=' + track.form.join('.'));
  // A form that names no written scene plays nothing; it is kept as written rather than dropped, which would make the score play.
  else if (!track.form.length && order.length && track.formWritten) lines.push('form=' + track.formWritten);
  return prefix + lines.join('/');
}
function formatKeyText(key) {
  const names = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B'];
  const tonic = names[key.tonic];
  if (key.scale === 'maj') return tonic;
  if (key.scale === 'min') return tonic + 'm';
  return tonic + '.' + key.scale;
}

/** The address of a track on vapor.town. */
export const trackPath = track => formatTrack(track, {prefix: '/music/'});

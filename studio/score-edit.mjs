// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Edits to one word of a score, written on the text so that every other
// line stays as its author wrote it.
import {fieldAliases, lineKind, parseTrack, settingAliases} from '../track/parse.mjs';
import {families, instrument, instruments} from '../track/catalog.mjs';
import {lint} from '../check.mjs';

export const tempoRange = Object.freeze({min: 20, max: 300});
const usable = bpm => bpm >= tempoRange.min && bpm <= tempoRange.max;

function settings(lines) {
  return lines.flatMap((line, i) => {
    const equals = line.indexOf('=');
    const name = line.slice(0, equals);
    return i && lineKind(line) === 'setting' && (settingAliases[name] ?? name) === 'tempo' ? [{i, equals}] : [];
  });
}

export function setTempo(score, value) {
  const bpm = typeof value === 'string' && !value.trim() ? NaN : Math.round(Number(value) * 100) / 100;
  if (value === null || !usable(bpm)) throw new RangeError('Tempo runs from 20 to 300');
  const lines = score.split('/');
  const written = settings(lines);
  // The reader takes the later of two settings, so move both.
  for (const {i, equals} of written) lines[i] = lines[i].slice(0, equals + 1) + bpm;
  if (!written.length && bpm !== 100) lines.splice(1, 0, 'tempo=' + bpm);
  return lines.join('/');
}

const tempoField = scene => scene.fields.findLast(field => field.target === 'tempo' && field.sub === null);

// The scene whose tempo field a scene plays, through the scenes it is
// built on. None when the scene follows the tempo of the score.
function tempoSource(track, name) {
  const walked = new Set();
  let scene = track.scenes.find(v => v.name === name);
  while (scene && !walked.has(scene)) {
    walked.add(scene);
    const field = tempoField(scene);
    if (field) return field.value !== '.' && usable(Number(field.value)) ? scene : null;
    scene = scene.base ? track.scenes.find(v => v.name === scene.base) : null;
  }
  return null;
}

// What the tempo control shows for the scene in view. `others` counts the
// scenes of the form that set a tempo of their own.
export function tempoView(performance, name) {
  const {track, sections} = performance;
  const section = sections.find(v => v.name === name);
  const names = [...new Set(sections.map(v => v.name))];
  return {
    bpm: section?.tempo ?? track.tempo,
    own: !!tempoSource(track, name),
    others: names.filter(v => tempoSource(track, v)).length,
  };
}

// Where the tempo a scene plays is written, as offsets into the score.
// A score that does not read has no place to show.
export function tempoSpot(score, name) {
  const lines = score.split('/');
  const offset = i => lines.slice(0, i).join('/').length + (i ? 1 : 0);
  let source;
  try {
    source = tempoSource(parseTrack(score), name);
  } catch {
    return {start: 0, end: 0};
  }
  if (source) {
    const i = lines.findLastIndex(line => lineKind(line) === 'scene' && line.slice(0, line.indexOf('=')) === source.name);
    const body = lines[i]?.indexOf('=') + 1;
    let at = body;
    for (const field of i < 0 ? [] : lines[i].slice(body).split(';')) {
      const colon = field.indexOf(':');
      const word = field.slice(0, colon);
      if (colon > 0 && (fieldAliases[word] ?? word) === 'tempo' && field === tempoFieldText(source, word))
        return {start: offset(i) + at + colon + 1, end: offset(i) + at + field.length};
      at += field.length + 1;
    }
  }
  const last = settings(lines).at(-1);
  if (!last) return {start: 0, end: 0};
  return {start: offset(last.i) + last.equals + 1, end: offset(last.i) + lines[last.i].length};
}
const tempoFieldText = (scene, word) => word + ':' + tempoField(scene).value;

export function setInstrument(score, id, next) {
  const lines = score.split('/');
  const i = lines.findLastIndex(line => lineKind(line) === 'part' && line.slice(0, line.indexOf(':')) === id);
  if (i < 0) throw new RangeError('This score has no part named ' + id);
  const from = id.length + 1;
  const dot = lines[i].indexOf('.', from);
  const current = instrument(lines[i].slice(from, dot < 0 ? undefined : dot));
  const chosen = instruments.find(v => v.id === next);
  if (!current || !chosen || current.kind !== chosen.kind) throw new RangeError('Choose an instrument of the same kind');
  if (current.id === chosen.id) return score;
  lines[i] = id + ':' + chosen.id + (dot < 0 ? '' : lines[i].slice(dot));
  return lines.join('/');
}

export const instrumentId = name => instrument(name)?.id;

// Pitched parts, drum kits, and field recordings read their clips in
// different ways, so a part keeps its kind. The editor opens only scores
// in which every word does something, so offer the instruments that take
// the sound words, pedal marks, and scene settings of the part as written.
export function instrumentChoices(score, id) {
  const track = parseTrack(score);
  const part = track.parts.find(v => v.id === id);
  const current = instrument(part?.inst);
  if (!current) return [];
  const allowed = lint(track).length;
  const fits = v => {
    if (v.id === current.id) return true;
    part.inst = v.id;
    return lint(track).length <= allowed;
  };
  return families.flatMap(family => {
    const options = instruments.filter(v => v.kind === current.kind && v.family === family && fits(v)).map(({id, name}) => ({id, name}));
    return options.length ? [{family: family[0].toUpperCase() + family.slice(1), options}] : [];
  });
}

export function tempoHint({own, others}, scene) {
  if (own) return scene + ' sets its own tempo. Edit it in the score';
  if (others) return 'Tempo of the score, 20 to 300. ' + (others === 1 ? '1 scene keeps its own' : others + ' scenes keep their own');
  return 'Tempo, 20 to 300. Enter sets it for every take';
}

// Seconds of a bar position, which may fall inside a bar.
export function barTime(starts, bar) {
  const last = starts.length - 1;
  const at = Math.max(0, Math.min(last, bar));
  const i = Math.min(last - 1, Math.floor(at));
  return starts[i] + (at - i) * (starts[i + 1] - starts[i]);
}

export const editLabel = (kind, name) =>
  kind === 'take' ? ' take edit' : kind ? ' ' + (name ? name + ' change' : 'score edit') : '';

// Why a tempo in range was refused, in the terms of the person editing.
// `score` says the score editor is the way through.
export function tempoRefusal(message, bpm, current) {
  if (/^Tempo runs/.test(message)) return {text: message, score: false};
  if (/four minutes/.test(message)) return {text: 'At ' + bpm + ' bpm the score runs past four minutes', score: false};
  const scene = /^Scene (\S+): tempo\.rubato/.exec(message)?.[1];
  return {
    text: (scene ?? 'This score') + ' has ' + (scene ? 'beat ' : '') + 'timing written for ' + current + ' bpm. Change both in the score.',
    score: true,
  };
}

// Characters the tempo field shows, so a decimal is never cut.
export const tempoChars = value => Math.max(3, Math.min(8, String(value).length));

// Whether the instrument list on screen serves the part in view. A list
// the person is choosing from stays while the score changes under it.
export const keepList = (shown, wanted, focused) =>
  shown.part === wanted.part && (focused || shown.score === wanted.score);

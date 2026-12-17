// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Source-facing tools for the v19 score. All ranges address the original editor
// buffer, including its indentation, URL prefix, escaping and line endings.
import {documentPath} from './source.mjs';
import {check} from '../check.mjs';
import {decodeSegment, fieldAliases, lineKind, kitSend, parseParams, parseTrack, resolveScene, reservedPartNames, sceneWords, settingAliases, wordAliases} from './parse.mjs';
import {instrument, instruments, lane, lanes} from './catalog.mjs';
import {clipIdioms, expandIdiom, idiomFrame, kitIdioms} from './idioms.mjs';

// URI escapes are decoded *after* splitting the path, just as in parseTrack.
// Keep a boundary for every decoded UTF-16 unit so a whole escaped character
// is selected when an editor follows a range.
function segmentBounds(raw) {
  if (!raw.includes('%')) return null;
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { return null; }
  const bounds = [0];
  let at = 0;
  for (const char of decoded) {
    const point = char.codePointAt(0);
    const bytes = point < 128 ? 1 : point < 2048 ? 2 : point < 65536 ? 3 : 4;
    const width = raw[at] === '%' ? bytes * 3 : char.length;
    if (char.length === 2) bounds.push(at + (width === 2 ? 1 : 0));
    at += width;
    bounds.push(at);
  }
  return bounds;
}

const valueKind = text => /^-?\d+(?:\.\d+)?$/.test(text) ? 'number' : 'value';

function scan(source) {
  const {score, offsets} = documentPath(source);
  const tokens = [], lines = [], symbols = [], slots = [];
  const parts = new Map(), scenes = new Map();
  let pathAt = 0;
  for (const raw of score.split('/')) {
    const start = pathAt;
    pathAt += raw.length + 1;
    if (!raw) continue;
    const text = decodeSegment(raw), bounds = segmentBounds(raw);
    const bound = i => start + (bounds ? bounds[i] : i);
    function range(a, b) {
      const i = bound(a), j = bound(b);
      if (a === b) {
        const offset = offsets[i] ?? (offsets[i - 1] == null ? null : offsets[i - 1] + 1);
        return offset == null ? null : {from: offset, to: offset};
      }
      const from = offsets[i], last = offsets[j - 1];
      return from == null || last == null ? null : {from, to: last + 1};
    }
    function emit(a, b, kind) {
      const span = range(a, b);
      if (!span || a === b) return span;
      const i = bound(a), j = bound(b);
      if (span.to - span.from === j - i) {
        tokens.push({...span, kind});
      } else {
        // A URL query can interrupt a chord before its literal sharp sign.
        // Color both pieces without coloring the stripped query between them.
        let first = i;
        for (let k = i + 1; k <= j; k++) {
          if (k < j && offsets[k] === offsets[k - 1] + 1) continue;
          if (offsets[first] != null) tokens.push({from: offsets[first], to: offsets[k - 1] + 1, kind});
          first = k;
        }
      }
      return span;
    }
    function slot(a, b, kind, target) {
      const span = range(a, b);
      if (span && span.to - span.from === bound(b) - bound(a)) slots.push({...span, kind, target});
    }
    function split(a, b, separators, item) {
      let mark = a;
      for (let i = a; i < b; i++) {
        if (!separators.includes(text[i])) continue;
        item(mark, i);
        emit(i, i + 1, 'punctuation');
        mark = i + 1;
      }
      item(mark, b);
    }

    function lyric(a, b, target) {
      split(a, b, ',', (l, r) => { emit(l, r, 'value'); slot(l, r, 'word', target); });
    }

    const line = {range: range(0, text.length), fields: [], parameters: new Map(), references: new Map()};
    lines.push(line);
    if (lines.length === 1) {
      const dot = text.indexOf('.');
      emit(0, dot < 0 ? text.length : dot, 'version');
      if (dot >= 0) { emit(dot, dot + 1, 'punctuation'); emit(dot + 1, text.length, 'title'); }
    } else {
      const kind = lineKind(text), sep = text.indexOf(kind === 'part' ? ':' : '=');
      if (kind.startsWith('invalid')) { emit(0, text.length, 'value'); continue; }
      const name = text.slice(0, sep), a = sep + 1, end = text.length;
      const declaration = emit(0, sep, kind);
      if (declaration && (kind === 'scene' || (kind === 'part' && !reservedPartNames.has(name) && text[a] && text[a] !== '.'))) {
        symbols.push({...declaration, name, kind});
        (kind === 'part' ? parts : scenes).set(name, line);
      }
      emit(sep, a, 'punctuation');
      if (kind === 'part') {
        split(a, end, '.', (i, j) => {
          const word = text.slice(i, j);
          if (i === a) {
            line.instrument = word;
            line.instrumentRange = emit(i, j, 'instrument');
            slot(i, j, 'instrument');
          } else if (word) {
            const [{name: parameter}] = parseParams(word);
            const k = i + parameter.length;
            const span = emit(i, k, 'effect');
            const canonical = wordAliases[parameter] ?? parameter;
            // Repeated parameters can share a warning; do not guess which one.
            line.parameters.set(canonical, line.parameters.has(canonical) ? null : span);
            let args = k;
            if (text[k] === '=') { emit(k, k + 1, 'punctuation'); args++; }
            if (canonical === 'words' && args > k) lyric(args, j, name);
            else split(args, j, '_~', (l, r) => emit(l, r, valueKind(text.slice(l, r))));
          }
        });
      } else if (kind === 'setting') {
        if ((settingAliases[name] ?? name) === 'form') {
          split(a, end, '.', (i, j) => {
            const reference = text.slice(i, j);
            const span = emit(i, j, 'scene');
            const refs = line.references.get(reference) ?? [];
            refs.push(span);
            line.references.set(reference, refs);
            slot(i, j, 'scene');
          });
        } else emit(a, end, valueKind(text.slice(a, end)));
      } else {
        split(a, end, ';', (i, j) => {
          const colon = i + text.slice(i, j).indexOf(':');
          if (colon < i) {
            const dot = text.slice(i,j).indexOf('.');
            if (dot > 0) {
              const id = text.slice(i,i+dot);
              if (instrument(parts.get(id)?.instrument)?.kind === 'kit') {
                emit(i,i+dot,'part');
                emit(i+dot,i+dot+1,'punctuation');
                emit(i+dot+1,j,'field');
                slot(i+dot+1,j,'kit-field',id);
                return;
              }
            }
            emit(i, j, i === a && /^[A-Z]/.test(text.slice(i, j)) ? 'scene' : 'field');
            slot(i, j, i === a ? 'base-or-field' : 'field', name);
            return;
          }
          const fieldName = text.slice(i, colon), dot = fieldName.indexOf('.');
          const target = dot > 0 ? fieldName.slice(0, dot) : (fieldAliases[fieldName] ?? fieldName);
          const sub = dot > 0 ? fieldName.slice(dot + 1) : null;
          const word = sceneWords.includes(target) && (!sub || fieldName === 'tempo.rubato' || fieldName === 'bars.meter');
          emit(i, dot > 0 ? i + dot : colon, word ? 'field' : 'part');
          slot(i, dot > 0 ? i + dot : colon, 'field', name);
          const kit = sub !== null && instrument(parts.get(target)?.instrument)?.kind === 'kit';
          const drum = kit && lane(wordAliases[sub] ?? sub);
          if (sub !== null) {
            emit(i + dot, i + dot + 1, 'punctuation');
            emit(i + dot + 1, colon, word || drum ? 'field' : 'effect');
            if (kit) slot(i+dot+1,colon,'kit-field',target);
          }
          emit(colon, colon + 1, 'punctuation');
          const value = text.slice(colon + 1, j);
          if (target === 'chords' && sub === null) split(colon + 1, j, ',.', (l, r) => emit(l, r, 'chord'));
          else if (sub === 'words') lyric(colon + 1, j, target);
          else if (!word && sub === null && (value.startsWith('~') || !value)) {
            emit(colon + 1, j, 'idiom');
            slot(colon + 1, j, 'idiom', target);
          } else if (!word && (sub === null || drum)) split(colon + 1, j, ',', (l, r) => emit(l, r, 'pattern'));
          else emit(colon + 1, j, valueKind(value));
          line.fields.push(range(i, j));
        });
      }
    }
    // Only an actual slash in the editor has an address.
    const slash = offsets[pathAt - 1];
    if (slash != null) tokens.push({kind: 'punctuation', from: slash, to: slash + 1});
  }
  return {score, tokens, lines, symbols, slots, parts, scenes};
}

/** Highlight a buffer without parsing a performance or synthesizing audio. */
export function tokenizeScore(source) { return scan(source).tokens; }

/** Run the score checker and project its findings onto the original buffer. */
export function analyzeScore(source) {
  const {score, tokens, symbols, lines, parts, scenes} = scan(source);
  const diagnostics = [];
  const hints = new Map();
  const options = {onWarning(message, where) {
    const queue = hints.get(message) ?? [];
    queue.push(where);
    hints.set(message, queue);
  }};
  let track;
  try {
    track = parseTrack(score, options);
    const {warnings} = check(track, options);
    const fields = new Map();
    for (const scene of track.scenes) {
      const spans = scenes.get(scene.name)?.fields ?? [];
      scene.fields.forEach((field, i) => fields.set(field, spans[i]));
    }
    for (const message of warnings) {
      const hint = hints.get(message)?.shift();
      let span;
      if (hint?.reference) span = lines[hint.line]?.references.get(hint.reference)?.shift();
      else if (hint?.line != null) span = lines[hint.line]?.range;
      else if (hint?.instrumentOf) span = parts.get(hint.instrumentOf)?.instrumentRange;
      else if (hint?.field) span = fields.get(hint.field);
      else if (hint?.clip) span = fields.get(resolveScene(track, hint.scene).get(hint.clip));
      else if (hint?.part) span = parts.get(hint.part)?.parameters.get(hint.parameter);
      diagnostics.push({severity: 'warning', message, from: span?.from ?? null, to: span?.to ?? null});
    }
  } catch (error) {
    const span = track ? null : (lines[0]?.range ?? {from: 0, to: 0});
    diagnostics.push({severity: 'error', message: error.message, from: span?.from ?? null, to: span?.to ?? null});
  }
  return {score, tokens, diagnostics, symbols};
}

/** Complete the current construct; selecting a label replaces [from,to). */
export function completeScore(source, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset > source.length) throw new RangeError('Offset must be within the score buffer');
  const {slots, parts, scenes} = scan(source);
  const slot = slots.find(s => s.from <= offset && offset <= s.to);
  if (!slot) return {from: offset, to: offset, options: []};
  const options = [];
  const add = (label, detail) => options.push({label, detail});
  if (slot.kind === 'instrument') {
    for (const entry of instruments) if (entry.id !== 'emma') add(entry.id, entry.name + ' · ' + entry.family);
  }
  if (slot.kind === 'scene' || slot.kind === 'base-or-field') {
    for (const name of scenes.keys()) if (name !== slot.target) add(name, 'Scene');
  }
  if (slot.kind === 'field' || slot.kind === 'base-or-field') {
    for (const name of sceneWords) add(name, 'Scene field');
    add('bars.meter', 'Beats and unit for this scene, such as 6.8');
    add('tempo.rubato', 'Beat offsets in milliseconds after the downbeat');
    for (const [name, part] of parts) add(name, 'Part · ' + part.instrument);
  }
  if (slot.kind === 'kit-field') {
    add(kitSend, 'Reverb send for the whole kit in this scene');
    for (const [name, drum] of Object.entries(lanes))
      add(name, drum.name + (name === 'rev' ? ' · use ' + kitSend + ' for the room' : ''));
  }
  if (slot.kind === 'idiom') {
    const entry = instrument(parts.get(slot.target)?.instrument);
    const catalog = entry?.kind === 'kit' ? kitIdioms : clipIdioms;
    if (entry) for (const [name, patterns] of Object.entries(catalog)) {
      add('~' + name, entry.kind === 'kit' ? Object.keys(patterns).join(' + ') : expandIdiom(name, idiomFrame(entry)));
    }
  }
  const prefix = decodeSegment(source.slice(slot.from, offset)).toLowerCase();
  return {from: slot.from, to: slot.to, options: options.filter(option => option.label.toLowerCase().startsWith(prefix))};
}

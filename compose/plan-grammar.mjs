// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A compact grammar for plans, for constrained decoding in the browser (WebLLM / xgrammar EBNF).
// Keys come in one fixed order with no spaces, exactly as the training targets are written, so the model never
// spends tokens on whitespace or key order and can only write values the engine accepts.

import {planStyles, planInstruments, endings, planRoles, sectionRoles, harmonyMoves, leadMoves, devices, textures, meters, modes, tonics, contours, openings, moodAxes} from './plan-schema.mjs';

const lit = text => JSON.stringify(text);                      // an EBNF string literal
const key = name => lit(`"${name}":`);
const oneOf = values => '(' + values.map(v => lit(JSON.stringify(v))).join(' | ') + ')';
const list = (item, min, max) => `"[" ${item} ("," ${item}){${min - 1},${max - 1}} "]"`;

/** Fields in order; required ones always appear, optional ones may be skipped, commas only between those present. */
function fields(spec) {
  // spec: [[name, rule, required]]. Built as a chain so a comma precedes every field but the first written.
  const rules = [];
  const n = spec.length;
  // after(i): the remaining fields from i, each preceded by a comma.
  const after = i => {
    if (i >= n) return '""';
    const [name, rule, required] = spec[i];
    const field = `"," ${key(name)} ${rule}`;
    return required ? `${field} ${after(i + 1)}` : `(${field})? ${after(i + 1)}`;
  };
  // start(i): fields from i where the first written has no comma.
  const start = i => {
    if (i >= n) return '""';
    const [name, rule, required] = spec[i];
    const here = `${key(name)} ${rule} ${after(i + 1)}`;
    return required ? here : `(${here} | ${start(i + 1)})`;
  };
  rules.push(start(0));
  return `"{" ${rules[0]} "}"`;
}

const rules = {
  unit: '"-"? ("0" | "1" | "0." ([1-9] | [0-9] [1-9]))',
  share: '("0" | "1" | "0." ([1-9] | [0-9] [1-9]))',
  tempo: '[1-9] [0-9] [0-9]?',
  bars: '[1-9] [0-9]?',
  title: '"\\"" [A-Za-z0-9 \'&-]{1,40} "\\""',
  name: '"\\"" [A-Za-z] [A-Za-z0-9]{0,15} "\\""',
  why: '"\\"" [^"\\\\\\r\\n]{1,120} "\\""',
  style: oneOf(planStyles), instrument: oneOf(planInstruments), role: oneOf(planRoles), sectionRole: oneOf(sectionRoles),
  harmony: oneOf(harmonyMoves), lead: oneOf(leadMoves), device: oneOf(devices), texture: oneOf(textures), meter: oneOf(meters),
  mode: oneOf(modes), tonic: oneOf(tonics), bool: '("true" | "false")',
  drums: oneOf(['full', 'half', 'sparse', 'none']), into: oneOf(endings),
  opening: oneOf(openings), contour: oneOf(contours), rhythm: oneOf(['long', 'even', 'dotted', 'syncopated', 'running', 'lilting']),
  range: oneOf(['narrow', 'medium', 'wide'])
};
rules.styleItem = fields([['style', 'style', true], ['weight', 'share', true]]);
rules.seat = fields([['role', 'role', true], ['instrument', 'instrument', true]]);
rules.mood = fields([...moodAxes.map(axis => [axis, 'unit', true]), ['tension', 'unit', false]]);
rules.motif = fields([['contour', 'contour', false], ['rhythm', 'rhythm', false], ['range', 'range', false]]);
rules.section = fields([['name', 'name', false], ['role', 'sectionRole', true], ['bars', 'bars', true], ['energy', 'share', true],
  ['play', list('role', 1, 8), true], ['harmony', 'harmony', false], ['lead', 'lead', false], ['devices', list('device', 1, 4), false],
  ['drums', 'drums', false], ['into', 'into', false]]);
rules.sections = list('section', 1, 14);
rules.plan = fields([['title', 'title', true], ['styles', list('styleItem', 1, 3), true], ['mood', 'mood', true], ['tempo', 'tempo', true],
  ['tonic', 'tonic', true], ['mode', 'mode', true], ['meter', 'meter', true], ['swing', 'bool', false],
  ['opening', 'opening', false], ['contrast', 'share', false], ['texture', 'texture', false],
  ['band', list('seat', 1, 8), true], ['motif', 'motif', false], ['sections', 'sections', true]]);
rules.continuation = fields([['why', 'why', true], ['sections', 'sections', true]]);

/** The grammar text with `root` as the given rule. */
function grammar(rootRule) {
  return [`root ::= ${rootRule}`, ...Object.entries(rules).map(([name, body]) => `${name} ::= ${body}`)].join('\n') + '\n';
}

/** Grammar for a whole plan (compose and edit requests). */
export const planGrammar = () => grammar('plan');
/** Grammar for an Extend-mode continuation. */
export const continueGrammar = () => grammar('continuation');

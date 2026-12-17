// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {describeBuses, describeSound} from '../audio/describe.mjs';
import {spaces} from '../audio/fx.mjs';
import {patches, sectionPatch, shaperChanges} from '../audio/patches.mjs';
import {formatTrack, kitSend, parseTrack} from '../track/parse.mjs';
import {editableScene, performanceFor} from './core.mjs';

export const rooms = Object.keys(spaces);
const sends = [
  ['rev', 'Room send'], ['dly', 'Echo send'], ['grain', 'Cloud send'],
];
const effects = [
  ['tone', 'Tone', -100], ['tape', 'Tape'], ['drive', 'Drive'], ['swell', 'Swell'],
  ['double', 'Double'], ['cho', 'Chorus'], ['rotary', 'Rotary'], ['wow', 'Tape drift'],
  ['comp', 'Compressor'], ['lift', 'Multiband'], ['fla', 'Flanger'], ['pha', 'Phaser'],
];

function physical(patch) {
  const free = ['free', 'harp', 'octave'].includes(patch.reed);
  return [
    ['pick', 'Pluck point', 3, patch.pick ?? .18],
    ['palm', 'Palm mute', 0, patch.palm ?? 0],
    ['pressure', patch.bow ? 'Bow pressure' : 'Air pressure', 0, patch.pressure ?? (free ? .54 : .53)],
    ['body', 'Resonance', 0, patch.resonance ?? .5],
    ['action', 'Key action', 0, patch.action ?? 0],
    ['warp', 'Attack warp', 0, patch.warp ?? 0],
    ['fmx', 'FM index', 0, (patch.pairs?.[0]?.index ?? 0) / 5],
  ];
}

function partAt(p, {section, part}) {
  const seat = p.parts.find(v => v.id === part && !v.hidden);
  if (!seat || !Number.isInteger(section) || !p.sections[section])
    throw new RangeError('Select a part and one scene to edit its sound.');
  return seat;
}

// The first slider follows the start of the selected occurrence. A part
// sweep can be well underway by then, so read the same curve as the mixer.
export function sceneSound(p, scope) {
  const seat = partAt(p, scope);
  const scene = p.sections[scope.section];
  const own = scene.params[seat.id] ?? {};
  const fx = describeSound(p)[seat.index][scope.section];
  const room = describeBuses(p.track).space.type;
  const custom = p.track.space.some(param => param.args.length && param.name !== 'type');
  const controls = [];
  function add(group, [word, label, min = 0, fallback], vowels) {
    const sweep = fallback === undefined;
    if (!sweep && !shaperChanges(seat.inst, word)) return;
    const max = word === 'pick' ? 50 : 100;
    const value = own[word]?.[0] ?? seat.params.get(word)?.[0];
    const amount = value == null ? fallback * 100 : Number(String(value).split('~')[0]);
    const steps = sweep ? (fx[word] ?? [0, 0]) : [amount];
    const [start, end = start] = steps.map(n => Math.round(Math.max(min,Math.min(max,Number.isFinite(n) ? n : 0))));
    const control = {word,label,group,start,end,min,max,sweep,override:Object.hasOwn(own,word)};
    if (vowels) control.vowels = vowels;
    controls.push(control);
  }
  for (const row of sends) add('Sends',row);
  for (const row of physical(patches[seat.inst])) add('Instrument',row);
  if (patches[seat.inst]?.singing) {
    const voice = sectionPatch(seat, scene);
    if (voice.vowels.length > 1 && voice.glide !== 0)
      add('Instrument', ['melisma', 'Vowel on slurs', 0, 0], voice.vowels);
  }
  for (const row of effects) add('Effects',row);
  return {room,custom,controls};
}

// A preset owns all the room parameters. It never changes a part's send,
// another bus, or the patch. The editor saves the prior room with Undo.
export function applyRoom(text, name) {
  if (!rooms.includes(name)) throw new RangeError('Choose a room preset.');
  const {track} = performanceFor(text);
  track.space = [{name, args:[]}];
  return formatTrack(track);
}

// null clears the scene override, including one inherited from a base
// scene. Written automation is local to one occurrence in the form.
export function applySound(text, scope, word, values) {
  return applySettings(text, scope, [{word, values}]);
}

// A group of settings belongs to the same occurrence. Expand inherited
// scenes once, with the same bounds and lane names as the sliders.
export function applySettings(text, scope, settings, performance) {
  const p = performance ?? performanceFor(text);
  // Editing a scene changes its field list and sometimes the form. Keep
  // the caller’s performance intact when validating several saved takes.
  const track = performance ? parseTrack(text) : p.track;
  const seat = partAt(p, scope);
  const {controls} = sceneSound(p, scope);
  let scene;
  for (const {word, values} of settings) {
    const control = controls.find(c => c.word === word);
    if (!control) throw new RangeError('Choose a control for this instrument.');
    if (values !== null && (!Array.isArray(values) || !values.length ||
        values.length > (control.sweep ? 2 : 1) ||
        ![...values].every(n => Number.isInteger(n) && n >= control.min && n <= control.max)))
      throw new RangeError('Use whole steps in the range shown for this control.');
    const sub = seat.kind === 'kit' && word === 'rev' ? kitSend : word;
    const old = p.sections[scope.section].params[seat.id]?.[word];
    const value = values === null ? '.' : [values.join('~'), ...(old?.slice(1) ?? [])].join('_');
    if (value === (old?.join('_') ?? '.')) continue;
    scene ??= editableScene(track,scope.section);
    const prior = scene.fields.findLast(f => f.target === seat.id && f.sub === sub);
    if (prior) prior.value = value;
    else scene.fields.push({target:seat.id, sub, value});
  }
  return scene ? formatTrack(track) : text;
}

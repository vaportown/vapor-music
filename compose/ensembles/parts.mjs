// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from '../../track/table.mjs';
import {instrument} from '../../track/catalog.mjs';
import {formatTrack, parseTrack, version} from '../../track/parse.mjs';
import {writeScenes} from '../scenes.mjs';
import {joinBars} from '../write.mjs';

// A player can be a melody in one tradition and part of the pulse in another.
// Keep its role beside the register and attack used by this band.
export function ensemble({
  name, about, meter = [4, 4], tempo, tonics, mode, band, space, echo, tuning,
  chords, bridge, human = 18, master = 'glue18.ceil-2', swing, shuffle,
  form = 'band', groove, bass = 'roots', comp = 'push', lead = 'line', write
}) {
  const seats = Object.entries(band).map(([id, [, ...inst]]) => ({id, inst}));
  const roles = Object.fromEntries(Object.entries(band).map(([id, [role]]) => [id, role]));
  // In a blend the rhythm section can accompany another band's tune, so
  // give the general writer a pulse and a vocabulary of chord changes too.
  const drums = groove ? {idioms: [groove], layers: ['sh'], ghost: .12, open: .1,
    push: .1, rolls: 0, fill: 'perc', loose: .6} : null;
  return {
    style: {name, about, meter, tempo, modes: [mode], tonics, space, echo, human, master, swing, shuffle, seats, chords, bridge},
    dna: {form, roles, drums, tuning, bass: [bass], comp: [comp], arp: ['broken', 'up'],
      pad: 'hold', lead: {kind: lead, colourful: .45, glide: .05}, harmony: {kind: 'loop', ext: 1}},
    write
  };
}

export const section = (name, bars, chords, parts, energy = 100) => ({name, bars, chords, parts, energy});

// Two independent choices inside a phrase allow its answer to change on
// the return without losing the call. Keep notes and articulations together.
export const line = (...bars) => 'K' + joinBars(bars.flatMap(b => b.split(',')));
export const kit = (id, lanes) => Object.fromEntries(Object.entries(lanes).map(([lane, pattern]) => [id + '.' + lane, pattern]));
export const pair = (r, ...options) => r.pick(options);

export function repertory(entries) {
  const project = key => table(Object.fromEntries(Object.entries(entries).map(([name, value]) => [name, value[key]])));
  return {palettes: project('style'), parts: project('dna'), ensembles: table(entries)};
}

// Use the general composer for requested changes of ensemble, meter or form.
// A longer performance can revisit a whole phrase. Never cut a cadence in half.
export function performEnsemble(p, group) {
  if (!group || p.planned || p.blend.length !== 1 || p.formHint
    || p.band.some(s => s.named && !p.rhythm.seats.some(v => v.id === s.id && v.inst.includes(s.inst)))
    || p.meter.join('/') !== p.rhythm.meter.join('/') || p.band.length !== p.rhythm.seats.length)
    return null;
  const all = group.write(p.r.fork(983), p);
  const n = all.length;
  const sections = p.length < .85
    ? [...all.slice(0, Math.max(2, Math.floor((n - 1) * p.length))), all.at(-1)]
    : p.length > 1.15 ? [...all.slice(0, -1), ...all.slice(1, 1 + Math.min(n - 2, Math.round(n * (p.length - 1)))), all.at(-1)] : all;
  const unique = [...new Set(sections)];
  const scenes = unique.map(({name, chords, bars, energy, parts}) => {
    const fields = new Map([['chords', chords], ['bars', String(bars)]]);
    if (energy !== 100) fields.set('energy', String(energy));
    for (const [key, value] of Object.entries(parts)) {
      // A named tempo, including one supplied by the outgoing deck,
      // takes precedence over the ensemble's written tempo changes.
      if (p.fixedTempo && (key === 'tempo' || key === 'tempo.rubato')) continue;
      if (value != null && value !== '.') fields.set(key, String(value));
    }
    return {name, fields};
  });
  const drums = p.band.filter(s => instrument(s.inst.split('.')[0])?.kind === 'kit').map(s => s.id);
  const lines = ['v' + version + '.' + p.title.replace(/[^A-Za-z0-9]+/g, '-'), 'key=' + p.keyText,
    'tempo=' + p.tempo, 'meter=' + p.meter.join('.'), 'human=' + p.human, 'seed=' + p.seed, 'space=' + p.space];
  for (const word of ['swing', 'shuffle', 'echo', 'master']) if (p[word]) lines.push(word + '=' + p[word]);
  // The offsets belong to a particular intonation of this mode. They
  // follow its tonic, and a request for another scale leaves them out.
  const tuning = p.key.scale === p.rhythm.modes[0] ? p.rd.tuning : null;
  const seat = s => s.id + ':' + s.inst + (tuning && !drums.includes(s.id) ? '.tune=' + tuning.join('_') : '');
  lines.push(...p.band.map(seat), ...writeScenes(scenes, [], drums),
    'form=' + sections.map(s => s.name).join('.'));
  return {text: formatTrack(parseTrack(lines.join('/'))), sections};
}

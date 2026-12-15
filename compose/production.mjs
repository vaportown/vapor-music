// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {listeningSet} from '../examples/listening.mjs';
import {instrument} from '../track/catalog.mjs';
import {formatTrack, parseParams, parseTrack, resolveScene} from '../track/parse.mjs';
import {generate} from './generate.mjs';

// Composer roles and the player carrying that part in the published mix.
// Read sound design from the score itself so a mix revision travels with it.
const seats = {
  trap: {drums: 'boot', keys: 'cut', vox: 'lace'},
  dnb: {bell: 'pulse'},
  romantic: {waves: 'left', second: 'inner'},
  ambient: {glass: 'halo'},
  club: {top: 'lead', vox: 'lick'},
  disco: {strings: 'lead', clav: 'gtr', keys: 'clav'},
  citypop: {top: 'gtr'},
  chiptune: {echo: 'two'},
  reggae: {lead: 'reed', horns: 'horn'},
  rock: {gtr: 'left', gtr2: 'right'},
  jazz: {horn: 'guitar'},
  funk: {clav: 'keys'},
  latin: {horn: 'flute'},
  afro: {gtr: 'pluck', gtr2: 'keys'},
  folk: {gtr: 'thumb', tune: 'line'},
  celtic: {fiddle: 'flute', whistle: 'harp'},
  gamelan: {one: 'left', two: 'right', tune: 'center'},
};

// Preserve the written voicing and scale degrees when the instrument changes.
// In particular, a lead written in key degrees can move to a chord instrument.
function seat(part, voice, followRegister = false) {
  const from = instrument(part.inst),
    to = instrument(voice.inst);
  if (from.kind !== to.kind) return;
  const written = new Set(['frame', 'vo', 'n']);
  if (!followRegister) {
    written.add('reg');
    written.add('oct');
  }
  const params = part.params.filter((p) => written.has(p.name));
  const has = (word) => params.some((p) => p.name === word);
  if (from.frame !== to.frame && !has('frame')) params.push({name: 'frame', args: [from.frame]});
  if (!followRegister && from.center !== to.center && !has('reg'))
    params.push({name: 'reg', args: [String(from.center)]});
  part.inst = voice.inst;
  part.params = [...params, ...voice.params.filter((p) => !written.has(p.name))];
}

// Keep the written harmony and form. Use chord degrees for new lines so
// the rhythm works across keys. Clear answers when a scene inherits a rest.
function arrange(track, style, mix) {
  const players = new Map(mix.parts.map((p) => [p.id, p]));
  const layers = {
    trap: ['pick', 'zip', 'pin'],
    dnb: ['low', 'breaks'],
    industrial: ['steel', 'vent'],
    club: ['keys', 'palm', 'hand'],
    citypop: ['pad'],
    reggae: ['swell'],
    dub: ['aux'],
  }[style];
  for (const id of layers ?? []) {
    if (!track.parts.some((p) => p.id === id)) track.parts.push(players.get(id));
  }
  if (['club', 'industrial'].includes(style)) {
    // A filter sweep on an inherited arpeggio can bring the high clicks back.
    track.parts = track.parts.filter((p) => p.id !== 'arp');
    for (const scene of track.scenes) scene.fields = scene.fields.filter((f) => f.target !== 'arp');
  }
  if (['club', 'disco', 'citypop'].includes(style)) track.swing = mix.swing;
  if (style === 'citypop') track.tempo -= 6;
  const pattern = (scene, lane) => resolveScene(mix, scene).get(lane).value;
  for (const scene of track.scenes) {
    const sounding = resolveScene(track, scene.name);
    const clip = (id) => sounding.get(id)?.value;
    const write = (target, sub, value) => {
      const old = scene.fields.find((f) => f.target === target && f.sub === sub);
      if (old) old.value = value;
      else scene.fields.push({target, sub, value});
    };
    const peak = Number(clip('energy')) >= 91;
    const bass = clip('bass');
    const groove = bass && bass !== '.';
    if (style === 'trap') {
      // The three parts share one sixteenth grid. Each active step has one owner.
      write('pick', null, peak ? 'V..1...3.....1...,..2...1...3.....' : '.');
      write('zip', null, peak ? 'V...3.....2...3..,....3.......1.3.' : '.');
      write('pin', null, peak ? 'V....2...1.....2.,...1...3...2....' : '.');
      if (clip('keys')) write('keys', 'vol', peak ? '-8' : '-1');
    } else if (style === 'dnb') {
      write('low', null, bass || '.');
      write('breaks', 's', groove ? '...2...3..4....2,.......3..4..3..' : '.');
      write('breaks', 'h', peak ? '..5..3.5..7..34.,..6..4.6..7..4r.' : '.');
    } else if (style === 'industrial') {
      // Clear both explicit percussion and the rim built into the kit idiom.
      if (clip('drums') || clip('drums.cb') || clip('drums.r')) {
        write('drums', 'cb', '.');
        write('drums', 'r', '.');
      }
      write('steel', 'lt', groove ? pattern(peak ? 'Drive' : 'Press', 'steel.lt') : '.');
      write('vent', 'o', pattern(peak && groove ? 'Drive' : 'Pulse', 'vent.o'));
      write('vent', 'lp', peak ? '5400' : '780~3700');
      if (clip('reply')) write('reply', 'vol', peak ? '-4' : '-6');
    } else if (style === 'club') {
      // Hold the kick steady, shift the clap, and answer the bass on congas.
      if (clip('vox')) write('vox', 'vol', '-10');
      if (groove) {
        write('drums', 'k', pattern('Room', 'drums.k'));
        for (const lane of ['c', 'r']) write('drums', lane, '.');
        const pickup = track.seed % 2 ? '..1--.1....5--..' : '..1--.1....3--5.';
        write('bass', null, (peak ? '..1--..g1..5--.3.,' : '..1--..5..3--.5.,') + pickup);
      }
      write('keys', null, groove ? '...x--....x-....,......x--..o..x-' : '..x-----,.....x--');
      write('palm', 'c', groove ? pattern('Room', 'palm.c') : '.');
      for (const lane of ['cgh', 'cgl']) write('hand', lane, groove ? pattern('Room', 'hand.' + lane) : '.');
    } else if (style === 'disco' && groove) {
      for (const lane of ['k', 'o', 'c']) write('drums', lane, pattern('Intro', 'drums.' + lane));
      write('drums', 'cb', '.');
      write('clav', null, pattern(peak ? 'Chorus' : 'Intro', 'gtr'));
      if (peak) write('bass', null, pattern('Intro', 'bass'));
    } else if (style === 'reggae') {
      write('swell', null, peak ? 'x,..x-' : '.');
      if (groove) write('drums', 'hi', '-3');
      if (groove && clip('organ')) write('organ', null, '.o.x.o.x.o.x..x.,.o.x..x..o.x.o.x');
    } else if (style === 'citypop') {
      write('pad', null, peak || !groove ? 'x' : '.');
      if (clip('lead')) {
        write('lead', 'reg', '60');
        write('lead', 'vol', '1');
      }
      if (groove) {
        write('keys', null, 'x-----...x----..,x--------..o--..');
        if (clip('gtr') && clip('gtr') !== '.') write('gtr', null, 'V.,......3--.2--1-.');
        if (clip('top')) write('top', 'vol', '-9');
      }
    } else if (style === 'dub') {
      write('aux', 's', groove ? '.*3,...........5....' : '.');
      if (clip('skank')) write('skank', 'dly', groove ? '14~48' : '39~112');
    }
    // Use the end of the phrase for contrast instead of an automatic drum roll.
    if (scene.fields.some((f) => f.target === 'into' && f.value.startsWith('build')))
      write('into', null, ['club', 'techno', 'dnb', 'hyperpop', 'industrial'].includes(style) ? 'cut' : '.');
  }
}

/** Write a fresh instrumental draft in the selected library arrangement's palette. */
export function produce({style, seed = 1} = {}) {
  const song = listeningSet.find((d) => d.source.style === style);
  if (!song) throw new RangeError('Choose a library style');
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Use a whole-number seed between 0 and 4294967295');
  const track = parseTrack(generate({style, seed, instrumental: true}));
  const mix = parseTrack(song.a);
  for (const bus of ['space', 'echo', 'cloud', 'master']) track[bus] = mix[bus];
  for (const part of track.parts) {
    const id = seats[style]?.[part.id] ?? part.id;
    const voice = mix.parts.find((p) => p.id === id);
    if (voice) {
      // The low industrial riff, horn section, and guitar voicings depend
      // on the range written for their new instruments.
      seat(part, voice, ['industrial', 'reggae', 'disco', 'citypop', 'club'].includes(style));
    } else if (['glasspluck', 'bell', 'celestial', 'musicbox', 'glock'].includes(part.inst))
      seat(part, {inst: 'sinepluck', params: parseParams('lp3500.rev28.gate73.vol-3')});
  }
  arrange(track, style, mix);
  return formatTrack(track);
}

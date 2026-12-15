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
  club: {top: 'lead'},
  chiptune: {echo: 'two'},
  reggae: {lead: 'line'},
  rock: {gtr: 'left', gtr2: 'right'},
  jazz: {horn: 'guitar'},
  funk: {clav: 'keys'},
  latin: {horn: 'flute'},
  afro: {gtr: 'pluck', gtr2: 'keys'},
  folk: {gtr: 'thumb', tune: 'line'},
  celtic: {fiddle: 'flute', whistle: 'harp'},
  gamelan: {one: 'left', two: 'right', tune: 'center'},
};

// Keep the composer's register, voicing and interpretation of scale degrees.
// In particular, a lead written in key degrees can move to a chord instrument.
function seat(part, voice) {
  const from = instrument(part.inst),
    to = instrument(voice.inst);
  if (from.kind !== to.kind) return;
  const written = new Set(['reg', 'oct', 'frame', 'vo', 'n']);
  const params = part.params.filter((p) => written.has(p.name));
  const has = (word) => params.some((p) => p.name === word);
  if (from.frame !== to.frame && !has('frame')) params.push({name: 'frame', args: [from.frame]});
  if (from.center !== to.center && !has('reg')) params.push({name: 'reg', args: [String(from.center)]});
  part.inst = voice.inst;
  part.params = [...params, ...voice.params.filter((p) => !written.has(p.name))];
}

// Use a second player for the answers, leaving the generated harmony, melody
// and bass in place. Scene overrides must also clear an inherited answer.
function arrange(track, style, mix) {
  const players = new Map(mix.parts.map((p) => [p.id, p]));
  const layers = {
    trap: ['pick', 'zip', 'pin'],
    dnb: ['low', 'breaks'],
    industrial: ['steel'],
    dub: ['aux'],
  }[style];
  for (const id of layers ?? []) track.parts.push(players.get(id));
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
      write('steel', 'mt', groove ? '......5....7....,...7..6...5...7.' : '.');
      write('steel', 'ring', peak ? '76_710~230' : '51_254~698');
      if (clip('arp')) write('arp', 'vol', peak ? '-12' : '-6');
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
      seat(part, voice);
      // Industrial uses the upper bass as its lead. Keep the written key
      // degrees, but bring the riff down into the distorted bass register.
      if (style === 'industrial' && part.id === 'lead')
        part.params = part.params
          .filter((p) => !['oct', 'reg'].includes(p.name))
          .concat(voice.params.filter((p) => p.name === 'reg'));
    } else if (['glasspluck', 'bell', 'celestial', 'musicbox', 'glock'].includes(part.inst))
      seat(part, {inst: 'sinepluck', params: parseParams('lp3500.rev28.gate73.vol-3')});
  }
  arrange(track, style, mix);
  return formatTrack(track);
}

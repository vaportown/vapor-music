// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {listeningSet} from '../examples/listening.mjs';
import {instrument} from '../track/catalog.mjs';
import {readClip, splitBars} from '../track/clips.mjs';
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
  afro: {gtr: 'pluck', gtr2: 'keys', organ: 'pad'},
  folk: {gtr: 'thumb', tune: 'line'},
  celtic: {whistle: 'flute'},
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

// Answer a written line once per bar in its longest rest. Use the
// original grid to protect held notes, including beats split into triplets.
function answer(line, seed, shapes, minimum = 3) {
  if (!line || line === '.' || line.startsWith('~')) return '.';
  const {bars} = readClip(line);
  const replies = bars.map((bar, index) => {
    const free = Array(16).fill(true);
    for (const step of bar) {
      if (!step.rest) free.fill(false, Math.floor(16 * step.at), Math.ceil(16 * (step.at + step.span)));
    }
    let end = 0, length = 0, run = 0;
    for (let i = 0; i < free.length; i++) {
      run = free[i] ? run + 1 : 0;
      if (run >= length) { length = run; end = i + 1; }
    }
    if (length < minimum) return '.';
    const [first, last] = shapes[(seed + index) % shapes.length];
    const reply = Array(16).fill('.');
    const start = end - Math.min(7, length);
    reply.fill('-', start, end);
    reply[start] = first;
    if (length >= 5) reply[end - 3] = last;
    return reply.join('');
  });
  return replies.every(bar => bar === '.') ? '.' : 'V' + replies.join(',');
}

// Keep the written ornaments and alternate players every two bars.
function trade(line, first) {
  const frame = /^[KRV]/.test(line) ? line[0] : '';
  const bars = splitBars(line.slice(frame.length));
  return frame + bars.map((bar, i) => (i % 4 < 2) === first ? bar : '.').join(',');
}

// Keep the written harmony and form. Use chord degrees for new lines so
// the rhythm works across keys. Clear answers when a scene inherits a rest.
function arrange(track, style, mix, amapiano) {
  const players = new Map(mix.parts.map((p) => [p.id, p]));
  const layers = {
    trap: ['pick', 'zip', 'pin'],
    dnb: ['low', 'breaks'],
    industrial: ['steel', 'vent'],
    club: ['keys', 'palm', 'hand'],
    citypop: ['pad'],
    reggae: ['swell'],
    dub: ['aux'],
    bossa: ['thumb'],
    latin: ['guitar'],
    rock: ['pick', 'answer'],
    shoegaze: ['haze', 'halo'],
    folk: ['bow', 'viola'],
    celtic: ['drone'],
    cinematic: ['celli', 'violas', 'violins'],
    afro: amapiano ? ['pluck', 'bows'] : [],
  }[style];
  for (const id of layers ?? []) {
    if (!track.parts.some((p) => p.id === id)) track.parts.push(players.get(id));
  }
  if (style === 'celtic' && !track.parts.some(p => p.id === 'whistle') && track.scenes.some(s => s.name === 'A2'))
    track.parts.push({...players.get('flute'), id: 'whistle'});
  if (['club', 'industrial'].includes(style)) {
    // A filter sweep on an inherited arpeggio can bring the high clicks back.
    track.parts = track.parts.filter((p) => p.id !== 'arp');
    for (const scene of track.scenes) scene.fields = scene.fields.filter((f) => f.target !== 'arp');
  }
  if (amapiano || ['club', 'disco', 'citypop'].includes(style)) track.swing = mix.swing;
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
    } else if (style === 'bossa') {
      write('thumb', null, groove ? pattern(peak ? 'Chorus' : 'Verse', 'thumb') : '.');
      if (groove) {
        write('gtr', null, pattern(peak ? 'Chorus' : 'Verse', 'gtr'));
        write('thumb', 'vol', peak ? '-5' : '-7');
      }
    } else if (style === 'latin') {
      // The Latin jazz head can run straight through the solo. Answer
      // the piano in the opening bars before the soloist enters.
      const line = clip('horn') ?? clip('piano');
      write('guitar', null, groove ? answer(line, track.seed, [['2+3', '4'], ['3', '1+3']], 2) : '.');
    } else if (style === 'rock') {
      const verse = groove && !peak;
      write('pick', null, verse ? pattern('Verse', 'pick') : '.');
      write('answer', null, verse ? answer(clip('lead'), track.seed, [['2', 'p3'], ['3', 'p1']]) : '.');
      if (groove) {
        write('gtr', 'vol', peak ? '0' : '-7');
        write('gtr', 'lp', peak ? '5000' : '1400~2900');
      }
    } else if (style === 'shoegaze') {
      write('haze', null, groove && scene.name !== 'Bridge' ? pattern(peak ? 'Chorus' : 'Verse', 'haze') : '.');
      write('halo', null, peak ? pattern('Chorus', 'halo') : '.');
      if (groove) {
        write('wall', null, pattern(peak ? 'Chorus' : 'Verse', 'wall'));
        write('wall', 'vol', peak ? '0' : '-4');
        write('haze', 'lp', peak ? '5100' : '2200~4200');
      }
    } else if (style === 'folk') {
      write('bow', null, groove ? answer(clip('tune'), track.seed, [['2', '1'], ['1', '2']]) : '.');
      write('viola', null, peak ? 'V.,..3---2-,1-----..,....2---' : '.');
      if (groove) write('gtr', null, pattern(peak ? 'Orchard' : 'Verse', 'thumb'));
    } else if (style === 'celtic') {
      const tune = clip('fiddle');
      if (!clip('drone') && tune) write('drone', null, 'K1+5---,1---5---,1+5---,1-----..');
      if (tune && ['A2', 'B2'].includes(scene.name)) {
        write('fiddle', null, trade(tune, scene.name === 'B2'));
        write('whistle', null, trade(tune, scene.name === 'A2'));
        write('whistle', 'vol', '-1');
      }
    } else if (style === 'cinematic') {
      const motion = clip('low') && clip('low') !== '.';
      write('celli', null, motion ? (peak ? 'V1-2-3-2-,1---3-2-' : 'V1-----2-,3---2---') : '.');
      write('violas', null, motion ? 'V....2---,3---2---,1-------,..2---3-' : '.');
      write('violins', null, peak ? 'V3-----2-,1---2-3-,2-----1-,3-------' : '.');
      if (peak) {
        write('violins', 'reg', '71');
        write('violins', 'vol', scene.name === 'Climax' ? '0~-2' : '-8~-2');
      }
      write('strings', 'vol', motion ? peak ? '-3' : '-7~-3' : '-9');
      if (clip('ost')) write('ost', 'vol', peak ? '-7' : '-4');
    } else if (amapiano) {
      write('pluck', null, groove ? answer(clip('horn'), track.seed, [['2', '3'], ['3', '2+3']]) : '.');
      write('bows', null, peak ? 'V1------2,3-----2-,1---2---,3-----..' : '.');
      if (groove) write('drums', 'sh', pattern('Step', 'drums.sh'));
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
  // The Afro recipe can write highlife, Afrobeat, or Amapiano. Only the
  // last uses piano voicings in the guitar seat and a sliding bass line.
  const amapiano = style === 'afro' && track.scenes.some(s => resolveScene(track, s.name).get('drums')?.value === '~amapiano');
  const roles = amapiano ? {gtr: 'keys', organ: 'pad', horn: 'reed', second: 'top'} : seats[style];
  for (const part of track.parts) {
    if (style === 'afro' && !amapiano && part.id === 'bass') continue;
    const id = roles?.[part.id] ?? part.id;
    const voice = mix.parts.find((p) => p.id === id);
    if (voice) {
      // The low industrial riff, horn section, and guitar voicings depend
      // on the range written for their new instruments.
      seat(part, voice, amapiano || ['industrial', 'reggae', 'disco', 'citypop', 'club'].includes(style));
    } else if (['glasspluck', 'bell', 'celestial', 'musicbox', 'glock'].includes(part.inst))
      seat(part, {inst: 'sinepluck', params: parseParams('lp3500.rev28.gate73.vol-3')});
  }
  arrange(track, style, mix, amapiano);
  return formatTrack(track);
}

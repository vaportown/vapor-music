// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {listeningSet} from '../examples/listening.mjs';
import {instrument} from '../track/catalog.mjs';
import {readClip, splitBars} from '../track/clips.mjs';
import {mod, parseChord} from '../track/theory.mjs';
import {formatParams, formatTrack, parseParams, parseTrack, resolveScene} from '../track/parse.mjs';
import {baseOf, pitchToken} from './counterpoint.mjs';
import {ensembles} from './ensembles/index.mjs';
import {fitPlayers} from './register.mjs';
import {generate} from './generate.mjs';
import {sectionStrength} from './compose.mjs';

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
  chiptune: {arp: 'two'},
  reggae: {lead: 'reed', horns: 'horn'},
  rock: {gtr: 'left', gtr2: 'right'},
  jazz: {horn: 'guitar'},
  funk: {clav: 'keys'},
  latin: {horn: 'flute'},
  folk: {gtr: 'thumb', tune: 'line', pick: 'treble', drone: 'air'},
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

// Play thirds on the upper strings, leaving the low register to the
// bass. The guitar can answer a held piano note but skips its attack.
function salsaGuitar(track, clip) {
  const tune = clip('horn');
  if (!tune || tune === '.') return '.';
  const piano = readClip(clip('piano')).bars;
  const changes = clip('chords').split(',').map(c => parseChord(c, track.key));
  const part = track.parts.find(p => p.id === 'guitar');
  const base = baseOf(part.inst + '.' + formatParams(part.params), track.key);
  const name = midi => pitchToken(midi, base, track.key);
  const bars = readClip(tune).bars.map((bar, i) => {
    const keys = piano[i % piano.length];
    const free = at => !bar.some(n => !n.rest && n.at <= at / 8 && n.at + n.span > at / 8)
      && !keys.some(n => !n.rest && !n.hold && n.at === at / 8);
    const slots = (i % 2 ? [0, 4, 2, 6] : [3, 5, 1, 6]).filter(free);
    if (!slots.length) return '.';
    const reply = Array(8).fill('.');
    for (const [j, at] of slots.slice(0, 2).entries()) {
      // Beat four belongs to the next harmony, as in the bass.
      const {root, tones} = changes[(i + (at === 6 ? 1 : 0)) % changes.length];
      const lower = (track.seed + i + j) % 2 ? 1 : 3;
      const low = 55 + mod(root + tones[lower] - 55, 12);
      const high = low + tones[lower + 2] - tones[lower];
      reply[at] = j ? 'v074' + name(high)
        : 'v082' + name(low) + '+v093' + name(high);
    }
    return reply.join('');
  });
  return bars.every(b => b === '.') ? '.' : 'K' + bars.join(',');
}

// Keep the written ornaments and alternate players every two bars.
function trade(line, first) {
  const frame = /^[KRV]/.test(line) ? line[0] : '';
  const bars = splitBars(line.slice(frame.length));
  return frame + bars.map((bar, i) => (i % 4 < 2) === first ? bar : '.').join(',');
}

const replacesArp = style => style === 'club' || style === 'industrial';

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
    bossa: ['thumb'],
    latin: ['guitar'],
    rock: ['pick', 'answer'],
    shoegaze: ['haze', 'halo'],
    folk: ['bow', 'viola'],
    celtic: ['drone'],
    cinematic: ['celli', 'violas', 'violins'],
  }[style];
  for (const id of layers ?? []) {
    if (!track.parts.some((p) => p.id === id)) track.parts.push(players.get(id));
  }
  if (style === 'celtic' && !track.parts.some(p => p.id === 'whistle') && track.scenes.some(s => s.name === 'A2'))
    track.parts.push({...players.get('flute'), id: 'whistle'});
  if (replacesArp(style)) {
    // A filter sweep on an inherited arpeggio can bring the high clicks back.
    track.parts = track.parts.filter((p) => p.id !== 'arp');
    for (const scene of track.scenes) scene.fields = scene.fields.filter((f) => f.target !== 'arp');
  }
  if (['club', 'disco', 'citypop'].includes(style)) track.swing = mix.swing;
  if (style === 'citypop') track.tempo -= 6;
  // Only the unpitched kit lanes transfer literally across keys.
  const pattern = (scene, lane) => resolveScene(mix, scene).get(lane).value;
  // An inherited scene must hear its own response, including a rest
  // after a sax break. Save the composed guitar parts before writing any.
  const plucks = style === 'amapiano' && new Map(track.scenes.map(s =>
    [s, resolveScene(track, s.name).get('pluck')?.value]));
  for (const scene of track.scenes) {
    const sounding = resolveScene(track, scene.name);
    const clip = (id) => sounding.get(id)?.value;
    const write = (target, sub, value) => {
      const old = scene.fields.find((f) => f.target === target && f.sub === sub);
      if (old) old.value = value;
      else scene.fields.push({target, sub, value});
    };
    // The extra players enter at .8 in the form, whatever strength the
    // composer writes for that point on the dynamic curve.
    const peak = Number(clip('energy')) >= sectionStrength(.8);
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
    } else if (style === 'disco') {
      if (groove) {
        // Take both hat lanes from one player. The handclaps have their own seat in the study.
        for (const lane of ['k', 'h', 'o']) write('drums', lane, pattern('Chorus', 'drums.' + lane));
        write('drums', 'c', pattern('Intro', 'claps.c'));
        write('drums', 'cb', '.');
        write('clav', 'vol', '-2');
        write('clav', null, peak
          ? 'V.ov088D...v082D-.o.v094Uv072D...,..v086D-.o.v073U.v080U.ov085D...'
          : 'V..v084D...v077D-...v089U....,..v086D-.o.v073U....v079D...');
        if (peak) write('bass', null, 'Rv1031--v087u1.v0745-.v0957-v0755..v0803-v066bn1,v0981--v084u1..v0775v083p6v0941--g1.v0725v0783.');
      }
    } else if (style === 'reggae') {
      write('swell', null, peak ? 'x,..x-' : '.');
      if (groove) write('drums', 'hi', '-3');
      if (groove && clip('organ')) write('organ', null, '.o.x.o.x.o.x..x.,.o.x..x..o.x.o.x');
    } else if (style === 'citypop') {
      write('pad', null, peak || !groove ? 'x' : '.');
      if (clip('drums') && clip('drums') !== '.') {
        for (const lane of ['h', 'o']) write('drums', lane, pattern('Skyline', 'air.' + lane));
      }
      if (clip('lead')) {
        write('lead', 'reg', '60');
        write('lead', 'vol', '1');
      }
      if (groove) {
        write('keys', null, 'x-----...x----..,x--------..o--..');
        if (clip('gtr') && clip('gtr') !== '.') write('gtr', null, 'V.,......3--.2--1-.');
        if (clip('top')) {
          write('top', 'vol', '-9');
          write('top', 'reg', '60');
        }
      }
    } else if (style === 'bossa') {
      // Keep one low string under the moving hand even when the study
      // uses written pitches in a different key.
      write('thumb', 'reg', '55');
      const thumb = peak ? 'R1---gd5-..,1-......,1---gd5--.,1---....' : 'R1---d5---,1---gd5--.,1---....,1---..n1-';
      write('thumb', null, groove ? thumb : '.');
      if (groove) {
        write('gtr', null, peak
          ? 'VD-.2+e083-.1+2-,.3-..D-g2+3,1+2.3D-.2+3.,.2+3-.D-.2'
          : 'VD-.2+3-.1+2-,.1+2-.Dv0762+3-.,D-.2+3-.1+2-,.2+3-.D-..');
        write('thumb', 'vol', peak ? '-5' : '-7');
      }
    } else if (style === 'latin') {
      write('guitar', null, groove ? salsaGuitar(track, clip) : '.');
    } else if (style === 'rock') {
      const verse = groove && !peak;
      if (clip('lead')) write('lead', 'reg', '64');
      write('pick', null, verse
        ? 'Vv096e041+v0823---.v064q1v0792-v0913---.v0572v0741-,v0911+v078l053-------..v0722-v084p3-..'
        : '.');
      write('answer', null, verse ? answer(clip('lead'), track.seed, [['2', 'p3'], ['3', 'p1']]) : '.');
      if (groove) {
        write('gtr', 'vol', peak ? '0' : '-7');
        write('gtr', 'lp', peak ? '5000' : '1400~2900');
      }
    } else if (style === 'shoegaze') {
      write('halo', 'vo', 'close');
      write('haze', 'vo', 'close');
      const swell = peak
        ? 'Vv090e151+v0783+v0864-----v0742+v0884---------,v085e162+v0914------..v0751+v0833------'
        : 'Vv081e121+v0864------..v0742+v0803------,..v0672+v0824-----v0741+v0793-------';
      write('haze', null, groove && scene.name !== 'Bridge' ? swell : '.');
      // A violin bottoms out at G3. Raise phrases that reach below the tonic.
      const lead = clip('lead');
      if (lead) write('lead', 'reg', lead.includes('d') ? '70' : '65');
      write('halo', null, peak ? 'Vv0722+v0844-------,..v0743-v0814---,v0732+v0854-------,v0773---..v0604-' : '.');
      if (groove) {
        write('wall', null, peak
          ? 'Vv099D-----v076U-v090D-----v079U-,v096D------v068Uv087D---v082D---'
          : 'Vv090D------..v068U----..,v087D---------..v072U---');
        write('wall', 'vol', peak ? '0' : '-4');
        write('haze', 'lp', peak ? '5100' : '2200~4200');
      }
    } else if (style === 'folk') {
      write('bow', null, groove ? answer(clip('tune'), track.seed, [['2', '1'], ['1', '2']]) : '.');
      write('viola', null, peak ? 'V.,..3---2-,1-----..,....2---' : '.');
      if (clip('pick') && clip('pick') !== '.') {
        write('pick', 'reg', '64');
        write('pick', 'vo', 'guitar');
        write('pick', 'n', '3');
        write('pick', 'vol', peak ? '-4' : '-6');
        write('pick', null, peak
          ? 'V..v0772-v0583--.,....v0632v081p3v0591-,.v0542v0693---..,....v0722-v0581-'
          : 'V.,.....v0672v0553-,.v0713---v0591-.,.....v0612v0511-');
      }
      if (clip('drone') && clip('drone') !== '.') {
        write('drone', null, 'V3-----..,.,....2---,.');
        write('drone', 'vol', '-11');
      }
      if (groove) {
        write('bass', null, peak
          ? 'Rv0771---.v0585-.,v0731---v0615--.,v0791---.v0585-.,v0751-----v052n5.'
          : 'Rv0751---.v0545-.,v0711-----..,v0741---v0555--.,v0701-----..');
        // The pinches have individual finger delays written into the clip.
        write('gtr', 'strum', '0');
        write('gtr', null, peak
          ? 'Vv0881+v076l104-v0683-v0702-v0764-v0841-v0643-v0682-v0745-,v0841+v069l115---v0682-v0714-v0791---v0632-v0583-'
          : 'Vv0841+v069l104---v0642-v0613-v0781---v0652-v0624-,v0801---v0612-v0734-v0781+v067l085---v0622---');
      }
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
    } else if (style === 'amapiano') {
      const written = plucks.get(scene);
      if (!written || written === '.')
        write('pluck', null, answer(clip('reed'), track.seed, [['2', '3'], ['3', '2+3']]));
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
  // The club mix removes the arpeggio and puts the keys off the beat.
  // Keep the pad on the downbeat when its partner will be absent.
  const opening = replacesArp(style) ? 'together' : undefined;
  const track = parseTrack(generate({style, seed, instrumental: true, opening}));
  const mix = parseTrack(song.a);
  for (const bus of ['space', 'echo', 'cloud', 'master']) track[bus] = mix[bus];
  const roles = seats[style];
  for (const part of track.parts) {
    const id = roles?.[part.id] ?? part.id;
    const voice = mix.parts.find((p) => p.id === id);
    if (voice) {
      // The low industrial riff, horn section, and guitar voicings depend
      // on the range written for their new instruments.
      seat(part, voice, ['industrial', 'reggae', 'disco', 'citypop', 'club'].includes(style));
    } else if (['glasspluck', 'bell', 'celestial', 'musicbox', 'glock'].includes(part.inst))
      seat(part, {inst: 'sinepluck', params: parseParams('lp3500.rev28.gate73.vol-3')});
  }
  arrange(track, style, mix);
  if (!ensembles[style] && style !== 'latin') fitPlayers(track, style);
  return formatTrack(track);
}

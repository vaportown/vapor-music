// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from '../track/table.mjs';
// Styles are recipes, not code: a tempo range, a palette of keys, a band, and
// banks of progressions and patterns to draw from. The generator reads them;
// so can a person or a model looking for how a genre is put together. To add
// a style, add an entry. To make a hybrid, the generator takes the rhythm
// section of one recipe and the harmony and colour of another.
//
// A seat is one part of the band:
//   id      the part name in the score
//   inst    instruments to choose from, with their effect words
//   clip    patterns to choose from (idioms or literal clips)
//   write   a line to be composed instead: hook | sparse | line | long | chop
//   in      scenes the part plays in: g groove, i intro, b bridge, k break, p peak (default: all but intro and break)
//   chance  how often the seat is filled at all (default 1)
//
// Progressions are Roman numerals against the key, so a scene can change key
// and keep its harmony. One chord per bar; `.` splits a bar.

const seat = (id, inst, rest = {}) => ({id, inst: [].concat(inst), ...rest});

export const styles = table({
  club: {
    name: 'Club', about: 'Deep house built on interlocking arpeggios, a muted bass and a slow pad. The house style.',
    tempo: [118, 125], modes: ['min', 'dor'], tonics: ['A', 'C', 'D', 'F', 'G', 'E', 'Fs'], space: 'hall', echo: '8d.fb42',
    seats: [
      seat('drums', ['k909', 'k909.lp9000'], {clip: ['~house', '~deep', '~house'], in: 'gbp'}),
      seat('bass', ['pluckbass.duck35', 'contour.duck30', 'sub.duck30'], {clip: ['~pump', '~synth', '1--1--1-,1--1-.b7-', '1-------,1-----5-'], in: 'gbp'}),
      seat('keys', ['poly.duck45', 'stab.duck40', 'epiano.duck30'], {clip: ['~stabs', '~push', '~offbeat', '.x-.x-.x'], in: 'gbp', chance: .8}),
      seat('arp', ['sinepluck', 'pulsepluck', 'celestial', 'glasspluck.vol-2'], {clip: ['~phase3', '~phase5', '~ostinato', '~phase7'], in: 'gibkp'}),
      seat('pad', ['airpad.duck50', 'warm.duck50', 'choirpad.duck50'], {clip: ['x'], in: 'gibkp'}),
      seat('top', ['vibes.vol-3', 'celestial.vol-3', 'glock.vol-5', 'kalimba.vol-3'], {write: 'sparse', in: 'bp', chance: .75}),
      seat('vox', ['chop.vol-5.dly35.rev35'], {write: 'chop', in: 'p', chance: .3})
    ],
    chords: ['i9,bVImaj7,bIIImaj9,bVII6', 'i9,i9,ivm9,bVII13', 'im11,im11,bVImaj9,bVImaj9', 'i9,bIIImaj7,ivm9,bVImaj7', 'im9', 'bVImaj9,bVII6,i9,i9'],
    bridge: ['ivm9,bVII13,bIIImaj9,bVImaj7', 'bVImaj9,bVII6,vm7,i9', 'ivm9,ivm9,bVImaj7,bVII6']
  },
  ambient: {
    name: 'Ambient', about: 'No pulse. Long pads, a few plucked notes, bowls and weather.',
    tempo: [54, 72], modes: ['lyd', 'maj', 'dor'], tonics: ['E', 'D', 'C', 'F', 'A', 'G'], space: 'shimmer', echo: '4d.fb55', human: 30,
    seats: [
      seat('pad', ['warm', 'airpad', 'glass', 'choirpad'], {clip: ['x'], in: 'gibkp'}),
      seat('glass', ['shimmer.vol-3', 'glass.vol-2', 'oohs.vol-3'], {clip: ['x', 'x-------,........'], in: 'gbp', chance: .7}),
      seat('pluck', ['celestial.grain35', 'harp.grain25', 'kalimba.grain30', 'sinepluck.grain30'], {clip: ['~broken', '1...3...,..2....4', '1.....3.,....2...'], in: 'gibp'}),
      seat('bowl', ['bowls.vol-2', 'vibes.vol-2', 'bells.vol-4'], {write: 'sparse', in: 'gbp', chance: .8}),
      seat('drone', ['drone.vol-2'], {clip: ['~drone'], in: 'gkp', chance: .5}),
      seat('air', ['surf', 'rain', 'wind', 'brook', 'insects'], {clip: ['x'], in: 'gibkp', chance: .8})
    ],
    chords: ['Imaj9,vi9,IVmaj7s11,V6', 'Imaj7s11,Imaj7s11,vi9,vi9', 'IVmaj9,Imaj9,IVmaj9,iii7', 'Imaj9', 'I69,bVIImaj7,IVmaj9,I69'],
    bridge: ['vi9,IVmaj9,ii9,Vsus', 'IVmaj7s11,iii7,vi9,Imaj9']
  },
  citypop: {
    name: 'City pop', about: 'Late-seventies Tokyo: electric piano, slap and contour bass, bright sevenths and a lead that sings.',
    tempo: [98, 114], modes: ['maj'], tonics: ['F', 'C', 'Eb', 'Bb', 'G', 'D', 'A'], space: 'plate', echo: '8d.fb30',
    seats: [
      seat('drums', ['k80s', 'kit'], {clip: ['~citypop', '~pop', '~disco']}),
      seat('bass', ['contour', 'fingerbass', 'slap.vol-1'], {clip: ['1--1-.5-,1--3-5.bn1', '1.-1.u1.5,1.-1.b7.5', '~octaves']}),
      seat('keys', ['epiano', 'dx', 'poly'], {clip: ['x--x--x-', '~push', '.x-x..x-,x--x.x..'], in: 'gibkp'}),
      seat('gtr', ['clean.vol-2', 'muted.vol-1'], {clip: ['.qx.qx.qx.qx', '~chop', '..qx...qx.qx..qx..qx.'], chance: .6}),
      seat('pad', ['stringpad.vol-2', 'strings.vol-2'], {clip: ['x'], in: 'bp', chance: .6}),
      seat('lead', ['glide', 'sax', 'saw.lp4200', 'voice'], {write: 'hook', in: 'bp'}),
      seat('top', ['glock.vol-5', 'bell.vol-5', 'vibes.vol-3'], {write: 'sparse', in: 'p', chance: .5})
    ],
    chords: ['IVmaj9,iii7,ii9,V13sus', 'Imaj9,vi9,ii9,V13', 'IVmaj7,V9sus,iii7,vi9', 'ii9,V13,Imaj9,VI7b9', 'Imaj9,I7,IVmaj9,ivm6'],
    bridge: ['vi9,II9,ii9,V7b9', 'bVImaj7,bVII6,Imaj9,Imaj9', 'iii7,VI7b9,ii9,V13sus']
  },
  lofi: {
    name: 'Lo-fi', about: 'Dusty swung drums, a felt piano or electric piano, tape wobble, vinyl underneath.',
    tempo: [70, 86], modes: ['maj', 'dor', 'min'], tonics: ['C', 'F', 'Eb', 'D', 'G', 'Bb'], space: 'room', echo: '8d.fb25', shuffle: [56, 62],
    master: 'tape35', human: 26,
    seats: [
      seat('drums', ['klofi'], {clip: ['~lofi', '~boombap']}),
      seat('bass', ['ubass', 'sub.vol-1', 'fingerbass'], {clip: ['1--.1-5-,1--.3-bn1-', '1-----5-,1---.-n1-', '~two']}),
      seat('keys', ['upright.wow30.lp3800', 'epiano.wow25', 'wurli.wow25.lp4500'], {clip: ['x-------,x---x---', 'x--x----,.x---x--', '~charleston'], in: 'gibkp'}),
      seat('gtr', ['jazzgtr.vol-2.wow20', 'nylon.vol-2'], {write: 'sparse', in: 'gbp', chance: .6}),
      seat('lead', ['vibes.vol-2', 'flute.vol-2.wow20', 'kalimba'], {write: 'hook', in: 'bp', chance: .6}),
      seat('dust', ['vinyl'], {clip: ['x'], in: 'gibkp'})
    ],
    chords: ['ii9,V13,Imaj9,vi9', 'Imaj9,vi9,ii9,V7b9', 'IVmaj7,iii7,ii9,Imaj9', 'i9,ivm9,bVIImaj7,bIIImaj9', 'ii9,bII7,Imaj9,Imaj9'],
    bridge: ['IVmaj9,ivm6,iii7,VI7b9', 'vi9,II9,ii9,V13']
  },
  synthwave: {
    name: 'Synthwave', about: 'Gated snare, an eighth-note ladder bass, pulse arpeggios and a saw lead over wide string pads.',
    tempo: [86, 108], modes: ['min', 'dor'], tonics: ['A', 'E', 'D', 'C', 'Fs', 'B'], space: 'plate', echo: '8d.fb45',
    seats: [
      seat('drums', ['k80s'], {clip: ['~synthpop', '~motorik', '~pop']}),
      seat('bass', ['moog', 'fmbass', 'contour'], {clip: ['~eighths', '~octaves', '~gallop']}),
      seat('arp', ['pulsepluck', 'pluck', 'blip'], {clip: ['~updown', '~up', '~phase3', '1232123212321232'], in: 'gibkp'}),
      seat('pad', ['stringpad', 'warm', 'sweep'], {clip: ['x'], in: 'gibkp'}),
      seat('lead', ['saw', 'sync.vol-2', 'pulse', 'fmlead'], {write: 'hook', in: 'bp'}),
      seat('bells', ['bell.vol-4', 'dx.vol-2'], {write: 'sparse', in: 'p', chance: .5})
    ],
    chords: ['i,bVI,bIII,bVII', 'i,bVII,bVI,bVII', 'bVImaj7,bVII,i9,i9', 'i9,ivm7,bVImaj7,V7', 'i,bIII,bVII,iv'],
    bridge: ['iv,bVII,bIII,bVI', 'bVI,bVII,v7,i', 'iv9,V7,i9,bVII']
  },
  techno: {
    name: 'Techno', about: 'One chord, a hard kick and a filter that never stops moving.',
    tempo: [128, 136], modes: ['min', 'phr'], tonics: ['A', 'F', 'G', 'D', 'C'], space: 'dark', echo: '8d.fb50',
    seats: [
      seat('drums', ['k909.drive15'], {clip: ['~techno', '~four'], in: 'gbp'}),
      seat('bass', ['acid.duck25', 'moog.duck30', 'sub.duck35'], {clip: ['~synth', '.1.1.1.1', '1..1..1.1..1..1.', '~drive'], in: 'gbkp'}),
      seat('stab', ['stab.duck35.dly30', 'pluck.duck30.dly30', 'organ.duck30.lp2500'], {clip: ['..x.....x.......', '.....x.....x....', '~tresillo'], in: 'gbp', chance: .8}),
      seat('seq', ['blip.dly30', 'pulsepluck.dly25', 'fmlead.vol-4.dly30'], {clip: ['~phase5', '~phase3', 'K1.1.b2.1.1.4.1.b2.'], in: 'gibkp', chance: .8}),
      seat('pad', ['drone.duck40', 'sweep.duck50.vol-2', 'airpad.duck50'], {clip: ['x'], in: 'ibkp'}),
      seat('perc', ['perc.vol-2'], {clip: ['~afro', '~son'], in: 'bp', chance: .4})
    ],
    chords: ['im7', 'i', 'im9,im9,im9,bIImaj7', 'i,i,bVI,bVI'],
    bridge: ['bVImaj7,bVImaj7,i,i', 'iv,iv,i,i']
  },
  dnb: {
    name: 'Drum and bass', about: 'Fast broken drums against half-speed harmony: a Reese bass, glassy pads, a bell line.',
    tempo: [168, 176], modes: ['min', 'dor'], tonics: ['F', 'G', 'A', 'E', 'D'], space: 'hall', echo: '4d.fb40',
    seats: [
      seat('drums', ['k909.lp12000', 'klofi'], {clip: ['~dnb', '~jungle', '~breaks'], in: 'gbp'}),
      seat('bass', ['reese', 'sub', 'b808'], {clip: ['1-------------b7-,1---------5-----', '1-------,1-------,1-------,1---p3-p5-', '1-----1-,--1-----'], in: 'gbp'}),
      seat('keys', ['epiano.rev30', 'glass', 'dx.rev30'], {clip: ['x-------', 'x-----x-,--------'], in: 'gibkp'}),
      seat('pad', ['airpad', 'warm', 'choirpad'], {clip: ['x'], in: 'gibkp'}),
      seat('bell', ['bell.vol-3', 'celestial', 'vibes'], {write: 'sparse', in: 'gibkp', chance: .8}),
      seat('lead', ['voice.vol-3.rev40', 'glide', 'flute.rev35'], {write: 'long', in: 'bp', chance: .5})
    ],
    chords: ['im9,im9,bVImaj7,bVImaj7', 'i9,bIIImaj7,bVImaj9,v7', 'im11,im11,ivm9,ivm9', 'bVImaj9,bVII6,i9,i9'],
    bridge: ['ivm9,bVII13,bIIImaj9,bVImaj7', 'bVImaj7,bVImaj7,vm7,vm7']
  },
  trap: {
    name: 'Trap', about: 'Half-time: rolling hats, a clap on three, a long sliding 808 and a bare minor-key melody.',
    tempo: [132, 150], modes: ['min', 'phr', 'hm'], tonics: ['C', 'D', 'F', 'G', 'A', 'E'], space: 'dark', echo: '8d.fb35',
    seats: [
      seat('drums', ['k808'], {clip: ['~trap', '~drill', '~half'], in: 'gbp'}),
      seat('bass', ['b808', 'sub'], {clip: ['1------.1--p3--p1-', '1-------,1-----p5-', '1--1----,------1-'], in: 'gbp'}),
      seat('keys', ['bell.rev35', 'upright.lp2500.rev30', 'pluck.rev30', 'musicbox.rev30'], {clip: ['~broken', '1-3-2-3-', '~alberti'], in: 'gibkp'}),
      seat('pad', ['choirpad.vol-3', 'drone.vol-3', 'strings.vol-3'], {clip: ['x'], in: 'ibkp', chance: .7}),
      seat('lead', ['flute.rev30', 'sine.dly25', 'glide', 'koto'], {write: 'sparse', in: 'bp', chance: .7}),
      seat('vox', ['chop.vol-4.dly30'], {write: 'chop', in: 'p', chance: .35})
    ],
    chords: ['i,i,bVI,v', 'i,bVI,iv,V7', 'i,i,bII,bII', 'im9,im9,bVImaj7,bVImaj7'],
    bridge: ['iv,iv,bVI,V7', 'bVI,bVII,i,i']
  },
  jazz: {
    name: 'Jazz', about: 'A swinging quartet: brushes, walking bass, rootless piano comping and a horn.',
    tempo: [112, 168], modes: ['maj'], tonics: ['Bb', 'F', 'Eb', 'C', 'Ab', 'G'], space: 'studio', swing: [62, 67], human: 24,
    seats: [
      seat('drums', ['brushes', 'kit.vol-3'], {clip: ['~swing', '~brush'], in: 'gibkp'}),
      seat('bass', ['ubass'], {clip: ['~walk'], in: 'gibkp'}),
      seat('keys', ['piano', 'epiano'], {clip: ['~charleston', 'x-....x-....,......x-....', '.-.x-.x-.-.-'], in: 'gibkp'}),
      seat('horn', ['sax', 'trumpet', 'mutetrumpet', 'vibes', 'altosax', 'flute', 'jazzgtr'], {write: 'line', in: 'gbp'}),
      seat('second', ['trombone.vol-2', 'vibes.vol-2', 'clarinet.vol-2'], {write: 'long', in: 'p', chance: .4})
    ],
    chords: ['ii9,V13,Imaj9,VI7b9', 'Imaj9,vi9,ii9,V13', 'iii7,VI7b9,ii9,V13', 'Imaj7,I7,IVmaj7,ivm6', 'ii7,V7,iii7,VI7'],
    bridge: ['iv9,bVII13,Imaj9,Imaj9', 'III7,VI7,II7,V7', 'vm7,I7,IVmaj9,IVmaj9']
  },
  bossa: {
    name: 'Bossa nova', about: 'Nylon guitar comping against a soft clave, an upright bass on one and five, a breathy melody.',
    tempo: [118, 138], modes: ['maj', 'dor'], tonics: ['F', 'C', 'D', 'G', 'A', 'Eb'], space: 'studio', human: 22,
    seats: [
      seat('drums', ['brushes.vol-2', 'perc'], {clip: ['~bossa', '~samba'], in: 'gbp'}),
      seat('bass', ['ubass', 'fingerbass'], {clip: ['~bossa'], in: 'gibkp'}),
      seat('gtr', ['nylon'], {clip: ['~bossa', 'x-.x-x.x,.x-x.x-.'], in: 'gibkp'}),
      seat('lead', ['flute', 'voice.vowel=u', 'sax.vol-1', 'vibes', 'whistle.vol-3'], {write: 'hook', in: 'gbp'}),
      seat('keys', ['epiano.vol-3', 'piano.vol-3'], {clip: ['x-------', '~push'], in: 'bp', chance: .5}),
      seat('strings', ['strings.vol-4'], {clip: ['x'], in: 'p', chance: .4})
    ],
    chords: ['Imaj9,Imaj9,II9,II9', 'ii9,V13,Imaj9,VI7b9', 'Imaj9,bII7,ii9,V7b9', 'i9,ivm9,bVII13,bIIImaj9'],
    bridge: ['ivm9,bVII13,Imaj9,Imaj9', 'iii7,bIIIdim7,ii9,V13']
  },
  shoegaze: {
    name: 'Shoegaze', about: 'A wall of overdriven guitar and reverb with a soft melody buried in it.',
    tempo: [92, 132], modes: ['maj', 'lyd', 'mix'], tonics: ['E', 'D', 'A', 'G', 'B'], space: 'cathedral', echo: '4.fb45',
    seats: [
      seat('drums', ['kit.rev25'], {clip: ['~rock', '~motorik', '~half'], in: 'gbp'}),
      seat('bass', ['pickbass', 'fingerbass.drive25'], {clip: ['~eighths', '~roots'], in: 'gbp'}),
      seat('wall', ['shoegaze'], {clip: ['~eighths', 'D-DU-UDU', 'x'], in: 'gbkp'}),
      seat('gtr', ['clean.cho50.rev45', 'steel.rev35'], {clip: ['~broken', '~updown', '1-3-2-u1-'], in: 'gibkp'}),
      seat('pad', ['choirpad.vol-2', 'shimmer.vol-2', 'oohs.vol-2'], {clip: ['x'], in: 'ibkp'}),
      seat('lead', ['voice.vol-2.rev50', 'glide.rev45', 'violin.rev45'], {write: 'long', in: 'bp'})
    ],
    chords: ['Iadd9,IVmaj7,Iadd9,IVmaj7', 'I,V_3,vi7,IVmaj7', 'IVmaj7,I,V,vi7', 'I,bVII,IV,I', 'Imaj7,iii7,IVmaj7,IVmaj7'],
    bridge: ['vi7,IVmaj7,I,V', 'bVImaj7,bVII,I,I']
  },
  folk: {
    name: 'Folk', about: 'A strummed steel-string, an upright bass and one plain tune.',
    tempo: [84, 116], modes: ['maj', 'mix', 'dor'], tonics: ['G', 'D', 'C', 'A', 'E'], space: 'room', human: 24,
    seats: [
      seat('gtr', ['steel'], {clip: ['~strum', '~folk', '~ballad'], in: 'gibkp'}),
      seat('bass', ['ubass'], {clip: ['~two', '~fifths'], in: 'gbp'}),
      seat('drums', ['brushes.vol-3', 'perc.vol-3'], {clip: ['~ballad', '~pulse'], in: 'bp', chance: .5}),
      seat('pick', ['banjo.vol-3', 'nylon.vol-1', 'harp.vol-1'], {clip: ['~roll', '~alberti', '~broken'], in: 'gbp', chance: .6}),
      seat('tune', ['violin', 'harmonica', 'whistle.vol-2', 'voice', 'accordion.vol-1'], {write: 'hook', in: 'gbp'}),
      seat('drone', ['accordion.vol-5', 'hum.vol-3'], {clip: ['x'], in: 'p', chance: .4})
    ],
    chords: ['I,IV,I,V', 'I,V,vi,IV', 'I,I,IV,V', 'vi,IV,I,V', 'I,bVII,IV,I'],
    bridge: ['IV,I,IV,V', 'vi,iii,IV,V']
  },
  chamber: {
    name: 'Chamber', about: 'Independent lines for strings and winds over a moving bass, in the manner of a baroque trio.',
    tempo: [60, 96], modes: ['maj', 'min', 'hm'], tonics: ['F', 'D', 'G', 'C', 'A', 'Bb'], space: 'hall', human: 20,
    seats: [
      seat('high', ['violin', 'flute', 'oboe'], {write: 'line', in: 'gibp'}),
      seat('mid', ['viola', 'clarinet', 'violin.oct-1'], {write: 'long', in: 'gbkp'}),
      seat('low', ['cello', 'bassoon'], {clip: ['1---3---,5---bn1-.-', '~walk', '1-5-3-5-', '~fifths'], in: 'gibkp'}),
      seat('cont', ['harpsi.vol-2', 'harp', 'pizz', 'church.vol-4'], {clip: ['~alberti', '~updown', 'x---x---'], in: 'gbkp'}),
      seat('bed', ['strings.vol-3'], {clip: ['x'], in: 'p', chance: .4})
    ],
    chords: ['I,vi,IV,V7', 'I,V_3,vi,iii_5,IV,I_3,ii7,V7', 'i,iv,V7,i', 'i,bVII,bVI,V7', 'I,IV,viidim,iii,vi,ii,V7,I'],
    bridge: ['vi,ii7,V7,I', 'IV,V,iii,vi', 'iv,bVII7,bIII,V7']
  },
  baroque: {
    name: 'Baroque', about: 'Bach and Handel: a fugue, an invention or a dance, voices that imitate each other over a walking continuo bass.',
    tempo: [66, 108], modes: ['min', 'maj'], tonics: ['D', 'G', 'C', 'A', 'F', 'E', 'Bb'], space: 'hall', human: 14, master: 'glue20',
    seats: [
      seat('lead', ['violin', 'flute', 'oboe', 'violin.vol-1'], {write: 'line', in: 'gibkp'}),
      seat('second', ['violin.vol-2', 'oboe.vol-1', 'flute.vol-1'], {write: 'line', in: 'gbkp', chance: .85}),
      seat('alto', ['viola', 'bassoon.oct1.vol-2', 'horn.vol-3'], {write: 'line', in: 'gbkp', chance: .55}),
      seat('bass', ['cello', 'bassoon', 'cello.vol1'], {clip: ['~walk'], in: 'gibkp'}),
      seat('cont', ['harpsi.vol-4', 'organ.vol-6', 'church.vol-7'], {clip: ['~hold'], in: 'gbkp', chance: .7})
    ],
    chords: ['I,IV,V,I', 'i,iv,V,i', 'I,vi,ii,V', 'i,bVI,iv,V'],
    bridge: ['vi,ii,V,I', 'bIII,bVII,iv,V']
  },
  classical: {
    name: 'Classical', about: 'Haydn and Mozart: a singing tune in balanced phrases over an Alberti bass, a sonata, a minuet and trio, a rondo.',
    tempo: [72, 132], modes: ['maj', 'maj', 'min'], tonics: ['C', 'G', 'D', 'F', 'Bb', 'Eb', 'A'], space: 'hall', human: 16, master: 'glue20',
    seats: [
      seat('lead', ['violin', 'flute', 'piano.vol1', 'oboe'], {write: 'hook', in: 'gibkp'}),
      seat('alberti', ['piano.oct-1.vol-4', 'harpsi.oct-1.vol-4', 'piano.oct-1.vol-3'], {clip: ['~alberti'], in: 'gibkp'}),
      seat('bass', ['cello.vol-2', 'contrabass.vol-3', 'bassoon.vol-3'], {clip: ['~roots'], in: 'gbkp', chance: .8}),
      seat('second', ['viola', 'clarinet', 'horn.vol-2'], {write: 'long', in: 'bp', chance: .7}),
      seat('bed', ['strings.vol-6', 'horn.vol-6'], {clip: ['x'], in: 'p', chance: .45})
    ],
    chords: ['I,IV,V,I', 'I,V7,V7,I', 'i,iv,V,i'],
    bridge: ['V,V7,I,V', 'II7,V,II7,V']
  },
  romantic: {
    name: 'Romantic', about: 'Chopin and Schumann: a singing melody over wide arpeggios, chromatic harmony, a nocturne or a song without words.',
    tempo: [52, 96], modes: ['min', 'maj', 'min'], tonics: ['Db', 'Eb', 'Ab', 'C', 'F', 'B', 'E'], space: 'hall.decay60', human: 26, master: 'glue20.tape15',
    seats: [
      seat('lead', ['piano.vol2', 'cello.oct1', 'violin', 'clarinet', 'horn'], {write: 'long', in: 'gibkp'}),
      seat('waves', ['piano.vol-3', 'piano.oct-1.vol-3', 'harp.vol-2'], {clip: ['~cascade'], in: 'gibkp'}),
      seat('bass', ['piano.oct-1.vol-2', 'contrabass.vol-3', 'cello.vol-2'], {clip: ['~roots'], in: 'gbkp', chance: .7}),
      seat('second', ['viola.vol-1', 'horn.vol-2', 'cello.vol-1', 'clarinet.vol-1'], {write: 'long', in: 'bp', chance: .5}),
      seat('bed', ['strings.vol-5', 'stringpad.vol-6'], {clip: ['x'], in: 'bp', chance: .45})
    ],
    chords: ['I,vi,IV,V7', 'i,bVI,iv,V7'],
    bridge: ['bVI,IV,iv,V7', 'bVI,bII,V7,i']
  },
  impressionist: {
    name: 'Impressionist', about: 'Debussy and Ravel: parallel ninth chords, whole steps and modes, harp and flute in a soft haze.',
    tempo: [50, 84], modes: ['lyd', 'maj', 'dor', 'mix'], tonics: ['Db', 'E', 'Gb', 'A', 'F', 'B'], space: 'cathedral', human: 24, echo: '4d.fb30',
    seats: [
      seat('lead', ['flute', 'oboe', 'clarinet', 'violin.vol-1'], {write: 'long', in: 'gibkp'}),
      seat('harp', ['harp', 'piano.vol-2', 'celesta.vol-3'], {clip: ['~cascade', '~broken', '~up'], in: 'gibkp'}),
      seat('mist', ['strings.vol-6', 'oohs.vol-6', 'stringpad.vol-6'], {clip: ['x'], in: 'gibkp'}),
      seat('second', ['celesta.vol-4', 'clarinet.vol-2', 'horn.vol-4', 'vibes.vol-4'], {write: 'sparse', in: 'bp', chance: .55}),
      seat('bass', ['contrabass.vol-4', 'cello.vol-3'], {clip: ['~pedal'], in: 'gbkp', chance: .55})
    ],
    chords: ['Imaj9,IImaj7,Imaj9,IImaj7', 'Imaj7,iii7,IVmaj7,iii7'],
    bridge: ['bVImaj7,bVIImaj9,IVmaj7,Vsus']
  },
  renaissance: {
    name: 'Renaissance', about: 'Palestrina and Byrd: four voices in modal polyphony, points of imitation, suspensions at the cadence.',
    tempo: [56, 84], modes: ['dor', 'min', 'maj', 'mix'], tonics: ['D', 'G', 'F', 'A', 'C', 'E'], space: 'cathedral', human: 18,
    seats: [
      seat('sop', ['choir', 'flute', 'choir.vol1'], {write: 'long', in: 'gibkp'}),
      seat('alto', ['choir.vol-1', 'viola', 'oboe.vol-2'], {write: 'long', in: 'gibkp'}),
      seat('tenor', ['choir.vol-1', 'viola.vol-1', 'trombone.vol-2'], {write: 'long', in: 'gibkp', chance: .9}),
      seat('bassus', ['choir', 'cello', 'trombone', 'bassoon'], {clip: ['~roots'], in: 'gibkp'}),
      seat('lute', ['harp.vol-4', 'nylon.vol-4', 'organ.vol-8'], {clip: ['x'], in: 'bp', chance: .25})
    ],
    chords: ['i,bVII,i,V', 'I,IV,I,V'],
    bridge: ['bIII,bVII,iv,V']
  },
  process: {
    name: 'Process', about: 'Reich, Glass and Pärt: interlocking ostinatos on mallets and piano, slow harmony, a long line floating above.',
    tempo: [96, 144], modes: ['maj', 'min', 'dor', 'lyd'], tonics: ['A', 'E', 'D', 'C', 'F', 'B'], space: 'hall', human: 6,
    seats: [
      seat('one', ['marimba', 'piano.vol-1', 'vibes'], {clip: ['~broken'], in: 'gibkp'}),
      seat('two', ['marimba.oct1.vol-2', 'piano.oct1.vol-3', 'celesta.vol-3', 'vibes.vol-2'], {clip: ['~phase3'], in: 'gbkp'}),
      seat('low', ['cello.vol-2', 'contrabass.vol-3', 'clarinet.oct-1.vol-2'], {clip: ['~pedal'], in: 'gbkp'}),
      seat('organ', ['organ.vol-6', 'strings.vol-6', 'oohs.vol-5'], {clip: ['x'], in: 'bkp', chance: .7}),
      seat('line', ['clarinet', 'flute', 'violin', 'voice.vol-2'], {write: 'long', in: 'bp', chance: .7}),
      seat('third', ['clarinet.vol-2', 'viola.vol-2', 'horn.vol-3'], {write: 'long', in: 'bp', chance: .5})
    ],
    chords: ['I,I,vi,vi', 'i,i,bVI,bVI'],
    bridge: ['IV,IV,V,V']
  },
  minimal: {
    name: 'Minimal', about: 'Mallets and pianos repeating short cells that slip against each other.',
    tempo: [104, 132], modes: ['maj', 'lyd', 'dor', 'mix'], tonics: ['D', 'E', 'A', 'B', 'G', 'F'], space: 'studio', echo: '8.fb20', human: 8,
    seats: [
      seat('one', ['marimba', 'piano', 'vibes'], {clip: ['~phase3', '~phase5'], in: 'gibkp'}),
      seat('two', ['marimba.oct1', 'xylo.vol-3', 'glock.vol-5', 'celesta'], {clip: ['~phase5', '~phase7', '~phase3'], in: 'gbkp'}),
      seat('three', ['piano.vol-2', 'harp', 'kalimba'], {clip: ['~ostinato', '1.31.31.1.31.31.', 'x--x--x-'], in: 'gbp'}),
      seat('low', ['clarinet.oct-1.vol-2', 'cello.vol-2', 'organ.oct-1.vol-4', 'ubass'], {clip: ['~pedal', '1-------,5-------'], in: 'bkp'}),
      seat('voices', ['oohs.vol-3', 'strings.vol-4', 'hum.vol-2'], {clip: ['x'], in: 'kp', chance: .6}),
      seat('pulse', ['perc.vol-4'], {clip: ['~ticks', '~pulse'], in: 'p', chance: .4})
    ],
    chords: ['Imaj9', 'Iadd9,Iadd9,IVmaj7,IVmaj7', 'vi9,vi9,IVmaj9,IVmaj9', 'I69,I69,iim11,iim11'],
    bridge: ['IVmaj9,IVmaj9,vi9,vi9', 'ii9,ii9,Vsus,Vsus']
  },
  dub: {
    name: 'Dub', about: 'A one-drop, a heavy melodic bass, organ on the offbeat, and everything thrown into the echo.',
    tempo: [66, 82], modes: ['min', 'dor'], tonics: ['A', 'G', 'D', 'E', 'C'], space: 'dark', echo: '8d.fb62.tone35', shuffle: [54, 58],
    seats: [
      seat('drums', ['kit.rev18', 'k80s.rev15'], {clip: ['~onedrop', '~steppers'], in: 'gbp'}),
      seat('bass', ['fingerbass.lp700', 'sub', 'ubass'], {clip: ['~dub', '1--.5-.b7-1--....', '1-.1-.3-5-.-b7-.-'], in: 'gibkp'}),
      seat('skank', ['organ.dly25', 'clean.dly30', 'epiano.dly25'], {clip: ['~skank', '~offbeat'], in: 'gbp'}),
      seat('horn', ['trombone.dly40.rev30', 'harmonica.dly45', 'sax.dly40', 'mutetrumpet.dly45'], {write: 'sparse', in: 'bp'}),
      seat('perc', ['perc.vol-3.dly30'], {clip: ['~afro', '~ticks'], in: 'gkp', chance: .5}),
      seat('pad', ['stringpad.vol-4.pha30', 'drone.vol-3'], {clip: ['x'], in: 'kp', chance: .5})
    ],
    chords: ['im7,im7,ivm7,ivm7', 'im7,bVII,im7,bVII', 'im9,ivm9', 'i,i,bVI,bVII'],
    bridge: ['ivm7,ivm7,vm7,vm7', 'bVImaj7,bVII,im7,im7']
  },
  disco: {
    name: 'Disco', about: 'Four on the floor with open hats, octave bass, clavinet, string lines and brass stabs.',
    tempo: [112, 124], modes: ['min', 'dor', 'maj'], tonics: ['A', 'D', 'E', 'C', 'F', 'G'], space: 'plate', echo: '8d.fb25',
    seats: [
      seat('drums', ['kit', 'k80s'], {clip: ['~disco', '~funk']}),
      seat('bass', ['fingerbass', 'slap', 'moog'], {clip: ['~octaves', '1.-1.u1.5,1.-1.b7.5', '1-.1-.b7-1-.q5.b7q1.']}),
      seat('clav', ['clav.pha20', 'muted', 'wurli'], {clip: ['.qx.qx.qx.qx', 'x.qxx.qx.x.qxx.qx.qx.', '~chop']}),
      seat('keys', ['epiano', 'piano.vol-2'], {clip: ['x--x--x-', '~push'], in: 'gibkp', chance: .7}),
      seat('strings', ['strings', 'stringpad'], {write: 'long', in: 'bp'}),
      seat('brass', ['brass.vol-2'], {clip: ['..x.....', '......x.,..x.....', 'x.......,....x-..'], in: 'p', chance: .6}),
      seat('perc', ['perc.vol-3'], {clip: ['~son', '~afro'], in: 'bp', chance: .5})
    ],
    chords: ['im7,ivm7,bVII,bIIImaj7', 'im9,im9,ivm9,V7s9', 'Imaj7,vi7,ii7,V9sus', 'i9,bVImaj7,ivm9,V7'],
    bridge: ['bVImaj7,bVII,im7,im7', 'ivm9,bVII13,bIIImaj9,V7s9']
  },
  cinematic: {
    name: 'Cinematic', about: 'Strings, horns and choir over low drums: slow harmony that swells.',
    tempo: [60, 92], modes: ['min', 'dor', 'lyd'], tonics: ['D', 'C', 'E', 'G', 'A', 'F'], space: 'cathedral',
    seats: [
      seat('strings', ['strings', 'trem.vol-2'], {clip: ['x'], in: 'gibkp'}),
      seat('low', ['contrabass', 'cello', 'tuba.vol-2'], {clip: ['~pedal', '1-------,5-------', '~roots'], in: 'gbp'}),
      seat('ost', ['pizz', 'harp', 'piano.vol-2', 'celesta'], {clip: ['~ostinato', '~broken', '~alberti', '1.31.31.1.31.31.'], in: 'gibp'}),
      seat('horn', ['horn', 'brass.vol-3', 'trombone.vol-2'], {write: 'long', in: 'bp'}),
      seat('tune', ['violin', 'oboe', 'voice.rev45', 'flute'], {write: 'hook', in: 'gbp', chance: .8}),
      seat('choir', ['choir.vol-3', 'oohs.vol-3'], {clip: ['x'], in: 'p', chance: .7}),
      seat('drums', ['perc.rev35'], {clip: ['~taiko', '~heartbeat'], in: 'p', chance: .7})
    ],
    chords: ['i,bVI,bIII,bVII', 'i,i,bVI,bVI', 'Imaj7s11,Imaj7s11,vi9,vi9', 'i,v,bVI,iv', 'i,bIII,iv,V'],
    bridge: ['bVI,bVII,i,i', 'iv,bIII,bVI,V']
  },
  chiptune: {
    name: 'Chiptune', about: 'Three square waves and a noise channel.',
    tempo: [120, 156], modes: ['maj', 'min', 'mix'], tonics: ['C', 'G', 'D', 'A', 'F'], space: 'room', echo: '16.fb20', human: 0,
    seats: [
      seat('drums', ['k80s.crush55.hp150', 'k808.crush60'], {clip: ['~synthpop', '~rock', '~breaks']}),
      seat('bass', ['tri.oct-2.vol2', 'square.oct-2.crush30'], {clip: ['~octaves', '~eighths', '~gallop']}),
      seat('arp', ['chip', 'square.vol-2'], {clip: ['1234123412341234', '1313242413132424', '~up'], in: 'gibkp'}),
      seat('lead', ['chip.vib8', 'pulse', 'square'], {write: 'hook', in: 'gbp'}),
      seat('echo', ['blip.vol-3'], {write: 'sparse', in: 'p', chance: .5})
    ],
    chords: ['I,V,vi,IV', 'I,IV,V,IV', 'i,bVII,bVI,V', 'vi,IV,I,V', 'I,iii,IV,V'],
    bridge: ['IV,V,iii,vi', 'bVI,bVII,I,I']
  },
  gamelan: {
    name: 'Bronze', about: 'Paired bronze, bowls and kalimba in a five-note scale, struck in interlocking patterns.',
    tempo: [72, 108], modes: ['pelog', 'hira', 'insen', 'yo', 'ryukyu'], tonics: ['D', 'E', 'A', 'C', 'G'], space: 'hall', human: 16,
    seats: [
      seat('one', ['gamelan', 'steelpan'], {clip: ['K1.3.2.5.3.5.2.3.', 'K1231.231.3212.31', 'K5.3.5.2.3.1.2.3.'], in: 'gibkp'}),
      seat('two', ['gamelan.oct1.vol-3', 'kalimba', 'glock.vol-5'], {clip: ['K.3.5.3.1.5.1.3.5', 'K..5...3...2...1.', 'K.2.1.2.3.2.5.3.2'], in: 'gbp'}),
      seat('gong', ['bowls.oct-1', 'bells.oct-1.vol-3'], {clip: ['K1-------,--------,5-------,--------', 'K1-------,--------'], in: 'gibkp'}),
      seat('tune', ['koto', 'shakuhachi', 'ocarina', 'sitar.vol-2'], {write: 'sparse', in: 'bp'}),
      seat('drone', ['drone.vol-3', 'hum.vol-2'], {clip: ['~drone'], in: 'kp', chance: .6}),
      seat('drums', ['perc.vol-2'], {clip: ['~taiko', '~ticks'], in: 'p', chance: .5}),
      seat('air', ['insects', 'brook', 'rain'], {clip: ['x'], in: 'gibkp', chance: .5})
    ],
    chords: ['isus2', 'isus2,isus2,ivsus2,ivsus2'],
    bridge: ['ivsus2', 'vsus2,vsus2,isus2,isus2']
  },
  latin: {
    name: 'Latin', about: 'Salsa, son, cumbia, merengue and latin jazz: the clave, a piano montuno, a tumbao bass that anticipates the chord, congas and bell, brass mambos.',
    tempo: [88, 200], modes: ['min', 'maj'], tonics: ['C', 'G', 'D', 'A', 'F', 'Bb', 'E'], space: 'studio', echo: '8d.fb18', human: 14,
    seats: [
      seat('drums', ['perc', 'perc.vol-1'], {clip: ['~salsa', '~cascara', '~son', '~cumbia'], in: 'gibkp'}),
      seat('bass', ['ubass', 'fingerbass', 'ubass.lp1500'], {clip: ['~tumbao'], in: 'gbkp'}),
      seat('piano', ['piano', 'piano.vol1', 'epiano.vol-1'], {clip: ['V1-x-3-x-..x-2-x-,..x-1.x-3-x-..x-'], in: 'gibkp'}),
      seat('horn', ['trumpet', 'brass', 'trombone', 'sax', 'flute'], {write: 'hook', in: 'gbp'}),
      seat('second', ['trombone.vol-2', 'sax.vol-2', 'vibes.vol-2', 'flute.vol-2'], {write: 'long', in: 'p', chance: .7})
    ],
    chords: ['i,iv,V7,iv', 'im7,ivm7,bVII7,bIIImaj7', 'i.iv,V7.iv', 'im7,V7,V7,im7', 'iim7b5,V7b9,im7,im7', 'I.IV,V7.IV', 'ii7,V7,Imaj7,Imaj7', 'I,IV,V7,IV', 'I,vi7,ii7,V7'],
    bridge: ['iv,iv,V7,V7', 'bVI7,V7,i,i', 'IV,IV,V7,V7', 'ivm7,bVII7,bIIImaj7,V7b9']
  },
  afro: {
    name: 'Afro', about: 'Afrobeat, highlife and amapiano: interlocking guitars over polyrhythmic drums and percussion, a hypnotic bass, horn riffs or a log-drum bass.',
    tempo: [96, 128], modes: ['dor', 'min'], tonics: ['E', 'A', 'D', 'G', 'C', 'F'], space: 'room', echo: '8d.fb28', human: 14,
    seats: [
      seat('drums', ['kit', 'kit.vol-1'], {clip: ['~afrobeat', '~afro', '~amapiano']}),
      seat('perc', ['perc.vol-5'], {clip: ['~afro'], in: 'gbp', idioms: ['afro']}),
      seat('bass', ['fingerbass', 'pickbass.lp2200', 'fingerbass.lp1200'], {clip: ['1-.1..5-7-.u1-.5-']}),
      seat('gtr', ['clean.vol-1', 'muted', 'clean.cho20.vol-1'], {clip: ['..32..x.3.23..x.'], in: 'gibkp'}),
      seat('gtr2', ['muted.vol-1', 'clean.vol-2'], {clip: ['X.ox..xo..xo..x.'], comp: ['scratch', 'palm']}),
      seat('organ', ['organ.vol-3', 'epiano.vol-2'], {clip: ['x'], in: 'bkp', chance: .6}),
      seat('horn', ['brass', 'sax', 'trumpet', 'altosax'], {write: 'riff', in: 'gbp'}),
      seat('second', ['sax.vol-2', 'trombone.vol-2', 'trumpet.vol-3'], {write: 'long', in: 'p', chance: .6})
    ],
    chords: ['im7', 'im9,im9,bVII9,bVII9', 'im7,im7,vm7,vm7', 'im7,bVII', 'im11,im11,bIIImaj7,bVII'],
    bridge: ['bVII,bVII,im7,im7', 'bIIImaj7,bVII,im7,im7', 'vm7,vm7,bVII,bVII']
  },
  funk: {
    name: 'Funk', about: 'A sixteenth-note groove on the one: ghosted snare, slap or finger bass, clavinet, a choppy muted guitar and horn stabs.',
    tempo: [92, 118], modes: ['dor'], tonics: ['E', 'A', 'D', 'G', 'C', 'F', 'Bb'], space: 'studio', echo: '16d.fb15', human: 10,
    seats: [
      seat('drums', ['kit', 'kit.drive10'], {clip: ['~funk', '~strut']}),
      seat('bass', ['slap', 'fingerbass', 'moog'], {clip: ['a1..g1u1.7g1.1..u1.1b7']}),
      seat('clav', ['clav', 'clav.pha20', 'wurli'], {clip: ['x..x..x.o.x..x..'], in: 'gibkp'}),
      seat('gtr', ['muted', 'clean.vol-1'], {clip: ['X.ox..xo..xo..x.'], comp: ['scratch']}),
      seat('brass', ['brass', 'brass.vol-1'], {clip: ['X-....x...X-....'], comp: ['hits'], in: 'p'}),
      seat('lead', ['sax', 'altosax', 'trumpet', 'saw.lp3200'], {write: 'riff', in: 'bp'}),
      seat('perc', ['perc.vol-3'], {clip: ['~afro'], in: 'bp', chance: .5, idioms: ['afro', 'son']})
    ],
    chords: ['im7', 'im7,im7,IV7,IV7', 'im9,im9,bVII9,bVII9', 'im7,IV9', 'im7,bIIImaj7,IV9,IV9', 'im9,vm7'],
    bridge: ['bVImaj7,bVII9,im7,im7', 'IV9,IV9,bVII9,bVII9', 'bIIImaj7,IV9,bVII9,bVII9']
  },
  rock: {
    name: 'Rock', about: 'Drums, electric bass and guitars: anthems with power chords, indie with ringing picked lines, ballads, and post-rock that builds slowly to a wall.',
    tempo: [70, 160], modes: ['maj', 'min', 'mix', 'dor'], tonics: ['E', 'A', 'D', 'G', 'C', 'B'], space: 'room', echo: '8d.fb22', human: 14,
    seats: [
      seat('drums', ['kit', 'kit.drive15'], {clip: ['~rock', '~anthem', '~indie', '~postrock']}),
      seat('bass', ['pickbass', 'fingerbass', 'pickbass.drive20'], {clip: ['~eighths', '~roots']}),
      seat('gtr', ['crunch.vo=power', 'crunch.vo=triad', 'crunch.vo=power.drive15'], {clip: ['X-x-x-x-X-x-x-x-'], comp: ['drive']}),
      seat('gtr2', ['clean.cho30.dly25.vo=triad', 'clean.dly30.vo=triad', 'steel.vol-1.vo=triad'], {clip: ['~broken', '~updown'], in: 'gbkp'}),
      seat('lead', ['voice', 'crunch.dly25', 'clean.dly30.rev25'], {write: 'hook', in: 'gbp'}),
      seat('organ', ['organ.vol-4', 'strings.vol-3', 'piano.vol-2'], {clip: ['x'], in: 'bp', chance: .5})
    ],
    chords: ['I,V,vi,IV', 'I,bVII,IV,I', 'vi,IV,I,V', 'I,IV,vi,V', 'i,bVI,bIII,bVII', 'I,iii,IV,IV', 'IV,I,V,vi', 'i,bVII,bVI,bVII'],
    bridge: ['IV,V,vi,vi', 'bVI,bVII,I,I', 'ii,IV,vi,V', 'bVI,bVII,i,i']
  },
  hiphop: {
    name: 'Hip hop', about: 'Boom bap: hard swung drums, a looped phrase of keys or horns that sounds sampled, and a deep bass on the kick.',
    tempo: [80, 98], modes: ['min', 'dor'], tonics: ['C', 'D', 'F', 'G', 'A', 'Eb', 'Bb'], space: 'room', echo: '8d.fb20', shuffle: [57, 63], human: 18,
    master: 'tape25',
    seats: [
      seat('drums', ['kit.drive25.lp9000', 'klofi', 'kit.drive15'], {clip: ['~boombap', '~bap']}),
      seat('bass', ['sub', 'ubass.lp900', 'fingerbass.lp800'], {clip: ['1------1--1-----']}),
      seat('keys', ['epiano.wow20', 'piano.lp3500.wow20', 'wurli.wow20.lp4000'], {clip: ['x-----x---------,--x-----x-------'], in: 'gibkp'}),
      seat('loop', ['vibes.vol-2.lp5000', 'harp.vol-2.lp4000', 'jazzgtr.vol-2', 'strings.vol-3.wow25'], {clip: ['~broken', '~alberti'], in: 'gibp', chance: .7}),
      seat('horn', ['sax.wow15', 'mutetrumpet.wow15', 'flute.wow20', 'trumpet.lp4000'], {write: 'sparse', in: 'bp'}),
      seat('vox', ['chop.vol-5.dly30'], {write: 'chop', in: 'p', chance: .3}),
      seat('dust', ['vinyl'], {clip: ['x'], in: 'gibkp', chance: .8})
    ],
    chords: ['im9,im9,ivm9,ivm9', 'im7,bVImaj7,ivm7,V7', 'ii9,V13,Imaj9,Imaj9', 'im9,bVII13', 'ivm9,bIIImaj7,bVImaj7,V7s9', 'im9,im9,bVImaj7,bVImaj7'],
    bridge: ['bVImaj7,bVImaj7,V7b9,V7b9', 'ivm9,ivm9,bVII13,bVII13']
  },
  reggae: {
    name: 'Reggae', about: 'The skank on the off-beat, a one-drop or rockers beat, a melodic bass with room on the one, and the organ bubble.',
    tempo: [64, 84], modes: ['maj', 'min'], tonics: ['A', 'G', 'D', 'C', 'F', 'E'], space: 'room', echo: '8d.fb35', shuffle: [53, 58], human: 16,
    seats: [
      seat('drums', ['kit', 'kit.rev15'], {clip: ['~onedrop', '~rockers', '~steppers', '~ska']}),
      seat('bass', ['fingerbass.lp900', 'ubass.lp1200', 'fingerbass.lp700'], {clip: ['..1-3-5-u1--5-3-']}),
      seat('skank', ['clean.vol-1', 'muted', 'clean.dly15'], {clip: ['~skank'], in: 'gbkp', comp: ['skank']}),
      seat('organ', ['organ.vol-2', 'organ.vol-3.lp3000'], {clip: ['..ox..ox..ox..ox'], comp: ['bubble']}),
      seat('lead', ['voice', 'harmonica', 'sax', 'voice.vowel=o', 'trombone'], {write: 'hook', in: 'gbp'}),
      seat('horns', ['trombone.vol-2', 'brass.vol-2', 'sax.vol-2'], {write: 'long', in: 'p', chance: .6})
    ],
    chords: ['I,IV,I,IV', 'I,IV,V,IV', 'im7,ivm7,im7,ivm7', 'I,vi,IV,V', 'ii7,V7,ii7,V7', 'i,bVII,bVI,bVII', 'I,ii,IV,I'],
    bridge: ['IV,V,IV,V', 'vi,V,IV,IV', 'ivm7,ivm7,V7,V7']
  },
  celtic: {
    name: 'Celtic', about: 'Irish and Scottish tunes: reels and hornpipes on fiddle and whistle over a bodhran and a strummed guitar, or a slow air over harp.',
    tempo: [80, 180], modes: ['dor', 'mix', 'maj', 'min'], tonics: ['D', 'G', 'A', 'E'], space: 'room', human: 20,
    seats: [
      seat('drums', ['perc', 'perc.vol-1'], {clip: ['~bodhran'], in: 'gbp'}),
      seat('gtr', ['steel', 'steel.vol-1', 'nylon'], {clip: ['~strum', '~folk'], in: 'gibkp'}),
      seat('harp', ['harp', 'harp.vol-1'], {clip: ['~broken', '~alberti'], in: 'gibkp', chance: .7}),
      seat('drone', ['accordion.vol-5', 'drone.vol-4', 'cello.vol-3'], {clip: ['~pedal'], in: 'gibkp', chance: .7}),
      seat('fiddle', ['violin', 'whistle', 'flute'], {write: 'line', in: 'gbp'}),
      seat('whistle', ['whistle.vol-2', 'flute.vol-2', 'accordion.vol-2'], {write: 'long', in: 'bp', chance: .7})
    ],
    chords: ['i,bVII,i,bVII', 'I,bVII,I,bVII', 'I,IV,I,V', 'i,i,bVII,bVII', 'I,V,IV,I', 'i,bIII,bVII,i', 'I,I,IV,V'],
    bridge: ['bIII,bVII,i,i', 'IV,I,V,V', 'bVII,IV,I,I', 'bVII,bVII,i,i']
  },
  hyperpop: {
    name: 'Hyperpop', about: 'Two plucks pass a rising figure under a sliding synth hook. The drums jump from half time to a double backbeat.',
    tempo: [154, 182], modes: ['min', 'maj', 'dor'], tonics: ['D', 'E', 'F', 'Fs', 'G', 'A'], space: 'plate', echo: '8d.fb27',
    master: 'glue32.pump54.recover138', human: 0,
    seats: [
      seat('drums', 'kimpact.comp58', {clip: ['~hyperpop', '~digicore', '~overrun']}),
      seat('bass', 'fuse.port72.warp28.gate85.duck18', {clip: ['~sprint']}),
      seat('lead', ['shard.port96.warp39.det23.lift18.vol-3.dly19', 'filament.port115.warp50.uni3.det11.cho21.dly26.rev18'], {write: 'hook'}),
      seat('reply', ['pluck.reg65.warp48.pan36.human0.port68.gate78.dly16.rev16.vol-3', 'sinepluck.reg65.lift23.pan36.human0.port68.gate80.dly22.vol-3'], {clip: ['~reply', '~spring', '~upcut']}),
      seat('pad', 'prism.hp190.vol-5.det24.wow13.duck49', {clip: ['x']}),
      seat('arp', ['glasspluck.vol-5.lift27.pan-36.human0.gate58', 'pulsepluck.vol-5.fold24.pan-36.human0.gate55.dly13'], {clip: ['~relay', '~coil']})
    ],
    chords: ['i,bVImaj7,IVsus2,bVII', 'i,bIII,bVI,bVII', 'i,bVII,bVImaj7,bVIsus2', 'IV,I,vi,Vsus', 'I,IVsus2,vi,V', 'vi,IV,I,V'],
    bridge: ['iv,bVI,bIII,bVII', 'bVI,bVII,i,iv', 'ii,IV,vi,V', 'IV,iii,ii,V']
  },
  industrial: {
    name: 'Industrial techno', about: 'Four kicks to the bar, clipped bass in the gaps, and interlocking synths against metallic percussion.',
    tempo: [140, 168], modes: ['phr', 'min', 'phr'], tonics: ['D', 'E', 'F', 'Fs', 'G'], space: 'studio', echo: '16d.fb24',
    master: 'glue40.pump62.recover116', human: 0,
    seats: [
      seat('drums', 'kimpact.comp67', {clip: ['~industrial', '~hardtechno', '~overrun']}),
      seat('bass', 'fuse.port56.warp46.fold26.gate78.duck22', {clip: ['~piston']}),
      seat('lead', ['filament.port78.warp61.fold34.drive23.dly20', 'shard.port65.warp47.vol-4.lp4500'], {write: 'hook'}),
      seat('reply', 'pulsepluck.reg58.pan32.human0.port54.gate66.drive17.lift31.dly14.vol-3', {clip: ['~reply', '~spring', '~order']}),
      seat('pad', 'prism.hp225.duck56.lp2400.vol-6', {clip: ['x']}),
      seat('arp', ['blip.vol-4.warp71.pan-32.human0.dly15', 'glasspluck.vol-6.pan-32.human0.gate52.fla20'], {clip: ['~relay', '~coil']})
    ],
    chords: ['i,i,i,bII', 'i,i,bII,i', 'i,i,i,bVI', 'i,i,i,i', 'i,bVII,i,i'],
    bridge: ['bII,bII,i,i', 'bVI,bVII,bVI,bVII', 'iv,iv,i,i']
  }
});

/** Styles in the order a menu should show them. The first is the default. */
export const styleNames = Object.freeze(Object.keys(styles));

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from '../track/table.mjs';

// How each style writes, beyond its palette in styles.mjs: the way it thinks
// about harmony, how its drummer plays, what its bass and comping do, what
// kind of tune it carries, and the shape of a piece in it. The composer reads
// these alongside the style's seats; a blend reads them from several styles.
//
//   form      edm | beat | hyperpop | industrial | song | band | tune | jazz | ambient | classical | process | period (a concert form from `forms`)
//   forms     for a period style: the forms of compose/classical.mjs it writes in
//   period    for a period style: how much the bass moves (0–1)
//   harmony   {kind: loop | functional | jazz | modal | mediant, ext: 0–3 colour}
//   drums     {idioms, ghost, open, push, rolls, fill, layers, loose}
//   bass      kinds of bass line to choose from (compose/parts.mjs)
//   comp      comping rhythms, arp: arpeggio cells, pad: hold | halves | swell
//   lead      {kind: hook | sparse | line | long | riff | chop, colourful, glide, form: period | sentence}
//   roles     which seat plays which role: drums perc bass comp arp pad lead counter vox texture
//   feels     optional: the sub-styles a style can play, each a tempo range and the fields it changes

export const dna = table({
  club: {leadInst: ['glide.dly30.rev25', 'sinepluck.dly35', 'epiano.dly30.rev20', 'voice.vowel=a.dly30.rev40', 'vibes.dly30'], form: 'edm', harmony: {kind: 'loop', ext: 2}, drums: {idioms: ['house', 'deep', 'house'], ghost: .05, open: .55, push: .35, rolls: .05, fill: 'clap', layers: ['sh', 'r', 'cgh', 'tb', 'cb'], loose: .8},
    bass: ['pump', 'synth', 'synth', 'octave'], comp: ['stabs', 'offbeat', 'push', 'stabs'], arp: ['phase', 'pinky', 'five', 'ripple'], pad: 'hold', lead: {kind: 'hook', colourful: .7, glide: .08},
    roles: {drums: 'drums', bass: 'bass', keys: 'comp', arp: 'arp', pad: 'pad', top: 'counter', vox: 'vox'}},
  techno: {leadInst: ['fmlead.vol-3.dly35', 'blip.dly35', 'acid.vol-3.dly25'], form: 'edm', harmony: {kind: 'modal', ext: 1}, drums: {idioms: ['techno', 'four', 'techno'], ghost: 0, open: .3, push: .5, rolls: .08, fill: 'clap', layers: ['sh', 'r', 'cb', 'cl'], loose: .5},
    bass: ['synth', 'synth', 'pump', 'gallop'], comp: ['stabs', 'offbeat'], arp: ['phase', 'three', 'five', 'seven'], pad: 'hold', lead: {kind: 'riff', colourful: .3, glide: .2},
    roles: {drums: 'drums', bass: 'bass', stab: 'comp', seq: 'arp', pad: 'pad', perc: 'perc'}},
  dnb: {form: 'edm', harmony: {kind: 'loop', ext: 2}, drums: {idioms: ['dnb', 'jungle', 'breaks'], ghost: .25, open: .3, push: .2, rolls: .1, fill: 'breaks', layers: ['sh', 'r', 'cgh'], loose: 1},
    bass: ['reese', 'reese', 'pedal'], comp: ['sustain', 'push'], arp: ['wide', 'up', 'ripple'], pad: 'hold', lead: {kind: 'long', colourful: .7, glide: .1},
    roles: {drums: 'drums', bass: 'bass', keys: 'comp', pad: 'pad', bell: 'counter', lead: 'lead'}},
  trap: {form: 'beat', harmony: {kind: 'loop', ext: 0}, drums: {idioms: ['trap', 'trap', 'drill'], ghost: 0, open: .3, push: .2, rolls: .5, fill: 'trap', layers: ['sn', 'r'], loose: .6},
    bass: ['slide'], comp: ['sustain'], arp: ['broken', 'alberti', 'three', 'pedal'], pad: 'hold', lead: {kind: 'sparse', colourful: .2, glide: .1, form: 'sentence'},
    roles: {drums: 'drums', bass: 'bass', keys: 'arp', pad: 'pad', lead: 'lead', vox: 'vox'}},
  lofi: {form: 'beat', harmony: {kind: 'loop', ext: 3}, drums: {idioms: ['lofi', 'boombap', 'lofi'], ghost: .35, open: .15, push: .3, rolls: 0, fill: 'snare', layers: ['sh', 'r'], loose: 1.3},
    bass: ['two', 'synth', 'roots', 'walk'], comp: ['push', 'charleston', 'gospel'], arp: ['broken', 'up'], pad: 'hold', lead: {kind: 'hook', colourful: .8, glide: 0, form: 'sentence'},
    roles: {drums: 'drums', bass: 'bass', keys: 'comp', gtr: 'counter', lead: 'lead', dust: 'texture'}},
  jazz: {form: 'jazz', harmony: {kind: 'jazz', ext: 2}, drums: {idioms: ['swing', 'brush'], ghost: 0, open: 0, push: 0, rolls: 0, fill: 'brush', layers: [], loose: 1},
    bass: ['walk'], comp: ['charleston', 'charleston', 'push'], arp: ['up'], pad: 'hold', lead: {kind: 'line', colourful: .9, glide: 0, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', keys: 'comp', horn: 'lead', second: 'counter'}},
  bossa: {form: 'song', harmony: {kind: 'functional', ext: 2}, drums: {idioms: ['bossa', 'samba'], ghost: .1, open: 0, push: 0, rolls: 0, fill: 'perc', layers: ['sh', 'cl', 'cgh'], loose: 1},
    bass: ['bossa'], comp: ['bossa', 'bossa'], arp: ['broken'], pad: 'hold', lead: {kind: 'hook', colourful: .8, glide: 0, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', gtr: 'comp', lead: 'lead', keys: 'counter', strings: 'pad'}},
  citypop: {form: 'song', harmony: {kind: 'functional', ext: 2}, drums: {idioms: ['citypop', 'pop', 'disco'], ghost: .25, open: .4, push: .35, rolls: 0, fill: 'toms', layers: ['sh', 'tb', 'cgh'], loose: .9},
    bass: ['funk', 'octave', 'synth'], comp: ['push', 'stabs', 'gospel'], arp: ['up', 'broken'], pad: 'hold', lead: {kind: 'hook', colourful: .7, glide: .05, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', keys: 'comp', gtr: 'arp', pad: 'pad', lead: 'lead', top: 'counter'}},
  disco: {form: 'song', harmony: {kind: 'loop', ext: 2}, drums: {idioms: ['disco', 'funk'], ghost: .2, open: .5, push: .3, rolls: 0, fill: 'toms', layers: ['cgh', 'tb', 'cb', 'sh'], loose: .8},
    bass: ['octave', 'octave', 'funk'], comp: ['clav', 'offbeat', 'push'], arp: ['up'], pad: 'hold', lead: {kind: 'hook', colourful: .5, glide: 0, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', clav: 'comp', keys: 'comp2', strings: 'lead', brass: 'counter', perc: 'perc'}},
  synthwave: {form: 'song', harmony: {kind: 'loop', ext: 1}, drums: {idioms: ['synthpop', 'motorik', 'pop'], ghost: 0, open: .2, push: .3, rolls: 0, fill: 'toms', layers: ['sh', 'tb'], loose: .5},
    bass: ['eighths', 'octave', 'gallop'], comp: ['sustain'], arp: ['updown', 'up', 'phase', 'climb'], pad: 'hold', lead: {kind: 'hook', colourful: .3, glide: .25, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', arp: 'arp', pad: 'pad', lead: 'lead', bells: 'counter'}},
  chiptune: {form: 'song', harmony: {kind: 'functional', ext: 0}, drums: {idioms: ['synthpop', 'rock', 'breaks'], ghost: 0, open: 0, push: .4, rolls: .1, fill: 'snare', layers: [], loose: 0},
    bass: ['octave', 'eighths', 'gallop'], comp: ['pulse'], arp: ['up', 'updown', 'alberti'], pad: 'hold', lead: {kind: 'riff', colourful: .2, glide: .1, form: 'sentence'},
    roles: {drums: 'drums', bass: 'bass', arp: 'arp', lead: 'lead', echo: 'counter'}},
  shoegaze: {form: 'song', harmony: {kind: 'loop', ext: 1}, drums: {idioms: ['rock', 'motorik', 'half'], ghost: .15, open: .4, push: .3, rolls: 0, fill: 'toms', layers: ['tb'], loose: 1},
    bass: ['eighths', 'roots'], comp: ['strum', 'pulse'], arp: ['broken', 'updown'], pad: 'hold', lead: {kind: 'long', colourful: .6, glide: .15, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', wall: 'comp', gtr: 'arp', pad: 'pad', lead: 'lead'}},
  folk: {form: 'song', harmony: {kind: 'functional', ext: 0}, drums: {idioms: ['ballad', 'pulse'], ghost: .1, open: 0, push: .1, rolls: 0, fill: 'snare', layers: ['sh', 'tb'], loose: 1},
    bass: ['two', 'roots'], comp: ['strum', 'folk', 'ballad'], arp: ['broken', 'alberti'], pad: 'hold', lead: {kind: 'hook', colourful: .2, glide: 0, form: 'period'},
    roles: {gtr: 'comp', bass: 'bass', drums: 'drums', pick: 'arp', tune: 'lead', drone: 'pad'}},
  dub: {form: 'beat', harmony: {kind: 'modal', ext: 1}, drums: {idioms: ['onedrop', 'steppers'], ghost: .1, open: .1, push: .2, rolls: 0, fill: 'snare', layers: ['r', 'sh'], loose: 1},
    bass: ['dub'], comp: ['skank'], arp: ['broken'], pad: 'hold', lead: {kind: 'sparse', colourful: .3, glide: 0, form: 'sentence'},
    roles: {drums: 'drums', bass: 'bass', skank: 'comp', horn: 'lead', perc: 'perc', pad: 'pad'}},
  ambient: {leadInst: ['shimmer.vol-3', 'flute.rev45', 'voice.vowel=o.rev50', 'celestial.grain30'], form: 'ambient', harmony: {kind: 'modal', ext: 3}, drums: null,
    bass: ['pedal'], comp: ['sustain'], arp: ['broken', 'wide', 'ripple'], pad: 'swell', lead: {kind: 'sparse', colourful: .9, glide: 0, form: 'free'},
    roles: {pad: 'pad', glass: 'pad2', pluck: 'arp', bowl: 'counter', drone: 'bass', air: 'texture'}},
  minimal: {leadInst: ['marimba.oct1', 'vibes', 'celesta.vol-2'], form: 'process', harmony: {kind: 'modal', ext: 2}, drums: {idioms: ['ticks', 'pulse'], ghost: 0, open: 0, push: 0, rolls: 0, fill: 'none', layers: [], loose: .3},
    bass: ['pedal', 'two'], comp: ['pulse'], arp: ['phase', 'three', 'five', 'seven'], pad: 'hold', lead: {kind: 'riff', colourful: .5, glide: 0, form: 'free'},
    roles: {one: 'arp', two: 'arp2', three: 'comp', low: 'bass', voices: 'pad', pulse: 'perc'}},
  chamber: {form: 'classical', harmony: {kind: 'functional', ext: 1}, drums: null,
    bass: ['roots', 'walk', 'two'], comp: ['pulse', 'sustain'], arp: ['alberti', 'broken', 'up'], pad: 'hold', lead: {kind: 'line', colourful: .3, glide: 0, form: 'period'},
    roles: {high: 'lead', mid: 'counter', low: 'bass', cont: 'arp', bed: 'pad'}},
  baroque: {form: 'period', forms: ['fugue', 'invention', 'canon', 'binary', 'passacaglia', 'chorale-prelude'], period: {bass: .45, voice: .5}, harmony: {kind: 'baroque', ext: 0}, drums: null,
    bass: ['walk'], comp: ['pulse', 'sustain'], arp: ['broken', 'alberti'], pad: 'hold', lead: {kind: 'line', colourful: 0, glide: 0, form: 'sentence'},
    roles: {lead: 'lead', second: 'voice2', alto: 'voice3', bass: 'bass', cont: 'comp'}},
  classical: {form: 'period', forms: ['sonata', 'minuet-trio', 'rondo', 'variations'], period: {bass: .2, voice: .3}, harmony: {kind: 'galant', ext: 0}, drums: null,
    bass: ['roots'], comp: ['sustain', 'pulse'], arp: ['alberti', 'alberti', 'broken'], pad: 'hold', lead: {kind: 'galant', colourful: 0, glide: 0, form: 'period'},
    roles: {lead: 'lead', alberti: 'arp', bass: 'bass', second: 'counter', bed: 'pad'}},
  romantic: {form: 'period', forms: ['ternary', 'ternary', 'variations'], period: {bass: .15, voice: .25}, harmony: {kind: 'romantic', ext: 1}, drums: null,
    bass: ['roots'], comp: ['sustain'], arp: ['wide', 'pinky', 'climb'], pad: 'hold', lead: {kind: 'cantabile', colourful: .3, glide: 0, form: 'period'},
    roles: {lead: 'lead', waves: 'arp', bass: 'bass', second: 'counter', bed: 'pad'}},
  impressionist: {form: 'period', forms: ['arch', 'ternary'], period: {bass: .05, voice: .2, finest: 2}, harmony: {kind: 'impressionist', ext: 3}, drums: null,
    bass: ['pedal'], comp: ['sustain'], arp: ['ripple', 'wide', 'up', 'five'], pad: 'swell', lead: {kind: 'long', colourful: .9, glide: 0, form: 'free'},
    roles: {lead: 'lead', harp: 'arp', mist: 'pad', second: 'counter', bass: 'bass'}},
  renaissance: {form: 'period', forms: ['motet', 'motet', 'hymn'], period: {bass: .25, voice: .3, finest: 2}, harmony: {kind: 'renaissance', ext: 0}, drums: null,
    bass: ['roots'], comp: ['sustain'], arp: ['broken'], pad: 'hold', lead: {kind: 'chant', colourful: 0, glide: 0, form: 'period'},
    roles: {sop: 'lead', alto: 'voice2', tenor: 'voice3', bassus: 'bass', lute: 'pad'}},
  process: {form: 'period', forms: ['minimalism'], period: {bass: 0, voice: .15, finest: 4}, harmony: {kind: 'process', ext: 0}, drums: null,
    bass: ['pedal'], comp: ['pulse'], arp: ['broken', 'three', 'five', 'pinky'], pad: 'hold', lead: {kind: 'long', colourful: .3, glide: 0, form: 'free'},
    roles: {one: 'arp', two: 'arp2', low: 'bass', organ: 'pad', line: 'lead', third: 'counter'}},
  cinematic: {form: 'classical', harmony: {kind: 'mediant', ext: 1}, drums: {idioms: ['taiko', 'heartbeat'], ghost: 0, open: 0, push: 0, rolls: 0, fill: 'perc', layers: [], loose: .8},
    bass: ['pedal', 'roots'], comp: ['sustain', 'pulse'], arp: ['broken', 'alberti', 'pedal'], pad: 'swell', lead: {kind: 'long', colourful: .5, glide: 0, form: 'sentence'},
    roles: {strings: 'pad', low: 'bass', ost: 'arp', horn: 'counter', tune: 'lead', choir: 'pad2', drums: 'drums'}},
  gamelan: {form: 'process', harmony: {kind: 'modal', ext: 0}, drums: {idioms: ['taiko', 'ticks'], ghost: 0, open: 0, push: 0, rolls: 0, fill: 'perc', layers: [], loose: .6},
    bass: ['pedal'], comp: ['sustain'], arp: ['three', 'five', 'pedal'], pad: 'hold', lead: {kind: 'sparse', colourful: .2, glide: 0, form: 'free'},
    roles: {one: 'arp', two: 'arp2', gong: 'bass', tune: 'lead', drone: 'pad', drums: 'drums', air: 'texture'}},
  // Styles with several feels list them: each feel names a tempo range and what it changes, from grooves
  // and part kinds to the band (`seats`: a seat id to its changes, or null to leave it out; `add`: new seats).
  latin: {form: 'band', harmony: {kind: 'loop', ext: 1}, drums: {idioms: ['cascara', 'salsa'], ghost: 0, open: 0, push: 0, rolls: 0, fill: 'conga', layers: ['bgh', 'gu', 'cb'], loose: .6},
    bass: ['tumbao'], comp: ['montuno'], arp: ['broken'], pad: 'hold', lead: {kind: 'riff', colourful: .4, glide: 0, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', piano: 'comp', horn: 'lead', second: 'counter'},
    feels: [
      {name: 'salsa', tempo: [164, 200], energy: .4},
      {name: 'son', tempo: [96, 126], energy: -.2, drums: {idioms: ['son', 'salsa']}, lead: {kind: 'hook'},
        seats: {piano: {inst: ['piano', 'nylon', 'steel.vol-1']}, horn: {inst: ['trumpet', 'mutetrumpet', 'flute']}}},
      {name: 'latinjazz', tempo: [132, 196], energy: .3, form: 'jazz', harmony: {kind: 'jazz', ext: 2}, lead: {kind: 'line', colourful: .8},
        seats: {horn: {inst: ['sax', 'flute', 'trumpet', 'vibes']}, second: {inst: ['vibes.vol-2', 'trombone.vol-2']}}},
      {name: 'cumbia', tempo: [88, 108], energy: 0, harmony: {kind: 'loop', ext: 0}, drums: {idioms: ['cumbia', 'cumbia'], layers: ['cb', 'sh']},
        bass: ['cumbia'], comp: ['offbeat'], lead: {kind: 'hook', colourful: .2},
        chords: ['i,iv,V7,i', 'I,V7,V7,I', 'i,i,V7,V7', 'I,IV,V7,I', 'i,bVII,bVI,V7'], bridge: ['iv,iv,i,V7', 'IV,IV,I,V7'],
        seats: {piano: {inst: ['accordion.vol-2', 'clean.vol-1', 'organ.vol-2']}, horn: {inst: ['accordion', 'flute', 'clarinet']}, second: {inst: ['flute.vol-2', 'accordion.vol-3']}}},
      {name: 'merengue', tempo: [132, 168], energy: .6, harmony: {kind: 'loop', ext: 0}, drums: {idioms: ['merengue', 'merengue']},
        chords: ['I,V7,V7,I', 'I,IV,V7,I', 'i,V7,V7,i', 'i,iv,V7,i'], seats: {horn: {inst: ['sax', 'altosax', 'accordion']}}}
    ]},
  afro: {form: 'band', harmony: {kind: 'modal', ext: 1}, drums: {idioms: ['afrobeat', 'afrobeat'], ghost: .25, open: .3, push: .2, rolls: 0, fill: 'toms', layers: ['cgh', 'cb', 'tb'], loose: .8},
    bass: ['afro'], comp: ['palm'], arp: ['broken'], pad: 'hold', lead: {kind: 'riff', colourful: .3, glide: 0, form: 'sentence'},
    roles: {drums: 'drums', perc: 'perc', bass: 'bass', gtr: 'comp', gtr2: 'comp2', organ: 'pad', horn: 'lead', second: 'counter'},
    feels: [
      {name: 'afrobeat', tempo: [100, 120], energy: .4},
      {name: 'highlife', tempo: [108, 128], energy: .2, modes: ['maj', 'mix'], harmony: {kind: 'functional', ext: 1}, drums: {idioms: ['afro', 'afro']},
        lead: {kind: 'hook', colourful: .4, form: 'period'}, chords: ['I,IV,I,V', 'I,vi,IV,V', 'I,IV,V,IV', 'I,I,IV,V'], bridge: ['IV,IV,I,V', 'vi,IV,V,V'],
        seats: {horn: {inst: ['trumpet', 'sax', 'clean.dly20']}, organ: null}},
      {name: 'amapiano', tempo: [108, 116], energy: -.1, modes: ['dor', 'min'], space: 'plate', echo: '8d.fb35', harmony: {kind: 'loop', ext: 2},
        drums: {idioms: ['amapiano', 'amapiano'], ghost: 0, open: .2, push: 0, fill: 'clap', layers: ['cb', 'tb'], loose: .6},
        bass: ['log'], lead: {kind: 'sparse', colourful: .7, form: 'sentence'},
        chords: ['im9,ivm9', 'im9,im9,ivm9,bVII13', 'im11,bVImaj9,ivm9,ivm9', 'im9,bIIImaj7,bVImaj7,bVII6'], bridge: ['ivm9,ivm9,bVImaj9,bVII13', 'bVImaj7,bVImaj7,ivm9,V7s9'],
        seats: {perc: {idioms: ['afro']}, bass: {inst: ['b808', 'b808.lp900']}, gtr: {inst: ['epiano', 'piano.vol-1', 'epiano.cho20'], comp: ['gospel', 'push']}, gtr2: null,
          organ: {inst: ['warm.vol-3', 'airpad.vol-3', 'stringpad.vol-3'], chance: .8}, horn: {inst: ['sax.dly25', 'flute.dly25', 'voice.vowel=a.dly30']}, second: {inst: ['sax.vol-3', 'flute.vol-3']}}}
    ]},
  funk: {form: 'band', harmony: {kind: 'modal', ext: 2}, drums: {idioms: ['funk', 'strut', 'funk'], ghost: .4, open: .35, push: .3, rolls: 0, fill: 'snare', layers: ['cgh', 'tb', 'cb'], loose: .7},
    bass: ['groove', 'groove', 'funk'], comp: ['clav'], arp: ['up'], pad: 'hold', lead: {kind: 'riff', colourful: .5, glide: .05, form: 'sentence'},
    roles: {drums: 'drums', bass: 'bass', clav: 'comp', gtr: 'comp2', brass: 'comp3', lead: 'lead', perc: 'perc'},
    feels: [
      {name: 'dorian', tempo: [92, 118]},
      {name: 'dominant', tempo: [96, 118], modes: ['mix'], chords: ['I7', 'I9,I9,IV9,IV9', 'I7,IV9', 'I7s9'], bridge: ['IV9,IV9,I7,I7', 'bVII9,bVII9,IV9,IV9']}
    ]},
  rock: {form: 'band', harmony: {kind: 'loop', ext: 0}, drums: {idioms: ['rock', 'anthem'], ghost: .15, open: .4, push: .35, rolls: 0, fill: 'toms', layers: ['tb'], loose: .9},
    bass: ['eighths', 'roots'], comp: ['drive'], arp: ['broken', 'updown'], pad: 'hold', lead: {kind: 'hook', colourful: .25, glide: .05, form: 'period'},
    lift: true, arpRate: 8, roles: {drums: 'drums', bass: 'bass', gtr: 'comp', gtr2: 'arp', lead: 'lead', organ: 'pad'},
    feels: [
      {name: 'anthem', tempo: [120, 160], energy: .6},
      {name: 'indie', tempo: [104, 134], energy: .1, harmony: {kind: 'loop', ext: 1}, drums: {idioms: ['indie', 'rock']},
        seats: {gtr: {inst: ['clean.vol-1.vo=triad', 'crunch.vol-1.vo=triad', 'steel.vol-1.vo=open'], comp: ['strum', 'drive']}}},
      {name: 'ballad', tempo: [70, 90], energy: -.6, harmony: {kind: 'functional', ext: 1}, drums: {idioms: ['ballad', 'half'], ghost: .05, open: .1, push: .1, layers: []},
        bass: ['two', 'roots'], lead: {kind: 'hook', colourful: .4},
        seats: {gtr: {inst: ['steel.vo=open', 'clean.cho30.vo=open', 'nylon.vo=open'], comp: ['ballad', 'ring']}, gtr2: {inst: ['piano.vol-1', 'clean.cho30.dly25']},
          lead: {inst: ['voice', 'violin', 'clean.dly30.rev30']}, organ: {inst: ['strings.vol-3', 'organ.vol-4'], chance: .8}}},
      {name: 'postrock', tempo: [72, 120], energy: -.1, form: 'process', space: 'hall', echo: '4d.fb48', modes: ['maj', 'min'], harmony: {kind: 'loop', ext: 0},
        arpRate: 16, lift: false, drums: {idioms: ['postrock', 'half'], ghost: 0, open: .3, push: .2, layers: [], loose: 1}, bass: ['roots', 'eighths'], arp: ['three', 'pedal', 'ripple'],
        lead: {kind: 'long', colourful: .5}, chords: ['I,iii,IV,IV', 'vi,IV,I,V', 'Imaj7,Imaj7,IVmaj7,IVmaj7', 'i,bVI,bIII,bVII', 'I,V_3,vi,IV'],
        seats: {gtr: {inst: ['crunch.rev35.vo=power', 'shoegaze.vol-2.vo=open'], comp: ['ring', 'drive']}, gtr2: {inst: ['clean.dly35.rev30.vo=triad', 'clean.cho30.dly35.vo=triad']}, organ: null,
          lead: {inst: ['violin.rev35', 'voice.rev45', 'cello.rev35', 'glock.vol-3.dly30']}},
        add: [{id: 'top', inst: ['glock.vol-6.dly30', 'xylo.vol-4.dly30', 'celesta.vol-3.dly30'], chance: .8}], roles: {top: 'arp2'}}
    ]},
  hiphop: {form: 'beat', harmony: {kind: 'loop', ext: 2}, drums: {idioms: ['boombap', 'bap', 'boombap'], ghost: .2, open: .15, push: .25, rolls: 0, fill: 'snare', layers: ['sh', 'r'], loose: 1.1},
    bass: ['lock', 'lock', 'two'], comp: ['push', 'stabs', 'charleston'], arp: ['broken', 'alberti', 'three'], pad: 'hold', lead: {kind: 'hook', colourful: .6, glide: 0, form: 'sentence'},
    arpRate: 8, roles: {drums: 'drums', bass: 'bass', keys: 'comp', loop: 'arp', horn: 'lead', vox: 'vox', dust: 'texture'}},
  reggae: {form: 'band', harmony: {kind: 'loop', ext: 0}, drums: {idioms: ['onedrop', 'rockers', 'onedrop'], ghost: .1, open: .1, push: .15, rolls: 0, fill: 'snare', layers: ['sh', 'r'], loose: .9},
    bass: ['reggae', 'reggae', 'dub'], comp: ['skank'], arp: ['broken'], pad: 'hold', lead: {kind: 'hook', colourful: .3, glide: 0, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', skank: 'comp', organ: 'comp2', lead: 'lead', horns: 'counter'},
    feels: [
      {name: 'onedrop', tempo: [64, 80], energy: -.3, drums: {idioms: ['onedrop', 'onedrop']}},
      {name: 'rockers', tempo: [70, 84], energy: .2, drums: {idioms: ['rockers', 'steppers']}},
      {name: 'ska', tempo: [76, 84], energy: .5, shuffle: null, swing: [58, 62], modes: ['maj', 'min'], harmony: {kind: 'functional', ext: 0}, drums: {idioms: ['ska', 'ska']}, bass: ['walk'],
        seats: {skank: {comp: ['offbeat']}, organ: {inst: ['piano.vol-1', 'organ.vol-2'], comp: ['offbeat']}, lead: {inst: ['trumpet', 'sax', 'trombone']}, horns: {inst: ['trombone.vol-2', 'sax.vol-2'], chance: .9}}}
    ]},
  celtic: {form: 'tune', harmony: {kind: 'loop', ext: 0}, drums: {idioms: ['bodhran', 'bodhran'], ghost: 0, open: 0, push: 0, rolls: 0, fill: 'bodhran', layers: [], loose: .7},
    bass: ['pedal', 'two'], comp: ['strum', 'folk'], arp: ['broken', 'alberti', 'updown'], pad: 'hold', lead: {kind: 'line', colourful: .1, glide: 0, form: 'period'},
    arpRate: 8, roles: {drums: 'drums', gtr: 'comp', harp: 'arp', drone: 'bass', fiddle: 'lead', whistle: 'counter'},
    feels: [
      {name: 'reel', tempo: [96, 120], energy: .4},
      {name: 'hornpipe', tempo: [80, 96], energy: .1, shuffle: [62, 66]},
      {name: 'air', tempo: [80, 88], energy: -.7, form: 'classical', space: 'hall', human: 30, harmony: {kind: 'functional', ext: 0}, comp: ['ballad', 'sustain'], arp: ['broken', 'wide'],
        lead: {kind: 'hook', colourful: .2}, seats: {drums: null, gtr: {inst: ['nylon.vol-1', 'steel.vol-2']}, fiddle: {inst: ['violin', 'whistle', 'flute', 'voice']}, harp: {chance: 1}}}
    ]},
  hyperpop: {form: 'hyperpop', harmony: {kind: 'loop', ext: 1}, drums: {idioms: ['hyperpop'], ghost: .04, open: .1, push: .2, rolls: .25, fill: 'trap', layers: ['r'], loose: .35},
    bass: ['sprint', 'sprint', 'slide'], comp: ['stabs', 'push'], arp: ['five', 'ripple', 'pinky'], pad: 'hold', lead: {kind: 'hook', colourful: .55, glide: .55, form: 'period'},
    roles: {drums: 'drums', bass: 'bass', lead: 'lead', reply: 'reply', arp: 'arp', pad: 'pad'},
    feels: [
      {name: 'hyperpop', tempo: [154, 170], energy: .5},
      {name: 'digicore', tempo: [166, 182], energy: .8, modes: ['min', 'maj'], drums: {idioms: ['digicore'], rolls: .48, fill: 'breaks'},
        bass: ['slide', 'sprint'], lead: {kind: 'riff', form: 'sentence'}, pad: 'halves', echo: '16d.fb30',
        seats: {lead: {inst: ['filament.port68.warp55.uni3.det9.drive16.dly20']}, reply: {inst: ['pluck.reg65.warp62.lift24.pan36.human0.port52.gate71.dly18.vol-3']}}}
    ]},
  industrial: {form: 'industrial', harmony: {kind: 'modal', ext: 0}, drums: {idioms: ['industrial'], ghost: 0, open: .1, push: .15, rolls: .06, fill: 'breaks', layers: ['cb'], loose: .15},
    bass: ['piston'], comp: ['offbeat', 'stabs'], arp: ['three', 'seven', 'phase'], pad: 'hold', lead: {kind: 'riff', colourful: .15, glide: .35, form: 'sentence'},
    roles: {drums: 'drums', bass: 'bass', lead: 'lead', reply: 'reply', arp: 'arp', pad: 'pad'},
    feels: [
      {name: 'industrial', tempo: [140, 154], energy: .4},
      {name: 'hardtechno', tempo: [154, 168], energy: .9, drums: {idioms: ['hardtechno'], push: .3, rolls: .15, layers: ['r']},
        bass: ['piston', 'sprint'], arp: ['pedal', 'three'], echo: '16.fb19',
        seats: {lead: {inst: ['shard.port58.warp64.hp240.vol-4']}, reply: {inst: ['pulsepluck.reg58.pan32.human0.port44.gate68.drive24.fold43.lift23.vol-3']}}}
    ]}
});

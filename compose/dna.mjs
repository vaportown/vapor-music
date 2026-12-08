import {table} from '../track/table.mjs';

// How each style writes, beyond its palette in styles.mjs: the way it thinks
// about harmony, how its drummer plays, what its bass and comping do, what
// kind of tune it carries, and the shape of a piece in it. The composer reads
// these alongside the style's seats; a blend reads them from several styles.
//
//   form      edm | beat | song | jazz | ambient | classical | process | period (a concert form from `forms`)
//   forms     for a period style: the forms of compose/classical.mjs it writes in
//   period    for a period style: how much the bass moves (0–1)
//   harmony   {kind: loop | functional | jazz | modal | mediant, ext: 0–3 colour}
//   drums     {idioms, ghost, open, push, rolls, fill, layers, loose}
//   bass      kinds of bass line to choose from (compose/parts.mjs)
//   comp      comping rhythms, arp: arpeggio cells, pad: hold | halves | swell
//   lead      {kind: hook | sparse | line | long | riff | chop, colourful, glide, form: period | sentence}
//   roles     which seat plays which role: drums perc bass comp arp pad lead counter vox texture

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
    roles: {one: 'arp', two: 'arp2', gong: 'bass', tune: 'lead', drone: 'pad', drums: 'drums', air: 'texture'}}
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from './table.mjs';
// Every instrument a score can name. The list is organised the way a starter
// DAW library is: twelve families that do not overlap, each covering its
// ground from acoustic to electronic. An entry here is only what a composer
// or a performer needs to know; the sound itself lives in audio/patches.mjs
// under the same id.
//
//   role    what the part usually does, which decides how its digits read
//   frame   K digits are degrees of the key (melody)
//           R digits are degrees above the chord root (bass, riffs)
//           V digits are fingers of the voiced chord, x plays them all (keys, guitar, pads, arps)
//   center  the MIDI pitch its home octave sits around
//   gate    how much of a written note is held (1 = fully legato, 0 = let it ring by itself)
//   gm      nearest General MIDI program, for export

const pitched = (family, role, frame, center, gate) => (id, name, gm, extra = {}) =>
  ({id, name, family, kind: 'pitched', role, frame, center, gate, gm, ...extra});

const keys = pitched('keys', 'chords', 'V', 60, .92);
const mallets = pitched('mallets', 'melody', 'K', 72, 0);
const plucked = pitched('plucked', 'chords', 'V', 55, .96);
const bass = pitched('bass', 'bass', 'R', 38, .9);
const bowed = pitched('bowed', 'melody', 'K', 64, 1);
const brass = pitched('brass', 'melody', 'K', 62, .94);
const winds = pitched('winds', 'melody', 'K', 72, .97);
const voice = pitched('voice', 'chords', 'V', 62, 1);
const lead = pitched('lead', 'melody', 'K', 72, .9);
const pad = pitched('pad', 'chords', 'V', 60, 1);
const pluck = pitched('pluck', 'arp', 'V', 67, 0);

const kit = (id, name, gm, style) => ({id, name, family: 'drums', kind: 'kit', role: 'drums', gm, style});
const field = (id, name) => ({id, name, family: 'field', kind: 'field', role: 'texture', gate: 1});

export const instruments = Object.freeze([
  // Keys: hammers, tines, reeds and pipes under a keyboard.
  keys('piano', 'Grand piano', 0),
  keys('upright', 'Felt upright', 1, {gate: .95}),
  keys('epiano', 'Tine electric piano', 4),
  keys('wurli', 'Reed electric piano', 4),
  keys('dx', 'FM electric piano', 5),
  keys('clav', 'Clavinet', 7, {gate: .7}),
  keys('harpsi', 'Harpsichord', 6, {gate: .9}),
  keys('organ', 'Drawbar organ', 16, {gate: 1}),
  keys('church', 'Pipe organ', 19, {gate: 1}),
  keys('accordion', 'Accordion', 21, {gate: 1}),
  keys('bandoneon', 'Bandoneon', 23, {center: 64, role: 'melody', frame: 'K'}),
  keys('celesta', 'Celesta', 8, {center: 76, gate: 0, role: 'melody', frame: 'K'}),
  keys('toypiano', 'Toy piano', 8, {center: 76, gate: 0, role: 'melody', frame: 'K'}),

  // Mallets: tuned bars, bells and bowls that are struck and left to ring.
  mallets('vibes', 'Vibraphone', 11),
  mallets('marimba', 'Marimba', 12, {center: 64}),
  mallets('xylo', 'Xylophone', 13, {center: 79}),
  mallets('glock', 'Glockenspiel', 9, {center: 84}),
  mallets('kalimba', 'Kalimba', 108, {center: 72}),
  mallets('musicbox', 'Music box', 10, {center: 79}),
  mallets('bells', 'Tubular bells', 14, {center: 67}),
  mallets('steelpan', 'Steel pan', 114, {center: 67}),
  mallets('bowls', 'Singing bowls', 98, {center: 67}),
  mallets('gong', 'Low bronze gong', 112, {center: 42}),
  mallets('gamelan', 'Bronze gamelan', 112, {center: 72}),
  mallets('tabla', 'Tuned tabla', 116, {center: 60}),
  mallets('balafon', 'Balafon', 12, {center: 64}),

  // Plucked: strings set moving by a finger or a pick.
  plucked('nylon', 'Nylon guitar', 24),
  plucked('steel', 'Steel-string guitar', 25),
  plucked('clean', 'Clean electric guitar', 27),
  plucked('jazzgtr', 'Hollow-body guitar', 26),
  plucked('muted', 'Palm-muted guitar', 28, {gate: .5, role: 'arp'}),
  plucked('crunch', 'Overdriven guitar', 29),
  plucked('shoegaze', 'Shoegaze guitar', 30, {gate: 1}),
  plucked('harp', 'Concert harp', 46, {center: 67, gate: 0, role: 'arp'}),
  plucked('koto', 'Koto', 107, {center: 67, gate: 0, role: 'melody', frame: 'K'}),
  plucked('sitar', 'Sitar', 104, {center: 62, gate: 0, role: 'melody', frame: 'K'}),
  plucked('banjo', 'Banjo', 105, {center: 62, gate: 0, role: 'arp'}),
  plucked('pizz', 'Pizzicato strings', 45, {center: 60, gate: 0, role: 'arp'}),
  plucked('mandolin', 'Mandolin', 25, {center: 67, gate: .8, role: 'melody', frame: 'K'}),
  plucked('oud', 'Oud', 24, {center: 57, gate: .95, role: 'melody', frame: 'K'}),
  plucked('kora', 'Kora', 46, {center: 67, gate: 0, role: 'arp'}),
  plucked('charango', 'Charango', 25, {center: 69, gate: .86}),
  plucked('pipa', 'Pipa', 105, {center: 62, gate: .87, role: 'melody', frame: 'K'}),
  plucked('tanpura', 'Tanpura', 104, {center: 54, gate: 0, frame: 'K', role: 'arp'}),
  plucked('heavy', 'Palm-muted high-gain guitar', 30, {center: 45, frame: 'R', gate: .71}),

  // Bass: whatever holds the bottom octave, acoustic to synthetic.
  bass('ubass', 'Upright bass', 32, {gate: .85}),
  bass('fingerbass', 'Finger bass', 33),
  bass('pickbass', 'Picked bass', 34, {gate: .8}),
  bass('fretless', 'Fretless bass', 35, {gate: .97}),
  bass('slap', 'Slap bass', 36, {gate: .6}),
  bass('sub', 'Sine sub', 38, {center: 36, gate: .98}),
  bass('fuse', 'Clipped pulse bass', 38, {center: 39, gate: .92}),
  bass('b808', '808 bass', 38, {center: 36, gate: 1}),
  bass('logdrum', 'Log drum', 38, {center: 38, gate: .68}),
  bass('reese', 'Reese bass', 39, {gate: 1}),
  bass('acid', 'Acid bass', 38, {gate: .6, center: 40}),
  bass('moog', 'Ladder bass', 39, {gate: .85}),
  bass('fmbass', 'FM bass', 39, {gate: .8}),
  bass('pluckbass', 'Muted synth bass', 38, {gate: .7}),
  bass('contour', 'Contour bass', 38, {gate: .85}),

  // Bowed: sustained strings, solo and section.
  bowed('violin', 'Violin', 40, {center: 74}),
  bowed('erhu', 'Erhu', 110, {center: 69}),
  bowed('viola', 'Viola', 41, {center: 64}),
  bowed('cello', 'Cello', 42, {center: 52}),
  bowed('contrabass', 'Contrabass', 43, {center: 38, role: 'bass', frame: 'R'}),
  bowed('strings', 'String section', 48, {center: 62, role: 'chords', frame: 'V'}),
  bowed('trem', 'Tremolo strings', 44, {center: 64, role: 'chords', frame: 'V'}),

  // Brass: lips against a mouthpiece.
  brass('trumpet', 'Trumpet', 56, {center: 70}),
  brass('mutetrumpet', 'Muted trumpet', 59, {center: 70}),
  brass('trombone', 'Trombone', 57, {center: 55}),
  brass('horn', 'French horn', 60, {center: 58}),
  brass('tuba', 'Tuba', 58, {center: 40, role: 'bass', frame: 'R'}),
  brass('brass', 'Brass section', 61, {center: 60, role: 'chords', frame: 'V', gate: .85}),

  // Winds: a column of air, split by an edge or a reed.
  winds('flute', 'Flute', 73, {center: 76}),
  winds('clarinet', 'Clarinet', 71, {center: 67}),
  winds('oboe', 'Oboe', 68, {center: 72}),
  winds('coranglais', 'English horn', 69, {center: 62}),
  winds('dizi', 'Dizi', 72, {center: 76}),
  winds('bansuri', 'Bansuri', 73, {center: 67}),
  winds('quena', 'Quena', 77, {center: 76}),
  winds('bassoon', 'Bassoon', 70, {center: 50}),
  winds('barisax', 'Baritone saxophone', 67, {center: 49}),
  winds('sax', 'Tenor saxophone', 66, {center: 60}),
  winds('altosax', 'Alto saxophone', 65, {center: 67}),
  winds('panflute', 'Pan flute', 75, {center: 74}),
  winds('shakuhachi', 'Shakuhachi', 77, {center: 69}),
  winds('ocarina', 'Ocarina', 79, {center: 79}),
  winds('whistle', 'Tin whistle', 78, {center: 84}),
  winds('harmonica', 'Harmonica', 22, {center: 67}),

  // Voice: sung vowels, from one singer to a choir to chopped syllables.
  voice('choir', 'Choir aahs', 52),
  voice('oohs', 'Choir oohs', 53),
  voice('voice', 'Solo voice', 54, {center: 67, role: 'melody', frame: 'K', gate: .96}),
  voice('emma', 'Sine guide for local vocals', 80, {center: 64, role: 'melody', frame: 'K', gate: .96}),
  voice('chop', 'Vocal chops', 54, {center: 72, role: 'melody', frame: 'K', gate: .8}),
  voice('hum', 'Humming', 53, {center: 60}),
  voice('vocoder', 'Vocoder', 54, {center: 60}),

  // Lead: one synthesizer voice in front.
  lead('shard', 'Glass unison lead', 81, {gate: .94}),
  lead('filament', 'Sliding sine lead', 80, {gate: 1}),
  lead('saw', 'Saw lead', 81),
  lead('square', 'Square lead', 80),
  lead('pulse', 'Pulse-width lead', 80),
  lead('sine', 'Sine lead', 80, {gate: .95}),
  lead('tri', 'Triangle lead', 80),
  lead('supersaw', 'Supersaw', 81, {role: 'chords', frame: 'V', center: 64}),
  lead('sync', 'Sync lead', 84),
  lead('fmlead', 'FM lead', 83),
  lead('chip', 'Chip lead', 80, {gate: .8}),
  lead('glide', 'Glide lead', 81, {center: 64, gate: 1}),

  // Pad: slow, wide, sustained synthesizer beds.
  pad('prism', 'Wide pulse pad', 89),
  pad('warm', 'Warm pad', 89),
  pad('stringpad', 'String-machine pad', 50),
  pad('glass', 'Glass pad', 92, {center: 67}),
  pad('choirpad', 'Choir pad', 91),
  pad('sweep', 'Sweep pad', 95),
  pad('airpad', 'Air pad', 99, {center: 67}),
  pad('shimmer', 'Shimmer pad', 98, {center: 72}),
  pad('poly', 'Chorus poly synth', 90, {gate: .92}),
  pad('drone', 'Analog drone', 89, {center: 43, frame: 'R', role: 'bass'}),

  // Pluck: short synthesizer notes made for arpeggios and patterns.
  pluck('pluck', 'Synth pluck', 87),
  pluck('sinepluck', 'Sine pluck', 102),
  pluck('pulsepluck', 'Pulse pluck', 80),
  pluck('bell', 'FM bell', 14, {center: 76}),
  pluck('glasspluck', 'Glass pluck', 10, {center: 74}),
  pluck('stab', 'Chord stab', 62, {role: 'chords', center: 62, gate: .4}),
  pluck('celestial', 'Celestial harp', 46, {center: 72}),
  pluck('blip', 'Sequencer blip', 85, {center: 72, gate: .3}),

  // Drums: kits and hand percussion. Their clips are written lane by lane.
  kit('kit', 'Studio kit', 0, 'acoustic'),
  kit('brushes', 'Brush kit', 40, 'brush'),
  kit('kimpact', 'Impact kit', 25, 'impact'),
  kit('k808', '808 kit', 25, '808'),
  kit('k909', '909 kit', 26, '909'),
  kit('k80s', 'Eighties machine kit', 16, 'linn'),
  kit('chipkit', 'Chip kit', 25, 'chip'),
  kit('klofi', 'Dusty kit', 8, 'lofi'),
  kit('perc', 'Hand percussion', 0, 'hand'),
  kit('skins', 'Frame drums and cajón', 0, 'skins'),

  // Field: unpitched air, water and surface noise.
  field('surf', 'Surf'),
  field('rain', 'Rain'),
  field('wind', 'Wind'),
  field('brook', 'Brook'),
  field('birds', 'Birds'),
  field('insects', 'Night insects'),
  field('fire', 'Fire'),
  field('vinyl', 'Vinyl crackle'),
  field('hiss', 'Tape hiss')
].map(entry => Object.freeze(entry)));

const byId = new Map(instruments.map(entry => [entry.id, entry]));
export const families = Object.freeze(['keys', 'mallets', 'plucked', 'bass', 'bowed', 'brass', 'winds', 'voice',
  'lead', 'pad', 'pluck', 'drums', 'field']);

// Older or more familiar names a composer may reach for.
const aliases = table({rhodes: 'epiano', ep: 'epiano', grand: 'piano', felt: 'upright', wurlitzer: 'wurli', hammond: 'organ',
  pipeorgan: 'church', vibraphone: 'vibes', glockenspiel: 'glock', xylophone: 'xylo', tubular: 'bells',
  acoustic: 'steel', guitar: 'steel', electric: 'clean', egtr: 'clean', dist: 'crunch', bassguitar: 'fingerbass',
  ebass: 'fingerbass', doublebass: 'ubass', upbass: 'ubass', '808': 'b808', tb303: 'acid', '303': 'acid',
  subbass: 'sub', synthbass: 'moog', stringsection: 'strings', tremolo: 'trem', frenchhorn: 'horn',
  baritonesax: 'barisax', tenorsax: 'sax', saxophone: 'sax', alto: 'altosax', aahs: 'choir', vox: 'voice', chops: 'chop',
  sawlead: 'saw', squarelead: 'square', sinelead: 'sine', lead: 'saw', pad: 'warm', warmpad: 'warm',
  strpad: 'stringpad', pwm: 'stringpad', fmbell: 'bell', arp: 'pluck', synthpluck: 'pluck', drums: 'kit',
  acoustickit: 'kit', tr808: 'k808', tr909: 'k909', linn: 'k80s', lofi: 'klofi', percussion: 'perc',
  ocean: 'surf', waves: 'surf', sea: 'surf', stream: 'brook', water: 'brook', crickets: 'insects', crackle: 'vinyl',
  noise: 'hiss', tape: 'hiss', uprightbass: 'ubass', contourbass: 'contour', chorus: 'poly', polysynth: 'poly', juno: 'poly', harpsichord: 'harpsi', mellotron: 'stringpad'});

/** Look up an instrument by id or familiar alias. Unknown names return undefined. */
export const instrument = id => byId.get(id) ?? byId.get(aliases[id]);

// Kit lanes. Each kit plays the same lane names with its own sounds, so a
// groove moves between kits unchanged. `gm` is the General MIDI drum note.
export const lanes = table({
  k: {name: 'Kick', gm: 36}, s: {name: 'Snare', gm: 38}, c: {name: 'Clap', gm: 39}, r: {name: 'Rim', gm: 37},
  h: {name: 'Closed hat', gm: 42, choke: 'hat'}, o: {name: 'Open hat', gm: 46, choke: 'hat'},
  p: {name: 'Pedal hat', gm: 44, choke: 'hat'},
  lt: {name: 'Low tom', gm: 45}, mt: {name: 'Mid tom', gm: 47}, ht: {name: 'High tom', gm: 50},
  rd: {name: 'Ride', gm: 51}, rb: {name: 'Ride bell', gm: 53}, cr: {name: 'Crash', gm: 49},
  sh: {name: 'Shaker', gm: 70}, tb: {name: 'Tambourine', gm: 54}, cb: {name: 'Cowbell', gm: 56},
  cl: {name: 'Clave', gm: 75}, wb: {name: 'Woodblock', gm: 76}, tr: {name: 'Triangle', gm: 81},
  cgl: {name: 'Low conga', gm: 64}, cgh: {name: 'High conga', gm: 63},
  bgl: {name: 'Low bongo', gm: 61}, bgh: {name: 'High bongo', gm: 60},
  gu: {name: 'Guiro', gm: 73}, sn: {name: 'Finger snap', gm: 39}, tk: {name: 'Taiko', gm: 41},
  rise: {name: 'Riser', gm: 55, effect: true}, fall: {name: 'Downlifter', gm: 55, effect: true},
  imp: {name: 'Impact', gm: 35, effect: true}, rev: {name: 'Reverse cymbal', gm: 55, effect: true},
  nz: {name: 'Noise burst', gm: 55, effect: true}
});
const laneAliases = table({kick: 'k', bd: 'k', snare: 's', sd: 's', clap: 'c', cp: 'c', rim: 'r', rs: 'r', hat: 'h',
  hh: 'h', ch: 'h', open: 'o', oh: 'o', pedal: 'p', tom: 'mt', t1: 'ht', t2: 'mt', t3: 'lt', ride: 'rd',
  bell: 'rb', crash: 'cr', shaker: 'sh', tamb: 'tb', cowbell: 'cb', clave: 'cl', conga: 'cgh', bongo: 'bgh',
  snap: 'sn', taiko: 'tk', riser: 'rise', impact: 'imp', boom: 'imp', reverse: 'rev', noise: 'nz'});
export const lane = name => lanes[name] ? name : laneAliases[name];

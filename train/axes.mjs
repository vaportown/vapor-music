// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// What the training prompts are about, sampled by code so the spread is guaranteed rather than hoped for.
// Each tradition carries a weight; the classical, early and contrapuntal group is about a quarter of the total.

const T = (group, weight, names) => names.map(name => ({group, weight, name}));

export const traditions = [
  // ---- counterpoint and early music
  ...T('counterpoint', 1.4, [
    'baroque fugue (subject, answer, countersubject, episodes, stretto)', 'two-part invention in the manner of Bach', 'strict canon at the octave or fifth',
    'four-part chorale harmonisation', 'passacaglia or chaconne over a ground bass', 'trio sonata with two treble lines over continuo',
    'chorale prelude (a hymn tune in long notes with running counterpoint)', 'organ toccata and fugue', 'renaissance motet in modal polyphony',
    'renaissance madrigal', 'round for voices', 'species counterpoint exercise turned into a piece', 'double fugue', 'fughetta for harpsichord',
    'baroque concerto grosso', 'baroque dance suite movement (allemande, courante, sarabande, gigue)'
  ]),
  ...T('classical', 1.1, [
    'classical-era piano sonatina with Alberti bass', 'Mozart-style string quartet movement', 'Haydn-style minuet and trio in 3/4', 'theme and variations',
    'rondo', 'sonata-form first movement', 'classical serenade for winds', 'romantic piano nocturne', 'Chopin-like waltz', 'Schubert-like song without words',
    'romantic symphonic slow movement', 'lush late-romantic string elegy', 'impressionist piano piece with parallel chords and whole tones',
    'Satie-like gymnopédie', 'Ravel-like orchestral colour piece', 'minimalist process music with interlocking ostinatos', 'tintinnabuli-style sacred minimalism',
    'neoclassical chamber piece', 'solo cello suite movement', 'harp and flute duet', 'choral anthem', 'brass chorale', 'lullaby for music box and strings',
    'pastoral oboe piece', 'march for wind band', 'film-score adagio'
  ]),
  // ---- electronic
  ...T('electronic', 1, [
    'deep house', 'classic Chicago house', 'melodic techno', 'minimal techno', 'trance', 'progressive house', 'UK garage', 'two-step', 'drum and bass', 'liquid drum and bass',
    'jungle', 'breakbeat', 'synthwave', 'darksynth', 'vaporwave', 'chillwave', 'future garage', 'ambient techno', 'IDM', 'electro', 'disco house', 'nu-disco',
    'French touch filter house', 'downtempo', 'trip hop', 'chillout lounge', 'hyperpop', 'glitch pop', 'amapiano'
  ]),
  // ---- hip hop, r&b, pop, rock
  ...T('pop', 1, [
    'lofi hip hop', 'boom bap', 'trap', 'drill', 'jazzy hip hop', 'neo-soul', 'contemporary R&B', 'funk', 'disco', 'city pop', 'J-pop', 'K-pop ballad', 'synth-pop',
    'indie pop', 'bedroom pop', 'dream pop', 'shoegaze', 'post-rock', 'indie folk', 'americana', 'bluegrass', 'country ballad', 'delta blues', 'gospel', 'soul ballad',
    'power ballad', 'surf rock', 'yacht rock', 'motown'
  ]),
  // ---- jazz and latin
  ...T('jazz', 1, [
    'piano jazz trio ballad', 'bebop', 'cool jazz', 'modal jazz', 'hard bop', 'big band swing', 'gypsy jazz', 'smooth jazz', 'jazz waltz', 'bossa nova', 'samba',
    'salsa', 'cumbia', 'tango', 'bolero', 'son cubano', 'latin jazz', 'reggaeton', 'reggae', 'dub', 'ska'
  ]),
  // ---- world
  ...T('world', 1, [
    'Balinese gamelan', 'Javanese gamelan', 'Japanese koto and shakuhachi', 'Indian raga-inspired drone piece', 'Celtic reel', 'Irish slow air', 'Nordic folk',
    'klezmer', 'flamenco-tinged guitar', 'West African highlife', 'afrobeat', 'Ethio-jazz', 'Andean panpipe', 'Hawaiian slack-key', 'Chinese guzheng-inspired',
    'Middle Eastern oud-inspired', 'Balkan brass', 'sea shanty', 'Appalachian fiddle'
  ]),
  // ---- media and function
  ...T('media', 1, [
    'epic trailer music', 'sci-fi soundtrack', 'horror ambience', 'fantasy RPG town theme', 'boss battle', '8-bit chiptune', 'puzzle game loop', 'nature documentary',
    'meditation', 'sleep music', 'dark ambient', 'new age', 'study music', 'cooking show', 'podcast intro', 'corporate uplifting', 'children\'s TV', 'circus',
    'noir detective', 'spaghetti western', 'heist montage', 'wedding entrance', 'video essay background'
  ])
];

/** Kinds of request. Compose prompts come first; edit and continue requests are built later from accepted plans. */
export const tasks = [['compose', 80], ['hard', 20]];

/** How the prompt is written. */
export const registers = [
  ['a few comma-separated tags', 12], ['a short natural sentence', 18], ['a vivid scene or image', 14], ['an emotion or memory', 10],
  ['music-theory language (keys, forms, devices, instrumentation)', 10], ['a narrative arc across the piece (how it starts, builds, ends)', 9],
  ['a use or occasion ("for ...")', 7], ['one to three words', 6], ['a long detailed paragraph', 5], ['casual or playful, lowercase, maybe slang', 5],
  ['non-native English with small mistakes', 2], ['another language (Spanish, French, German, Japanese, Portuguese, Korean, Chinese or Italian)', 2]
];

/** Extra demands a prompt may carry, beyond the style. */
export const constraints = [
  ['none', 30], ['named instruments', 18], ['a tempo or speed', 8], ['a key or mode', 6], ['a meter such as 3/4 or 6/8', 5], ['no drums or no percussion', 6],
  ['a structure (ABA, verse-chorus, build to a climax, theme and variations)', 9], ['a length (short, long, minutes)', 5], ['a texture (sparse, dense, contrapuntal, chordal)', 6],
  ['a blend of two named styles', 7]
];

/** The awkward requests a good composer still answers well. */
export const hardKinds = [
  'vague ("something nice")', 'contradictory ("a fast, slow song")', 'not about music at all (a pet, a meal, a city)', 'asks for something the engine lacks (vocals with lyrics, an exotic instrument) so the closest fit must be chosen',
  'an extreme (the saddest, the most chaotic, tiny and quiet)', 'mixes three or more unrelated styles', 'a joke or meme', 'only an emoji string',
  'a historical era rather than a style ("1920s Paris", "medieval feast")', 'a technical spec only ("128 bpm, A minor, 4 bars of intro")'
];

/** Plan-writer model by stratum: the hardest strata go to Fable, everything else to Opus. */
export function writerFor(item) {
  if (item.group === 'counterpoint' && item.task === 'compose') return 'fable';
  return 'opus';
}

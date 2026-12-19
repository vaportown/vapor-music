// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {styleNames, styles} from './styles.mjs';
import {instrument} from '../track/catalog.mjs';
import {contours, openings} from './plan-schema.mjs';

// Reading a request. A listener describes what they want in their own words
// ("rainy tokyo night, rhodes and brushes, slow") and this turns the words into
// an intent the composer can act on: a blend of styles, a mood, a tempo and key
// when they were named, instruments to use or leave out, and a length.
//
// It is a vocabulary, not a model: every word it knows is listed here, with
// what it pulls towards. That keeps it instant, offline and explainable (each
// decision says which words caused it), and gives a language model something
// exact to fill in when one is available (see `intentSchema`).

// Mood axes, each from -1 to 1 (0 is neutral):
//   energy      calm … driving
//   valence     sad, dark … happy, bright
//   tension     settled … uneasy, dissonant
//   space       dry, close … vast, wet
//   density     sparse … busy
//   complexity  plain … intricate (harmony and rhythm)
//   warmth      cold, digital … warm, analog, dusty
export const axes = Object.freeze(['energy', 'valence', 'tension', 'space', 'density', 'complexity', 'warmth']);

// A word: {s: style weights, m: mood pushes, i: instruments, t: tempo hint, k: mode hint, f: form hints, title: words to title with,
//   feel: which of a style's feels to play (salsa or cumbia, one-drop or ska)}
const w = (s = {}, m = {}, extra = {}) => ({s, m, ...extra});
// Word tables are looked up by user text, so only their own keys count (never `constructor` and friends).
const own = (table, key) => Object.hasOwn(table, key);

const lofiBeat = w({hiphop:1}, {energy:-.35, warmth:.75});
const hyperpop = w({hyperpop: 1.4}, {energy: .7, density: .55, complexity: .35, warmth: -.4});
const industrial = w({industrial: 1.4}, {energy: .65, tension: .6, valence: -.4, warmth: -.5});
const hardTechno = w({industrial: 1.4}, {energy: .9, tension: .6, warmth: -.5}, {feel: 'hardtechno'});

export const lexicon = Object.freeze({
  'layered intro': w({}, {}, {opening: 'layered'}), 'start together': w({}, {}, {opening: 'together'}),
  'even dynamics': w({}, {}, {contrast: 0}), 'wide dynamics': w({}, {}, {contrast: 1}),
  'rising melody': w({}, {}, {contour: 'rise'}), 'falling melody': w({}, {}, {contour: 'fall'}),
  'arching melody': w({}, {}, {contour: 'arch'}), 'level melody': w({}, {}, {contour: 'static'}),
  'undulating melody': w({}, {}, {contour: 'wave'}), 'zigzag melody': w({}, {}, {contour: 'zigzag'}),
  'mande kora': w({mande: 1.4}), mande: w({mande: 1.4}), jeliya: w({mande: 1.4}),
  yaman: w({yaman: 1.5}), 'raga yaman': w({yaman: 1.5}), 'raag yaman': w({yaman: 1.5}),
  sizhu: w({sizhu: 1.4}), 'jiangnan sizhu': w({sizhu: 1.4}), 'silk and bamboo': w({sizhu: 1.4}),
  samai: w({samai: 1.4}), "sama'i": w({samai: 1.4}), huayno: w({huayno: 1.4}), wayno: w({huayno: 1.4}),
  solea: w({flamenco: 1.4}), flamenco: w({flamenco: 1.4}), 'flamenco solea': w({flamenco: 1.4}),
  'thrash metal': w({metal: 1.5}), thrash: w({metal: 1.4}), 'uk garage': w({garage: 1.5}), 'two step': w({garage: 1.4}), '2-step': w({garage: 1.4}),
  'chicago footwork': w({footwork: 1.5}), footwork: w({footwork: 1.5}),
  klezmer: w({klezmer: 1.4}), freylekhs: w({klezmer: 1.4}),
  'second line': w({secondline: 1.5}), secondline: w({secondline: 1.5}), 'brass band': w({secondline: 1.3}),
  'chicago blues': w({blues: 1.5}), blues: w({blues: 1.2}), 'electric blues': w({blues: 1.5}),
  kopanitsa: w({kopanitsa: 1.5}), kopanica: w({kopanitsa: 1.5}),
  // Read complete titles before the words "dance" and "score" can
  // suggest a second rhythm section.
  'baroque dance': w({baroque: 1}, {complexity: .6}, {f: 'binary', meter: [6,8]}),
  'piano waltz': w({romantic: 1}, {warmth: .4}, {i: ['piano'], meter: [3,4], title: ['Waltz']}),
  'cinematic score': w({cinematic: 1}, {space: .6}),
  // ---- genres
  house: w({club: 1}, {energy: .3}), 'deep house': w({club: 1.2}, {warmth: .3, space: .2}), club: w({club: 1}, {energy: .4}), dance: w({club: .7, disco: .3}, {energy: .5}),
  edm: w({club: .7, techno: .3}, {energy: .7}), techno: w({techno: 1}, {energy: .6, warmth: -.3}), minimaltechno: w({techno: .7, minimal: .3}), acid: w({techno: 1}, {tension: .3}, {i: ['acid']}),
  trance: w({club: .6, techno: .4}, {energy: .6, valence: .3, space: .5}), rave: w({techno: .6, dnb: .4}, {energy: .9}), garage: w({garage: 1.3}),
  dnb: w({dnb: 1}, {energy: .7}), 'drum and bass': w({dnb: 1}, {energy: .7}), jungle: w({dnb: 1}, {energy: .7, complexity: .3}), liquid: w({dnb: 1}, {valence: .3, space: .4, warmth: .2}),
  breakbeat: w({dnb: .6, club: .4}, {energy: .5}), dubstep: w({trap: .5, dub: .3, dnb: .2}, {energy: .6, tension: .4}),
  'lofi hiphop': lofiBeat, 'lofi hip-hop': lofiBeat, 'lofi hip hop': lofiBeat,
  'lo-fi hiphop': lofiBeat, 'lo-fi hip-hop': lofiBeat, 'lo-fi hip hop': lofiBeat,
  lofi: w({lofi: 1}, {energy: -.4, warmth: .6}), 'lo-fi': w({lofi: 1}, {energy: -.4, warmth: .6}), chillhop: w({lofi: 1}, {energy: -.2, warmth: .5}), 'hip hop': w({hiphop: 1}, {warmth: .3}), hiphop: w({hiphop: 1}, {warmth: .3}), 'hip-hop': w({hiphop: 1}, {warmth: .3}), rap: w({hiphop: .7, trap: .3}, {energy: .2}),
  'jazz hop': w({hiphop: .6, jazz: .4}, {warmth: .5, complexity: .4}), jazzhop: w({hiphop: .6, jazz: .4}, {warmth: .5, complexity: .4}), 'new york': w({hiphop: .5, jazz: .3}, {}, {title: ['Avenue']}),
  boombap: w({hiphop: 1}, {energy: .2, warmth: .3}), 'boom bap': w({hiphop: 1}, {energy: .2, warmth: .3}), beats: w({lofi: .5, hiphop: .3, trap: .2}),
  trap: w({trap: 1}, {energy: .3, tension: .3}), drill: w({trap: 1}, {tension: .5, valence: -.4}), phonk: w({trap: .8, synthwave: .2}, {tension: .4, warmth: .2}), rnb: w({citypop: .5, lofi: .3, trap: .2}, {warmth: .4, complexity: .3}),
  'r&b': w({citypop: .5, lofi: .3, trap: .2}, {warmth: .4, complexity: .3}), soul: w({funk: .4, citypop: .4, jazz: .2}, {warmth: .6, valence: .2}), neosoul: w({lofi: .4, jazz: .4, citypop: .2}, {warmth: .5, complexity: .5}),
  jazz: w({jazz: 1}, {complexity: .6, warmth: .4}), bebop: w({jazz: 1}, {energy: .5, complexity: .9}), swing: w({jazz: 1}, {energy: .3}), cool: w({jazz: .7, bossa: .3}, {energy: -.2}), fusion: w({jazz: .5, citypop: .5}, {complexity: .7}),
  bossa: w({bossa: 1}, {warmth: .4}), 'bossa nova': w({bossa: 1}, {warmth: .4}), samba: w({bossa: 1}, {energy: .4, valence: .5}), latin: w({latin: 1}, {valence: .4}), brazil: w({bossa: 1}),
  salsa: w({latin: 1}, {energy: .6, valence: .5}, {feel: 'salsa'}), mambo: w({latin: 1}, {energy: .7, valence: .5}, {feel: 'salsa'}), son: w({latin: 1}, {warmth: .4}, {feel: 'son'}),
  'son cubano': w({latin: 1}, {warmth: .4}, {feel: 'son'}), cuban: w({latin: 1}, {warmth: .3}, {feel: 'son'}), cuba: w({latin: 1}, {warmth: .3}, {feel: 'son', title: ['Havana']}), havana: w({latin: 1}, {warmth: .4}, {feel: 'son', title: ['Havana']}),
  cumbia: w({latin: 1}, {valence: .4, warmth: .4}, {feel: 'cumbia'}), merengue: w({latin: 1}, {energy: .7, valence: .6}, {feel: 'merengue'}),
  'latin jazz': w({latin: 1}, {complexity: .6}, {feel: 'latinjazz'}), salsero: w({latin: 1}, {energy: .6}, {feel: 'salsa'}),
  citypop: w({citypop: 1}, {valence: .5, warmth: .3}), 'city pop': w({citypop: 1}, {valence: .5, warmth: .3}), jpop: w({citypop: .8, chiptune: .2}, {valence: .5}), 'j-pop': w({citypop: .8, chiptune: .2}, {valence: .5}),
  funk: w({funk: 1}, {energy: .5, complexity: .3}), 'p-funk': w({funk: 1}, {energy: .5}, {feel: 'dominant', i: ['saw']}), pfunk: w({funk: 1}, {energy: .5}, {feel: 'dominant', i: ['saw']}),
  'slap bass': w({funk: .5}, {energy: .3}, {i: ['slap']}), disco: w({disco: 1}, {energy: .5, valence: .5}), nudisco: w({disco: .7, club: .3}, {valence: .4}), boogie: w({disco: .6, citypop: .4}), pop: w({citypop: .5, synthwave: .3, disco: .2}, {valence: .3}),
  synthwave: w({synthwave: 1}, {warmth: .1}), retrowave: w({synthwave: 1}), outrun: w({synthwave: 1}, {energy: .5}), vaporwave: w({citypop: .5, synthwave: .3, lofi: .2}, {energy: -.4, space: .5, warmth: .3}),
  darkwave: w({synthwave: 1}, {valence: -.6}), synthpop: w({synthwave: .7, citypop: .3}, {valence: .3}), eighties: w({synthwave: .7, citypop: .3}), '80s': w({synthwave: .7, citypop: .3}),
  ambient: w({ambient: 1}, {energy: -.8, space: .8}), drone: w({ambient: 1}, {energy: -.9, density: -.6}, {i: ['drone']}), 'new age': w({ambient: .8, minimal: .2}, {valence: .4}), meditation: w({ambient: 1}, {energy: -.9, tension: -.6}),
  sleep: w({ambient: 1}, {energy: -1, density: -.6, tension: -.7}), spa: w({ambient: 1}, {energy: -.8, tension: -.6}),
  classical: w({classical: 1}, {complexity: .3}), baroque: w({baroque: 1}, {complexity: .6}), chamber: w({chamber: 1}), orchestral: w({cinematic: .5, romantic: .5}, {space: .4}), string: w({chamber: .5, cinematic: .5}, {}, {i: ['strings']}),
  // ---- concert music: periods, composers and forms
  'romantic era': w({romantic: 1}, {warmth: .4}), romanticism: w({romantic: 1}, {warmth: .4}), 'romantic piano': w({romantic: 1}, {warmth: .4}, {i: ['piano']}), impressionist: w({impressionist: 1}, {space: .5}), impressionism: w({impressionist: 1}, {space: .5}), renaissance: w({renaissance: 1}, {space: .4}),
  'early music': w({renaissance: .7, baroque: .3}), polyphony: w({renaissance: .7, baroque: .3}, {complexity: .5}), contrapuntal: w({baroque: 1}, {complexity: .6}), counterpoint: w({baroque: 1}, {complexity: .6}),
  galant: w({classical: 1}), 'string quartet': w({classical: .6, romantic: .4}, {}, {i: ['violin', 'viola', 'cello']}), symphony: w({classical: .5, romantic: .5}, {space: .4}), concerto: w({baroque: .5, classical: .5}, {energy: .3}),
  bach: w({baroque: 1}, {complexity: .6}), handel: w({baroque: 1}, {valence: .3}), vivaldi: w({baroque: 1}, {energy: .4}, {i: ['violin']}), scarlatti: w({baroque: 1}, {}, {i: ['harpsi']}),
  mozart: w({classical: 1}, {valence: .3}), haydn: w({classical: 1}, {valence: .3}), beethoven: w({classical: .5, romantic: .5}, {energy: .3, tension: .3}),
  chopin: w({romantic: 1}, {}, {i: ['piano']}), schumann: w({romantic: 1}, {}, {i: ['piano']}), brahms: w({romantic: 1}, {warmth: .5}), schubert: w({romantic: 1}, {valence: -.1}), liszt: w({romantic: 1}, {energy: .3, complexity: .5}, {i: ['piano']}),
  debussy: w({impressionist: 1}, {space: .5}), ravel: w({impressionist: 1}, {complexity: .4}), palestrina: w({renaissance: 1}, {}, {i: ['choir']}), byrd: w({renaissance: 1}), josquin: w({renaissance: 1}, {}, {i: ['choir']}),
  madrigal: w({renaissance: 1}, {}, {i: ['choir']}), motet: w({renaissance: 1}, {}, {i: ['choir'], f: 'motet'}), mass: w({renaissance: 1}, {space: .4}, {i: ['choir'], f: 'motet'}), gregorian: w({renaissance: 1}, {energy: -.5, space: .6}, {i: ['choir']}),
  fugue: w({baroque: 1}, {complexity: .6}, {f: 'fugue'}), canon: w({baroque: 1}, {}, {f: 'canon'}), invention: w({baroque: 1}, {complexity: .4}, {f: 'invention'}), passacaglia: w({baroque: 1}, {}, {f: 'passacaglia', meter: [3, 4]}),
  chaconne: w({baroque: 1}, {}, {f: 'passacaglia', meter: [3, 4]}), 'chorale prelude': w({baroque: 1}, {space: .4}, {f: 'chorale-prelude'}), chorale: w({renaissance: .5, baroque: .5}, {space: .4}, {i: ['choir'], f: 'hymn'}),
  toccata: w({baroque: 1}, {energy: .5}, {i: ['organ']}), gigue: w({baroque: 1}, {energy: .4}, {f: 'binary', meter: [12, 8]}), sarabande: w({baroque: 1}, {energy: -.4}, {f: 'binary', meter: [3, 4]}), suite: w({baroque: 1}, {}, {f: 'binary'}),
  minuet: w({classical: 1}, {}, {f: 'minuet-trio', meter: [3, 4], title: ['Minuet']}), sonata: w({classical: 1}, {}, {f: 'sonata'}), sonatina: w({classical: 1}, {valence: .3}, {f: 'sonata'}), rondo: w({classical: 1}, {valence: .3}, {f: 'rondo'}),
  variations: w({classical: 1}, {}, {f: 'variations'}), nocturne: w({romantic: 1}, {energy: -.4, space: .3}, {i: ['piano'], f: 'ternary', title: ['Nocturne']}), 'song without words': w({romantic: 1}, {}, {f: 'ternary'}),
  barcarolle: w({romantic: 1}, {}, {f: 'ternary', meter: [6, 8]}), etude: w({romantic: 1}, {energy: .4, complexity: .5}, {i: ['piano']}), arabesque: w({impressionist: 1}, {}, {i: ['harp']}),
  pärt: w({process: 1}, {energy: -.5, space: .5}), tintinnabuli: w({process: 1}, {energy: -.5, space: .5}),
  cinematic: w({cinematic: 1}, {space: .6}), film: w({cinematic: 1}, {space: .5}), score: w({cinematic: .8, chamber: .2}), soundtrack: w({cinematic: .8, ambient: .2}), epic: w({cinematic: 1}, {energy: .6, space: .6}),
  trailer: w({cinematic: 1}, {energy: .7, tension: .5}), heroic: w({cinematic: 1}, {valence: .5, energy: .5}),
  chiptune: w({chiptune: 1}), '8bit': w({chiptune: 1}), '8-bit': w({chiptune: 1}), 'video game': w({chiptune: .7, synthwave: .3}, {valence: .3}), game: w({chiptune: .6, cinematic: .4}), arcade: w({chiptune: 1}, {energy: .4}),
  gamelan: w({gamelan: 1}), bali: w({gamelan: 1}), bronze: w({gamelan: 1}), pentatonic: w({gamelan: .7, folk: .3}),
  shoegaze: w({shoegaze: 1}, {space: .7}), 'dream pop': w({shoegaze: .8, synthwave: .2}, {space: .6, valence: .2}), dreampop: w({shoegaze: .8, synthwave: .2}, {space: .6}), postrock: w({shoegaze: .6, cinematic: .4}, {space: .6}),
  'post-rock': w({rock: 1}, {space: .6}, {feel: 'postrock'}), 'post rock': w({rock: 1}, {space: .6}, {feel: 'postrock'}), indie: w({rock: 1}, {}, {feel: 'indie'}), 'indie rock': w({rock: 1}, {energy: .3}, {feel: 'indie'}),
  'indie folk': w({folk: .7, rock: .3}, {warmth: .4}), rock: w({rock: 1}, {energy: .5}), 'hard rock': w({rock: 1}, {energy: .8}, {feel: 'anthem'}), 'alt rock': w({rock: 1}, {energy: .5}, {feel: 'indie'}),
  alternative: w({rock: 1}, {energy: .4}, {feel: 'indie'}), grunge: w({rock: 1}, {energy: .6, valence: -.4, warmth: .2}, {feel: 'anthem'}), punk: w({rock: 1}, {energy: .9}, {feel: 'anthem', t: 1}),
  metal: w({metal: 1.4}, {energy: .6, tension: .5}), anthem: w({rock: 1}, {energy: .7, valence: .4}, {feel: 'anthem'}), arena: w({rock: 1}, {energy: .7, space: .4}, {feel: 'anthem'}),
  'garage rock': w({rock: 1}, {energy: .7, warmth: .3}, {feel: 'anthem'}), 'power ballad': w({rock: 1}, {energy: -.2, valence: .2}, {feel: 'ballad'}), 'rock ballad': w({rock: 1}, {energy: -.3}, {feel: 'ballad'}),
  folk: w({folk: 1}, {warmth: .5}), acoustic: w({folk: .8, bossa: .2}, {warmth: .5}), country: w({folk: 1}, {valence: .4}), americana: w({folk: 1}, {warmth: .5}), celtic: w({celtic: 1}, {warmth: .5}), irish: w({celtic: 1}, {warmth: .5}), scottish: w({celtic: 1}, {warmth: .4}), ireland: w({celtic: 1}, {warmth: .5}, {title: ['Kerry']}), scotland: w({celtic: 1}, {warmth: .4}, {title: ['Highland']}),
  reel: w({celtic: 1}, {energy: .5}, {feel: 'reel'}), reels: w({celtic: 1}, {energy: .5}, {feel: 'reel'}), jig: w({celtic: 1}, {energy: .4, valence: .4}, {feel: 'reel', meter: [6, 8]}), jigs: w({celtic: 1}, {energy: .4, valence: .4}, {feel: 'reel', meter: [6, 8]}),
  hornpipe: w({celtic: 1}, {energy: .2}, {feel: 'hornpipe'}), 'slow air': w({celtic: 1}, {energy: -.6}, {feel: 'air'}), highlands: w({celtic: 1}, {space: .5}, {title: ['Highland']}), fiddle: w({celtic: .7, folk: .3}, {}, {i: ['violin']}), pub: w({celtic: .6, folk: .4}, {warmth: .6}), bluegrass: w({bluegrass: 1.5}, {energy: .4}),
  minimal: w({minimal: 1}, {density: -.2}), minimalism: w({process: 1}), minimalist: w({process: 1}), reich: w({process: 1}, {complexity: .4}), 'philip glass': w({process: 1}), process: w({process: 1}), adams: w({process: 1}, {energy: .3}),
  dub: w({dub: 1}, {space: .6, warmth: .4}), reggae: w({reggae: 1}, {valence: .3, warmth: .4}), 'roots reggae': w({reggae: 1}, {warmth: .5}, {feel: 'onedrop'}), 'one drop': w({reggae: 1}, {warmth: .4}, {feel: 'onedrop'}),
  rockers: w({reggae: 1}, {energy: .3}, {feel: 'rockers'}), rocksteady: w({reggae: 1}, {valence: .5}, {feel: 'ska'}), dancehall: w({reggae: .5, trap: .5}, {energy: .4}), steppers: w({dub: 1}, {energy: .3}),
  afrobeat: w({afro: 1}, {energy: .5, density: .4}), afro: w({afro: 1}, {energy: .4, warmth: .4}),
  amapiano: w({amapiano: 1}, {warmth: .4, energy: .1}), 'log drum': w({amapiano: 1}, {warmth: .4}),
  highlife: w({highlife: 1}, {valence: .6, warmth: .4}), 'guitar band highlife': w({highlife: 1.5}, {valence: .6}),
  afrobeats: w({highlife: .55, amapiano: .45}, {energy: .4, valence: .5}),
  lagos: w({afro: 1}, {energy: .4}, {title: ['Lagos']}), accra: w({highlife: 1}, {valence: .5}, {title: ['Accra']}), johannesburg: w({amapiano: 1}, {}, {title: ['Jozi']}),
  ska: w({reggae: 1}, {energy: .6, valence: .6}, {feel: 'ska'}), tango: w({tango: 1.4}, {tension: .5, warmth: .4}),
  gospel: w({gospel: 1.4}, {warmth: .5}), choral: w({renaissance: .7, ambient: .3}, {space: .6}, {i: ['choir']}), hymn: w({renaissance: .8, ambient: .2}, {energy: -.4, space: .5}, {i: ['church', 'choir'], f: 'hymn'}),
  hyperpop, 'hyper pop': hyperpop, 'hyper-pop': hyperpop, digicore: w({hyperpop: 1.4}, {energy: .8, complexity: .5, warmth: -.55}, {feel: 'digicore'}),
  industrial, 'industrial techno': industrial, 'hard techno': hardTechno, hardtechno: hardTechno, 'hard-techno': hardTechno,
  glitch: w({techno: .5, chiptune: .3, minimal: .2}, {complexity: .6, warmth: -.5}),
  muzak: w({bossa: .6, jazz: .4}, {energy: -.4, valence: .4, tension: -.6}), elevator: w({bossa: .6, jazz: .4}, {energy: -.4, valence: .4, tension: -.6}),
  satie: w({impressionist: .6, process: .4}, {energy: -.6, space: .3}, {i: ['piano']}),
  // ---- moods
  happy: w({}, {valence: .8, energy: .3}), joyful: w({}, {valence: .9, energy: .4}), cheerful: w({}, {valence: .8}), playful: w({chiptune: .2, citypop: .2}, {valence: .6, density: .2}),
  uplifting: w({}, {valence: .7, energy: .4}), euphoric: w({club: .3}, {valence: .8, energy: .7, space: .4}), hopeful: w({}, {valence: .6}), triumphant: w({cinematic: .4}, {valence: .7, energy: .6}),
  bright: w({}, {valence: .5}), sunny: w({}, {valence: .7, warmth: .4}), warm: w({}, {warmth: .7}), cozy: w({lofi: .3}, {warmth: .8, energy: -.4}), comfy: w({lofi: .3}, {warmth: .7, energy: -.4}),
  sad: w({}, {valence: -.8, energy: -.3}), melancholy: w({}, {valence: -.6, energy: -.2}), melancholic: w({}, {valence: -.6, energy: -.2}), bittersweet: w({}, {valence: -.2, complexity: .3}),
  lonely: w({}, {valence: -.6, density: -.4, space: .4}), wistful: w({}, {valence: -.3, warmth: .3}), nostalgic: w({}, {valence: -.1, warmth: .6}), sentimental: w({}, {valence: -.1, warmth: .5}), longing: w({}, {valence: -.4, tension: .2}),
  dark: w({}, {valence: -.8, tension: .3}), moody: w({}, {valence: -.5}), brooding: w({}, {valence: -.6, energy: -.2, tension: .3}), sinister: w({}, {valence: -.9, tension: .7}), eerie: w({ambient: .2}, {valence: -.6, tension: .7}),
  creepy: w({}, {valence: -.8, tension: .8}), haunting: w({}, {valence: -.5, space: .6, tension: .4}), mysterious: w({}, {valence: -.3, tension: .5, space: .3}), ominous: w({cinematic: .3}, {valence: -.8, tension: .6}),
  tense: w({}, {tension: .8, energy: .3}), anxious: w({}, {tension: .8, density: .3}), suspense: w({cinematic: .4}, {tension: .8}), angry: w({}, {energy: .8, tension: .7, valence: -.6}), aggressive: w({}, {energy: .9, tension: .6}),
  calm: w({}, {energy: -.7, tension: -.5}), chill: w({lofi: .2}, {energy: -.5, tension: -.3}), relaxed: w({}, {energy: -.6, tension: -.4}), relaxing: w({}, {energy: -.6, tension: -.4}), peaceful: w({}, {energy: -.7, tension: -.6, valence: .3}),
  serene: w({ambient: .2}, {energy: -.8, tension: -.6, space: .4}), gentle: w({}, {energy: -.6, density: -.3}), soft: w({}, {energy: -.5, density: -.2}), tender: w({}, {energy: -.5, warmth: .5}), mellow: w({}, {energy: -.4, warmth: .4}),
  dreamy: w({}, {space: .7, energy: -.3, tension: -.1}), ethereal: w({ambient: .2}, {space: .9, density: -.3}), floating: w({ambient: .2}, {space: .7, energy: -.5}), hazy: w({}, {space: .5, warmth: .4}), lush: w({}, {density: .4, space: .5, warmth: .3}),
  romantic: w({}, {valence: .3, warmth: .6, complexity: .3}), sensual: w({}, {warmth: .6, energy: -.2}), sexy: w({}, {warmth: .5, energy: -.1}), smooth: w({}, {warmth: .5, tension: -.3}), groovy: w({funk: .2, disco: .2}, {energy: .3}),
  energetic: w({}, {energy: .8}), driving: w({}, {energy: .7}), intense: w({}, {energy: .8, tension: .5}), powerful: w({}, {energy: .8, density: .4}), hype: w({trap: .2, club: .2}, {energy: .9}), banger: w({club: .3, trap: .2}, {energy: .9}),
  upbeat: w({}, {energy: .6, valence: .5}), bouncy: w({}, {energy: .5, valence: .5}), funky: w({funk: .4}, {energy: .4, complexity: .3}), quirky: w({chiptune: .2}, {complexity: .4, valence: .3}), weird: w({}, {tension: .5, complexity: .5}),
  strange: w({}, {tension: .5, complexity: .4}), experimental: w({minimal: .2}, {complexity: .7, tension: .4}), psychedelic: w({shoegaze: .3}, {space: .6, complexity: .4}), hypnotic: w({minimal: .3, techno: .2}, {density: .2}), trippy: w({}, {space: .6, complexity: .4}),
  majestic: w({cinematic: .4}, {space: .6, valence: .4}), grand: w({cinematic: .4}, {space: .6, density: .4}), spacious: w({}, {space: .8, density: -.3}), vast: w({ambient: .2}, {space: .9}), intimate: w({}, {space: -.6, density: -.3}),
  sparse: w({}, {density: -.7}), minimalistic: w({}, {density: -.6}), busy: w({}, {density: .7}), dense: w({}, {density: .7}), intricate: w({}, {complexity: .8, density: .3}), complex: w({}, {complexity: .8}), simple: w({}, {complexity: -.6}),
  heartbreak: w({lofi: .4, chamber: .3, citypop: .3}, {valence: -.8, warmth: .3}, {title: ['Heart']}), heartbroken: w({lofi: .4, chamber: .3, citypop: .3}, {valence: -.8, warmth: .3}),
  spooky: w({cinematic: .6, ambient: .4}, {valence: -.6, tension: .8}, {i: ['celesta'], title: ['Ghost']}),
  sneaky: w({jazz: .5, cinematic: .5}, {tension: .5, energy: -.2, density: -.3}, {i: ['pizz']}), sneaking: w({jazz: .5, cinematic: .5}, {tension: .5, energy: -.2, density: -.3}, {i: ['pizz']}),
  chaos: w({}, {energy: .6, density: .8, complexity: .6, tension: .5}), chaotic: w({}, {energy: .6, density: .8, complexity: .6, tension: .5}),
  // ---- places, times and pictures
  rain: w({lofi: .3}, {warmth: .2, valence: -.2}, {i: ['rain'], title: ['Rain']}), rainy: w({lofi: .3}, {warmth: .2, valence: -.2}, {i: ['rain'], title: ['Rain']}), storm: w({cinematic: .3}, {tension: .5}, {i: ['rain'], title: ['Storm']}),
  ocean: w({ambient: .3}, {space: .5}, {i: ['surf'], title: ['Tide']}), sea: w({ambient: .3}, {space: .5}, {i: ['surf'], title: ['Sea']}), beach: w({bossa: .3, citypop: .2}, {valence: .5, warmth: .4}, {i: ['surf'], title: ['Shore']}),
  waves: w({ambient: .2}, {space: .4}, {i: ['surf'], title: ['Waves']}), underwater: w({ambient: .5}, {space: .7, warmth: -.1}, {title: ['Deep']}), river: w({folk: .2, ambient: .2}, {}, {i: ['brook'], title: ['River']}),
  forest: w({folk: .3, ambient: .3}, {warmth: .3}, {i: ['birds'], title: ['Forest']}), garden: w({folk: .2, minimal: .2}, {valence: .4}, {i: ['birds'], title: ['Garden']}), birds: w({}, {valence: .3}, {i: ['birds']}), spring: w({folk: .2}, {valence: .5}, {i: ['birds'], title: ['Spring']}),
  night: w({lofi: .2, club: .1}, {valence: -.2, space: .3}, {title: ['Night']}), midnight: w({lofi: .2, synthwave: .2}, {valence: -.3, space: .3}, {title: ['Midnight']}), evening: w({}, {warmth: .3, energy: -.2}, {title: ['Evening']}),
  morning: w({folk: .2}, {valence: .4, energy: -.1}, {title: ['Morning']}), sunrise: w({ambient: .2}, {valence: .5, space: .4}, {title: ['Sunrise']}), dawn: w({ambient: .2}, {valence: .3, space: .4}, {title: ['Dawn']}), sunset: w({citypop: .2}, {valence: .2, warmth: .6}, {title: ['Sunset']}),
  summer: w({bossa: .2, disco: .2}, {valence: .6, warmth: .5}, {title: ['Summer']}), winter: w({ambient: .2}, {valence: -.2, warmth: -.2, space: .4}, {title: ['Winter']}), snow: w({ambient: .3}, {space: .5, energy: -.4}, {i: ['wind'], title: ['Snow']}),
  autumn: w({folk: .3, lofi: .2}, {valence: -.2, warmth: .5}, {title: ['Autumn']}), fall: w({folk: .2, lofi: .2}, {warmth: .4}), fire: w({folk: .2}, {warmth: .7}, {i: ['fire'], title: ['Fire']}), campfire: w({folk: .7}, {warmth: .8}, {i: ['fire'], title: ['Campfire']}),
  city: w({citypop: .3, lofi: .2}, {}, {title: ['City']}), street: w({hiphop: .3, trap: .2}, {}, {title: ['Street']}), neon: w({synthwave: .5}, {space: .2}, {title: ['Neon']}), cyberpunk: w({synthwave: .5, techno: .3}, {tension: .4, warmth: -.4}, {title: ['Circuit']}),
  tokyo: w({citypop: .7}, {}, {title: ['Tokyo']}), japan: w({citypop: .4, gamelan: .3}, {}, {title: ['Kyoto']}), kyoto: w({gamelan: .5, ambient: .2}, {}, {i: ['koto'], title: ['Kyoto']}), paris: w({jazz: .4, bossa: .2}, {warmth: .3}, {i: ['accordion'], title: ['Paris']}),
  rio: w({bossa: .8}, {valence: .4}, {title: ['Rio']}), berlin: w({techno: .8}, {}, {title: ['Berlin']}), detroit: w({techno: .6, disco: .2}, {}, {title: ['Detroit']}), chicago: w({club: .5, jazz: .3}, {}, {title: ['Chicago']}), london: w({dnb: .4, club: .3}, {}, {title: ['London']}),
  jamaica: w({reggae: .6, dub: .4}, {}, {title: ['Island']}), island: w({dub: .3, bossa: .3}, {valence: .4}, {i: ['surf'], title: ['Island']}), desert: w({cinematic: .3, ambient: .2}, {space: .6, warmth: .3}, {i: ['wind'], title: ['Desert']}), mountain: w({folk: .3, cinematic: .2}, {space: .6}, {i: ['wind'], title: ['Mountain']}),
  space: w({ambient: .4, synthwave: .2}, {space: .9}, {title: ['Orbit']}), stars: w({ambient: .4}, {space: .8, valence: .2}, {title: ['Stars']}), galaxy: w({ambient: .4, cinematic: .2}, {space: .9}, {title: ['Galaxy']}), cosmic: w({ambient: .4, synthwave: .2}, {space: .9}, {title: ['Cosmos']}),
  moon: w({ambient: .3}, {space: .6, energy: -.3}, {title: ['Moon']}), cafe: w({jazz: .4, bossa: .3, lofi: .3}, {warmth: .5}, {title: ['Cafe']}), coffee: w({lofi: .5, jazz: .3}, {warmth: .6}, {title: ['Coffee']}), bar: w({jazz: .6}, {warmth: .4}, {title: ['Lounge']}),
  lounge: w({jazz: .4, bossa: .3, citypop: .3}, {warmth: .5, energy: -.2}, {title: ['Lounge']}), study: w({lofi: .7, minimal: .3}, {energy: -.4, tension: -.3}, {title: ['Study']}), focus: w({lofi: .4, minimal: .4, ambient: .2}, {energy: -.2, tension: -.3}, {title: ['Focus']}),
  work: w({lofi: .4, minimal: .3}, {energy: -.1}), coding: w({lofi: .4, synthwave: .3, minimal: .3}, {energy: 0}, {title: ['Code']}), workout: w({club: .4, trap: .3, dnb: .3}, {energy: .9}), gym: w({trap: .5, club: .5}, {energy: .9}), running: w({dnb: .4, club: .4}, {energy: .8}),
  party: w({club: .4, disco: .4}, {energy: .8, valence: .6}, {title: ['Party']}), festival: w({club: .6}, {energy: .9, space: .4}), wedding: w({chamber: .5, folk: .3}, {valence: .7}), church: w({chamber: .5, ambient: .3}, {space: .7}, {i: ['church', 'choir']}),
  temple: w({gamelan: .6, ambient: .3}, {space: .7}, {i: ['bowls'], title: ['Temple']}), drive: w({synthwave: .5, citypop: .3}, {energy: .4}, {title: ['Drive']}), 'road trip': w({folk: .3, citypop: .3, synthwave: .2}, {valence: .5, energy: .3}, {title: ['Highway']}),
  highway: w({synthwave: .5}, {energy: .5}, {title: ['Highway']}), train: w({minimal: .3, folk: .2}, {}, {title: ['Train']}), airport: w({ambient: .6}, {space: .6}, {title: ['Terminal']}), memories: w({}, {valence: -.1, warmth: .5}, {title: ['Memory']}),
  childhood: w({chiptune: .2, folk: .2}, {valence: .3, warmth: .5}, {i: ['musicbox'], title: ['Childhood']}), lullaby: w({ambient: .3, folk: .3}, {energy: -.8, valence: .2}, {i: ['musicbox'], title: ['Lullaby']}), fantasy: w({cinematic: .5, chamber: .3}, {space: .5}, {i: ['harp'], title: ['Kingdom']}),
  medieval: w({renaissance: .6, folk: .4}, {}, {title: ['Castle']}), magic: w({cinematic: .4, ambient: .3}, {space: .5}, {i: ['celesta'], title: ['Spell']}), heist: w({jazz: .5, cinematic: .3}, {tension: .5}, {title: ['Heist']}), spy: w({jazz: .5, cinematic: .3}, {tension: .5}, {title: ['Agent']}),
  ballad: w({folk: .4, citypop: .3, chamber: .3}, {energy: -.5, warmth: .4}, {t: -.6}), dinner: w({jazz: .5, bossa: .5}, {warmth: .5, energy: -.3}), fight: w({cinematic: .5, chiptune: .2, dnb: .3}, {energy: .8, tension: .7}),
  noir: w({jazz: .7}, {valence: -.5, tension: .3}, {title: ['Noir']}), horror: w({cinematic: .5, ambient: .3}, {valence: -1, tension: .9}, {title: ['Shadow']}), battle: w({cinematic: .8}, {energy: .9, tension: .6}, {title: ['Battle']}), adventure: w({cinematic: .6, folk: .2}, {valence: .5, energy: .5}, {title: ['Voyage']}),
  robot: w({techno: .4, chiptune: .3}, {warmth: -.6}, {title: ['Machine']}), future: w({synthwave: .3, techno: .3}, {warmth: -.3}, {title: ['Future']}), retro: w({synthwave: .4, citypop: .3, chiptune: .2}, {warmth: .3}), vintage: w({lofi: .3, jazz: .3}, {warmth: .7}), analog: w({}, {warmth: .6}),
  digital: w({}, {warmth: -.5}), dusty: w({lofi: .4}, {warmth: .7}), tape: w({lofi: .3}, {warmth: .7}), vinyl: w({lofi: .4}, {warmth: .6}, {i: ['vinyl']}), crackle: w({lofi: .3}, {}, {i: ['vinyl']}), cold: w({}, {warmth: -.6}), icy: w({}, {warmth: -.7, space: .4}),
  halloween: w({cinematic: .6, ambient: .4}, {valence: -.5, tension: .7}, {i: ['celesta', 'organ'], title: ['Hollow']}), castle: w({cinematic: .5, chamber: .5}, {space: .5}, {i: ['harpsi'], title: ['Castle']}), tavern: w({celtic: .5, folk: .5}, {warmth: .6, valence: .4}, {i: ['accordion', 'violin'], title: ['Tavern']}),
  '3am': w({lofi: .5, ambient: .3, trap: .2}, {energy: -.5, space: .4}, {title: ['Late']}), 'late night': w({lofi: .5, jazz: .3, citypop: .2}, {energy: -.4, warmth: .3}, {title: ['Late']}),
'buenos aires': w({chamber: .5, bossa: .5}, {warmth: .4, tension: .3}, {i: ['accordion']}),
  // ---- harmony and rhythm words
  minor: w({}, {valence: -.3}, {k: 'min'}), major: w({}, {valence: .3}, {k: 'maj'}), dorian: w({}, {}, {k: 'dor'}), lydian: w({}, {valence: .3, space: .2}, {k: 'lyd'}), mixolydian: w({}, {}, {k: 'mix'}), phrygian: w({}, {tension: .4}, {k: 'phr'}),
  modal: w({}, {complexity: .2}), jazzy: w({jazz: .4}, {complexity: .5}), chromatic: w({}, {complexity: .6, tension: .4}), dissonant: w({}, {tension: .8}), consonant: w({}, {tension: -.5}), soulful: w({}, {warmth: .5, complexity: .3}),
  swung: w({jazz: .2}, {}, {swing: true}), swinging: w({jazz: .3}, {}, {swing: true}), shuffle: w({}, {}, {swing: true}), straight: w({}, {}, {swing: false}), syncopated: w({}, {complexity: .4}), polyrhythmic: w({minimal: .3}, {complexity: .7}),
  waltz: w({romantic: .3, folk: .2}, {}, {meter: [3, 4], title: ['Waltz']}), halftime: w({trap: .3}, {energy: -.2}, {half: true}), 'half-time': w({trap: .3}, {energy: -.2}, {half: true}),
  // ---- speed
  slow: w({}, {energy: -.5}, {t: -1}), slower: w({}, {energy: -.3}, {t: -1}), downtempo: w({lofi: .3, ambient: .1}, {energy: -.4}, {t: -1}), fast: w({}, {energy: .5}, {t: 1}), faster: w({}, {energy: .3}, {t: 1}), uptempo: w({}, {energy: .5}, {t: 1}),
  quick: w({}, {energy: .4}, {t: 1}), mid: w({}, {}, {t: 0}), midtempo: w({}, {}, {t: 0}),
  // ---- length and shape
  short: w({}, {}, {length: .55}), brief: w({}, {}, {length: .5}), long: w({}, {}, {length: 1.5}), extended: w({}, {}, {length: 1.7}), loop: w({}, {}, {length: .6, f: 'loop'}), buildup: w({}, {energy: .3}, {f: 'build'}), 'build-up': w({}, {energy: .3}, {f: 'build'}), build: w({}, {}, {f: 'build'}),
  drop: w({club: .2}, {energy: .3}, {f: 'build'}), crescendo: w({cinematic: .2}, {}, {f: 'build'}), evolving: w({ambient: .2, minimal: .2}, {complexity: .3}, {f: 'evolve'}), journey: w({}, {}, {length: 1.4, f: 'evolve'}), intro: w({}, {}, {length: .6})
});

// Instrument words: the catalog ids, and what people call them.
export const instrumentWords = Object.freeze({
  mandolin: 'mandolin', kora: 'kora', oud: 'oud', charango: 'charango', erhu: 'erhu',
  coranglais: 'coranglais', 'english horn': 'coranglais', 'cor anglais': 'coranglais', dizi: 'dizi',
  bansuri: 'bansuri', quena: 'quena', tabla: 'tabla', balafon: 'balafon', bandoneon: 'bandoneon',
  'heavy guitar': 'heavy', cajon: 'skins', 'frame drum': 'skins',
  piano: 'piano', 'grand piano': 'piano', keys: 'epiano', rhodes: 'epiano', 'electric piano': 'epiano', 'e-piano': 'epiano', wurlitzer: 'wurli', wurli: 'wurli', organ: 'organ', 'hammond': 'organ', harpsichord: 'harpsi', clavinet: 'clav', clav: 'clav',
  celesta: 'celesta', 'music box': 'musicbox', musicbox: 'musicbox', 'toy piano': 'toypiano', accordion: 'accordion', 'pipe organ': 'church', felt: 'upright', 'upright piano': 'upright',
  vibraphone: 'vibes', vibes: 'vibes', marimba: 'marimba', xylophone: 'xylo', glockenspiel: 'glock', bells: 'bells', 'tubular bells': 'bells', kalimba: 'kalimba', 'steel drum': 'steelpan', steelpan: 'steelpan', 'singing bowls': 'bowls', bowls: 'bowls',
  guitar: 'clean', 'electric guitar': 'clean', 'acoustic guitar': 'steel', 'nylon guitar': 'nylon', 'classical guitar': 'nylon', 'jazz guitar': 'jazzgtr', 'distorted guitar': 'crunch', 'overdriven guitar': 'crunch', harp: 'harp', koto: 'koto', sitar: 'sitar', banjo: 'banjo', pizzicato: 'pizz',
  bass: 'fingerbass', 'upright bass': 'ubass', 'double bass': 'ubass', 'slap bass': 'slap', 'fretless': 'fretless', 'sub bass': 'sub', '808': 'b808', '808s': 'b808', reese: 'reese', 'acid bass': 'acid', moog: 'moog', 'synth bass': 'moog',
  violin: 'violin', viola: 'viola', cello: 'cello', contrabass: 'contrabass', strings: 'strings', 'string section': 'strings', orchestra: 'strings', tremolo: 'trem',
  trumpet: 'trumpet', 'muted trumpet': 'mutetrumpet', trombone: 'trombone', horn: 'horn', 'french horn': 'horn', horns: 'brass', brass: 'brass', tuba: 'tuba',
  flute: 'flute', clarinet: 'clarinet', oboe: 'oboe', bassoon: 'bassoon', sax: 'sax', saxophone: 'sax', 'tenor sax': 'sax', 'alto sax': 'altosax',
  'baritone sax': 'barisax', 'baritone saxophone': 'barisax', 'bari sax': 'barisax', 'pan flute': 'panflute', shakuhachi: 'shakuhachi', ocarina: 'ocarina', whistle: 'whistle', harmonica: 'harmonica',
  choir: 'choir', voices: 'oohs', vocals: 'voice', voice: 'voice', singer: 'voice', 'vocal chops': 'chop', chops: 'chop', humming: 'hum', vocoder: 'vocoder',
  kimpact: 'kimpact', 'hard kick': 'kimpact', 'hard kicks': 'kimpact', 'impact kit': 'kimpact', 'compressed drums': 'kimpact',
  fuse: 'fuse', 'gliding bass': 'fuse', 'distorted bass': 'fuse', 'repeated bass': 'fuse', 'repeated-note bass': 'fuse', 'portamento bass': 'fuse',
  shard: 'shard', 'gliding supersaw': 'shard', filament: 'filament', 'sine lead': 'filament', 'portamento lead': 'filament', prism: 'prism',
  synth: 'saw', 'synth lead': 'saw', lead: 'saw', supersaw: 'supersaw', 'square lead': 'square', chip: 'chip', arp: 'pulsepluck', arpeggio: 'pulsepluck', arpeggios: 'pulsepluck', pluck: 'pluck', plucks: 'pluck',
  pad: 'warm', pads: 'warm', 'string pad': 'stringpad', 'choir pad': 'choirpad', shimmer: 'shimmer', 'glass pad': 'glass', bell: 'bell', 'fm bell': 'bell',
  drums: 'kit', 'drum kit': 'kit', brushes: 'brushes', '909': 'k909', '808 drums': 'k808', 'drum machine': 'k80s', percussion: 'perc', congas: 'perc', bongos: 'perc', taiko: 'perc', bodhran: 'perc', fiddle: 'violin', 'tin whistle': 'whistle', pennywhistle: 'whistle',
  gamelan: 'gamelan'
});

// Roles that a listener can ask to leave out: "no drums", "without bass", "piano only".
const roleWords = Object.freeze({drums: 'drums', drum: 'drums', beat: 'drums', beats: 'drums', percussion: 'drums', bass: 'bass', melody: 'lead', lead: 'lead', vocals: 'vox', vocal: 'vox', voice: 'vox', pads: 'pad', pad: 'pad', chords: 'keys', piano: 'keys', keys: 'keys', strings: 'pad'});

const numberWords = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10};
const negations = new Set(['no', 'without', 'minus', 'not', "don't", 'dont', 'never', 'zero', 'less']);
const keyPattern = /\b(?:in\s+)?([a-g])\s*(#|sharp|s|b|flat)?\s*(major|minor|maj|min|m|dorian|lydian|mixolydian|phrygian)?\b(?=\s*(?:major|minor|key|$|,|\.|dorian|lydian|mixolydian|phrygian))/i;

const intensity = {very: 1.5, really: 1.4, super: 1.5, extremely: 1.7, so: 1.3, slightly: .5, little: .5, bit: .5, somewhat: .6, kinda: .6, more: 1.2, quite: 1.2};

/** Turn words into the intent the composer acts on. Pure and instant. */
export function interpret(prompt = '') {
  const text = String(prompt).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[‘’ʿʼ']/g, "'").replace(/[^a-z0-9#&'\s.,/+-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const styleWeight = Object.fromEntries(styleNames.map(name => [name, 0]));
  const mood = Object.fromEntries(axes.map(axis => [axis, 0]));
  const heard = [], include = [], exclude = new Set(), title = [];
  let tempo = null, tempoLean = 0, mode = null, meter = null, swing = null, half = false, length = 1, form = null, key = null, only = false, feel = null;
  const expression = {};
  let tonicOnly = false;
  if (!text) return finish();

  // Exact numbers first: "92 bpm", "at 140".
  const bpm = /(\d{2,3})\s*(?:bpm|beats)/.exec(text) ?? /\bat\s+(\d{2,3})\b/.exec(text);
  if (bpm) { tempo = Math.max(40, Math.min(200, Number(bpm[1]))); heard.push(bpm[0].trim() + ' → ' + tempo + ' bpm'); }
  const minutes = /\b(\d{1,3}(?:\.\d{1,2})?|one|two|three|four|five|six) ?(?:min|minute)/.exec(text);
  const n = minutes ? (Number.isFinite(Number(minutes[1])) ? Number(minutes[1]) : numberWords[minutes[1]]) : NaN;
  if (Number.isFinite(n) && n > 0) { length = Math.max(.4, Math.min(2.4, n / 3)); heard.push(minutes[0] + ' → about ' + n + ' minutes'); }
  if (/\b3\/4\b|\bthree four\b/.test(text)) meter = [3, 4];
  if (/\b6\/8\b/.test(text)) meter = [6, 8];
  // Keep a final "in A", but skip the article in "in a quiet room".
  const named = keyPattern.exec(text.replace(/\bin a\b(?!\s*(?:major|minor|dorian|lydian|mixolydian|phrygian|flat|sharp|b\b|#|$|[,.]))/g, '    '));
  if (named && /\bin\s|major|minor|key|dorian|lydian|mixolydian|phrygian/.test(named[0] + text.slice(named.index + named[0].length, named.index + named[0].length + 9))) {
    const letter = named[1].toUpperCase(), acc = named[2] ? (/^(#|sharp|s)$/.test(named[2]) ? 's' : 'b') : '';
    const tail = (named[3] || /^\s*(major|minor|dorian|lydian|mixolydian|phrygian)/.exec(text.slice(named.index + named[0].length))?.[1] || '').toLowerCase();
    const scale = /^(minor|min|m)$/.test(tail) ? 'min' : tail.startsWith('dor') ? 'dor' : tail.startsWith('lyd') ? 'lyd' : tail.startsWith('mix') ? 'mix' : tail.startsWith('phr') ? 'phr' : 'maj';
    tonicOnly = !tail;
    key = letter + acc + (scale === 'maj' ? '' : scale === 'min' ? 'm' : '.' + scale);
    heard.push('key ' + key);
  }

  // Words and two-word phrases. A negation applies to the next few words; an intensifier to the next one.
  const tokens = text.replace(/\blo fi\b/g, 'lo-fi').split(/[\s,./+]+/).filter(Boolean);
  let negate = 0, boost = 1;
  for (let i = 0; i < tokens.length; i++) {
    const one = tokens[i], two = i + 1 < tokens.length ? one + ' ' + tokens[i + 1] : null, three = i + 2 < tokens.length ? two + ' ' + tokens[i + 2] : null;
    if (negations.has(one)) { negate = 3; continue; }
    if (own(intensity, one)) { boost = intensity[one]; continue; }
    if (one === 'only' || one === 'solo') continue;
    if (one === 'instrumental' && !negate) {
      exclude.add('vox'); heard.push('instrumental'); boost = 1; continue;
    }
    let phrase = null, entry = null;
    for (const candidate of [three, two, one]) {
      if (!candidate) continue;
      if (own(lexicon, candidate) || own(instrumentWords, candidate) || (negate && own(roleWords, candidate))) { phrase = candidate; break; }
    }
    if (!phrase) { negate = Math.max(0, negate - 1); continue; }
    const before = tokens[i - 1];
    i += phrase.split(' ').length - 1;
    if (negate) {
      const role = roleWords[phrase] ?? (instrumentWords[phrase] ? 'inst:' + instrumentWords[phrase] : null);
      if (role) { exclude.add(role); heard.push('no ' + phrase); }
      else if ((entry = lexicon[phrase])) { for (const [axis, v] of Object.entries(entry.m)) mood[axis] -= v * .7; heard.push('not ' + phrase); }
      negate = 0; boost = 1; continue;
    }
    if (instrumentWords[phrase] && !(lexicon[phrase] && !instrument(instrumentWords[phrase]))) {
      const id = instrumentWords[phrase];
      if (!include.includes(id)) { include.push(id); heard.push(phrase + ' → ' + (instrument(id)?.name ?? id)); }
      // Check the neighbours of the complete instrument name, as in "solo sine lead".
      if (before === 'solo' || before === 'only' || tokens[i + 1] === 'only') {
        only = true;
        if (include.length === 1) exclude.add('others');
      }
      if (!lexicon[phrase]) { boost = 1; continue; }
    }
    entry = text === 'romantic' ? lexicon['romantic era'] : lexicon[phrase];
    if (!entry) continue;
    const parts = [];
    for (const [name, v] of Object.entries(entry.s)) styleWeight[name] += v * boost;
    for (const [axis, v] of Object.entries(entry.m)) mood[axis] += v * boost;
    if (entry.i) for (const id of entry.i) if (!include.includes(id) && instrument(id)) include.push(id);
    if (entry.t !== undefined) tempoLean += entry.t * boost;
    if (entry.k) mode = entry.k;
    if (entry.meter) meter = entry.meter;
    if (entry.feel) feel = entry.feel;
    if (entry.opening) expression.opening = entry.opening;
    if (entry.contour) expression.contour = entry.contour;
    if (entry.contrast !== undefined) expression.contrast = entry.contrast;
    if (entry.swing !== undefined) swing = entry.swing;
    if (entry.half) half = true;
    if (entry.length) length *= entry.length;
    if (entry.f) form = entry.f;
    if (entry.title) title.push(...entry.title);
    const top = Object.entries(entry.s).sort((a, b) => b[1] - a[1])[0];
    if (top) parts.push(top[0]);
    const moods = Object.entries(entry.m).filter(([, v]) => Math.abs(v) >= .4).map(([axis, v]) => (v > 0 ? '+' : '−') + axis);
    parts.push(...moods.slice(0, 2));
    heard.push(phrase + (parts.length ? ' → ' + parts.join(' ') : ''));
    boost = 1;
  }
  return finish();

  function finish() {
    for (const axis of axes) mood[axis] = Math.max(-1, Math.min(1, mood[axis]));
    const total = Object.values(styleWeight).reduce((a, b) => a + b, 0);
    let blend = total > 0 ? Object.entries(styleWeight).filter(([, v]) => v > 0).map(([style, v]) => ({style, weight: v / total})).sort((a, b) => b.weight - a.weight) : [];
    if (!blend.length && (include.length || tempo || axes.some(axis => mood[axis]))) blend = affinity(mood, include, tempo);
    if (tonicOnly && blend.length === 1) {
      const modes = styles[blend[0].style].modes;
      const scale = mode ?? (modes.length === 1 ? modes[0] : null);
      if (scale && scale !== 'maj') {
        const label = heard.indexOf('key ' + key);
        key += scale === 'min' ? 'm' : '.' + scale;
        heard[label] = 'key ' + key;
      }
    }
    return {prompt: String(prompt), blend, mood, tempo, tempoLean: Math.max(-1, Math.min(1, tempoLean)), key, mode, meter, swing, half, length: Math.max(.35, Math.min(2.4, length)),
      form, include, exclude: [...exclude], title, heard, only, feel, ...expression};
  }
}

// Where each style sits on the mood axes, for prompts that describe a feeling but name no genre:
// energy, valence, tension, space, density, complexity, warmth.
const profiles = {
  club: [.6, .4, 0, .1, .4, 0, .1], ambient: [-.9, .2, -.3, .9, -.7, .1, .3], citypop: [.3, .6, -.2, 0, .3, .6, .6],
  lofi: [-.5, -.35, -.3, 0, -.2, .4, .8], synthwave: [.4, .1, .2, .4, .3, 0, .1], techno: [.8, -.3, .5, .2, .3, -.3, -.5],
  dnb: [.9, 0, .4, .3, .7, .2, -.2], trap: [.5, -.4, .6, .1, .2, -.2, -.3], jazz: [.1, .2, .1, -.2, .3, .9, .7],
  hyperpop: [.85, .2, .2, .1, .7, .45, -.45], industrial: [.9, -.5, .65, -.2, .45, .15, -.6],
  bossa: [-.2, .4, -.3, -.2, .1, .7, .8], shoegaze: [.2, -.3, .2, .8, .6, 0, .2], folk: [-.3, .2, -.3, -.3, -.2, -.2, .8],
  chamber: [-.3, -.4, .2, .3, 0, .7, .5], baroque: [0, -.1, .2, .2, .3, .8, .3], classical: [.1, .5, -.3, .1, 0, .3, .4], romantic: [-.2, -.4, .3, .4, -.1, .5, .7],
  impressionist: [-.6, .2, 0, .7, -.4, .6, .4], renaissance: [-.5, 0, -.4, .7, -.2, .3, .5], process: [.2, .1, .1, .3, .3, .3, 0], minimal: [0, 0, 0, .2, -.1, .3, -.1], dub: [-.1, .1, -.1, .7, -.3, -.2, .3],
  disco: [.7, .8, -.1, 0, .6, .2, .5], cinematic: [.3, -.2, .7, .8, .4, .4, .2], chiptune: [.6, .6, .1, -.6, .5, .1, -.3],
  gamelan: [-.1, .1, 0, .4, .2, .5, .2], latin: [.6, .6, 0, -.2, .6, .5, .6], afro: [.5, .15, 0, 0, .6, .4, .5],
  highlife: [.45, .6, .1, 0, .5, .5, .5], amapiano: [.1, .1, .2, .25, .3, .6, .5], funk: [.6, .5, .1, -.4, .6, .5, .5],
  rock: [.6, 0, .3, .2, .5, 0, .3], hiphop: [.1, -.3, .2, -.2, .1, .3, .6], reggae: [-.1, .5, -.3, .3, -.1, 0, .6], celtic: [.2, .3, -.2, 0, .2, 0, .8]
};

/** Styles that suit a mood, an instrument list and a tempo, for prompts with no genre words. */
function affinity(mood, include, tempo) {
  const scored = Object.entries(profiles).filter(([name]) => styles[name]).map(([name, profile]) => {
    let score = profile.reduce((a, v, i) => a + v * mood[axes[i]], 0);
    const seats = styles[name].seats.flatMap(seat => [seat.inst].flat().map(inst => inst.split('.')[0]));
    for (const id of include) if (seats.includes(id)) score += .5;
    if (tempo) { const [lo, hi] = styles[name].tempo; score += tempo >= lo - 6 && tempo <= hi + 6 ? .5 : -.5; }
    return [name, score];
  }).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const floor = scored.at(-1)[1] - .15;
  const total = scored.reduce((a, [, v]) => a + v - floor, 0);
  return scored.map(([style, v]) => ({style, weight: (v - floor) / total}));
}

/** Fold a language model's answer (or any partial intent) over the vocabulary's own reading. */
export function mergeIntent(base, extra) {
  if (!extra || typeof extra !== 'object') return base;
  const out = {...base, mood: {...base.mood}, heard: [...base.heard]};
  if (Array.isArray(extra.blend)) {
    const known = extra.blend.filter(item => styleNames.includes(item?.style) && item.weight > 0);
    const sum = known.reduce((a, item) => a + item.weight, 0);
    if (sum > 0) out.blend = known.map(item => ({style: item.style, weight: item.weight / sum})).sort((a, b) => b.weight - a.weight);
  }
  if (extra.mood) for (const axis of axes) if (Number.isFinite(extra.mood[axis])) out.mood[axis] = Math.max(-1, Math.min(1, (out.mood[axis] + 2 * extra.mood[axis]) / 3));
  for (const field of ['swing', 'half', 'only', 'form', 'mode', 'meter', 'feel']) if (extra[field] !== undefined && base[field] == null) out[field] = extra[field];
  if (Number.isFinite(extra.length)) out.length = Math.max(.35, Math.min(2.4, extra.length));
  if (!base.opening && openings.includes(extra.opening)) out.opening = extra.opening;
  if (!base.contour && contours.includes(extra.contour)) out.contour = extra.contour;
  if (base.contrast == null && Number.isFinite(extra.contrast)) out.contrast = Math.max(0, Math.min(1, extra.contrast));
  if (Number.isFinite(extra.tempo) && !base.tempo) out.tempo = Math.max(40, Math.min(200, Math.round(extra.tempo)));
  if (typeof extra.key === 'string' && !base.key && /^[A-G][bs]?(m|\.(dor|lyd|mix|phr))?$/.test(extra.key)) out.key = extra.key;
  if (Array.isArray(extra.include)) for (const word of extra.include) {
    if (typeof word !== 'string') continue;
    const id = own(instrumentWords, word.toLowerCase()) ? instrumentWords[word.toLowerCase()] : word;
    if (typeof id === 'string' && instrument(id) && !out.include.includes(id)) { out.include = [...out.include, id]; out.heard.push('model: ' + word); }
  }
  if (Array.isArray(extra.exclude)) out.exclude = [...new Set([...out.exclude, ...extra.exclude.filter(role => typeof role === 'string')])];
  if (Array.isArray(extra.title)) out.title = [...extra.title.filter(word => typeof word === 'string' && /^[A-Za-z]{2,12}$/.test(word)), ...out.title].slice(0, 3);
  if (typeof extra.about === 'string') out.heard.push('model: ' + extra.about.slice(0, 120));
  return out;
}

/** A JSON schema for asking a language model to read a request into the same intent. */
export const intentSchema = Object.freeze({
  type: 'object',
  properties: {
    blend: {type: 'array', items: {type: 'object', properties: {style: {type: 'string', enum: styleNames}, weight: {type: 'number'}}, required: ['style', 'weight']}, maxItems: 3},
    mood: {type: 'object', properties: Object.fromEntries(axes.map(axis => [axis, {type: 'number', minimum: -1, maximum: 1}]))},
    opening: {enum: openings},
    contrast: {type: 'number', minimum: 0, maximum: 1},
    contour: {enum: contours},
    tempo: {type: 'number'},
    include: {type: 'array', items: {type: 'string'}, maxItems: 4},
    exclude: {type: 'array', items: {type: 'string', enum: ['drums', 'bass', 'lead', 'vox', 'pad', 'keys']}},
    title: {type: 'array', items: {type: 'string'}, maxItems: 2},
    about: {type: 'string'}
  },
  required: ['blend', 'mood']
});

/** Instructions for a language model that reads a request into an intent shaped by `intentSchema`. */
export function intentInstructions() {
  const list = styleNames.map(name => name + ' (' + (styles[name].name ?? name) + ')').join(', ');
  return 'You read a request for a piece of music and describe it as JSON. '
    + 'blend: up to three styles from this list with weights that say how much of each: ' + list + '. '
    + 'mood: numbers from -1 to 1 for ' + axes.join(', ') + ' (0 is neutral; energy is calm to driving, valence sad to happy, '
    + 'tension settled to uneasy, space dry to vast, density sparse to busy, complexity plain to intricate, warmth digital to warm). '
    + 'For a generated intro choose opening (layered or together). Set contrast from 0 for even section dynamics to 1 for the widest range. '
    + 'For a lead melody choose contour from ' + contours.join(', ') + '. Omit these choices unless the request suggests them. '
    + 'tempo: beats per minute if the request implies one. include: instruments the request names, as plain lowercase words. '
    + 'exclude: parts the request rules out. title: one or two evocative words for a title. about: one short sentence on how you read it. '
    + 'Follow the request closely; when it names no genre, choose styles that fit its mood and imagery.';
}

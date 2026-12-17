// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from './table.mjs';
// Named patterns: the stock phrases of rhythm sections, written in the score
// language itself. A clip that reads `~house` or `~walk` expands to one of
// these, so a short score can lean on idiom and spend its characters on what
// is particular to it. Each entry doubles as a worked example of the notation.
//
// Kit idioms are lanes. Sixteen steps to the bar unless the pattern needs
// another grid (twelve for shuffles, six for 6/8 and waltz).
//   x hit  X accent  o ghost  1-9 exact level  r t rolls  f flam  - rest

export const kitIdioms = table({
  // Four on the floor and its relatives
  four: {k: 'x---x---x---x---'},
  house: {k: 'x---x---x---x---', c: '----x-------x---', o: '--x---x---x---x-', h: '53-453-453-453-4'},
  deep: {k: 'x---x---x---x---', r: '----x--3----x---', o: '--6---6---6---6-', sh: '4264426442644264'},
  techno: {k: 'X---x---x---x---', h: '--x---x---x---x-', c: '----x-------x---', sh: '2424242424242424'},
  disco: {k: 'x---x---x---x---', s: '----x-------x---', o: '--x---x---x---x-', h: '64-464-464-464-4'},
  synthpop: {k: 'x---x---x---x---', s: '----X-------X---', h: 'x-6-x-6-x-6-x-6-'},
  motorik: {k: 'x---x---x-x-x---', s: '----x-------x---', h: 'x-x-x-x-x-x-x-x-'},
  trance: {k: 'x---x---x---x---', c: '----x-------x---', o: '--x---x---x---x-', h: 'x-x-x-x-x-x-x-x-', sh: '3535353535353535'},
  // Backbeat
  rock: {k: 'x-------x-x-----', s: '----x-------x---', h: 'x-x-x-x-x-x-x-x-'},
  pop: {k: 'x-----x-x-------', s: '----x-------x---', h: 'x-6-x-6-x-6-x-6-'},
  citypop: {k: 'x-----x-x--x----', s: '----x-------x---', h: 'x-5-x-5-x-5-x-5-', o: '--------------6-'},
  funk: {k: 'x--x--x---x--x--', s: '----x--2-2--x--2', h: 'x5x5x5x5x5x5x5x5'},
  boombap: {k: 'x------x--x-----', s: '----x-------x---', h: 'x-6-x-6-x-6-x-6-'},
  lofi: {k: '8------6--7-----', s: '----7-------7--2', h: '6-3-5-3-6-3-5-4-'},
  breaks: {k: 'x-x-------xx----', s: '----x--2-2--x---', h: 'x-x-x-x-x-x-x-x-'},
  ballad: {k: 'x---------x-----', r: '----x-------x---', h: '5-3-5-3-5-3-5-3-'},
  strut: {k: 'x-x-------x--x--', s: '----X--3-3-3X--3', h: 'x5x5x5x5x5x5x5-5', o: '--------------x-'},
  bap: {k: 'x--x------x-----,x-x-------x--x--', s: '----x-------x---', h: 'x-6-x-6-x-6-x-6-'},
  indie: {k: 'x---x---x---x---', s: '----x-------x---', h: 'x-x-x-x-x-x-x-x-'},
  anthem: {k: 'x-----x-x-------', s: '----X-------X---', rd: 'x-x-x-x-x-x-x-x-', cr: 'x---------------,----------------,----------------,----------------'},
  postrock: {k: 'x-------x-------', lt: 'x--x--x-x--x--x-', rd: 'x---x---x---x---'},
  // Half time and double time
  half: {k: 'x---------x-----', s: '--------x-------', h: 'x-5-x-5-x-5-x-5-'},
  trap: {k: 'x------x--x-----,x-----x---x--x--', c: '--------x-------', h: 'x-x-x-x-x-xtx-x-,x-x-x-xrx-x-x-rr', o: '----------------,------------6---'},
  drill: {k: 'x--x------x-----,x-----x--x------', s: '--------x-------,--------x-----x-', h: 'x--x--x-x--x--x-'},
  hyperpop: {k: 'X..x..x.X..x..x.,X...x..x..x..x..', s: '....X.......X...,....X..2....f...', h: '6.4.5.74.36.5.r.', o: '........5.......'},
  digicore: {k: 'X.....x...X..x..,X..x...x..X....6', s: '........X......3,.....3..X.......', h: '7..5..7.4.t.6.54', o: '....6...........'},
  industrial: {k: 'X...x...X...x...', s: '....7.......7...', h: '.35..26..35..26.', r: '...5..6..4..5..6,..5..6..4..5..6.'},
  hardtechno: {k: 'X...X...X...X...,X...X..6X...X.x.', s: '....X.......X...,....X.....3.f...', h: '.3.5.2.5.4.5.2.6', o: '..6...7...6...7.', rd: '7..5..7.6..5..7.'},
  // The hats double twice and break into rolls. All three lanes drop out before the next downbeat.
  overrun: {
    k: 'X.....x.....x.......X.....x.....,X.......x...6.....x...X.........',
    s: '........X.........5...5.X..3.6..,....3...f.......X...r.t.........',
    h: '7...5...6.4.7.4.635474536.5.r.t.,6.4.6.4.54356475r.r.t.6.........'
  },
  dnb: {k: 'x---------x-----', s: '----x-------x---', h: 'x-x-x-x-x-x-x-x-', sh: '-3-3-3-3-3-3-3-3'},
  jungle: {k: 'x-x-------x-----,x-----x---x-----', s: '----x--x-x--x---,----x-----x-x-x-', h: 'x-x-x-x-x-x-x-x-'},
  garage: {k: 'x---------x--x--', s: '----x-------x---', h: 'x-x5-x5-x-x5-x5-'},
  footwork: {k: 'x--x--x-x--x--x-', c: '----x-------x---', h: 'x-x-x-xxx-x-x-xx'},
  // Latin, Caribbean, African
  bossa: {k: 'x-----x-x-----x-', r: 'x--x--x---x--x--', h: 'x-x-x-x-x-x-x-x-'},
  samba: {k: 'x--xx--xx--xx--x', sh: 'x5x7x5x7x5x7x5x7', tb: '--x---x---x---x-', r: 'x-x--x-x-x-x--x-'},
  son: {k: '---x--x----x--x-', cl: 'x--x--x---x-x---', cgh: '--x---xx--x---xx', cb: 'x-x-x-x-x-x-x-x-'},
  dembow: {k: 'x---x---x---x---', s: '---x--x----x--x-', h: 'x-x-x-x-x-x-x-x-'},
  afro: {k: 'x-----x---x-----', r: '---x--x----x--x-', sh: 'x-xxx-xxx-xxx-xx', cgl: '------x-------x-'},
  onedrop: {k: '--------x-------', r: '--------x-------', h: 'x-xxx-xxx-xxx-xx'},
  steppers: {k: 'x---x---x---x---', r: '--------x-------', h: '--x---x---x---x-'},
  salsa: {cb: 'X-5-x-5-X-5-x-5-', cl: 'x--x--x---x-x---', cgh: '3-3-8-3-3-3-----', cgl: '------------7-7-', k: '------5-------6-'},
  cascara: {r: 'x-x-xx-x-xx-x-x-', cl: 'x--x--x---x-x---', cgh: '3-3-8-3-3-3-----', cgl: '------------7-7-', k: '------5-------6-'},
  cumbia: {k: 'x-------x-------', gu: '7-447-447-447-44', cgh: '----8-------8---', cgl: '--------------6-', r: '------5-------5-'},
  merengue: {k: 'x---x---x---x---', gu: '7353735373537353', cgh: '------x-----x-6x', cgl: 'x-------x-------'},
  afrobeat: {k: 'x-----x---x-----', s: '----x--2--2-x---', h: 'x-x5x---x-x5x---', o: '------x-------x-', sh: '4242424242424242'},
  amapiano: {k: '7---6---7---6---', c: '----x-------x---', sh: '4635463546354635', r: '------x--x----x-'},
  rockers: {k: 'x-------x-------', r: '--------x-------', h: 'x-xxx---x-xxx---', o: '------x-------x-'},
  ska: {k: 'x-------x-------', s: '----x-------x---', h: '--x---x---x---x-', p: 'x---x---x---x---'},
  bodhran: {lt: '8-3-6-3-7-3-6-36', cgl: '--4---4---4-4-4-'},
  // One tipper on a frame drum. Centre, shoulder, rim, and damped strokes alternate.
  bodhranreel: {lt: '8-------7-------', mt: '----6-------6---', p: '--3---4---3---4-'},
  bodhranhornpipe: {lt: '8-------7-----6-', mt: '----5-------5---', p: '---4--3----4---3'},
  // These eighths follow the score's swing control. Keep explicit triplets separate.
  skipbeat: {rd: '7-857-84', p: '--6---6-', k: '2---2---'},
  sweep: {s: '43534353', p: '--6---6-', k: '2-------'},
  // Swing and compound time (twelve or six steps to the bar)
  swing: {rd: 'x--x-xx--x-x', p: '---x-----x--', k: '2-----2-----'},
  brush: {s: '4-34-34-34-3', p: '---x-----x--', k: '2-----------'},
  shuffle: {k: 'x-----x-----', s: '---x-----x--', h: 'x-xx-xx-xx-x'},
  sixeight: {k: 'x-----', s: '---x--', h: 'x5x7x5'},
  waltz: {k: 'x-----', h: '--x-x-', r: '----4-'},
  // Sparse
  pulse: {k: 'x---x---x---x---', h: '--4---4---4---4-'},
  heartbeat: {k: 'x--6------------'},
  ticks: {h: '4-2-3-2-4-2-3-2-', r: '------------3---'},
  taiko: {tk: 'X--x--x-X--x-xx-', wb: '--x---x---x---x-'}
});

// Pitched idioms, by the frame of the part that plays them.
//   R  degrees above the chord root (bass)      K  degrees of the key (melody)
//   V  fingers of the voiced chord, x for the whole hand (keys, guitar, arps)
// u d octave  b s flat/sharp  a accent  g ghost  p glide  n next chord  q short  - hold  . rest
export const clipIdioms = table({
  // Holding
  hold: {V: 'x', R: '1', K: '1'},
  whole: {V: 'x', R: '1'},
  halves: {V: 'x-x-', R: '1-1-'},
  // Bass lines
  roots: {R: '1-1-1-1-'},
  eighths: {R: '11111111', V: 'xxxxxxxx'},
  pump: {R: '.1.1.1.1', V: '.x.x.x.x'},
  octaves: {R: '1u11u11u11u1'},
  fifths: {R: '1-5-1-5-'},
  walk: {R: '135bn1,1356,8765,321bn1'},
  two: {R: '1-5-'},
  bossa: {R: '1--51--5', V: 'x-.x-x.x,.x-x.x-.'},
  tumbao: {R: '..-5-.n1-,-.-5-.n1-'},
  dub: {R: '1--.3-5.1--.....'},
  synth: {R: '1.1u1.1.11.1u1.1u11'},
  drive: {R: '1111111111111111'},
  slide: {R: '1------.1--p3--p1-'},
  sprint: {R: 'a1-1a1-1a1-pu1-1a1-p5p1-,a1-1a1-1a1-1-11pu1-p1-'},
  piston: {R: '.1a11..1-.1a11..p5-,.1a11..1-.1a11.pu1p1-'},
  gallop: {R: '1-111-111-111-11', V: 'x-xxx-xxx-xxx-xx'},
  // Each pair splits one phrase between players. The dots reserve the partner's attacks.
  relay: {V: '1..2..3..42.....,1..2..3..41....3'},
  reply: {V: '.3..4..1...31.3.,.3..4..2...32.1.'},
  coil: {V: '1.24.1.24.1.25.1,3.4.53.2.32.4.21'},
  spring: {V: '.3..3.3..2.3..3.,.2.1..1.4..1.3..'},
  // Short slides and pickups.
  sigh: {R: '1--.p5--.,..3-p1---'},
  hocket: {R: '....1.p5-,......3.p1-......'},
  upcut: {R: '1-1._.pu1-_p1-_.,.'},
  order: {R: '..d5.d5-..,....1-pd5.'},
  // Comping
  stabs: {V: 'x--x--x-', R: '1--1--1-'},
  offbeat: {V: '.x.x.x.x', R: '.1.1.1.1'},
  skank: {V: '.qU.qU.qU.qU'},
  charleston: {V: 'x..qx....'},
  push: {V: 'x-----x---------,--x-----x-------'},
  clave: {V: 'x--x--x---x-x---'},
  tresillo: {V: 'x--x--x-', R: '1--1--1-'},
  chop: {V: '.qx.qx.qx.qx'},
  // Strumming
  strum: {V: 'D-DU-UDU'},
  folk: {V: 'D--D-UDU'},
  ballad: {V: 'D---D-DU', R: '1---5-1-'},
  // Arpeggios
  up: {V: '1234'},
  down: {V: '4321'},
  updown: {V: '12343212'},
  alberti: {V: '1323'},
  broken: {V: '1-3-2-4-'},
  roll: {V: '1235321.'},
  cascade: {V: 'u4u3u2u14321d4d3d2d1....'},
  ostinato: {V: '1.31.31.1.31.31.'},
  // Phasing: a cycle of three or five against a bar of sixteen, so the accent drifts and returns.
  phase3: {V: '1231231231231231,2312312312312312,3123123123123123'},
  phase5: {V: '1234512345123451,2345123451234512,3451234512345123,4512345123451234,5123451234512345'},
  phase7: {V: '1352461135246113,5246113524611352,4611352461135246,1135246113524611'},
  // Pedal tones and drones
  pedal: {K: '1', R: '1'},
  drone: {K: '1+5', R: '1+5', V: 'x'}
});

/** The pattern vocabulary used by an instrument, including field recordings. */
export const idiomFrame = entry => entry.kind === 'kit' ? 'kit' : entry.frame ?? 'V';

/** Expand `~name` for a kit (lanes) or a pitched part (clip text in the given frame). Unknown names warn and return null. */
export function expandIdiom(name, frame, warn) {
  if (frame === 'kit') {
    if (kitIdioms[name]) return kitIdioms[name];
    warn?.('Unknown drum idiom ~' + name + '; try ' + Object.keys(kitIdioms).slice(0, 6).join(', '));
    return null;
  }
  const entry = clipIdioms[name];
  if (!entry) { warn?.('Unknown idiom ~' + name); return null; }
  const text = entry[frame] ?? entry.V ?? entry.R ?? entry.K;
  // An idiom written for another frame keeps its own frame letter so the digits still mean what they did.
  return entry[frame] ? text : (entry.V ? 'V' : entry.R ? 'R' : 'K') + text;
}

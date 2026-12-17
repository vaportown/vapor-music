// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {shaperGroups} from './shaper-groups.mjs';
import {render as guide} from './engines/guide.mjs';
import * as va from './engines/va.mjs';
import * as fm from './engines/fm.mjs';
import * as modal from './engines/modal.mjs';
import * as string from './engines/string.mjs';
import * as wave from './engines/wave.mjs';
import * as piano from './engines/piano.mjs';
import * as house from './engines/house.mjs';
import * as drums from './engines/drums.mjs';
import * as field from './engines/field.mjs';
import {tuning, tunedPitch} from './acoustic-tuning.mjs';
import {table} from '../track/table.mjs';

// One sound for every instrument in track/catalog.mjs, under the same id. A
// patch names an engine and gives it numbers; `fx` is a default effect chain
// written in the score's own parameter language, so a score can override any
// part of it. To add an instrument: add a catalog entry, add a patch here.
export const engines = {va, fm, modal, string, wave, piano, house, drums, field, emma: {render: guide}};

const env = (a, d, s, r) => ({a, d, s, r});

export const patches = table({
  // ---------------------------------------------------------------- keys
  piano: {engine: 'piano', body: 'grand', fx: 'rev14'},
  upright: {engine: 'piano', body: 'upright', felt: .75, sustain: .65, detune: 3.55, thump: .9, hammer: .7, fx: 'rev10.wow12'},
  epiano: {engine: 'house', voice: 'bellkeys', electric: 'tine', fx: 'cho22.trem18_4.rev14'},
  wurli: {engine: 'fm', electric: 'reed', pairs: [{index: 0, env: env(.002, 3.75, 0, .14)}], fx: 'trem30_8.drive12.rev10'},
  dx: {engine: 'house', voice: 'fmkeys', fx: 'cho30.rev18'},
  clav: {engine: 'string', decay: 1.5, bright: .88, pick: .08, hard: .95, pickup: .21, damp: .03, thump: .1, fx: 'pha14'},
  harpsi: {engine: 'string', quill: true, decay: 3.38, bright: .994, pick: .098, hard: .94, velHard: .122, velAmp: .38,
    double: 1, doubleCents: 3.1, dispersion: .007,
    board: {air: 136, touch: .058, cutoff: 13000, contact: 2770, scrape: .67, edge: .139, treble: .57, direct: .31},
    body: [[118, .26, 12, .46], [237, .39, 15, .27], [387, .4, 19, .37], [532, .6, 19, .52], [719, .56, 29, .24],
      [1066, .43, 18], [1355, .34, 11], [1840, .46, 7], [3210, .39, 4], [5320, .21, 5]],
    damp: .073, thump: .07, pitchDecay: .34, fx: 'rev16'},
  organ: {engine: 'wave', electric: 'tonewheel', drawbars: {.5: .39, 1.5: .28, 1: 1, 2: .54, 3: .22, 4: .14, 5: .064, 6: .097, 8: .075},
    env: env(.012, .08, .95, .112), vib: 3, vibRate: 412 / 60, vibDelay: .08, drift: 0, bright: 0, velAmp: .32, fx: 'rotary30.drive8.rev16'},
  church: {engine: 'wave', drawbars: {1: 1, 2: .7, 3: .35, 4: .5, 6: .2, 8: .3, 12: .1, 16: .12}, voices: 2, detune: 4,
    env: env(.05, .1, 1, .22), chiff: .1, breath: .015, breathHz: 3000, bright: 0, drift: 1, velAmp: .1, fx: 'rev45'},
  accordion: {engine: 'wave', reed: 'free', slope: 3.1, odd: .235, formants: [[790, 2, 3], [1550, 2, 3], [2480, -2, 3], [4350, 13, 4, 2], [6750, -7, 2]],
    voices: 2, spread: .31, env: env(.061, .13, .94, .07), bright: 2.4, drift: 2, velAmp: .44, swell: .05, chiff: .16, breathHz: 1930, fx: 'rev10'},
  bandoneon: {engine: 'wave', reed: 'octave', slope: 3.65, odd: .16, formants: [[720, 4, 4], [1440, 4, 3], [2510, 7, 3], [3610, 10, 4, 6], [6100, -5, 2]],
    env: env(.09, .11, .87, .055), bright: 3, swell: .13, drift: 2, chiff: .19, breathHz: 1660, fx: 'rev13'},
  celesta: {engine: 'modal', modes: [[1, 1, 1.4], [4, .25, .5], [10.5, .08, .15]], hard: .5, thump: .2, fx: 'rev20'},
  toypiano: {engine: 'modal', modes: [[1, 1, .7], [2.9, .5, .25], [5.8, .35, .12], [9.2, .2, .06]], hard: .7, thump: .6, fx: 'rev12'},

  // ---------------------------------------------------------------- mallets
  vibes: {engine: 'modal', modes: [[1, 1, 3.2], [4, .39, 1.2], [9.94, .27, .22], [13.1, .17, .06]],
    contact: .265, tremolo: .28, tremRate: 4.6, damp: .14, pitchDecay: .3, hard: .45, fx: 'rev22'},
  marimba: {engine: 'modal', modes: [[1, 1, .97]], tube: true,
    contact: .307, thump: .217, pitchDecay: .774, hard: .64, velHard: .67, fx: 'rev14'},
  xylo: {engine: 'modal', modes: [[1, 1, .28], [3, .46, .1], [6.08, .32, .05], [10.35, .14, .028]],
    contact: .17, hard: .8, thump: .35, fx: 'rev12'},
  glock: {engine: 'modal', modes: [[1, 1, 1.6], [2.76, .36, .9], [5.4, .27, .5], [8.9, .19, .25]], contact: .084, hard: .7, fx: 'rev24'},
  kalimba: {engine: 'modal', modes: [[1, 1, .9], [5.9, .32, .12], [13, .21, .05]], contact: .19, thump: .46, hard: .5, fx: 'rev16'},
  musicbox: {engine: 'modal', modes: [[1, 1, 1.3], [4.1, .28, .4], [9.8, .17, .15]], contact: .14, hard: .6, thump: .15, fx: 'rev22'},
  bells: {engine: 'modal', modes: [[.5, .25, 5], [1, 1, 4], [1.2, .5, 3], [1.5, .35, 2.6], [2, .6, 2.2], [2.74, .3, 1.5], [3.76, .2, 1], [5.1, .1, .6]],
    pitchDecay: .2, hard: .7, fx: 'rev35'},
  steelpan: {engine: 'modal', modes: [[1, 1, .6], [2, .6, .35], [3, .2, .2], [4.02, .15, .15]], hard: .6, thump: .2, beat: 1.2, fx: 'rev16'},
  bowls: {engine: 'modal', modes: [[1, 1, 7], [2.71, .5, 5], [5.03, .2, 3], [7.9, .08, 1.5]],
    attack: .03, beat: .7, pitchDecay: .15, hard: .4, handDamp: 1.96, damp: .17, fx: 'rev40'},
  gong: {engine: 'modal', modes: [[1, .94, 2.54], [1.964, .76, 1.97], [1.49, .16, .94], [1.64, .12, .72],
    [2.433, .28, 1.29], [2.482, .19, .91], [2.591, .24, 1.02], [2.632, .2, .85], [3.82, .17, .59],
    [5.83, .19, .27], [8.23, .16, .11], [13.3, .13, .062], [21.83, .1, .029]],
    gong: true, attack: .014, contact: .51, pitchDecay: .12, hard: .68, handDamp: 1.85, damp: .16, fx: 'rev24'},
  gamelan: {engine: 'modal', modes: [[1, 1, 2.2], [2.77, .47, 1.14], [5.18, .38, .74], [5.33, .23, .41], [6.32, .27, .32],
    [9.21, .28, .23], [12.14, .27, .19], [14.41, .25, .14]],
    pair: [[1, .68, 2], [2.61, .36, .72], [4.8, .25, .56], [4.94, .17, .47], [7.47, .31, .21], [10.64, .29, .16]],
    contact: .143, beat: 5.5, hard: .72, pitchDecay: .25, handDamp: 1.96, damp: .14, fx: 'rev26'},
  tabla: {engine: 'modal', skin: true, pressure: modal.defaults.pressure, hard: .74, velAmp: .96, velHard: .76, pitchDecay: .25, fx: 'rev10'},
  balafon: {engine: 'modal', modes: [[1, 1, .315], [3.93, .41, .13], [9.78, .29, .046], [17.1, .18, .03]],
    membrane: .32, contact: .226, thump: .26, hard: .68, pitchDecay: .35, fx: 'rev15'},

  // ---------------------------------------------------------------- plucked
  nylon: {engine: 'string', guitar: true, decay: 4.78, pitchDecay: .22, bright: .64, pick: .175, hard: .49, dispersion: .006,
    board: {air: 162, touch: .94, cutoff: 3330, contact: 3200, scrape: .56, edge: .21, treble: 2.05, direct: .34,
      pull: 1.47, bridgeLoss: 1.62, thumb: .25, reach: .56, axial: 1540},
    body: [[106, 1.69, 46, .39], [196, 1.16, 11, .43], [227, 2.09, 17, .59], [535, .47, 3.9, .11],
      [1210, .48, 3.4], [2270, .51, 2.15]], thump: 0, fx: 'rev14'},
  steel: {engine: 'string', guitar: true, decay: 5.39, pitchDecay: .24, bright: .82, pick: .14, hard: .68, dispersion: .009,
    board: {air: 91, touch: .54, cutoff: 5700, contact: 3050, scrape: .86, edge: .5, treble: 1.17, direct: .45,
      pull: 1.66, bridgeLoss: 1.28, thumb: .81, reach: .28, axial: 3820},
    body: [[100, 1.93, 42, .29], [176, 1.01, 12, .27], [213, 1.27, 18, .4], [530, .38, 5.2],
      [1330, .52, 2.35], [4380, 1.09, 1.8]], thump: 0, fx: 'rev12'},
  clean: {engine: 'string', guitar: true, decay: 5.1, bright: .77, pick: .16, hard: .62, velHard: .82, pitchDecay: .3, dispersion: .004,
    coils: {position: .169, width: .032, cutoff: 7230, touch: .19, edge: .072,
      single: {henry: 2.45, ohm: 5900, load: 125000, farad: 610e-12}},
    tone: 5900, thump: 0, vib: 7, fx: 'cho18.rev14'},
  jazzgtr: {engine: 'string', guitar: true, decay: 4.46, pitchDecay: .26, bright: .68, pick: .235, hard: .63, dispersion: .0072,
    archtop: {position: .24, width: .025, mic: .47, strike: 1.6, decay: .083,
      neck: {henry: 4.05, ohm: 7200, load: 180000, farad: 735e-12}},
    vib: 9, thump: 0, tone: 4350,
    board: {air: 101, touch: .167, cutoff: 7260, contact: 1810, scrape: 1.42, edge: .34, treble: .32, direct: .48},
    body: [[137, .63, 12, .41], [221, 1.11, 9, .79], [250, .35, 12, .39], [281, .62, 11, .54], [315, .36, 10, .3],
      [450, .31, 9, .22], [621, .23, 6], [890, .31, 4], [1690, .56, 2], [3120, .36, 2]], fx: 'rev12'},
  muted: {engine: 'string', guitar: true, decay: 3.85, bright: .47, pick: .12, hard: .66, dispersion: .006, palm: .61,
    coils: {position: .139, width: .032, cutoff: 6040, touch: .29, edge: .075,
      single: {henry: 2.92, ohm: 6200, load: 97000, farad: 730e-12}},
    damp: .043, tone: 3100, thump: .26, fx: 'dly14.rev8'},
  crunch: {engine: 'string', guitar: true, decay: 5, pitchDecay: .15, bright: .6, pick: .14, hard: .8,
    drive: .35, thump: 0, dispersion: .018,
    coils: {position: .073, width: .019, cutoff: 6090, touch: .179, edge: .12,
      series: {henry: 4.05, ohm: 8370, load: 125000, farad: 540e-12}},
    level: 1.36, velAmp: .96, vib: 11, fx: 'rev12'},
  shoegaze: {engine: 'string', guitar: true, decay: 8, bright: .65, pick: .14, hard: .8, drive: .85, thump: 0, damp: .3, dispersion: .004,
    coils: {position: .172, cutoff: 3180, touch: .44, edge: .06}, fx: 'cho45.wow25.rev55.dly18'},
  harp: {engine: 'string', harp: true, decay: 4.99, bright: .865, pick: .483, hard: .46, dispersion: .009,
    board: {air: 180, wound: true, touch: .206, cutoff: 4190, contact: 2220, scrape: .81, edge: .018, treble: 1.58, direct: .36, pull: 2.92},
    body: [[152, .45, 22, .59], [169, .67, 28, .32], [216, .51, 8, .12], [287, .29, 12, .49],
      [411, .5, 10], [527, .23, 9], [725, .37, 12], [1410, .17, 6], [3040, .32, 4]],
    damp: .197, thump: .154, pitchDecay: .39, velAmp: .94, fx: 'rev24'},
  koto: {engine: 'string', decay: 2.4, bright: .78, pick: .09, hard: .9, body: [[320, 4, 3], [900, 3, 4]], pitchDecay: .4, thump: .15, fx: 'rev20'},
  sitar: {engine: 'string', decay: 4, bright: .8, pick: .08, hard: .8, jawari: {position: .012, gap: 2.3, radiation: .4}, dispersion: .008,
    body: [[182, 4, 3], [420, 4, 3], [1040, 3, 4], [2320, 3, 3]], thump: .1, fx: 'rev18'},
  tanpura: {engine: 'string', guitar: true, decay: 6.35, bright: .86, pick: .177, hard: .46, pitchDecay: .12,
    jawari: {position: .018, gap: 1.72, radiation: .66}, dispersion: .007,
    body: [[112, -3, 2.5], [247, 4, 4], [352, 5, 3], [640, 6, 3], [1170, 3, 3]], tone: 6250, thump: .075, fx: 'rev12'},
  pipa: {engine: 'string', guitar: true, decay: 4.94, pitchDecay: .35, bright: .824, pick: .123, hard: .815, nail: true, dispersion: .014,
    board: {air: 188, touch: .226, cutoff: 6120, contact: 2860, scrape: 1.62, edge: .35, treble: .85, direct: .27, pull: 2.18},
    body: [[219, .55, 32, .16], [301, .28, 9, .39], [456, .7, 14, .4], [541, .56, 14, .42], [637, 1.07, 11, .57],
      [824, .32, 8], [1008, .31, 8], [1340, .31, 5], [2360, .65, 4], [3600, .51, 4], [5680, .49, 3.8]],
    damp: .177, thump: .26, level: .815, fx: 'rev14'},
  banjo: {engine: 'string', guitar: true, decay: 2.23, pitchDecay: .26, bright: .935, pick: .095, hard: .86, dispersion: .006,
    board: {membrane: true, output: 3.9, load: .61, air: 184, touch: .24, cutoff: 7500, contact: 3400, scrape: .30, edge: .42, treble: .94, direct: .12},
    body: [[211, .19, 18], [331, .17, 18], [450, .29, 18], [514, .84, 17],
      [710, .75, 52], [873, .31, 22], [1060, .41, 15], [1270, .41, 67],
      [1495, .23, 18], [2180, .07, 10], [3500, .117, 6], [4520, .098, 7]], thump: .27, fx: 'rev8'},
  pizz: {engine: 'string', decay: .55, bright: .32, pick: .3, hard: .5, body: [[280, 4, 2], [450, 3, 3]], damp: .1, thump: .4, pitchDecay: .3, fx: 'rev22'},
  mandolin: {engine: 'string', guitar: true, decay: 2.37, pitchDecay: .25, bright: .8, pick: .135, hard: .82, double: 1, doubleCents: 5,
    board: {air: 191, touch: .43, cutoff: 5350, contact: 2870, scrape: .52, edge: .16, treble: .82, direct: .39},
    body: [[212, .51, 10, .37], [406, .4, 12, .22], [517, .85, 9, .49], [780, .24, 16, .19],
      [1270, .44, 7], [1700, .53, 4], [3230, .64, 2]], damp: .041, thump: .24, fx: 'rev12'},
  oud: {engine: 'string', guitar: true, decay: 3.02, pitchDecay: .08, bright: .81, pick: .173, hard: .73, dispersion: .008,
    double: 1, doubleCents: 4.15, risha: .111, velAmp: .975, singleBelow: 43, tone: 6700, buzz: .014,
    board: {air: 163, touch: .238, cutoff: 6230, contact: 1950, scrape: 5.74, edge: .25, treble: .44, direct: .425, pull: 1.94},
    body: [[138, .76, 12, .21], [227, .59, 12, .29], [255, .46, 10, .24], [281, .38, 12, .12],
      [369, .39, 12, .25], [477, .32, 7], [712, .66, 6], [940, .33, 7], [1465, .63, 4], [2200, .3, 5], [3155, .77, 4]],
    damp: .171, thump: .19, fx: 'rev15'},
  kora: {engine: 'string', guitar: true, decay: 3.44, pitchDecay: .38, bright: .791, pick: .313, hard: .51, dispersion: .008,
    board: {air: 89, touch: .71, cutoff: 2730, contact: 1690, scrape: 1.67, edge: .061, treble: .44, direct: .33, pull: 1.84},
    body: [[104, .7, 10, .19], [182, .84, 27, .42], [220, .55, 23, .19], [254, .67, 27, .36], [335, .26, 8, .17],
      [444, .34, 11, .26], [608, .46, 17, .27], [750, .32, 10], [1016, .92, 9], [1131, .82, 9], [2410, .24, 2]],
    thump: .31, fx: 'rev18'},
  charango: {engine: 'string', guitar: true, decay: 4.05, pitchDecay: .365, bright: .931, pick: .312, hard: .675, dispersion: .009,
    double: 1, doubleCents: 8.45, octaveBelow: 67,
    board: {air: 207, touch: .54, cutoff: 6370, contact: 2830, scrape: .85, edge: .38, treble: .81, direct: .316, pull: 2.58},
    body: [[243, 1.67, 31, .2], [334, .51, 13, .26], [404, 1.53, 31, .29], [445, .47, 13, .29], [528, .68, 14, .25],
      [664, .65, 12, .22], [812, .45, 8, .23], [1540, .16, 5], [2660, 1.08, 5.7], [3440, .78, 5.4], [6240, .74, 5.3]],
    damp: .358, thump: .28, level: .81, fx: 'rev10'},
  heavy: {engine: 'string', guitar: true, decay: 4.24, bright: .43, pick: .085, hard: .88, drive: .94, dispersion: .012, palm: .7, buzz: .046,
    coils: {position: .117, cutoff: 3830, touch: .41, edge: .096},
    cab: true, damp: .078, thump: .16, pitchDecay: .19, fx: 'rev5.comp22'},

  // ---------------------------------------------------------------- bass
  ubass: {engine: 'string', decay: 1.87, pitchDecay: -.04, bright: .41, pick: .286, hard: .46, dispersion: .004,
    pizzicato: true, board: {air: 97, touch: 1.15, cutoff: 1600, contact: 2050, scrape: .82, edge: .051, treble: 0, direct: .19},
    body: [[57, .22, 9, .28], [84, 1.23, 5.8, .48], [112, .62, 8, .5], [150, .41, 6, .58],
      [194, .25, 7, .32], [318, .13, 4], [677, .1, 2]], thump: 1.19, tone: 2430, fx: 'rev4'},
  fingerbass: {engine: 'string', electric: 'bass', style: 'finger', decay: 11.4, pick: .227, hard: .38, sensor: .176, tone: 1870, thump: 0, pitchDecay: .31},
  pickbass: {engine: 'string', electric: 'bass', style: 'pick', decay: 11.7, pick: .158, hard: .77, sensor: .127, tone: 3660, thump: 0, pitchDecay: .31},
  fretless: {engine: 'va', electric: 'bass', style: 'fretless', osc: [], decay: 8, velAmp: .97,
    pick: .112, hard: .64, sensor: .076,
    cutoff: 820, track: .41, res: .27, env: 1.17, fenv: env(.107, .56, .32, .18),
    aenv: env(.006, .34, .93, .1), glide: .09, vib: 12, vibDelay: .31, fx: 'cho10'},
  slap: {engine: 'string', electric: 'bass', style: 'slap', velAmp: .9, decay: 5.9, pick: .29, hard: .83, sensor: .182, bridge: .062, tone: 4230, thump: 0, pitchDecay: .21},
  sub: {engine: 'va', osc: [{wave: 'sine'}], cutoff: 900, track: 0, env: 0, velCut: 0, aenv: env(.008, .3, .9, .08), drive: .12, glide: .05, velAmp: .35},
  fuse: {engine: 'va', osc: [{wave: 'sine'}, {wave: 'saw', level: .38}, {wave: 'pulse', oct: 1, width: .5, level: .22}],
    cutoff: 560, track: .5, res: .19, env: 2.9, velCut: .8, fenv: env(.001, .104, .14, .025),
    aenv: env(.002, .14, .74, .022), penv: 5, pdecay: .012, drive: .83, glide: .075, velAmp: .5, fx: 'comp28'},
  b808: {engine: 'va', osc: [{wave: 'sine'}], cutoff: 1400, track: 0, env: 0, velCut: 0, aenv: env(.002, 2.2, .25, .12), drive: .45, glide: .08,
    penv: 9, pdecay: .028, velAmp: .35},
  logdrum: {engine: 'va', log: true, osc: [{wave: 'sine'}, {wave: 'sine', oct: 1, level: .16}],
    cutoff: 500, track: .25, res: .12, env: 2.3, velCut: .85, fenv: env(.001, .089, 0, .035),
    aenv: env(.0014, .30, .016, .058), penv: 4.7, pdecay: .010, drive: .085, glide: .06, warp: .69, velAmp: .77},
  reese: {engine: 'va', osc: [{wave: 'saw'}], unison: 3, detune: 22, spread: .5, cutoff: 380, track: .3, res: .2, env: .7, fenv: env(.02, .6, .5, .2),
    aenv: env(.01, .2, .95, .1), lfoCut: .5, lfoRate: .18, sub: .5, drive: .3, glide: .05, velAmp: .3},
  acid: {engine: 'va', osc: [{wave: 'saw'}], filter: 'diode', cutoff: 340, track: .3, res: .82, env: 3.2, velCut: 1.3, fenv: env(.003, .23, 0, .1),
    aenv: env(.003, .3, .6, .06), glide: .07, drive: .35, velAmp: .78, fx: 'dly10'},
  moog: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'pulse', cents: 7, level: .7, width: .4}], sub: .35, filter: 'ladder', cutoff: 240, track: .35, res: .32,
    env: 2.6, fenv: env(.004, .28, .15, .1), aenv: env(.004, .3, .8, .08), glide: .04, drive: .2, pwm: .08, velAmp: .71, velCut: 1.5},
  fmbass: {engine: 'fm', pairs: [{ratio: 1, mod: 1, index: 2.6, indexDecay: .09, indexFloor: .12, env: env(.002, .5, .6, .08)},
    {ratio: 1, mod: 2, index: 0, level: .5, env: env(.004, .4, .8, .08)}]},
  pluckbass: {engine: 'house', voice: 'pluckbass'},
  contour: {engine: 'house', voice: 'contour'},

  // ---------------------------------------------------------------- bowed
  violin: {engine: 'wave', bow: true, radiator: 'violin', slope: 4.4, bright: 7, formants: [[280, 5, 3], [460, 4, 4], [1000, 3, 3], [2700, 6, 2.5], [3400, 3, 4]],
    env: env(.07, .2, .9, .14), vib: 17, vibRate: 5.8, vibDelay: .16, breath: .042, chiff: .065, breathHz: 3200, fx: 'rev22'},
  viola: {engine: 'wave', bow: true, radiator: 'viola', slope: 4.6, bright: 7, formants: [[220, 5, 3], [380, 4, 4], [800, 3, 3], [2200, 5, 2.5]],
    env: env(.08, .2, .9, .15), vib: 17, vibRate: 5.5, vibDelay: .19, breath: .039, chiff: .065, breathHz: 2600, fx: 'rev22'},
  cello: {engine: 'wave', bow: true, radiator: 'cello', slope: 4.8, bright: 7, formants: [[110, 4, 3], [180, 5, 4], [420, 4, 3], [1300, 2, 3], [2400, 4, 3]],
    env: env(.09, .2, .9, .17), vib: 16, vibRate: 5.3, breath: .036, chiff: .065, breathHz: 2000, fx: 'rev22'},
  contrabass: {engine: 'wave', bow: true, radiator: 'bass', slope: 5.4, bright: 6, formants: [[70, 4, 3], [120, 5, 3], [300, 3, 3], [900, 2, 3]],
    env: env(.11, .2, .9, .2), vib: 8, vibRate: 5, breath: .028, chiff: .041, breathHz: 850, fx: 'rev14'},
  erhu: {engine: 'wave', bow: true, radiator: 'erhu', slope: 4.2, bright: 8, formants: [[455, 5, 4], [835, 7, 5], [1450, 5, 3], [2390, 3, 2.5]],
    env: env(.054, .2, .9, .12), vib: 25, vibDelay: .15, vibRate: 5.3, breath: .035, chiff: .078, breathHz: 2220, fx: 'rev21'},
  strings: {engine: 'wave', bow: true, radiator: 'section', voices: 6, detune: 8, spread: .85, slope: 5.3, bright: 7, formants: [[300, 3, 3], [1000, 2, 3], [2700, 4, 2.5]],
    env: env(.16, .3, .9, .32), vib: 14, breath: .026, chiff: .022, breathHz: 3000, drift: 5, fx: 'rev30'},
  trem: {engine: 'wave', bow: true, radiator: 'section', voices: 6, detune: 12, spread: .85, slope: 5.3, bright: 6, formants: [[300, 3, 3], [1000, 2, 3], [2700, 4, 2.5]],
    env: env(.06, .3, .9, .2), vib: 9, breath: .039, chiff: .045, breathHz: 3000, drift: 5, trem: .68, tremRate: 12.5, fx: 'rev30'},

  // ---------------------------------------------------------------- brass
  trumpet: {engine: 'wave', reed: 'lip', radiator: 'trumpet', slope: 6.05, bright: .94, velBright: .96, formants: [[1290, 4, 3], [2170, .8, 3]],
    env: env(.063, .14, .89, .105), vib: 8, vibDelay: .29, breath: .012, chiff: .117, breathHz: 1690, swell: .18, drift: 2, fx: 'rev20'},
  // The mute seals the bell edge. With the stem out, the cavity
  // keeps a low ring under the upper buzz.
  mutetrumpet: {engine: 'wave', reed: 'lip', radiator: 'trumpet', mute: true, slope: 5.15, bright: 1.7,
    formants: [[287, 31, 1.53], [585, 3, 3], [1190, -25, 1.7], [2570, 13, 3.7], [3400, -9, 4], [4590, 15, 3]],
    env: env(.04, .12, .84, .064), vib: 4.6, vibDelay: .32, drift: 2.7, chiff: .041, breathHz: 2280, swell: .115, fx: 'rev22'},
  trombone: {engine: 'wave', reed: 'lip', radiator: 'trombone', slope: 7.5, bright: 3.15, velBright: .92, formants: [[675, 1.4, 3], [1350, 3, 3]],
    env: env(.075, .14, .9, .128), vib: 5, vibDelay: .38, swell: .16, drift: 2, breath: .008, chiff: .076, breathHz: 955, fx: 'rev20'},
  horn: {engine: 'wave', reed: 'lip', radiator: 'horn', slope: 6.8, bright: 3.8, velBright: .94, formants: [[450, 3, 3], [860, 1.8, 4]],
    env: env(.055, .17, .93, .155), vib: 5, swell: .15, drift: 2, chiff: .033, breathHz: 740, fx: 'rev30'},
  tuba: {engine: 'wave', reed: 'lip', radiator: 'tuba', slope: 5.6, bright: 4, formants: [[330, 1.6, 3], [550, 2, 4]],
    env: env(.069, .13, .9, .13), swell: .14, drift: 2.5, chiff: .091, breathHz: 620, fx: 'rev14'},
  brass: {engine: 'wave', reed: 'lip', radiator: 'trumpet', voices: 4, detune: 9, spread: .6, slope: 6, bright: 3, velBright: .94,
    formants: [[900, 4, 2], [2000, 3.4, 2.5]], env: env(.052, .15, .85, .1), swell: .16, vib: 5, vibDelay: .5, chiff: .084, breathHz: 1360, fx: 'rev22'},

  // ---------------------------------------------------------------- winds
  flute: {engine: 'wave', reed: 'boehm', radiator: 'flute', slope: 12, bright: 5.2, velBright: .68, formants: [[842, 2, 3], [2110, 2.5, 4]],
    env: env(.073, .15, .9, .14), vib: 14, vibRate: 4.75, breath: .065, breathHz: 2400, chiff: .078, fx: 'rev24'},
  clarinet: {engine: 'wave', reed: 'cylinder', radiator: 'clarinet', slope: 6.3, bright: 5, velBright: .76, formants: [[925, 2, 3], [1580, 2, 4, 5], [2530, 2, 4, 4]],
    env: env(.057, .1, .93, .1), vib: 3, drift: 1.8, breath: .014, breathHz: 1720, chiff: .064, fx: 'rev20'},
  oboe: {engine: 'wave', reed: 'double', radiator: 'oboe', slope: 4.4, bright: 4, velBright: .65, formants: [[1390, 6, 4, 4], [2850, 8, 4, 5]],
    env: env(.066, .12, .93, .11), vib: 8, breath: .011, chiff: .055, breathHz: 2020, fx: 'rev20'},
  bassoon: {engine: 'wave', reed: 'double', radiator: 'bassoon', slope: 4.3, bright: 4.2, velBright: .68, formants: [[493, 7, 4, -4], [1190, 4, 4, 6]],
    env: env(.075, .14, .93, .11), vib: 8, breath: .014, chiff: .058, breathHz: 880, fx: 'rev18'},
  sax: {engine: 'wave', reed: 'cone', radiator: 'sax', slope: 4.04, bright: 8.2, velBright: .78, formants: [[522, 3, 4, -3], [1250, 5, 4, 5], [2440, 5, 3, 6], [4340, 2, 5, 4]],
    env: env(.046, .13, .9, .11), velAmp: .81, vib: 11, vibDelay: .24, vibRate: 4.95, drift: 4, breath: .036, breathHz: 1680, chiff: .065, fx: 'rev18'},
  barisax: {engine: 'wave', reed: 'cone', radiator: 'baritone', slope: 3.31, bright: 2.7, velBright: .61, formants: [[306, 1.5, 3, -1], [931, 4, 3, 3], [2160, 4, 3, 4]],
    env: env(.064, .14, .88, .117), vib: 9, vibDelay: .31, drift: 3.5, breath: .047, breathHz: 1570, chiff: .11, fx: 'rev16'},
  altosax: {engine: 'wave', reed: 'cone', radiator: 'altosax', pressure: .46, slope: 5.78, bright: 12, velBright: 1.25, formants: [[455, 4, 3, -3], [1660, 5, 4, 6], [2690, 5, 3, 7]],
    env: env(.038, .13, .9, .1), velAmp: .81, vib: 10, vibDelay: .32, vibRate: 4.75, breath: .021, breathHz: 1860, chiff: .039, fx: 'rev18'},
  panflute: {engine: 'wave', reed: 'jet', radiator: 'flute', slope: 15, bright: 4, formants: [[850, 3, 2], [2500, -3, 2]],
    env: env(.045, .1, .85, .12), vib: 6, breath: .17, breathHz: 2110, chiff: .48, fx: 'rev28'},
  shakuhachi: {engine: 'wave', reed: 'jet', radiator: 'flute', slope: 11.5, bright: 6, formants: [[730, 3, 3], [1870, 2, 3], [2870, 3, 2]],
    env: env(.082, .15, .85, .16), vib: 20, vibRate: 4.4, vibDelay: .5, breath: .2,
    breathHz: 2200, chiff: .6, fx: 'rev32'},
  ocarina: {engine: 'wave', reed: 'jet', slope: 20, bright: 2, formants: [[1250, 2, 3]],
    env: env(.03, .1, .92, .08), vib: 6, breath: .05, breathHz: 3000, fx: 'rev22'},
  whistle: {engine: 'wave', reed: 'jet', slope: 16, bright: 3, formants: [[2300, 3.5, 2.3]],
    env: env(.02, .08, .9, .06), vib: 8, breath: .1, breathHz: 5000, chiff: .3, fx: 'rev22'},
  harmonica: {engine: 'wave', reed: 'harp', slope: 3.4, odd: .06, formants: [[760, 4, 3, -3], [1560, -2, 3], [2650, 5, 4, -4], [3860, 7, 4, 5], [5100, 4, 4, 3], [6990, 7, 3], [9400, 4, 4]],
    env: env(.091, .15, .9, .07), bright: 2.9, vib: 14, vibDelay: .14, detune: 6, spread: .2, chiff: .19, breathHz: 3450, fx: 'rev14'},
  coranglais: {engine: 'wave', reed: 'double', radiator: 'coranglais', slope: 5.2, bright: 4.5, velBright: .7, formants: [[730, 6, 4, 3], [1590, -3, 3], [2160, 4, 3, 5]],
    env: env(.076, .14, .91, .13), vib: 12, vibDelay: .26, breath: .015, chiff: .064, breathHz: 1250, fx: 'rev23'},
  bansuri: {engine: 'wave', reed: 'jet', radiator: 'flute', slope: 13.4, bright: 5.4, velBright: .75, formants: [[610, 3, 2.2], [1760, 2, 3]],
    env: env(.09, .16, .9, .15), vib: 16, vibDelay: .27, vibRate: 4.7, breath: .105, chiff: .32, breathHz: 2060, fx: 'rev21'},
  quena: {engine: 'wave', reed: 'jet', radiator: 'flute', slope: 10.8, bright: 6, velBright: .84, formants: [[1280, 3, 3], [2580, 4, 3]],
    env: env(.046, .12, .9, .12), vib: 19, vibDelay: .19, vibRate: 5.9, breath: .115, chiff: .34, breathHz: 2780, fx: 'rev24'},
  dizi: {engine: 'wave', reed: 'membrane', radiator: 'dizi', slope: 10.4, bright: 6, velBright: .75, formants: [[1150, 2, 3], [3350, 2, 3], [4880, 3, 3]],
    env: env(.047, .12, .9, .11), vib: 14, vibDelay: .18, vibRate: 6, breath: .074, chiff: .21, breathHz: 2960, fx: 'rev16'},

  // ---------------------------------------------------------------- voice
  choir: {engine: 'wave', singing: true, voices: 6, detune: 16, spread: .9, vowels: ['a'], slope: 9, bright: 5, env: env(.22, .3, .9, .4), vib: 14,
    breath: .04, breathHz: 3200, drift: 6, fx: 'rev42'},
  oohs: {engine: 'wave', singing: true, voices: 6, detune: 14, spread: .9, vowels: ['u'], slope: 10, bright: 4, env: env(.2, .3, .9, .4), vib: 12,
    breath: .03, breathHz: 2400, drift: 6, fx: 'rev42'},
  voice: {engine: 'wave', singing: true, vowels: ['a'], slope: 8, bright: 6, env: env(.06, .2, .9, .12), vib: 22, vibRate: 5.5, vibDelay: .3,
    breath: .03, breathHz: 3400, consonant: .05, fx: 'rev26.dly8'},
  emma: {engine: 'emma', glide: .08, formant: 0, vib: 12, fx: 'hp105.comp35.rev17.dly9'},
  chop: {engine: 'wave', voices: 2, detune: 7, spread: .3, vowels: ['a', 'e'], vowelGlide: .5, slope: 7, bright: 5,
    env: env(.008, .12, .75, .05), vib: 0, drift: 1, consonant: .22, breathHz: 3600, fx: 'dly22.rev20'},
  hum: {engine: 'wave', singing: true, voices: 3, detune: 10, spread: .6, vowels: ['m'], slope: 11, bright: 3, env: env(.15, .3, .9, .3), vib: 8, drift: 4, fx: 'rev30'},
  vocoder: {engine: 'wave', voices: 3, detune: 10, spread: .7, vowels: ['o', 'e'], vowelGlide: .8, slope: 3, bright: 2,
    env: env(.012, .1, 1, .09), vib: 0, drift: 0, velAmp: .3, fx: 'cho20.rev16'},

  // ---------------------------------------------------------------- lead
  shard: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'pulse', width: .31, level: .42}, {wave: 'sine', oct: 1, level: .32}],
    unison: 5, detune: 19, spread: .85, cutoff: 2700, track: .36, res: .17, env: 1.9, fenv: env(.001, .17, .13, .08),
    aenv: env(.002, .16, .65, .059), drive: .18, glide: .087, fx: 'hp165.cho13.dly16.rev20'},
  filament: {engine: 'va', osc: [{wave: 'sine'}, {wave: 'sine', oct: 1, level: .18}], cutoff: 4300, track: .3, env: .75,
    aenv: env(.004, .18, .8, .036), glide: .105, vib: 13, vibDelay: .19, drive: .13, fx: 'dly20.rev22'},
  saw: {engine: 'va', osc: [{wave: 'saw'}], cutoff: 2600, track: .6, res: .2, env: .8, fenv: env(.005, .3, .5, .2), vib: 12, glide: .03, fx: 'dly16.rev16'},
  square: {engine: 'va', osc: [{wave: 'pulse', width: .5}], cutoff: 3000, track: .6, res: .1, env: .4, vib: 10, glide: .03, fx: 'dly16.rev16'},
  pulse: {engine: 'va', osc: [{wave: 'pulse'}], pwm: .7, pwmRate: .8, cutoff: 3200, track: .6, res: .1, env: .4, vib: 8, glide: .03, fx: 'dly16.rev16'},
  sine: {engine: 'va', osc: [{wave: 'sine'}], cutoff: 9000, track: 0, env: 0, velCut: 0, vib: 14, drive: .1, glide: .04, fx: 'dly18.rev22'},
  tri: {engine: 'va', osc: [{wave: 'tri'}], cutoff: 5000, track: .3, env: 0, vib: 10, glide: .03, fx: 'dly16.rev18'},
  supersaw: {engine: 'va', osc: [{wave: 'saw'}], unison: 7, detune: 28, spread: .9, cutoff: 4200, track: .4, res: .08, env: .5,
    aenv: env(.01, .4, .8, .25), fx: 'rev24.duck30'},
  sync: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'saw', semi: 7, level: .6}], cutoff: 1800, track: .5, res: .5, env: 1.6,
    fenv: env(.005, .5, .3, .2), drive: .5, vib: 8, glide: .04, fx: 'dly16.rev16'},
  fmlead: {engine: 'fm', pairs: [{ratio: 1, mod: 2, index: 1.8, indexDecay: .4, indexFloor: .5, env: env(.005, .3, .8, .12)}], fx: 'dly16.rev18'},
  chip: {engine: 'va', osc: [{wave: 'pulse', width: .25}], cutoff: 9000, track: 0, env: 0, velCut: 0, aenv: env(.001, .05, .9, .02), glide: 0, fx: 'dly12'},
  glide: {engine: 'house', voice: 'glide', fx: 'dly14.rev18'},

  // ---------------------------------------------------------------- pad
  prism: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'pulse', width: .42, level: .56, cents: -5}, {wave: 'saw', oct: 1, level: .19}],
    unison: 5, detune: 25, spread: 1, drift: 2, pwm: .1, pwmRate: .55, cutoff: 2200, track: .32, env: 1.7,
    fenv: env(.073, .46, .31, .27), aenv: env(.046, .45, .76, .28), fx: 'hp156.cho17.rev27'},
  warm: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'saw', cents: 9}, {wave: 'tri', oct: -1, level: .6}], unison: 3, detune: 12, spread: .8,
    cutoff: 900, track: .3, res: .1, env: .5, velCut: .4, fenv: env(.9, 1.5, .6, 1.2), aenv: env(.5, .5, .9, 1.1), lfoCut: .25, lfoRate: .13, fx: 'cho25.rev35'},
  stringpad: {engine: 'va', osc: [{wave: 'pulse'}, {wave: 'saw', cents: -6}], pwm: .6, pwmRate: .5, unison: 3, detune: 14, spread: .85,
    cutoff: 2400, track: .4, env: .2, velCut: .4, aenv: env(.28, .4, .9, .6), fx: 'cho40.rev30'},
  glass: {engine: 'fm', stereoDetune: 10, velIndex: .4, pairs: [
    {ratio: 1, mod: 3.01, index: .8, indexDecay: 1.5, indexFloor: .4, env: env(.3, 2, .7, 1.4)},
    {ratio: 2, mod: 1.005, index: .4, indexDecay: 2, indexFloor: .5, level: .4, env: env(.5, 2, .6, 1.4)}], fx: 'cho20.rev45'},
  choirpad: {engine: 'wave', voices: 5, detune: 18, spread: .9, vowels: ['o', 'a'], vowelGlide: .9, slope: 10, bright: 4,
    env: env(.5, .5, .9, 1), vib: 8, drift: 6, breath: .03, fx: 'rev45'},
  sweep: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'saw', cents: 7}], unison: 3, detune: 16, spread: .85, filter: 'lp24', cutoff: 300, track: .2,
    res: .45, env: 3.4, velCut: .3, fenv: env(2.6, 3, .5, 1.5), aenv: env(.4, .5, .9, 1.2), fx: 'pha20.rev35'},
  airpad: {engine: 'house', voice: 'airpad', fx: 'cho25.rev45'},
  shimmer: {engine: 'va', osc: [{wave: 'sine'}, {wave: 'sine', oct: 1, level: .5}, {wave: 'tri', oct: 2, level: .2}], unison: 3, detune: 10, spread: .9,
    cutoff: 6000, track: .2, env: 0, velCut: .2, aenv: env(.8, .5, .9, 1.8), noise: .02, fx: 'cho30.rev60.dly12'},
  poly: {engine: 'house', voice: 'chorus', fx: 'cho45.rev20'},
  drone: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'saw', cents: 5}, {wave: 'pulse', oct: -1, level: .7}], unison: 2, detune: 8, spread: .6,
    cutoff: 420, track: .2, res: .25, env: 0, velCut: .2, lfoCut: .6, lfoRate: .07, aenv: env(1.6, 1, 1, 2.4), sub: .4, drift: 4, fx: 'rev40'},

  // ---------------------------------------------------------------- pluck
  pluck: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'pulse', cents: 6, level: .7}], cutoff: 520, track: .5, res: .25, env: 3.4,
    fenv: env(.002, .2, 0, .15), aenv: env(.002, .45, 0, .2), glide: 0, fx: 'dly22.rev20'},
  sinepluck: {engine: 'house', voice: 'sinepluck', fx: 'dly20.rev24'},
  pulsepluck: {engine: 'house', voice: 'pulsepluck', fx: 'dly20.rev20'},
  bell: {engine: 'fm', pairs: [{ratio: 1, mod: 3.5, index: 1.5, indexDecay: .6, indexFloor: .05, env: env(.001, 2.6, 0, .6)},
    {ratio: 2.76, mod: 1, index: .5, indexDecay: .3, level: .28, env: env(.001, 1.2, 0, .4)}], fx: 'dly14.rev30'},
  glasspluck: {engine: 'house', voice: 'glasspluck', fx: 'dly18.rev26'},
  stab: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'saw', cents: 8}], unison: 2, detune: 10, spread: .7, cutoff: 900, track: .4, res: .2, env: 2.6,
    fenv: env(.003, .28, .1, .15), aenv: env(.003, .5, .3, .15), glide: 0, fx: 'cho20.dly18.rev22'},
  celestial: {engine: 'house', voice: 'celestial', fx: 'dly12.rev30'},
  blip: {engine: 'va', osc: [{wave: 'tri'}, {wave: 'sine', oct: 1, level: .3}], cutoff: 3000, track: .5, env: 1, fenv: env(.001, .06, 0, .05),
    aenv: env(.001, .12, 0, .06), glide: 0, fx: 'dly25.rev14'},

  // ---------------------------------------------------------------- drums
  kit: {engine: 'drums', style: 'acoustic', fx: 'rev10'},
  brushes: {engine: 'drums', style: 'brush', fx: 'rev14'},
  kimpact: {engine: 'drums', style: 'impact', fx: 'rev3.drive8.comp35'},
  k808: {engine: 'drums', style: '808', fx: 'rev6'},
  k909: {engine: 'drums', style: '909', fx: 'rev6'},
  k80s: {engine: 'drums', style: 'linn', fx: 'rev12'},
  chipkit: {engine: 'drums', style: 'chip', fx: 'rev4'},
  klofi: {engine: 'drums', style: 'lofi', fx: 'rev8.wow15'},
  perc: {engine: 'drums', style: 'hand', fx: 'rev16'},
  skins: {engine: 'drums', style: 'skins', fx: 'rev12'},

  // ---------------------------------------------------------------- field
  surf: {engine: 'field', texture: 'surf'}, rain: {engine: 'field', texture: 'rain'}, wind: {engine: 'field', texture: 'wind'},
  brook: {engine: 'field', texture: 'brook'}, birds: {engine: 'field', texture: 'birds'}, insects: {engine: 'field', texture: 'insects'},
  fire: {engine: 'field', texture: 'fire'}, vinyl: {engine: 'field', texture: 'vinyl'}, hiss: {engine: 'field', texture: 'hiss'}
});

// Sound-design words a score may put on a part to reshape its instrument:
// `lead:saw.cut800.res40.atk200`. Each maps onto whichever field the engine has.
// `probe` is two values far apart, used to find out whether a word changes a given instrument at all.
const bound = (v, low, high) => Math.min(high, Math.max(low, v));
export const shapers = table({
  tune: tuning,
  pick: {about: 'pluck point as a percentage of string length, 3–50', probe: [7, 39],
    apply: (p, v) => { if (p.engine === 'string' || p.electric === 'bass') p.pick = bound(v, 3, 50) / 100; }},
  action: {about: 'close piano key and return sounds, 0–100', probe: [0, 90],
    apply: (p, v) => { if (p.engine === 'piano') p.action = bound(v, 0, 100) / 100; }},
  palm: {about: 'muting hand on electric guitar or bass, 0 open to 100 tight', probe: [0, 80],
    apply: (p, v) => { if (p.coils || p.electric === 'bass') p.palm = bound(v, 0, 100) / 100; }},
  pressure: {about: 'bow pressure, breath intensity, or tabla hand pressure, 0–100', probe: [10, 90],
    apply: (p, v) => { if (p.bow || p.reed || p.skin) p.pressure = bound(v, 0, 100) / 100; }},
  body: {about: 'instrument resonance, 0–100', probe: [10, 90],
    apply: (p, v) => { if (p.body || p.bow || p.reed || p.tube) p.resonance = bound(v, 0, 100) / 100; }},
  cut: {about: 'filter cutoff in Hz', probe: [300, 6000], apply: (p, v) => { v = bound(v, 20, 20000); if ('cutoff' in p || p.engine === 'va') p.cutoff = v; else p.tone = v; }},
  res: {about: 'filter resonance 0–100', probe: [5, 85], apply: (p, v) => { p.res = bound(v, 0, 100) / 100; }},
  env: {about: 'filter envelope depth 0–100', probe: [0, 90], given: {cutoff: 500}, apply: (p, v) => { if (p.engine === 'va') p.env = bound(v, -100, 100) / 25; }},
  atk: {about: 'attack in ms', probe: [1, 400], apply: (p, v) => setEnv(p, 'a', bound(v, 0, 10000) / 1000)},
  dec: {about: 'decay in ms', probe: [40, 2500], given: {sustain: 30, attack: 5}, apply: (p, v) => { v = bound(v, 1, 15000) / 1000; setEnv(p, 'd', v); if (p.engine === 'string' || p.engine === 'modal') p.decay = v; }},
  sus: {about: 'sustain level 0–100', probe: [10, 100], given: {attack: 5}, apply: (p, v) => setEnv(p, 's', bound(v, 0, 100) / 100)},
  rel: {about: 'release in ms', probe: [20, 1500], given: {attack: 5}, dur: .12, apply: (p, v) => { v = bound(v, 1, 10000) / 1000; setEnv(p, 'r', v); p.damp = v; }},
  det: {about: 'detune between voices in cents', probe: [0, 40], given: {unison: 3, voices: 3}, apply: (p, v) => { p.detune = bound(v, 0, 1200); }},
  uni: {about: 'stacked voices 1–9', probe: [1, 5], apply: (p, v) => { p.unison = bound(v, 1, 9); p.voices = bound(v, 1, 9); }},
  sub: {about: 'sub-octave sine 0–100', probe: [0, 90], apply: (p, v) => { p.sub = bound(v, 0, 100) / 100; }},
  nz: {about: 'noise or breath 0–100', probe: [0, 90], apply: (p, v) => { v = bound(v, 0, 100); p.noise = v / 200; p.breath = v / 300; }},
  vib: {about: 'vibrato depth in cents', probe: [0, 60], apply: (p, v) => { p.vib = bound(v, 0, 200); }},
  port: {about: 'glide time in ms', probe: [0, 300], apply: (p, v) => { p.glide = bound(v, 0, 4000) / 1000; }},
  pw: {about: 'pulse-width movement 0–100', probe: [0, 90], apply: (p, v) => { p.pwm = bound(v, 0, 100) / 100; }},
  bright: {about: 'pick or hammer brightness 0–100', probe: [10, 90], apply: (p, v) => { v = bound(v, 0, 100); p.bright = p.engine === 'wave' ? 12 - v * .12 : v / 100; p.hammer = v / 50; p.hard = v / 100; }},
  fmx: {about: 'FM index 0–100', probe: [5, 90], apply: (p, v) => { if (p.pairs) p.pairs = p.pairs.map((pair, i) => i ? pair : {...pair, index: bound(v, 0, 100) / 20}); }},
  warp: {about: 'phase modulation on the attack of a synth note, 0–100', probe: [0, 85],
    apply: (p, v) => { if (p.engine === 'va') p.warp = bound(v, 0, 100) / 100; }},
  formant: {about: 'local vocal tract shift in semitones, -12 to 12. Sets overtone level on the sine guide', probe: [-4, 4],
    apply: (p, v) => { if (p.engine === 'emma') p.formant = bound(v, -12, 12); }},
  flip: {about: 'reverse a local take or its guide, 0 dry to 100 reversed', probe: [0, 100],
    apply: (p, v) => { if (p.engine === 'emma') p.flip = bound(v, 0, 100) / 100; }},
  bend: {about: 'slide by this many semitones over the last half of each note, -24 to 24', probe: [-12, 7],
    apply: (p, v) => { if (p.engine === 'emma' || p.engine === 'va') p.bend = bound(v, -24, 24); }},
  melisma: {about: 'vowel position at the start of a slurred note, 0 repeats the syllable and 100 holds the last vowel',
    probe: [0, 100], given: {vowels: ['m', 'o']},
    apply: (p, v) => { if (p.singing) p.melisma = bound(v, 0, 100) / 100; }},
  vowel: {about: 'vowel or vowels to sing: a e i o u m, e.g. vowel=ai', word: true, probe: ['a', 'i'],
    apply: (p, v) => { const list = String(v).split('').filter(c => 'aeioum'.includes(c)); if (list.length && p.engine === 'wave') p.vowels = list; }}
});
// The amplitude envelope lives under a different name in each engine; a patch that leaves it to the engine's default gets a copy to change.
function setEnv(p, stage, value) {
  if (p.engine === 'va') p.aenv = {...(p.aenv ?? va.defaults.aenv), [stage]: value};
  else if (p.engine === 'wave') p.env = {...(p.env ?? wave.defaults.env), [stage]: value};
  if (p.pairs) p.pairs = p.pairs.map(pair => ({...pair, env: {...pair.env, [stage]: value}}));
  if (stage === 'a' && (p.engine === 'modal' || p.engine === 'house')) p.attack = value;
  if (stage === 'r' && p.engine === 'house') p.release = value;
}

// tools/reference.mjs probes each combination of instrument and control.
// The editor can ask this question for every part without rendering audio.
const heard = new Map();
for (const [instruments, words] of shaperGroups) {
  const names = new Set(words.split(' ').filter(Boolean));
  for (const id of instruments.split(' ')) heard.set(id, names);
}
export function shaperChanges(inst, word) {
  return heard.get(inst)?.has(word) ?? false;
}

/** The patch for an instrument with a part's sound-design words applied. */
export function shapePatch(id, params, tonic = 0) {
  const base = patches[id];
  if (!base) return null;
  let patch = base;
  for (const [name, args] of params ?? []) {
    const shaper = shapers[name];
    if (!shaper) continue;
    const value = shaper.read ? shaper.read(args) : shaper.word ? args[0] : Number(String(args[0]).split('~')[0]);
    if (value === null || (!shaper.read && !shaper.word && !Number.isFinite(value))) continue;
    if (patch === base) patch = {...base};
    shaper.apply(patch, value, tonic);
  }
  if (patch !== base) Object.defineProperty(patch, '_key', {value: JSON.stringify(patch)});
  return patch;
}

// The mixer, recorded takes, and local singer must resolve scene changes alike.
export function sectionPatch(part, section) {
  const scene = Object.entries(section.params[part.id] ?? {});
  return shapePatch(part.inst, [...part.params, ...scene], section.key?.tonic);
}

/** Render one note of a patch. Returns a Float32Array or a [left, right] pair. */
export function renderNote(patch, note, rate) {
  if (patch.tuning) {
    const cents = patch.tuning[note.pitch % 12] ?? 0;
    note = {...note, hz: note.hz * 2 ** (cents / 1200), glideFrom: tunedPitch(patch, note.glideFrom)};
  }
  return engines[patch.engine].render(patch, note, rate);
}

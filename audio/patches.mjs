// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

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
import {table} from '../track/table.mjs';

// One sound for every instrument in track/catalog.mjs, under the same id. A
// patch names an engine and gives it numbers; `fx` is a default effect chain
// written in the score's own parameter language, so a score can override any
// part of it. To add an instrument: add a catalog entry, add a patch here.
export const engines = {va, fm, modal, string, wave, piano, house, drums, field, emma: {render: guide}};

const env = (a, d, s, r) => ({a, d, s, r});

export const patches = table({
  // ---------------------------------------------------------------- keys
  piano: {engine: 'piano', fx: 'rev14'},
  upright: {engine: 'piano', felt: .75, sustain: .65, detune: 1.7, thump: .9, hammer: .7, fx: 'rev10.wow12'},
  epiano: {engine: 'house', voice: 'bellkeys', fx: 'cho22.trem18_4.rev14'},
  wurli: {engine: 'fm', velIndex: 1.1, pairs: [
    {ratio: 1, mod: 1, index: 2.1, indexDecay: .16, indexFloor: .3, env: env(.002, 1.5, 0, .14)},
    {ratio: 1, mod: 3, index: .7, indexDecay: .05, indexFloor: .1, level: .25, env: env(.002, .6, 0, .1)}], fx: 'trem30_8.drive12.rev10'},
  dx: {engine: 'house', voice: 'fmkeys', fx: 'cho30.rev18'},
  clav: {engine: 'string', decay: 1.5, bright: .88, pick: .08, hard: .95, pickup: .21, damp: .03, thump: .1, fx: 'pha14'},
  harpsi: {engine: 'string', decay: 2.6, bright: .96, pick: .06, hard: 1, double: 2, damp: .05, thump: .05, fx: 'rev16'},
  organ: {engine: 'wave', drawbars: {1: 1, 2: .58, 3: .26, 4: .15, 6: .065, 8: .033}, env: env(.012, .08, .95, .112),
    vib: 3, vibRate: 5.9, vibDelay: .08, drift: 0, chiff: .026, breathHz: 1450, bright: 0, velAmp: .32, fx: 'rotary30.drive8.rev16'},
  church: {engine: 'wave', drawbars: {1: 1, 2: .7, 3: .35, 4: .5, 6: .2, 8: .3, 12: .1, 16: .12}, voices: 2, detune: 4,
    env: env(.05, .1, 1, .22), chiff: .1, breath: .015, breathHz: 3000, bright: 0, drift: 1, velAmp: .1, fx: 'rev45'},
  accordion: {engine: 'wave', slope: 5, odd: .3, formants: [[1100, 6, 2], [2600, 5, 3]], voices: 2, detune: 14, spread: .4,
    env: env(.04, .1, .95, .07), bright: 4, drift: 2, velAmp: .4, fx: 'rev10'},
  celesta: {engine: 'modal', modes: [[1, 1, 1.4], [4, .25, .5], [10.5, .08, .15]], hard: .5, thump: .2, fx: 'rev20'},
  toypiano: {engine: 'modal', modes: [[1, 1, .7], [2.9, .5, .25], [5.8, .35, .12], [9.2, .2, .06]], hard: .7, thump: .6, fx: 'rev12'},

  // ---------------------------------------------------------------- mallets
  vibes: {engine: 'modal', modes: [[1, 1, 3.2], [4, .3, 1.2], [10, .08, .3]], tremolo: .28, tremRate: 4.6, damp: .14, pitchDecay: .3, hard: .45, fx: 'rev22'},
  marimba: {engine: 'modal', modes: [[1, 1, .55], [4, .22, .12], [10, .06, .04]], thump: .35, pitchDecay: .5, hard: .5, fx: 'rev14'},
  xylo: {engine: 'modal', modes: [[1, 1, .28], [3, .35, .1], [6, .15, .05]], hard: .8, thump: .35, fx: 'rev12'},
  glock: {engine: 'modal', modes: [[1, 1, 1.6], [2.76, .3, .9], [5.4, .2, .5], [8.9, .1, .25]], hard: .7, fx: 'rev24'},
  kalimba: {engine: 'modal', modes: [[1, 1, .9], [5.9, .12, .12], [13, .05, .05]], thump: .7, hard: .5, fx: 'rev16'},
  musicbox: {engine: 'modal', modes: [[1, 1, 1.3], [4.1, .18, .4], [9.8, .07, .15]], hard: .6, thump: .15, fx: 'rev22'},
  bells: {engine: 'modal', modes: [[.5, .25, 5], [1, 1, 4], [1.2, .5, 3], [1.5, .35, 2.6], [2, .6, 2.2], [2.74, .3, 1.5], [3.76, .2, 1], [5.1, .1, .6]],
    pitchDecay: .2, hard: .7, fx: 'rev35'},
  steelpan: {engine: 'modal', modes: [[1, 1, .6], [2, .6, .35], [3, .2, .2], [4.02, .15, .15]], hard: .6, thump: .2, beat: 1.2, fx: 'rev16'},
  bowls: {engine: 'modal', modes: [[1, 1, 7], [2.71, .5, 5], [5.03, .2, 3], [7.9, .08, 1.5]], attack: .03, beat: .7, pitchDecay: .15, hard: .4, fx: 'rev40'},
  gamelan: {engine: 'modal', modes: [[1, 1, 2.2], [1.52, .4, 1.6], [2.71, .5, 1.2], [3.46, .25, .9], [5.2, .15, .5]], beat: 5.5, hard: .65, pitchDecay: .25, fx: 'rev26'},

  // ---------------------------------------------------------------- plucked
  nylon: {engine: 'string', guitar: true, decay: 3, bright: .42, pick: .2, hard: .45,
    body: [[102, 3, 3], [198, 2.5, 4], [370, 2, 4], [650, -2, 2], [1050, 2.5, 3], [2350, 3, 2]], thump: .21, fx: 'rev14'},
  steel: {engine: 'string', guitar: true, decay: 4.5, bright: .7, pick: .14, hard: .7,
    body: [[96, 3, 3], [182, 2.5, 4], [330, 1.5, 3], [510, -2, 2], [1450, 3, 3], [3200, 4, 2]], thump: .18, fx: 'rev12'},
  clean: {engine: 'string', guitar: true, decay: 5, bright: .6, pick: .16, hard: .6, pickup: .18, tone: 5200, thump: .1, fx: 'cho18.rev14'},
  jazzgtr: {engine: 'string', guitar: true, decay: 3.2, bright: .35, pick: .26, hard: .4, pickup: .28, tone: 2600, body: [[250, 3, 2]], thump: .15, fx: 'rev12'},
  muted: {engine: 'string', guitar: true, decay: .5, bright: .3, pick: .12, hard: .7, pickup: .14, damp: .02, tone: 2400, thump: .4, fx: 'dly14.rev8'},
  crunch: {engine: 'string', guitar: true, decay: 5, bright: .6, pick: .14, hard: .8, pickup: .15, drive: .35, thump: 0, fx: 'rev12'},
  shoegaze: {engine: 'string', guitar: true, decay: 8, bright: .65, pick: .14, hard: .8, pickup: .13, drive: .85, thump: 0, damp: .3, fx: 'cho45.wow25.rev55.dly18'},
  harp: {engine: 'string', decay: 3.6, bright: .5, pick: .32, hard: .4, body: [[180, 2, 2]], thump: .1, pitchDecay: .35, fx: 'rev24'},
  koto: {engine: 'string', decay: 2.4, bright: .78, pick: .09, hard: .9, body: [[320, 4, 3], [900, 3, 4]], pitchDecay: .4, thump: .15, fx: 'rev20'},
  sitar: {engine: 'string', decay: 4, bright: .8, pick: .08, hard: .8, buzz: .8, body: [[420, 4, 3]], thump: .1, fx: 'rev18'},
  banjo: {engine: 'string', decay: 1.1, bright: .85, pick: .1, hard: .9, body: [[520, 7, 3], [1100, 5, 3]], thump: .4, fx: 'rev8'},
  pizz: {engine: 'string', decay: .55, bright: .32, pick: .3, hard: .5, body: [[280, 4, 2], [450, 3, 3]], damp: .1, thump: .4, pitchDecay: .3, fx: 'rev22'},

  // ---------------------------------------------------------------- bass
  ubass: {engine: 'string', decay: 1.8, bright: .3, pick: .3, hard: .35, body: [[100, 4, 2], [240, 3, 2]], thump: .7, tone: 1100, pitchDecay: .2, fx: 'rev4'},
  fingerbass: {engine: 'string', decay: 3, bright: .3, pick: .25, hard: .35, pickup: .2, tone: 950, thump: .3, pitchDecay: .2},
  pickbass: {engine: 'string', decay: 2.6, bright: .45, pick: .14, hard: .6, pickup: .16, tone: 1500, thump: .15, pitchDecay: .2},
  fretless: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'sine', level: .9}], cutoff: 420, track: .4, res: .3, env: 1.3, fenv: env(.07, .5, .35, .2),
    aenv: env(.012, .3, .85, .1), glide: .09, vib: 12, vibDelay: .35, fx: 'cho10'},
  slap: {engine: 'string', decay: 2, bright: .7, pick: .07, hard: .9, pickup: .1, buzz: .3, thump: .8, tone: 2800, pitchDecay: .2},
  sub: {engine: 'va', osc: [{wave: 'sine'}], cutoff: 900, track: 0, env: 0, velCut: 0, aenv: env(.008, .3, .9, .08), drive: .12, glide: .05, velAmp: .35},
  fuse: {engine: 'va', osc: [{wave: 'sine'}, {wave: 'saw', level: .38}, {wave: 'pulse', oct: 1, width: .5, level: .22}],
    cutoff: 560, track: .5, res: .19, env: 2.9, velCut: .8, fenv: env(.001, .104, .14, .025),
    aenv: env(.002, .14, .74, .022), penv: 5, pdecay: .012, drive: .83, glide: .075, velAmp: .5, fx: 'comp28'},
  b808: {engine: 'va', osc: [{wave: 'sine'}], cutoff: 1400, track: 0, env: 0, velCut: 0, aenv: env(.002, 2.2, .25, .12), drive: .45, glide: .08,
    penv: 9, pdecay: .028, velAmp: .35},
  logdrum: {engine: 'va', osc: [{wave: 'sine'}, {wave: 'sine', oct: 1, level: .2}, {wave: 'tri', oct: 1, level: .1}],
    cutoff: 500, track: .25, res: .12, env: 2.3, velCut: .85, fenv: env(.001, .089, 0, .035),
    aenv: env(.002, .56, .045, .067), penv: 6, pdecay: .014, drive: .12, glide: .06, warp: .69, velAmp: .69},
  reese: {engine: 'va', osc: [{wave: 'saw'}], unison: 3, detune: 22, spread: .5, cutoff: 380, track: .3, res: .2, env: .7, fenv: env(.02, .6, .5, .2),
    aenv: env(.01, .2, .95, .1), lfoCut: .5, lfoRate: .18, sub: .5, drive: .3, glide: .05, velAmp: .3},
  acid: {engine: 'va', osc: [{wave: 'saw'}], filter: 'lp24', cutoff: 340, track: .3, res: .82, env: 3.2, velCut: 1.8, fenv: env(.003, .22, 0, .1),
    aenv: env(.003, .3, .6, .06), glide: .07, drive: .35, fx: 'dly10'},
  moog: {engine: 'va', osc: [{wave: 'saw'}, {wave: 'pulse', cents: 7, level: .7, width: .4}], sub: .35, filter: 'lp24', cutoff: 240, track: .35, res: .25,
    env: 2.6, fenv: env(.004, .28, .15, .1), aenv: env(.004, .3, .8, .08), glide: .04, drive: .2},
  fmbass: {engine: 'fm', pairs: [{ratio: 1, mod: 1, index: 2.6, indexDecay: .09, indexFloor: .12, env: env(.002, .5, .6, .08)},
    {ratio: 1, mod: 2, index: 0, level: .5, env: env(.004, .4, .8, .08)}]},
  pluckbass: {engine: 'house', voice: 'pluckbass'},
  contour: {engine: 'house', voice: 'contour'},

  // ---------------------------------------------------------------- bowed
  violin: {engine: 'wave', bow: true, slope: 4.4, bright: 7, formants: [[280, 5, 3], [460, 4, 4], [1000, 3, 3], [2700, 6, 2.5], [3400, 3, 4]],
    env: env(.07, .2, .9, .14), vib: 22, vibRate: 5.8, breath: .042, chiff: .065, breathHz: 3200, fx: 'rev22'},
  viola: {engine: 'wave', bow: true, slope: 4.6, bright: 7, formants: [[220, 5, 3], [380, 4, 4], [800, 3, 3], [2200, 5, 2.5]],
    env: env(.08, .2, .9, .15), vib: 20, vibRate: 5.5, breath: .039, chiff: .065, breathHz: 2600, fx: 'rev22'},
  cello: {engine: 'wave', bow: true, slope: 4.8, bright: 7, formants: [[110, 4, 3], [180, 5, 4], [420, 4, 3], [1300, 2, 3], [2400, 4, 3]],
    env: env(.09, .2, .9, .17), vib: 18, vibRate: 5.3, breath: .036, chiff: .065, breathHz: 2000, fx: 'rev22'},
  contrabass: {engine: 'wave', bow: true, slope: 5.4, bright: 6, formants: [[70, 4, 3], [120, 5, 3], [300, 3, 3], [900, 2, 3]],
    env: env(.11, .2, .9, .2), vib: 8, vibRate: 5, breath: .028, chiff: .065, breathHz: 1200, fx: 'rev14'},
  strings: {engine: 'wave', bow: true, voices: 6, detune: 8, spread: .85, slope: 4.7, bright: 7, formants: [[300, 3, 3], [1000, 2, 3], [2700, 4, 2.5]],
    env: env(.16, .3, .9, .32), vib: 12, breath: .02, breathHz: 3000, drift: 5, fx: 'rev30'},
  trem: {engine: 'wave', bow: true, voices: 6, detune: 9, spread: .85, slope: 4.7, bright: 6, formants: [[300, 3, 3], [1000, 2, 3], [2700, 4, 2.5]],
    env: env(.06, .3, .9, .2), vib: 4, breath: .03, breathHz: 3000, drift: 5, trem: .55, tremRate: 12.5, fx: 'rev30'},

  // ---------------------------------------------------------------- brass
  trumpet: {engine: 'wave', slope: 3.5, bright: 14, velBright: 1.4, formants: [[1200, 6, 2], [2400, 5, 2.5]], env: env(.035, .12, .85, .09),
    vib: 10, vibDelay: .4, chiff: .05, breathHz: 1800, swell: .2, drift: 1.5, fx: 'rev20'},
  mutetrumpet: {engine: 'wave', slope: 5, bright: 8, formants: [[500, -6, 2], [1700, 10, 3.5], [3200, 7, 4]], env: env(.03, .12, .85, .08),
    vib: 8, vibDelay: .4, drift: 1.5, fx: 'rev22'},
  trombone: {engine: 'wave', slope: 4.5, bright: 13, velBright: 1.3, formants: [[520, 5, 2], [1500, 4, 2.5]], env: env(.05, .12, .85, .1),
    vib: 8, vibDelay: .45, swell: .2, drift: 1.5, fx: 'rev20'},
  horn: {engine: 'wave', slope: 7, bright: 12, velBright: 1.2, formants: [[450, 6, 2.5], [900, 2, 3]], env: env(.07, .15, .88, .14),
    vib: 4, swell: .15, drift: 1.5, fx: 'rev30'},
  tuba: {engine: 'wave', slope: 8, bright: 10, formants: [[230, 5, 2], [600, 2, 3]], env: env(.07, .15, .88, .12), drift: 1.5, fx: 'rev14'},
  brass: {engine: 'wave', voices: 4, detune: 9, spread: .6, slope: 4, bright: 14, velBright: 1.3, formants: [[900, 4, 2], [2000, 4, 2.5]],
    env: env(.04, .15, .8, .1), swell: .2, vib: 5, vibDelay: .5, fx: 'rev22'},

  // ---------------------------------------------------------------- winds
  flute: {engine: 'wave', slope: 13, bright: 6, formants: [[800, 2, 2]], env: env(.05, .1, .9, .1), vib: 12, vibRate: 5, breath: .16,
    breathHz: 3800, chiff: .2, fx: 'rev24'},
  clarinet: {engine: 'wave', slope: 6, odd: .85, bright: 8, formants: [[1500, 3, 2], [3200, 3, 3]], env: env(.04, .1, .9, .08), vib: 3,
    breath: .02, fx: 'rev20'},
  oboe: {engine: 'wave', slope: 3.5, bright: 6, formants: [[1100, 8, 4], [2900, 6, 4]], env: env(.03, .1, .9, .08), vib: 10, fx: 'rev20'},
  bassoon: {engine: 'wave', slope: 5, bright: 6, formants: [[480, 8, 3], [1200, 4, 3]], env: env(.045, .1, .9, .09), vib: 6, fx: 'rev18'},
  sax: {engine: 'wave', slope: 4.5, bright: 12, velBright: 1.3, formants: [[550, 6, 2.5], [1300, 5, 3], [2600, 4, 3]], env: env(.035, .12, .88, .09),
    vib: 16, vibDelay: .35, breath: .07, breathHz: 2400, chiff: .08, fx: 'rev18'},
  altosax: {engine: 'wave', slope: 4.5, bright: 12, velBright: 1.3, formants: [[750, 6, 2.5], [1700, 5, 3], [3000, 4, 3]], env: env(.03, .12, .88, .09),
    vib: 16, vibDelay: .35, breath: .06, breathHz: 2800, chiff: .08, fx: 'rev18'},
  panflute: {engine: 'wave', slope: 14, bright: 4, env: env(.03, .1, .85, .12), vib: 6, breath: .3, breathHz: 2600, chiff: .5, fx: 'rev28'},
  shakuhachi: {engine: 'wave', slope: 11, bright: 6, env: env(.07, .15, .85, .16), vib: 20, vibRate: 4.4, vibDelay: .5, breath: .28,
    breathHz: 3000, chiff: .6, fx: 'rev32'},
  ocarina: {engine: 'wave', slope: 20, bright: 2, env: env(.03, .1, .92, .08), vib: 6, breath: .05, breathHz: 3000, fx: 'rev22'},
  whistle: {engine: 'wave', slope: 16, bright: 3, env: env(.02, .08, .9, .06), vib: 8, breath: .1, breathHz: 5000, chiff: .3, fx: 'rev22'},
  harmonica: {engine: 'wave', slope: 4, odd: .2, formants: [[1300, 7, 3], [2700, 6, 3]], voices: 2, detune: 6, spread: .2,
    env: env(.03, .1, .9, .07), vib: 8, vibDelay: .3, fx: 'rev14'},

  // ---------------------------------------------------------------- voice
  choir: {engine: 'wave', voices: 6, detune: 16, spread: .9, vowels: ['a'], slope: 9, bright: 5, env: env(.22, .3, .9, .4), vib: 14,
    breath: .04, breathHz: 3200, drift: 6, fx: 'rev42'},
  oohs: {engine: 'wave', voices: 6, detune: 14, spread: .9, vowels: ['u'], slope: 10, bright: 4, env: env(.2, .3, .9, .4), vib: 12,
    breath: .03, breathHz: 2400, drift: 6, fx: 'rev42'},
  voice: {engine: 'wave', vowels: ['a'], slope: 8, bright: 6, env: env(.06, .2, .9, .12), vib: 22, vibRate: 5.5, vibDelay: .3,
    breath: .03, breathHz: 3400, consonant: .05, fx: 'rev26.dly8'},
  emma: {engine: 'emma', glide: .08, formant: 0, vib: 12, fx: 'hp105.comp35.rev17.dly9'},
  chop: {engine: 'wave', voices: 2, detune: 7, spread: .3, vowels: ['a', 'e'], vowelGlide: .5, slope: 7, bright: 5,
    env: env(.008, .12, .75, .05), vib: 0, drift: 1, consonant: .22, breathHz: 3600, fx: 'dly22.rev20'},
  hum: {engine: 'wave', voices: 3, detune: 10, spread: .6, vowels: ['m'], slope: 11, bright: 3, env: env(.15, .3, .9, .3), vib: 8, drift: 4, fx: 'rev30'},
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
  klofi: {engine: 'drums', style: 'lofi', fx: 'rev8.wow15'},
  perc: {engine: 'drums', style: 'hand', fx: 'rev16'},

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

const heard = new Map();
/**
 * Whether a sound-design word changes this instrument at all. Not every engine has every control
 * (a piano has no filter to open), so the answer is found by listening: the same note
 * is rendered with the word at two far-apart values and the two are compared.
 */
export function shaperChanges(inst, word) {
  const base = patches[inst], shaper = shapers[word];
  if (!base || !shaper) return false;
  const key = inst + '|' + word;
  if (!heard.has(key)) {
    const kit = base.engine === 'drums';
    const [a, b] = shaper.probe.map(value => {
      // `given` is what else the part would have written for the word to matter: voices to detune, a sustain to decay towards, an attack short enough to reach it.
      const {sustain, attack, ...given} = shaper.given ?? {}, patch = {...base, ...given};
      if (attack !== undefined) shapers.atk.apply(patch, attack);
      if (sustain !== undefined) shapers.sus.apply(patch, sustain);
      shaper.apply(patch, value);
      const note = kit ? {pitch: 38, hz: 147, vel: .8, dur: .3, lane: 's', seed: 1009} : {pitch: 57, hz: 220, vel: .8, dur: shaper.dur ?? .6, glideFrom: 50, seed: 1009};
      const out = renderNote(patch, note, 11025);
      return Array.isArray(out) ? out[0] : out;
    });
    let differs = a.length !== b.length;
    for (let i = 0; i < a.length && !differs; i++) if (Math.abs(a[i] - b[i]) > 1e-5) differs = true;
    heard.set(key, differs);
  }
  return heard.get(key);
}

/** The patch for an instrument with a part's sound-design words applied. */
export function shapePatch(id, params) {
  const base = patches[id];
  if (!base) return null;
  let patch = base;
  for (const [name, args] of params ?? []) {
    const shaper = shapers[name];
    if (!shaper) continue;
    const value = shaper.word ? args[0] : Number(String(args[0]).split('~')[0]);
    if (!shaper.word && !Number.isFinite(value)) continue;
    if (patch === base) patch = {...base};
    shaper.apply(patch, value);
  }
  if (patch !== base) Object.defineProperty(patch, '_key', {value: JSON.stringify(patch)});
  return patch;
}

/** Render one note of a patch. Returns a Float32Array or a [left, right] pair. */
export function renderNote(patch, note, rate) {
  return engines[patch.engine].render(patch, note, rate);
}

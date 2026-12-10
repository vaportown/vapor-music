// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseKey, pitchClassName, mod} from '../track/theory.mjs';
import {rng} from './write.mjs';

// The forms and harmony of concert music. A period style names the forms it
// writes in (a fugue, a minuet and trio, a theme and variations, a motet);
// each form is a list of sections with their roles, keys, devices and who
// plays, and each brings its meter: a minuet is in three, a gigue in
// compound time. The harmony languages here write the way each period
// thought: baroque phrases that spin out through sequences, galant periods
// of question and answer, romantic chromatic colour, impressionist planing,
// renaissance modal triads, and the slow changes of process music.

// ---- forms

/** Forms each can be written in, with the meters that suit them, most usual first. */
const formMeters = {
  fugue: [[4, 4]], canon: [[4, 4], [3, 4]], invention: [[4, 4], [3, 4], [12, 8]], binary: [[3, 4], [4, 4], [12, 8], [6, 8]], passacaglia: [[3, 4]],
  'chorale-prelude': [[4, 4]], sonata: [[4, 4], [2, 4]], 'minuet-trio': [[3, 4]], rondo: [[2, 4], [6, 8], [4, 4]],
  variations: [[2, 4], [3, 4], [4, 4]], ternary: [[4, 4], [3, 4], [6, 8], [12, 8]], arch: [[4, 4], [3, 4], [6, 8]],
  motet: [[4, 4]], hymn: [[4, 4], [3, 4]], minimalism: [[4, 4], [12, 8], [6, 8]]
};
export const periodForms = Object.keys(formMeters);
const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

/** The form and meter of a period piece: chosen by seed, and kept to the meter a listener asked for when one fits. */
export function choosePeriodForm(d, seed, meter = null, hint = null) {
  const forms = d?.forms;
  if (!forms?.length) return null;
  const r = rng(seed * 7919 + 31);
  const fitting = meter ? forms.filter(f => formMeters[f]?.some(m => same(m, meter))) : forms;
  // A form the listener named (a fugue, a minuet) is written whatever the style's usual forms are.
  const form = formMeters[hint] ? hint : (fitting.length ? fitting : forms)[Math.floor(r() * (fitting.length || forms.length))];
  const options = formMeters[form] ?? [[4, 4]];
  const chosen = meter ?? (r() < .6 ? options[0] : options[Math.floor(r() * options.length)]);
  return {form, meter: chosen};
}

const keyAt = (keyText, semis, minor) => {
  const home = parseKey(keyText), suffix = keyText.match(/(m|\.\w+)$/)?.[0] ?? '';
  const name = pitchClassName(mod(home.tonic + semis, 12));
  return minor === undefined ? name + suffix : name + (minor ? 'm' : '');
};
const isMinor = keyText => /m$|\.(dor|phr|hm|aeo|min)$/.test(keyText);
/** Keys a section can move to, as score keys. */
export function relatedKey(keyText, move) {
  const minor = isMinor(keyText);
  switch (move) {
    case 'dominant': return minor ? keyAt(keyText, 7, true) : keyAt(keyText, 7);
    case 'subdominant': return keyAt(keyText, 5);
    case 'relative': return minor ? keyAt(keyText, 3, false) : keyAt(keyText, 9, true);
    case 'parallel': return minor ? keyAt(keyText, 0, false) : keyAt(keyText, 0, true);
    default: return null;
  }
}

/**
 * Sections of a period form. `S` builds a section as the composer's forms do:
 * S(name, type, bars, energy, roles, extra). Types follow the composer's realisers, and
 * `planRole` keeps the classical role (exposition, episode, trio …) for the writers that care.
 */
export function periodForm(p, S) {
  const kind = p.periodForm, long = p.length > 1.3, short = p.length < .7;
  const k = p.keyText, rel = relatedKey(k, 'relative'), dom = relatedKey(k, 'dominant'), sub = relatedKey(k, 'subdominant');
  const x = bars => Math.max(4, Math.round(bars * (long ? 1.5 : 1) / 2) * 2);
  const R = (name, role, bars, energy, roles, extra = {}) => S(name, typeOf[role] ?? role, bars, energy, roles, {planRole: role, fixed: true, ...extra});
  const voices = 'lead counter voice2 voice3 bass';
  switch (kind) {
    case 'fugue': return [
      R('Exposition', 'exposition', 8, .5, voices, {devices: ['fugue-exposition'], lead: 'state'}),
      R('Episode', 'episode', 4, .55, voices, {devices: ['imitation', 'suspensions'], harmony: 'sequence', lead: 'fragment'}),
      ...(short ? [] : [R('Middle', 'development', x(8), .65, voices, {devices: ['stretto'], keyText: rel, lead: 'state'}),
        R('Episode2', 'episode', 4, .6, voices, {devices: ['imitation'], harmony: 'sequence', lead: 'fragment'})]),
      R('Final', 'recapitulation', 6, .8, voices, {devices: ['stretto', 'suspensions'], lead: 'state'}),
      R('Coda', 'coda', 4, .45, voices, {devices: ['pedal-point', 'suspensions'], harmony: 'coda', lead: 'stretch', into: 'fade'})
    ];
    case 'canon': return [
      R('Ground', 'intro', 2, .35, 'bass pad comp', {harmony: 'home'}),
      R('Canon', 'theme', 8, .5, 'lead voice2 bass comp', {devices: ['canon'], lead: 'state', harmony: 'home'}),
      R('Canon2', 'variation', x(8), .62, 'lead voice2 voice3 counter bass comp', {devices: ['canon'], lead: 'state', harmony: 'home'}),
      ...(short ? [] : [R('Episode', 'episode', 4, .55, voices + ' comp', {devices: ['imitation', 'suspensions'], harmony: 'sequence', lead: 'fragment'}),
        R('Canon3', 'recapitulation', 8, .72, 'lead voice2 voice3 counter bass comp', {devices: ['canon'], lead: 'climax', harmony: 'home'})]),
      R('Close', 'coda', 4, .4, voices + ' comp', {devices: ['pedal-point', 'suspensions'], harmony: 'coda', lead: 'stretch', into: 'fade'})
    ];
    case 'invention': return [
      R('Theme', 'exposition', 4, .5, voices + ' comp', {devices: ['imitation'], lead: 'state'}),
      R('Spin', 'episode', 4, .55, voices + ' comp', {devices: ['imitation', 'contrary-motion'], harmony: 'sequence', lead: 'fragment'}),
      R('Dominant', 'development', x(6), .62, voices + ' comp', {devices: ['imitation', 'inversion'], keyText: dom, lead: 'state'}),
      ...(short ? [] : [R('Relative', 'development', 6, .66, voices + ' comp', {devices: ['imitation'], keyText: rel, lead: 'invert'})]),
      R('Return', 'recapitulation', 4, .7, voices + ' comp', {devices: ['imitation'], lead: 'state'}),
      R('Close', 'coda', 4, .45, voices, {devices: ['pedal-point'], harmony: 'coda', lead: 'stretch', into: 'fade'})
    ];
    case 'binary': return [
      R('A', 'theme', 8, .55, voices + ' comp', {lead: 'state', harmony: 'home'}),
      R('A2', 'variation', 8, .6, voices + ' comp', {lead: 'state', harmony: 'home', variationIndex: 1}),
      R('B', 'development', x(8), .62, voices + ' comp', {lead: 'invert', harmony: 'away', keyText: dom, devices: ['imitation']}),
      ...(short ? [] : [R('B2', 'recapitulation', 8, .7, voices + ' comp', {lead: 'state', harmony: 'home', devices: ['suspensions']})]),
      R('Close', 'coda', 4, .45, voices + ' comp', {lead: 'stretch', harmony: 'coda', into: 'fade'})
    ];
    case 'passacaglia': return [
      R('Ground', 'theme', 8, .35, 'bass pad', {devices: ['ground-bass']}),
      R('Var1', 'variation', 8, .45, 'bass voice2 counter', {devices: ['ground-bass']}),
      R('Var2', 'variation', 8, .55, 'bass lead voice2 counter', {devices: ['ground-bass', 'imitation'], lead: 'state'}),
      ...(short ? [] : [R('Var3', 'variation', 8, .6, 'bass lead voice2 voice3 counter', {devices: ['ground-bass', 'suspensions'], lead: 'stretch'}),
        R('Var4', 'variation', 8, .75, 'bass lead voice2 voice3 counter comp', {devices: ['ground-bass', 'diminution'], lead: 'state'})]),
      R('Last', 'coda', 8, .6, 'bass lead voice2 voice3 counter pad', {devices: ['ground-bass', 'suspensions'], lead: 'stretch', into: 'fade'})
    ];
    case 'chorale-prelude': return [
      R('Prelude', 'intro', 4, .4, voices, {devices: ['imitation'], lead: 'fragment'}),
      R('Chorale', 'theme', 8, .5, voices + ' pad', {devices: ['chorale']}),
      R('Interlude', 'episode', 4, .5, voices, {devices: ['imitation', 'suspensions'], harmony: 'sequence', lead: 'fragment'}),
      R('Chorale2', 'theme', x(8), .6, voices + ' pad', {devices: ['chorale', 'suspensions']}),
      R('Amen', 'coda', 4, .4, voices, {devices: ['pedal-point', 'suspensions'], harmony: 'coda', lead: 'stretch', into: 'fade'})
    ];
    case 'sonata': return [
      R('First', 'exposition', 8, .6, 'lead arp bass pad', {lead: 'state', harmony: 'home'}),
      R('Bridge', 'episode', 4, .65, 'lead arp bass counter', {lead: 'fragment', harmony: 'away'}),
      R('Second', 'theme', 8, .55, 'lead counter arp bass', {lead: 'state', keyText: dom, harmony: 'home'}),
      ...(short ? [] : [R('Develop', 'development', x(8), .75, 'lead counter arp bass pad', {lead: 'fragment', harmony: 'away', keyText: rel, devices: ['imitation']}),
        R('Return', 'build', 4, .6, 'lead arp bass counter', {lead: 'fragment', devices: ['pedal-point']})]),
      R('Recap', 'recapitulation', 8, .7, 'lead arp bass pad', {lead: 'state', harmony: 'home'}),
      R('Second2', 'recapitulation', 8, .75, 'lead counter arp bass pad', {lead: 'climax', harmony: 'home'}),
      R('Coda', 'coda', 4, .5, 'lead arp bass pad', {lead: 'stretch', harmony: 'coda', into: 'fade'})
    ];
    case 'minuet-trio': return [
      R('Minuet', 'theme', 8, .6, 'lead arp bass counter', {lead: 'state', harmony: 'home'}),
      R('Minuet2', 'development', 8, .65, 'lead arp bass counter pad', {lead: 'invert', harmony: 'away', keyText: dom}),
      R('Trio', 'trio', 8, .45, 'counter lead bass pad', {lead: 'stretch', keyText: sub, harmony: 'home', devices: ['suspensions']}),
      ...(short ? [] : [R('Trio2', 'trio', 8, .5, 'counter lead bass pad', {lead: 'state', keyText: sub, harmony: 'away'})]),
      R('DaCapo', 'recapitulation', 8, .65, 'lead arp bass counter', {lead: 'state', harmony: 'home'}),
      R('Coda', 'coda', 4, .45, 'lead arp bass', {lead: 'stretch', harmony: 'coda', into: 'fade'})
    ];
    case 'rondo': return [
      R('Rondo', 'theme', 8, .65, 'lead arp bass', {lead: 'state', harmony: 'home'}),
      R('Couplet', 'episode', 8, .6, 'lead counter arp bass', {lead: 'state', keyText: dom, harmony: 'home', devices: ['call-response']}),
      R('Rondo2', 'theme', 8, .7, 'lead arp bass pad', {lead: 'state', harmony: 'home'}),
      ...(short ? [] : [R('Minore', 'episode', x(8), .6, 'lead counter arp bass pad', {lead: 'invert', keyText: relatedKey(k, 'parallel'), harmony: 'away'}),
        R('Rondo3', 'theme', 8, .8, 'lead counter arp bass pad', {lead: 'state', harmony: 'home', devices: ['octave-doubling']})]),
      R('Coda', 'coda', 4, .5, 'lead arp bass', {lead: 'stretch', harmony: 'coda', into: 'fade'})
    ];
    case 'variations': return [
      R('Theme', 'theme', 8, .5, 'lead arp bass', {lead: 'state', harmony: 'home'}),
      R('Var1', 'variation', 8, .6, 'lead arp bass counter', {lead: 'state', harmony: 'home', variationIndex: 1}),
      R('Var2', 'variation', 8, .65, 'lead bass counter voice2 pad', {lead: 'state', harmony: 'home', variationIndex: 2, devices: ['imitation']}),
      ...(short ? [] : [R('Minore', 'variation', 8, .5, 'lead arp bass pad counter', {lead: 'state', harmony: 'home', keyText: relatedKey(k, 'parallel'), variationIndex: 3, devices: ['suspensions']}),
        R('Var4', 'variation', 8, .85, 'lead arp bass counter pad', {lead: 'state', harmony: 'home', variationIndex: 4, devices: ['octave-doubling']})]),
      R('Coda', 'coda', 4, .45, 'lead arp bass pad', {lead: 'stretch', harmony: 'coda', into: 'fade'})
    ];
    case 'ternary': return [
      R('Intro', 'intro', 2, .3, 'arp bass pad', {}),
      R('A', 'theme', 8, .5, 'lead arp bass', {lead: 'state', harmony: 'home'}),
      R('A2', 'theme', 8, .6, 'lead arp bass counter pad', {lead: 'state', harmony: 'home'}),
      R('B', 'development', x(8), .75, 'lead counter arp bass pad', {lead: 'climax', harmony: 'away', keyText: rel}),
      ...(short ? [] : [R('Turn', 'build', 4, .55, 'lead arp bass pad', {lead: 'fragment', devices: ['pedal-point', 'swell']})]),
      R('Return', 'recapitulation', 8, .6, 'lead arp bass counter pad', {lead: 'state', harmony: 'home', variationIndex: 1, planRole: 'variation'}),
      R('Coda', 'coda', 4, .35, 'lead arp bass pad', {lead: 'stretch', harmony: 'coda', devices: ['pedal-point'], into: 'fade'})
    ];
    case 'arch': return [
      R('Mist', 'intro', 4, .3, 'arp pad', {fx: {pad: ['lp', '700~5000']}}),
      R('A', 'theme', 8, .45, 'lead arp pad bass', {lead: 'state', harmony: 'home'}),
      R('B', 'development', x(8), .6, 'lead counter arp pad bass', {lead: 'stretch', harmony: 'away', devices: ['swell']}),
      ...(short ? [] : [R('Light', 'interlude', 8, .55, 'counter arp pad bass', {harmony: 'away', devices: ['drone']})]),
      R('A2', 'recapitulation', 8, .5, 'lead counter arp pad bass', {lead: 'state', harmony: 'home'}),
      R('Fade', 'coda', 4, .3, 'arp pad lead', {lead: 'stretch', harmony: 'coda', into: 'fade', fx: {pad: ['lp', '5000~600']}})
    ];
    case 'motet': return [
      R('Point', 'exposition', 8, .45, voices, {devices: ['imitation'], lead: 'state'}),
      R('Point2', 'episode', 8, .5, voices, {devices: ['imitation', 'suspensions'], lead: 'fragment'}),
      R('Chordal', 'theme', x(8), .55, voices, {devices: ['chorale']}),
      ...(short ? [] : [R('Point3', 'development', 8, .6, voices, {devices: ['stretto', 'suspensions'], lead: 'state'})]),
      R('Amen', 'coda', 4, .4, voices, {devices: ['chorale', 'suspensions'], into: 'fade'})
    ];
    case 'hymn': return [
      R('Verse', 'theme', 8, .45, voices + ' pad', {devices: ['chorale']}),
      R('Verse2', 'variation', 8, .55, voices + ' pad', {devices: ['chorale', 'suspensions']}),
      R('Interlude', 'interlude', 4, .4, voices, {devices: ['imitation'], lead: 'fragment', harmony: 'away'}),
      ...(short ? [] : [R('Verse3', 'variation', 8, .65, voices + ' pad', {devices: ['chorale', 'suspensions']})]),
      R('Amen', 'coda', 4, .4, voices + ' pad', {devices: ['chorale'], into: 'fade'})
    ];
    case 'minimalism': return [
      R('One', 'intro', 8, .35, 'arp', {devices: ['ostinato']}),
      R('Two', 'theme', 8, .45, 'arp arp2 bass', {devices: ['ostinato', 'drone']}),
      R('Three', 'variation', x(8), .6, 'arp arp2 bass pad counter', {devices: ['ostinato'], lead: 'stretch'}),
      R('Four', 'development', x(8), .7, 'arp arp2 bass pad lead counter', {lead: 'state', harmony: 'away', devices: ['swell']}),
      ...(short ? [] : [R('Five', 'recapitulation', 8, .75, 'arp arp2 bass pad lead counter', {lead: 'state', devices: ['ostinato']})]),
      R('Six', 'coda', 8, .35, 'arp pad', {into: 'fade', devices: ['drone']})
    ];
  }
  return null;
}
const typeOf = {theme: 'chorus', variation: 'verse', exposition: 'verse', episode: 'bridge', development: 'build', recapitulation: 'chorus',
  trio: 'bridge', interlude: 'break', coda: 'outro', intro: 'intro'};

/** The harmony a section's classical role asks for when it names none. */
export const roleHarmony = {development: 'away', episode: 'sequence', interlude: 'away', coda: 'coda', trio: 'home', variation: 'home', theme: 'home',
  exposition: 'home', recapitulation: 'home'};

// ---- harmony languages of the periods

const pick = (r, list) => list[Math.floor(r() * list.length)];
const languages = {
  baroque: {
    home: {maj: [['I', 'IV', 'V', 'I', 'vi', 'ii', 'V7', 'I'], ['I', 'V', 'vi', 'iii', 'IV', 'I', 'ii.V7', 'I'], ['I', 'I.IV', 'viidim.I', 'V', 'I', 'IV.ii', 'V7', 'I'], ['I', 'vi', 'IV', 'V', 'iii.vi', 'ii.V', 'I', 'V7.I']],
      min: [['i', 'iv', 'V', 'i', 'bVI', 'iim7b5', 'V7', 'i'], ['i', 'V', 'bVI', 'bIII', 'iv', 'i', 'iim7b5.V7', 'i'], ['i', 'i.iv', 'viidim7.i', 'V', 'i', 'iv.iim7b5', 'V7', 'i'], ['i', 'bVII', 'bVI', 'V', 'i', 'iv', 'V7', 'i']]},
    away: {maj: [['vi', 'ii', 'V', 'I', 'IV', 'viidim', 'iii', 'V'], ['II7', 'V', 'III7', 'vi', 'I7', 'IV', 'ii.V7', 'I'], ['vi', 'III7', 'vi', 'II7', 'V', 'I', 'IV.II7', 'V']],
      min: [['bIII', 'bVII', 'bIII', 'bVI', 'iv', 'iim7b5', 'V', 'i'], ['iv', 'bVII', 'bIII', 'bVI', 'iim7b5', 'V', 'i', 'V'], ['bVI', 'iv', 'V', 'i', 'bVII', 'bIII', 'iv.V', 'i']]},
    coda: {maj: [['I', 'IV', 'I_5.V7', 'I']], min: [['i', 'iv', 'i_5.V7', 'i']]}
  },
  galant: {
    home: {maj: [['I', 'IV', 'I_5.V', 'V', 'I', 'IV', 'I_5.V7', 'I'], ['I', 'V7', 'V7', 'I', 'I', 'ii_3', 'I_5.V7', 'I'], ['I', 'vi', 'ii_3.V', 'V', 'I', 'vi', 'ii_3.V7', 'I'], ['I', 'I', 'IV', 'V', 'I', 'IV', 'V7', 'I']],
      min: [['i', 'iv', 'i_5.V', 'V', 'i', 'iv', 'i_5.V7', 'i'], ['i', 'V7', 'V7', 'i', 'i', 'iv', 'i_5.V7', 'i'], ['i', 'bVI', 'iv.V', 'V', 'i', 'bVI', 'iv.V7', 'i']]},
    away: {maj: [['V', 'V7', 'I', 'V', 'II7', 'V', 'II7', 'V'], ['ii', 'V7', 'I', 'vi', 'II7', 'V', 'I_5.II7', 'V'], ['vi', 'II7', 'V', 'V', 'vi', 'II7', 'V', 'V7']],
      min: [['bIII', 'bVII7', 'bIII', 'V', 'iv', 'V', 'i', 'V'], ['V', 'V7', 'i', 'V', 'bVI', 'V', 'bVI', 'V']]},
    coda: {maj: [['I', 'IV', 'I_5.V7', 'I']], min: [['i', 'iv', 'i_5.V7', 'i']]}
  },
  romantic: {
    home: {maj: [['I', 'iii', 'vi', 'IV', 'iv', 'I_5', 'V7', 'I'], ['I', 'VI7', 'ii', 'bVI', 'I_5', 'V7', 'I', 'I'], ['I', 'I_3', 'IV', 'sIVdim7', 'I_5', 'V7', 'vi', 'IV.V7'], ['Imaj7', 'vi7', 'ii7', 'V7', 'iii7', 'VI7', 'ii7.V7', 'I']],
      min: [['i', 'bVI', 'iv', 'V7', 'i', 'bII_3', 'V7', 'i'], ['i', 'iv', 'bVII7', 'bIIImaj7', 'bVI', 'iim7b5', 'V7', 'i'], ['i', 'i_3', 'iv', 'viidim7', 'i_5', 'V7', 'bVI', 'V7']]},
    away: {maj: [['bVI', 'IV', 'iv', 'V7', 'bIII', 'bVI', 'II7', 'V7'], ['iii', 'VI7', 'ii', 'V7', 'bVI', 'bVII', 'I', 'V'], ['vi', 'III7', 'vi', 'IV', 'ii', 'sIVdim7', 'I_5', 'V7']],
      min: [['bVI', 'bII', 'V7', 'i', 'bIII', 'bVII', 'bVI', 'V7'], ['iv', 'V7', 'bVI', 'bIII', 'bII_3', 'V7', 'i', 'V7']]},
    coda: {maj: [['I', 'iv', 'I', 'I']], min: [['i', 'iv', 'i_5.V7', 'i']]}
  },
  impressionist: {
    // Planing in sixths and added ninths, Lydian and whole-tone colour; few semitones inside a chord, so the haze stays soft.
    home: {maj: [['I69', 'IIadd9', 'I69', 'IIadd9'], ['Iadd9', 'iii7', 'IVadd9', 'iii7'], ['I69', 'bVII69', 'bVI69', 'bVII69'], ['I69', 'vi7', 'IVadd9', 'Vsus']],
      min: [['i7', 'IV69', 'i7', 'IV69'], ['isus2', 'bVII69', 'bVIadd9', 'bVII69'], ['i7', 'bIII69', 'iv7', 'bVI69']]},
    away: {maj: [['bVI69', 'bVII69', 'IVadd9', 'Vsus'], ['iii7', 'IIadd9', 'iii7', 'IIadd9'], ['bIIIadd9', 'bIIadd9', 'I69', 'Iaug']],
      min: [['bVI69', 'bVIIadd9', 'IV69', 'iv7'], ['bIIadd9', 'i7', 'bIIadd9', 'i7']]},
    coda: {maj: [['IVadd9', 'I69', 'IVadd9', 'I69']], min: [['IV69', 'i7', 'IV69', 'isus2']]}
  },
  renaissance: {
    home: {maj: [['I', 'IV', 'I', 'V', 'vi', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV.V', 'I'], ['I', 'bVII', 'I', 'IV', 'I', 'V', 'IV.V', 'I']],
      min: [['i', 'bVII', 'i', 'V', 'bIII', 'bVII', 'iv.V', 'i'], ['i', 'iv', 'bIII', 'bVII', 'i', 'bVI', 'V', 'i'], ['i', 'IV', 'i', 'bVII', 'bIII', 'iv', 'V', 'i']]},
    away: {maj: [['vi', 'iii', 'IV', 'I', 'ii', 'vi', 'iii', 'vi'], ['IV', 'I', 'vi', 'iii', 'IV', 'V', 'vi', 'V']],
      min: [['bIII', 'bVII', 'bIII', 'iv', 'bVI', 'bIII', 'iv', 'V'], ['bVII', 'bIII', 'iv', 'i', 'bVI', 'bVII', 'iv', 'V']]},
    coda: {maj: [['IV', 'I', 'IV', 'I']], min: [['iv', 'i', 'iv', 'I']]}
  },
  process: {
    home: {maj: [['I', 'I', 'vi', 'vi'], ['Iadd9', 'Iadd9', 'IVadd9', 'IVadd9'], ['I', 'I', 'iii', 'iii', 'IV', 'IV', 'vi', 'vi']],
      min: [['i', 'i', 'bVI', 'bVI'], ['i', 'i', 'bIII', 'bIII', 'bVI', 'bVI', 'bVII', 'bVII'], ['im', 'im', 'im', 'im']]},
    away: {maj: [['IV', 'IV', 'V', 'V'], ['vi', 'vi', 'IV', 'IV']], min: [['bVI', 'bVI', 'bVII', 'bVII'], ['iv', 'iv', 'bVI', 'bVI']]},
    coda: {maj: [['I', 'I', 'I', 'I']], min: [['i', 'i', 'i', 'i']]}
  }
};
export const periodHarmonies = new Set(Object.keys(languages));

/**
 * Chords for a section in a period's language.
 *   kind   baroque | galant | romantic | impressionist | renaissance | process
 *   role   chorus/verse (home), bridge (away), sequence, coda, intro
 */
export function periodHarmony({kind, family, role, bars, r}) {
  const lang = languages[kind];
  const minor = ['min', 'dor', 'phr', 'hm'].includes(family);
  const where = role === 'bridge' || role === 'break' || role === 'away' || role === 'sequence' ? 'away' : role === 'coda' || role === 'outro' ? 'coda' : 'home';
  let unit = [...pick(r, lang[where][minor ? 'min' : 'maj'])];
  if (role === 'sequence' && kind !== 'process') unit = minor ? ['iv', 'bVII', 'bIII', 'bVI', 'iim7b5', 'V', 'i', 'V'] : ['vi', 'ii', 'V', 'I', 'IV', 'viidim', 'iii', 'vi'];
  // Dorian keeps its major IV; Phrygian its flat II.
  if (family === 'dor') unit = unit.map(c => c.replace(/^iv(?![a-z])/, 'IV'));
  if (family === 'phr') unit = unit.map(c => c.replace(/^V7?$/, 'bII'));
  const out = [];
  for (let i = 0; i < bars; i++) out.push(unit[i % unit.length]);
  // A section that ends early still cadences.
  if (bars < unit.length && where === 'home') out[bars - 1] = minor ? (kind === 'renaissance' ? 'i' : 'V7.i') : 'V7.I';
  if (kind === 'renaissance' || kind === 'process') return out.map(c => c.replace(/7$/, ''));
  return out;
}

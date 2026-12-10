// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {keyName, mod, pick, randomFor} from './forms.mjs';
import {closeHand, guideSonority} from './harmonic-guide.mjs';
import {cadentialReading} from './thematic-phrases.mjs';
import {isPopWriting, popHarmony} from './pop-writing.mjs';

const languages = ['Modal jazz', 'Romantic', 'Impressionist', 'Baroque'];
const major = [0, 2, 4, 5, 7, 9, 11], minor = [0, 2, 3, 5, 7, 8, 10];
const dorian = [0, 2, 3, 5, 7, 9, 10], mixolydian = [0, 2, 4, 5, 7, 9, 10];
const lydian = [0, 2, 4, 6, 7, 9, 11];
// The first three entries support bass and bowed parts. The fourth belongs
// to the two interlocking courses. Four piano fingers can carry a different
// upper structure, including colours absent from either individual arpeggio.
const qualities = {
  '': [0, 4, 7, 12], m: [0, 3, 7, 12], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11], 'm(maj7)': [0, 3, 7, 11], 'ø7': [0, 3, 6, 10],
  '9': [0, 4, 7, 14], m9: [0, 3, 7, 14], '6/9': [0, 4, 7, 9], 'm6/9': [0, 3, 7, 9],
  '7sus4': [0, 5, 7, 10], 'It+6': [0, 4, 10, 12],
  'Ger+6': [0, 4, 7, 10], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  add9: [0, 4, 7, 14], 'm(add9)': [0, 3, 7, 14], sus4: [0, 5, 7, 12],
  maj9: [0, 4, 7, 11], '7♭9': [0, 4, 7, 10]
};
const modernRotation = ['Baroque', 'Modal jazz', 'Romantic', 'Impressionist',
  'Modal jazz', 'Romantic', 'Impressionist', 'Modal jazz'];
function languageOrder(seed, block, vocabulary = languages) {
  const r = randomFor(seed, 'harmonic languages', block);
  const order = [...vocabulary];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
export function harmonicDesign(seed, index, edition) {
  const vocabulary = edition >= 16 ? modernRotation : languages;
  const block = Math.floor((index - 1) / vocabulary.length);
  const order = languageOrder(seed, block, vocabulary);
  if (block && order[0] === languageOrder(seed, block - 1, vocabulary).at(-1))
    [order[0], order[1]] = [order[1], order[0]];
  const r = randomFor(seed, 'harmonic motion', index);
  return {language: order[(index - 1) % vocabulary.length], rest: pick([6, 8, 12], r), alternate: r() < 0.5};
}
function sonority(degree, root, quality, hand, role, extra) {
  return {degree, root, quality, hand, role, ...extra};
}
function tonic(key, role = 'Tonic') {
  const third = key.minor ? 3 : 4;
  return sonority(0, 0, key.minor ? 'm' : '', [-5, 0, third, 7], role);
}
function modal(key, form, span, design) {
  const {local, section} = form, t = key.minor ? 3 : 4;
  const field = key.minor ? 'Dorian' : 'Mixolydian';
  // Hold a bass AND a voicing long enough for the groove to settle. A
  // parallel fourth chord and the sixth in the next statement change light
  // over that same bass. The contrasting section shifts the entire centre.
  const outside = section % 3 === 1 && local < span - 4;
  const offset = outside ? (design.alternate ? 1 : 5) : 0;
  const degree = outside ? (offset === 1 ? 1 : 3) : 0;
  let chord;
  if (local >= span - 3 && local < span - 1) {
    const shift = design.alternate ? 1 : 5;
    chord = sonority(shift === 1 ? 1 : 3, shift, key.minor ? 'm9' : '9',
      [t, 7, 10, 14].map(p => p + shift), shift === 1 ? 'Side-step' : 'Subdominant answer',
      {bass: 0, bassDegree: 0});
  } else if (local >= Math.min(span - 5, design.rest + 4) && local < span - 1) {
    chord = sonority(degree, offset, key.minor ? 'm6/9' : '6/9',
      [-3, 2, 7, 12].map(p => p + offset), 'Quartal answer');
  } else {
    chord = sonority(degree, offset, key.minor ? 'm9' : '9',
      [t, 7, 10, 14].map(p => p + offset), outside ? 'Shifted vamp' : 'Tonic vamp');
  }
  chord.scale = (key.minor ? dorian : mixolydian).map(p => p + chord.root);
  chord.color = field;
  return chord;
}
function romantic(key, form, span, design) {
  const {local, section} = form, t = key.minor ? 3 : 4;
  const left = span - local;
  if (left === 1) return tonic(key, 'Arrival');
  if (section % 2 && left <= 6) {
    if (left <= 3) return sonority(4, 7, '7', [-5, -1, 2, 5], 'Dominant seventh');
    return sonority(1, 2, '7', [-6, 0, 2, 9], 'Applied dominant of V');
  }
  if (left === 2) return sonority(4, 7, '', design.alternate ? [-5, -1, 2, 7] : [-5, 2, 7, 11], 'Dominant');
  if (left === 3 || left === 4) {
    // A-flat descends to G while F-sharp rises to G. Keep them on the
    // outside fingers. The inner voices of the German sixth fall to B and D.
    return design.alternate
      ? sonority(5, 8, 'Ger+6', [-4, 0, 3, 6], 'German sixth')
      : sonority(5, 8, 'It+6', [-4, 0, 6, 12], 'Italian sixth');
  }
  if (local < Math.min(design.rest, span - 12)) return tonic(key, 'Tonic prolongation');
  if (left <= 6) return sonority(3, 5, 'm', [-4, 0, 5, 8], 'Minor subdominant', {bass: 8, bassDegree: 5});
  if (left <= 8) return sonority(3, 5, '', [-3, 0, 5, 9], 'Subdominant', {bass: 9, bassDegree: 5});
  if (left <= 10)
    return sonority(0, 0, '7', [-5, 0, 4, 10], 'Applied dominant of IV', {bass: 10, bassDegree: 6});
  return sonority(0, 0, key.minor ? 'm(maj7)' : 'maj7', [-5, 0, t, 11], 'Chromatic descent',
    {bass: 11, bassDegree: 6});
}
function impressionist(key, form, span, design) {
  const {local, section} = form;
  const hold = Math.min(design.rest, span - 9);
  const travel = local - hold;
  const path = design.alternate !== Boolean(section % 2)
    ? [0, 2, 4, 6, 4, 2] : [0, 2, 4, 2, -2, 2];
  const i = Math.max(0, Math.floor(travel * path.length / (span - hold - 2)));
  const root = local >= span - 2 ? 0 : path[Math.min(i, path.length - 1)];
  const degree = ({0: 0, 2: 1, 4: 2, 6: 3, '-2': 6})[root];
  const third = key.minor ? 3 : 4;
  // Move the *same four fingers* in real parallel motion. Below them the
  // tonic pedal gives way to the chord roots at the crest of the phrase.
  const chord = sonority(degree, root, key.minor ? 'm6/9' : '6/9',
    [-5, 2, third, 9].map(p => p + root), root ? 'Parallel planing' : 'Pedal field',
    i >= 3 ? {} : {bass: 0, bassDegree: 0});
  chord.scale = key.minor ? dorian : lydian;
  chord.color = key.minor ? 'Dorian planing' : 'Lydian planing';
  return chord;
}
function baroque(key, form, span, design) {
  const {local} = form, left = span - local, t = key.minor ? 3 : 4, sixth = key.minor ? 8 : 9;
  if (left === 1) return sonority(0, 0, key.minor ? 'm' : '', [-5, 0, t, 12], 'Cadential arrival');
  if (left === 2)
    return sonority(4, 7, '7sus4', [-5, 2, 5, 11], '4–3 suspension', {suspension: [12, 11]});
  if (left === 3)
    return sonority(1, 2, key.minor ? 'ø7' : 'm7', [sixth - 12, 2, 5, 12], 'Preparation');
  const rest = Math.min(design.rest, span - 11);
  if (local < rest) return tonic(key, 'Tonic pedal');
  const sequence = [
    sonority(0, 0, key.minor ? 'm' : '', [-5, 0, t, 7], 'Sequence'),
    sonority(3, 5, key.minor ? 'm' : '', [-7, 0, 5, sixth], 'Sequence'),
    sonority(6, 11, 'ø7', [-7, -1, 2, 9], 'Sequence'),
    sonority(2, t, key.minor ? '' : 'm', [-5, t, 7, key.minor ? 10 : 11], 'Sequence'),
    sonority(5, sixth, key.minor ? '' : 'm', [sixth - 12, 0, t, sixth], 'Sequence'),
    sonority(1, 2, key.minor ? 'ø7' : 'm7', [sixth - 12, 2, 5, 12], 'Sequence')
  ];
  return sequence[Math.min(5, Math.floor((local - rest) * sequence.length / (span - rest - 3)))];
}
function noteName(key, degree, offset) {
  const letters = 'CDEFGAB';
  const letter = mod(letters.indexOf(keyName(key)[0]) + degree, 7);
  const accidental = mod(key.pc + offset - major[letter] + 6, 12) - 6;
  return letters[letter] + (accidental > 0 ? '♯' : '♭').repeat(Math.abs(accidental));
}
const writers = {'Modal jazz': modal, Romantic: romantic, Impressionist: impressionist, Baroque: baroque};
function diatonic(key, degree, seventh, role, language) {
  const scale = key.minor ? minor : major;
  const root = scale[degree], dominant = degree === 4;
  const third = dominant ? 4 : mod(scale[(degree+2)%7]-root,12);
  const quality = seventh ? (third===3 ? 'm7' : dominant ? '7' : 'maj7') : third===3 ? 'm' : '';
  const hand = [root-5, root, root+third];
  if (seventh) hand.push(root+(quality==='maj7' ? 11 : 10));
  return sonority(degree,root,quality,hand,role,{language, color:role});
}

// A tonal answer has its own dominant; the lower voice does not just copy
// the subject over eight bars of unrelated harmony. Return to the tonic after
// the prepared dominant suspension, leaving the original harmonic writers free
// to retain their own, much longer periods in the other ensembles.
function writingHarmony(m, form, level, family) {
  const step = form.local % 8;
  if (family === 'counterpoint') {
    const degrees = level >= 2 ? [0,4,5,1,3,1,4,0] : [0,4,0,0,3,3,4,0];
    const functions = ['Subject on tonic','Dominant answer','First episode','Sequential reply',
      'Subdominant entry','Predominant','Suspending dominant','Tonic cadence'];
    return diatonic(m.key,degrees[step],level >= 3 && [3,5,6].includes(step),functions[step],'Tonal counterpoint');
  }
  if (family === 'breakbeat' && level >= 2 && form.local < m.design.sectionBars-4) {
    const period = m.writing.offbeat===0 ? 12 : 8;
    const away = form.local % period >= period-2;
    const degree = away ? (m.writing.colour < .5 ? 3 : 5) : 0;
    return diatonic(m.key,degree,level>=3 && (away || level===4),
      away ? 'Two-bar turnaround' : 'Groove pedal','Pedal groove');
  }
  if (family==='dialogue' && level>=2 && m.writing.colour>.52 &&
      form.local < m.design.sectionBars-4 && (step===1 || step===5))
    return diatonic(m.key,step===1 ? 3 : 5,level>=3,'Harmonic answer',m.harmony.language);
}
function reading(m, form, level, family) {
  if (isPopWriting(family)) return popHarmony(family, m.key, form.local, {
    level, section: form.letter, variation: m.writing.pop.turn, cadence: m.sentence?.cadential
  });
  const cadence = m.thematic && cadentialReading(m, form, level, family);
  if (cadence) return cadence;
  const selected = family && writingHarmony(m,form,level,family);
  if (selected) return selected;
  const writer = writers[m.harmony.language];
  return level === undefined ? writer(m.key, form, m.design.sectionBars, m.harmony) : guideSonority(m, form, level, writer);
}
function tonicRegister(key) {
  return 60 + (key.pc > 6 ? key.pc - 12 : key.pc);
}
export function harmonicBassAt(m, form, level, family) {
  const s = reading(m, form, level, family);
  return tonicRegister(m.key) + (s.bass ?? s.root);
}
export function harmonicAt(m, form, level, family) {
  const {key, harmony} = m;
  let s = reading(m, form, level, family);
  const prepared = 65 + mod(key.pc - 65, 12);
  if (level !== undefined && s.suspension && !m.keyboardLast?.includes(prepared))
    s = {...s, quality: '7', role: 'Dominant seventh', suspension: undefined};
  const base = tonicRegister(key);
  const bassOffset = s.bass ?? s.root;
  const chord = qualities[s.quality].map(n => base + s.root + n);
  let hand = s.hand.map(n => base + n);
  let suspension = s.suspension?.map(n => base + n);
  if (level !== undefined) {
    // The prepared finger is the same sounding C (or its transposition) in
    // all three bars, including at a change of inversion or playing register.
    if (suspension) suspension = [prepared, prepared - 1];
    const anchor = suspension?.[1] ?? (['Preparation', 'Cadential arrival'].includes(s.role) ? prepared : undefined);
    hand = closeHand(hand, m.keyboardLast, anchor);
  }
  const tones = [...new Set([...chord, ...hand].map(p => mod(p, 12)))];
  const scale = [...new Set([...(s.scale ?? (key.minor ? minor : major)).map(p => mod(base + p, 12)), ...tones])];
  if (suspension) {
    const late = mod(suspension[1], 12);
    tones.splice(tones.indexOf(late), 1);
    scale.splice(scale.indexOf(late), 1);
  }
  const slash = bassOffset !== s.root ? '/' + noteName(key, s.bassDegree, bassOffset) : '';
  const name = s.quality.endsWith('+6')
    ? s.quality : noteName(key, s.degree, s.root) + s.quality + slash;
  return {name, degree: s.degree, bass: base + bassOffset, chord, hand, tones, scale, suspension, level,
    ...(s.finger !== undefined ? {cadenceFinger:base+s.finger} : {}),
    info: {language: level < 2 ? 'Tonal' : (s.language ?? harmony.language), function: s.role, color: s.color ?? s.role, bass: mod(base + bassOffset, 12)}};
}
export function inRange(classes, lo, hi) {
  const pitches = [];
  for (let p = lo; p <= hi; p++) if (classes.includes(mod(p, 12))) pitches.push(p);
  return pitches;
}

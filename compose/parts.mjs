// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {readNumeral} from './harmony.mjs';
import {barText, joinBars, euclid} from './write.mjs';
import {meterBass, meterComp, meterPad} from './meter.mjs';
import {clipIdioms} from '../track/idioms.mjs';

// Writing the band under the tune: bass lines that lock to the kick and walk
// into each new chord, comping rhythms that push across the bar line, and
// arpeggios whose cells drift against the bar. Every writer returns clip text
// in the score language, so its output can be read and edited by hand.

const firstChord = bar => bar.split('.')[0];
const lastChord = bar => bar.split('.').at(-1);
const sameRoot = (a, b) => { const x = readNumeral(a), y = readNumeral(b); return x && y && x.semis === y.semis; };

/**
 * A bass line, in degrees above the chord root (the bass frame).
 *   kind    pump | synth | octave | walk | slide | reese | dub | eighths | funk | bossa | pedal | roots | gallop | two | tumbao
 *           cumbia | afro | log | groove | lock | reggae | sprint | piston
 *   chords  one string per bar
 *   kicks   the groove's kick steps (0–15), to lock to
 */
export function writeBass({kind, chords, kicks = [0, 8], r, energy = .7, grid = 16, variation = 0, meter = null}) {
  if (meter && !meter.common) return meterBass({kind, chords, meter, r, energy});
  const bars = chords.length;
  const out = [];
  const busy = energy > .75;
  const pulse = kind === 'sprint' || kind === 'piston' ? clipIdioms[kind].R.split(',') : null;
  let riffIndex = null;   // riffs that hold for the whole section pick once
  for (let bar = 0; bar < bars; bar++) {
    const next = chords[(bar + 1) % bars], here = chords[bar];
    const changes = !sameRoot(lastChord(here), firstChord(next));
    const approach = () => r.pick(changes ? ['bn1', 'sn1', 'n5', 'bn1'] : ['5', 'u1', '7', '3']);
    const end = bar === bars - 1 || bar % 4 === 3;
    const notes = [];
    const at = (step, tok, len = 1) => notes.push({at: step, len, tok});
    if (pulse && !end) { out.push(pulse[(bar + variation) % pulse.length]); continue; }
    switch (kind) {
      case 'sprint':
      case 'piston': {
        // The fourth bar breaks the repeated roots. Slide up, then catch the next root before the kick.
        const hits = kind === 'sprint' ? [0, 3, 6, 8] : [2, 6, 9];
        for (const step of hits) at(step, 'a1', 2);
        if (busy) for (const step of kind === 'sprint' ? [2, 5] : [1, 5]) at(step, 'g1');
        at(11, r.pick(['p5', 'pu1']), 2);
        if (busy && r() < .5) at(13, 'p3');
        at(14, changes ? 'pn1' : 'p1', 2);
        break;
      }
      case 'pump': {
        for (const step of [2, 6, 10, 14]) at(step, step === 14 && r() < .3 ? 'u1' : step === 10 && r() < .2 ? '5' : '1', 2);
        if (busy && r() < .5) at(r.pick([3, 7, 11]), 'g1', 1);
        if (changes && end) at(15, approach(), 1);
        break;
      }
      case 'synth': {
        const rhythms = [[0, 3, 6, 8, 11, 14], [0, 3, 6, 10, 12, 14], [0, 2, 6, 8, 10, 14], [0, 3, 7, 10, 13], [0, 6, 8, 11, 14]];
        const rhythm = rhythms[(Math.floor(r() * rhythms.length) + variation) % rhythms.length];
        rhythm.forEach((step, i) => at(step, i === 0 ? '1' : r() < .25 ? 'u1' : r() < .15 ? '5' : r() < .1 ? '7' : '1', step % 4 === 0 ? 2 : 1));
        if (changes && end) at(15, approach());
        break;
      }
      case 'octave': {
        for (let step = 0; step < 16; step += 2) at(step, step % 4 === 0 ? '1' : 'u1', 1);
        if (busy && r() < .4) at(r.pick([7, 11]), 'gu1');
        if (changes && end) { at(14, r() < .5 ? '5' : 'u1'); at(15, approach()); }
        break;
      }
      case 'walk': {
        // Quarter notes: root on one, chord tones and scale steps between, a chromatic step into the next root.
        // Chord tones on one and three; steps and chromatic approaches on two and four.
        const paths = [['1', '3', '5', '6'], ['1', '2', '3', '5'], ['1', '5', 'u1', '5'], ['1', '3', '5', 's5'], ['1', 'd7', 'd5', 'd6'], ['1', '2', '3', '4'], ['1', 'u1', '5', '3']];
        const path = r.pick(paths);
        for (let beat = 0; beat < 4; beat++) at(beat * 4, beat === 3 && changes ? r.pick(['bn1', 'sn1', 'n5', 'bn1']) : path[beat], 4);
        if (r() < .25 + .3 * energy) at(10, 'g' + path[2]), notes.splice(notes.findIndex(n => n.at === 8), 1, {at: 8, len: 2, tok: path[2]});
        break;
      }
      case 'slide': {
        // An 808 that follows the kick, holds, and glides to the next note.
        const steps = kicks.length ? kicks : [0, 10];
        steps.forEach((step, i) => {
          const len = (steps[i + 1] ?? 16) - step;
          at(step, i === 0 ? '1' : r() < .35 ? 'pu1' : r() < .3 ? 'p5' : r() < .2 ? 'p7' : '1', len);
        });
        if (changes && end && r() < .6) at(14, 'p' + approach().replace(/^[bs]?n/, m => m), 2);
        break;
      }
      case 'reese': {
        const shapes = [[[0, 16, '1']], [[0, 10, '1'], [10, 6, '5']], [[0, 12, '1'], [12, 4, 'u1']], [[0, 6, '1'], [6, 10, '7']], [[0, 8, '1'], [8, 8, '3']]];
        for (const [step, len, tok] of r.pick(shapes)) at(step, tok, len);
        break;
      }
      case 'dub': {
        const riffs = [[[0, 3, '1'], [3, 2, '3'], [6, 2, '5'], [8, 3, '1']], [[0, 2, '1'], [3, 3, '1'], [8, 2, '5'], [10, 2, '7'], [12, 3, 'u1']], [[0, 4, '1'], [6, 2, '3'], [8, 2, '4'], [10, 4, '5']],
          [[0, 3, '1'], [4, 2, '5'], [6, 2, '7'], [8, 4, 'u1'], [12, 2, '7'], [14, 2, '5']]];
        const riff = riffs[(Math.floor(r() * riffs.length) + variation) % riffs.length];
        for (const [step, len, tok] of riff) at(step, tok, len);
        break;
      }
      case 'eighths': {
        for (let step = 0; step < 16; step += 2) at(step, '1', 2);
        if (end) { at(12, r() < .5 ? '5' : 'u1', 2); if (changes) at(14, approach(), 2); }
        else if (r() < .3) at(10, '5', 2);
        break;
      }
      case 'gallop': {
        for (let beat = 0; beat < 4; beat++) { at(beat * 4, '1', 2); at(beat * 4 + 2, '1'); at(beat * 4 + 3, beat === 3 && changes ? approach() : '1'); }
        break;
      }
      case 'funk': {
        const rhythm = r.pick([[0, 3, 6, 7, 10, 12, 14], [0, 2, 3, 6, 8, 11, 13, 14], [0, 3, 5, 8, 10, 11, 14]]);
        rhythm.forEach((step, i) => at(step, i === 0 ? 'a1' : step % 2 ? (r() < .4 ? 'g1' : 'u1') : r() < .3 ? '7' : r() < .2 ? '5' : '1'));
        if (changes && end) at(15, approach());
        break;
      }
      case 'bossa': {
        at(0, '1', 3); at(3, '5', 1); at(4, '5', 4); at(8, '1', 3); at(11, '5', 1); at(12, changes ? r.pick(['n1', '5']) : '5', 4);
        break;
      }
      case 'tumbao': {
        at(6, '5', 4); at(12, 'n1', 4);
        if (bar === 0) at(0, '1', 4);
        break;
      }
      case 'two': {
        at(0, '1', 7); at(8, r() < .6 ? '5' : 'd5', changes && end ? 6 : 8);
        if (changes && end) at(14, approach(), 2);
        break;
      }
      case 'roots': {
        for (let beat = 0; beat < 4; beat++) at(beat * 4, beat === 3 && changes && end ? approach() : beat === 2 && r() < .3 ? '5' : '1', 3);
        break;
      }
      case 'cumbia': {
        // Root on the one, the low fifth on three, a pickup back to the root.
        at(0, '1', 4); at(8, 'd5', 4); at(12, 'd5', 2); at(14, changes && end ? approach() : '1', 2);
        break;
      }
      case 'afro': {
        // One riff, the same every bar, so the band can lock to it and the groove turns hypnotic.
        const riffs = [[[0, 2, '1'], [3, 1, '1'], [6, 2, '5'], [8, 2, '7'], [11, 2, 'u1'], [14, 2, '5']], [[0, 3, '1'], [3, 3, 'b7'], [6, 2, '1'], [10, 2, '5'], [12, 2, '7'], [14, 1, '5']],
          [[0, 2, '1'], [2, 1, 'g1'], [3, 3, '5'], [8, 2, '1'], [10, 1, '3'], [11, 3, '4'], [14, 2, '5']]];
        const riff = riffs[((riffIndex ??= Math.floor(r() * riffs.length)) + variation) % riffs.length];
        for (const [step, len, tok] of riff) at(step, tok, len);
        break;
      }
      case 'log': {
        // An amapiano log drum: short, round hits that bend between notes.
        const riffs = [[[0, 2, '1'], [3, 2, '1'], [7, 2, 'pu1'], [10, 2, '1'], [13, 3, 'p5']], [[0, 3, '1'], [6, 2, 'p5'], [8, 2, '1'], [11, 2, 'pu1'], [14, 2, '7']], [[2, 2, '1'], [5, 2, '1'], [8, 3, 'p5'], [12, 2, '1'], [14, 2, 'pu1']]];
        const riff = riffs[((riffIndex ??= Math.floor(r() * riffs.length)) + variation) % riffs.length];
        for (const [step, len, tok] of riff) at(step, tok, len);
        break;
      }
      case 'groove': {
        // Funk: one riff on the one, ghosted and popped, played the same each bar so it locks with the drums.
        const riffs = [[[0, 2, 'a1'], [3, 1, 'g1'], [4, 1, 'u1'], [6, 1, '7'], [7, 1, 'g1'], [10, 1, '1'], [11, 1, 'u1'], [13, 1, '5'], [14, 1, '7'], [15, 1, 'g1']],
          [[0, 3, 'a1'], [3, 1, '1'], [6, 1, 'u1'], [7, 1, 'g1'], [8, 1, '5'], [10, 1, '7'], [11, 1, 'u1'], [12, 1, 'g1'], [14, 1, '5'], [15, 1, '4']],
          [[0, 2, 'a1'], [2, 1, 'g1'], [3, 1, '1'], [5, 1, 'u1'], [6, 1, 'g1'], [8, 2, '7'], [10, 1, '5'], [11, 1, 'g1'], [12, 2, '1'], [14, 1, 'u1']]];
        const riff = riffs[((riffIndex ??= Math.floor(r() * riffs.length)) + variation) % riffs.length];
        for (const [step, len, tok] of riff) at(step, step === 15 && changes && end ? approach() : tok, len);
        if (changes && end && !riff.some(([step]) => step === 15)) at(15, approach());
        break;
      }
      case 'lock': {
        // Hip hop: a deep note on each kick, held until the next, with a fifth or seventh now and then.
        const steps = kicks.length ? kicks : [0, 7, 10];
        steps.forEach((step, i) => at(step, i === 0 ? '1' : r() < .2 ? '5' : r() < .15 ? 'b7' : '1', Math.min(6, (steps[i + 1] ?? 16) - step)));
        if (changes && end && !steps.includes(14)) at(14, approach(), 2);
        break;
      }
      case 'reggae': {
        // A melodic line that leaves room on the one and walks the chord.
        const riffs = [[[2, 2, '1'], [4, 2, '3'], [6, 2, '5'], [8, 4, 'u1'], [12, 2, '5'], [14, 2, '3']], [[0, 3, '1'], [4, 1, '1'], [6, 2, '5'], [8, 2, '6'], [10, 2, '5'], [12, 4, '3']],
          [[2, 3, '1'], [6, 2, '1'], [8, 2, '3'], [10, 2, '5'], [12, 3, '6'], [15, 1, '5']]];
        const riff = riffs[((riffIndex ??= Math.floor(r() * riffs.length)) + variation) % riffs.length];
        for (const [step, len, tok] of riff) at(step, step === 14 && changes ? approach() : tok, len);
        break;
      }
      case 'pedal':
      default: {
        at(0, '1', 16);
        if (changes && end && r() < .4) { notes[0].len = 12; at(12, r() < .5 ? '5' : '7', 4); }
      }
    }
    out.push(barText(notes, grid));
  }
  return joinBars(out);
}

// Comping rhythms on sixteen steps: [step, length, mark] with mark x (chord), X (accented), o (soft), D/U strums.
const comps = {
  stabs: [[[0, 2, 'x'], [3, 2, 'x'], [6, 2, 'x']], [[0, 2, 'X'], [3, 1, 'x'], [6, 2, 'x'], [10, 2, 'o']], [[2, 1, 'x'], [6, 2, 'x'], [10, 1, 'x'], [14, 2, 'x']], [[0, 3, 'x'], [6, 1, 'o'], [8, 3, 'x'], [14, 1, 'o']]],
  push: [[[0, 6, 'x'], [6, 10, 'x']], [[2, 6, 'x'], [8, 8, 'x']], [[0, 3, 'x'], [3, 9, 'x'], [14, 2, 'o']], [[0, 10, 'x'], [10, 6, 'x']]],
  offbeat: [[[2, 2, 'x'], [6, 2, 'x'], [10, 2, 'x'], [14, 2, 'x']], [[2, 1, 'x'], [6, 1, 'x'], [10, 1, 'x'], [14, 1, 'x'], [15, 1, 'o']], [[2, 2, 'x'], [6, 2, 'x'], [10, 2, 'x'], [13, 2, 'o']]],
  charleston: [[[0, 3, 'x'], [3, 2, 'X']], [[0, 2, 'x'], [6, 2, 'x'], [10, 3, 'x']], [[2, 2, 'x'], [8, 3, 'x'], [14, 2, 'o']], [[0, 2, 'X'], [11, 3, 'x']]],
  strum: [[[0, 2, 'D'], [2, 2, 'D'], [4, 2, 'U'], [6, 2, 'U'], [8, 2, 'D'], [10, 2, 'U'], [12, 2, 'D'], [14, 2, 'U']], [[0, 3, 'D'], [3, 3, 'D'], [6, 2, 'U'], [10, 2, 'U'], [12, 2, 'D'], [14, 2, 'U']], [[0, 4, 'D'], [6, 2, 'U'], [8, 2, 'D'], [10, 2, 'U'], [14, 2, 'U']]],
  folk: [[[0, 6, 'D'], [6, 2, 'D'], [8, 2, 'U'], [12, 2, 'D'], [14, 2, 'U']], [[0, 4, 'D'], [4, 2, 'D'], [6, 2, 'U'], [10, 2, 'U'], [12, 2, 'D'], [14, 2, 'U']]],
  ballad: [[[0, 8, 'D'], [8, 4, 'D'], [12, 2, 'D'], [14, 2, 'U']], [[0, 12, 'D'], [12, 4, 'U']]],
  bossa: [[[0, 3, 'x'], [3, 3, 'x'], [6, 4, 'x'], [10, 3, 'x'], [13, 3, 'x']], [[2, 2, 'x'], [6, 3, 'x'], [10, 2, 'x'], [12, 3, 'x']]],
  // Cut the downstroke off the beat. A lighter return answers the
  // second or fourth stroke without filling in the organ's whole line.
  skank: [[[2, 1, 'D'], [6, 1, 'D'], [10, 1, 'D'], [14, 1, 'D']],
    [[2, 1, 'D'], [6, 1, 'D'], [7, 1, 'gU'], [10, 1, 'D'], [14, 1, 'D']],
    [[2, 1, 'D'], [6, 1, 'D'], [10, 1, 'o'], [14, 1, 'D'], [15, 1, 'U']]],
  clav: [[[0, 1, 'x'], [3, 1, 'x'], [6, 1, 'x'], [8, 1, 'o'], [10, 1, 'x'], [13, 1, 'x']], [[2, 1, 'x'], [3, 1, 'o'], [6, 1, 'x'], [9, 1, 'x'], [11, 1, 'o'], [14, 1, 'x']]],
  sustain: [[[0, 16, 'x']], [[0, 8, 'x'], [8, 8, 'x']]],
  gospel: [[[0, 4, 'x'], [6, 2, 'o'], [8, 4, 'x'], [14, 2, 'o']], [[0, 3, 'X'], [3, 5, 'x'], [10, 2, 'o'], [12, 4, 'x']]],
  pulse: [[[0, 2, 'x'], [2, 2, 'x'], [4, 2, 'x'], [6, 2, 'x'], [8, 2, 'x'], [10, 2, 'x'], [12, 2, 'x'], [14, 2, 'x']], [[0, 1, 'x'], [2, 1, 'o'], [4, 1, 'x'], [6, 1, 'o'], [8, 1, 'x'], [10, 1, 'o'], [12, 1, 'x'], [14, 1, 'o']]],
  // A piano montuno: a two-bar figure of broken chord and octave that answers the clave.
  montuno: [[[0, 2, '1'], [2, 2, 'x'], [4, 2, '3'], [6, 2, 'x'], [10, 2, 'x'], [12, 2, '2'], [14, 2, 'x']], [[2, 2, 'x'], [4, 1, '1'], [6, 2, 'x'], [8, 2, '3'], [10, 2, 'x'], [14, 2, 'x']]],
  // The organ bubble: a soft hit on each off-beat with a sixteenth after it.
  bubble: [[[2, 1, 'o'], [3, 1, 'x'], [6, 1, 'o'], [7, 1, 'x'], [10, 1, 'o'], [11, 1, 'x'], [14, 1, 'o'], [15, 1, 'x']], [[2, 1, 'x'], [3, 1, 'o'], [6, 1, 'x'], [10, 1, 'x'], [11, 1, 'o'], [14, 1, 'x']]],
  // Funk guitar: muted sixteenth scratches with the chord on the accents.
  scratch: [[[0, 1, 'X'], [2, 1, 'o'], [3, 1, 'x'], [6, 1, 'x'], [7, 1, 'o'], [10, 1, 'x'], [11, 1, 'o'], [14, 1, 'x']], [[1, 1, 'o'], [2, 1, 'x'], [4, 1, 'o'], [6, 1, 'X'], [9, 1, 'o'], [10, 1, 'x'], [13, 1, 'x'], [14, 1, 'o']]],
  // Horn hits: short and loud, on the one and against it.
  hits: [[[0, 2, 'X'], [6, 1, 'x'], [10, 2, 'X']], [[3, 1, 'x'], [4, 2, 'X'], [14, 2, 'x']], [[0, 1, 'X'], [11, 1, 'x'], [12, 2, 'X']]],
  // Interlocking highlife guitar: a bright off-beat figure on the upper fingers.
  palm: [[[2, 1, '3'], [3, 1, '2'], [6, 1, 'x'], [8, 1, '3'], [10, 1, '2'], [11, 1, '3'], [14, 1, 'x']], [[0, 1, '2'], [3, 1, '3'], [4, 1, '2'], [7, 1, 'x'], [10, 1, '3'], [12, 1, '2'], [15, 1, '3']]],
  // Rock: driving eighths, accented on the beat; and a held chord that rings across the bar.
  drive: [[[0, 2, 'X'], [2, 2, 'x'], [4, 2, 'x'], [6, 2, 'x'], [8, 2, 'X'], [10, 2, 'x'], [12, 2, 'x'], [14, 2, 'x']], [[0, 3, 'X'], [3, 3, 'x'], [6, 2, 'x'], [8, 3, 'X'], [11, 3, 'x'], [14, 2, 'x']]],
  ring: [[[0, 16, 'D']], [[0, 10, 'D'], [10, 6, 'U']]]
};

/**
 * Comping: chords played in a rhythm, the same idea each bar with small turns,
 * and an anticipation of the next chord at the end of a phrase.
 */
export function writeComp({kind, chords, r, energy = .7, variation = 0, meter = null}) {
  if (meter && !meter.common) return meterComp({kind, chords, meter, r});
  const pool = comps[kind] ?? comps.stabs;
  const main = pool[(Math.floor(r() * pool.length) + variation) % pool.length], other = pool[(pool.indexOf(main) + 1) % pool.length];
  const out = [];
  let tie = false;
  for (let bar = 0; bar < chords.length; bar++) {
    const phraseEnd = bar % 4 === 3, next = chords[(bar + 1) % chords.length];
    const shape = kind === 'montuno' ? (bar % 2 ? other : main) : bar % 4 === 2 && r() < .5 ? other : main;
    let notes = shape.map(([at, len, mark]) => ({at, len, tok: mark}));
    if (energy < .45) notes = notes.filter((n, i) => i === 0 || n.at % 4 === 0 || r() < .5);
    // Push the next chord in early: an anticipation on the last eighth.
    if (phraseEnd && !sameRoot(lastChord(chords[bar]), firstChord(next)) && kind !== 'skank' && kind !== 'sustain' && r() < .65) {
      notes = notes.filter(n => n.at < 14);
      for (const n of notes) if (n.at + n.len > 14) n.len = 14 - n.at;
      notes.push({at: 14, len: 2, tok: kind === 'strum' || kind === 'folk' || kind === 'ballad' || kind === 'ring' ? 'nD' : 'nx'});
    }
    // After an anticipation the next bar's first chord is already sounding: tie into it.
    let text = barText(notes, 16);
    if (tie && /^[xXoD]/.test(text)) text = '-' + text.slice(1);
    tie = notes.some(n => n.at === 14 && /^n/.test(n.tok));
    out.push(text);
  }
  if (tie && /^[xXoD]/.test(out[0])) out[0] = out[0];   // the first bar is struck afresh when the clip repeats
  return joinBars(out);
}

// Arpeggio cells over the fingers of the voiced chord. Cells of 3, 5 or 7 against sixteen drift and return.
const cells = {
  up: ['1', '2', '3', '4'], down: ['4', '3', '2', '1'], updown: ['1', '2', '3', '4', '3', '2'], alberti: ['1', '3', '2', '3'], broken: ['1', '3', '2', '4'],
  pinky: ['1', 'u1', '2', 'u1', '3', 'u1'], wide: ['1', '3', 'u1', 'u3'], three: ['1', '2', '3'], five: ['1', '2', '3', '4', '5'], seven: ['1', '3', '5', '2', '4', '6', 'u1'],
  climb: ['1', '2', '3', '4', 'u1', 'u2'], ripple: ['1', '3', '4', '3', '2', '4'], pedal: ['1', '3', '1', '4', '1', '2']
};

/**
 * An arpeggio or ostinato: a cell of fingers stepped through on a grid, some steps rested to make a rhythm.
 *   kind   a cell name, or 'phase' to pick a cell that drifts against the bar
 *   rate   16 (sixteenths) or 8 (eighths)
 */
export function writeArp({kind = 'up', chords, r, energy = .7, rate = 16, variation = 0, octaveLift = false, twoMallets = false, meter = null}) {
  const grid = meter?.grid ?? 16;
  // On the second pulse, alternate short chord bursts with an answer
  // in longer notes. Both share a single thirty-second-note grid.
  if (kind === 'chip' && grid === 16) {
    const cells = ['12343213', '32123432', '13231234', '43212312'];
    const phase = r.pick([0, 1, 2, 3]) + variation;
    return 'V' + joinBars(chords.map((_, bar) => {
      const turn = (bar + phase) % cells.length;
      const cycle = cells[turn];
      const offset = (turn % 2) * 8;
      const length = energy < .6 ? 4 : 8;
      const notes = Array.from(cycle.slice(0, length), (tok, i) =>
        ({at: offset + i, tok: (i % 2 ? 'g' : '') + tok}));
      if (offset && energy > .6) notes.push({at: 0, len: 5, tok: cycle[4]});
      notes.push({at: 16, len: 5, tok: cycle[3]}, {at: 22, len: 3, tok: cycle[5]},
        {at: 26, len: bar === chords.length - 1 ? 6 : 3, tok: cycle[7]});
      return barText(notes, 32);
    }));
  }
  // In a compound meter the figure falls in threes, the way a barcarolle or a gigue moves.
  if (kind === 'chip') kind = 'updown';
  const name = meter?.compound && !['three', 'pedal'].includes(kind) ? (kind === 'alberti' ? 'pedal' : 'three')
    : kind === 'phase' ? r.pick(['three', 'five', 'seven', 'ripple']) : cells[kind] ? kind : r.pick(Object.keys(cells));
  // Turn a seven-stroke figure back through the middle of the bars.
  // On a triad, finger six can overshoot the top of a three-octave set.
  const cell = twoMallets && name === 'seven' ? ['1','3','5','2','4','3','2'] : cells[name];
  const size = rate === 16 && !meter?.compound ? 1 : 2, per = Math.ceil(grid / size);
  // A rhythm mask: mostly every step, with rests placed by a Euclidean pattern for character.
  const density = Math.max(.45, Math.min(1, .55 + energy * .5));
  const hits = density > .92 || meter && !meter.common ? Array(per).fill(true) : euclid(Math.round(per * density), per, Math.floor(r() * 4) + variation);
  const out = [];
  let index = 0;
  for (let bar = 0; bar < chords.length; bar++) {
    const notes = [];
    for (let step = 0; step < per; step++) {
      if (!hits[step]) continue;
      let tok = cell[index % cell.length];
      index++;
      // A high finger may already reach into the next octave.
      if (octaveLift && step % 8 === 6 && (!twoMallets || tok === '1' || tok === '2') && !tok.startsWith('u'))
        tok = 'u' + tok;
      notes.push({at: step * size, len: Math.min(size, grid - step * size), tok});
    }
    // Each new chord starts the cell again only for even cells, so odd cells keep drifting.
    if (cell.length % 2 === 0 || meter?.compound) index = 0;
    out.push(barText(notes, grid));
  }
  return 'V' + joinBars(out);
}

/** A sustained part: the chord held for each bar, or swelling in halves. */
export function writePad({kind = 'hold', chords, meter = null}) {
  if (meter && !meter.common) return meterPad({chords, meter, kind});
  // A held chord is struck again wherever the harmony changes inside the bar.
  const struck = bar => { const n = bar.split('.').length, len = 16 / n; return Array.from({length: n}, () => 'x' + '-'.repeat(len - 1)).join(''); };
  if (kind === 'halves') return joinBars(chords.map(bar => bar.includes('.') ? struck(bar) : 'x-------x-------'));
  if (kind === 'swell') return joinBars(chords.map((bar, i) => bar.includes('.') ? struck(bar) : i % 2 && !chords[i - 1].includes('.') && chords[i - 1] === bar ? '--------........' : 'x---------------'));
  return chords.some(bar => bar.includes('.')) ? joinBars(chords.map(bar => bar.includes('.') ? struck(bar) : 'x')) : 'x';
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack, perform, theory} from '../track/index.mjs';
import {replaceClip, selectedClip} from '../studio/core.mjs';
import {editorPerformance, roll, stepEdit} from '../studio/roll.mjs';

const grip = (symbol, count, options) =>
  theory.voiceChord(theory.parseChord(symbol), {style: 'guitar', count, ...options});

// Recover a fingering from sounding pitches alone. Try each string set
// and each possible index barre, leaving three fingers for other stops.
function playable(hand, upper = false) {
  const strings = [40, 45, 50, 55, 59, 64];
  for (let start = upper ? 2 : 0; start + hand.length <= strings.length; start++) {
    const frets = hand.map((pitch, i) => pitch - strings[start + i]);
    if (frets.some(f => f < 0 || f > 15)) continue;
    const pressed = frets.filter(Boolean), lowest = Math.min(...pressed);
    if (Math.max(...pressed) - lowest > 3) continue;
    if (pressed.length <= 4) return true;
    for (let i = 0; i < frets.length; i++) for (let j = i + 1; j < frets.length; j++) {
      const barre = frets.slice(i, j + 1);
      if (!barre.includes(0) && pressed.length - barre.filter(f => f === lowest).length <= 3) return true;
    }
  }
  return false;
}

test('guitar strums fit open C, D, and G, and the movable F barre', () => {
  const strum = (symbol, count) => grip(symbol, count, {center: 55});
  assert.deepEqual(strum('C', 5), [48, 52, 55, 60, 64]);
  assert.deepEqual(strum('D', 4), [50, 57, 62, 66]);
  assert.deepEqual(strum('G', 6), [43, 47, 50, 55, 59, 67]);
  assert.deepEqual(strum('F', 6), [41, 48, 53, 57, 60, 65]);
  assert.deepEqual(strum('Fs', 6), strum('F', 6).map(n => n + 1));
});

test('common chords use one through six adjacent strings in every key', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    let previous;
    for (let root = 0; root < 12; root++) {
      for (const quality of ['', 'm', 'sus2', 'sus4', '7', 'maj7', 'm7', 'm7b5', 'm9', '13', 'add9', '69', 'dim7', '7alt']) {
        const symbol = theory.pitchClassName(root) + quality;
        const chord = theory.parseChord(symbol);
        const hand = grip(symbol, count, {center: root % 2 ? 54 : 66, previous});
        const tones = Object.values(chord.tones).map(t => (chord.root + t) % 12);
        const detail = symbol + ' n' + count + ' ' + hand;
        assert.equal(hand.length, count, detail);
        assert.ok(hand.every((p, i) => tones.includes(p % 12) && (!i || p > hand[i - 1])), detail);
        assert.ok(playable(hand, count === 3), detail);
        if (count >= 3) for (const degree of [3, 7]) {
          const t = chord.tones[degree];
          if (t !== undefined) assert.ok(hand.some(p => p % 12 === (root + t) % 12), detail);
        }
        if (count === 3) {
          assert.equal(new Set(hand.map(p => p % 12)).size, 3, detail);
          assert.equal(hand.some(p => p % 12 === root), tones.length === 3, detail);
        }
        if (count >= 5 && quality === '7alt') assert.ok(hand.some(p => p % 12 === (root + 8) % 12), detail);
        previous = hand;
      }
    }
  }
});

test('two strings connect the thirds and sevenths by step', () => {
  let previous;
  for (const [symbol, guide] of [['Dm7', [60, 65]], ['G7', [59, 65]], ['Cmaj7', [59, 64]]]) {
    previous = grip(symbol, 2, {center: 61, previous});
    assert.deepEqual(previous, guide);
  }
});

test('three fingers carry the third, seventh, and colour over a bass', () => {
  let previous;
  for (const [symbol, tones] of [['Dm9', [0, 4, 5]], ['G13', [4, 5, 11]], ['Cmaj9', [2, 4, 11]]]) {
    const hand = grip(symbol, 3, {center: 61, previous});
    assert.deepEqual(hand.map(n => n % 12).sort((a, b) => a - b), tones);
    if (previous) assert.ok(hand.every((pitch, i) => Math.abs(previous[i] - pitch) <= 2));
    previous = hand;
  }
});

test('a written bass stays below the other strings even outside the chord', () => {
  for (const symbol of ['C_E', 'D_Fs', 'G_3', 'Am_G', 'Fs_5', 'E7_7', 'Cmaj9_9', 'D_C']) {
    const chord = theory.parseChord(symbol);
    for (let count = 1; count <= 5; count++) {
      const hand = grip(symbol, count);
      assert.equal(hand.length, count);
      assert.equal(hand[0] % 12, chord.bass);
      assert.ok(hand.slice(1).every(p => Object.values(chord.tones).some(t => p % 12 === (t + chord.root) % 12)));
      assert.ok(playable(hand));
    }
  }
});

test('each new grip responds to its register and the notes held by another part', () => {
  const middle = [...grip('C', 3)];
  assert.ok(middle.includes(55));
  const high = grip('C', 3, {low: 60, high: 72});
  assert.ok(high.every(n => n >= 60 && n <= 72));
  assert.ok(grip('C', 3, {center: 66})[0] > grip('C', 3, {center: 54})[0]);
  assert.ok(grip('C', 3, {avoid: [56]}).every(n => Math.abs(n - 56) !== 1));
  grip('C', 3).reverse();
  assert.deepEqual(grip('C', 3), middle);
});

test('the fifth V degree and upstroke use the same five-note strum', () => {
  const score = 'v19/human=0/p:steel.strum9.vo=guitar.n5.reg56/A=chords:C,G,Am,F;p:V12345.D.U.';
  const p = perform(parseTrack(score));
  assert.deepEqual(p.warnings, []);
  for (let bar = 0; bar < 4; bar++) {
    const notes = p.events.filter(e => Math.floor(e.beat / 4) === bar).map(e => e.pitch);
    assert.equal(notes.length, 14);
    assert.deepEqual(notes.slice(0, 5), notes.slice(5, 10));
    assert.deepEqual(notes.slice(10), notes.slice(1, 5).reverse());
  }
});

test('a pickup uses the next grip and a bad chord leaves it in place', () => {
  const score = 'v19/human=0/p:steel.reg55.vo=guitar.n5.strum9/A=chords:C,G,NoChord,F;p:VD..n5,D-..*3';
  const p = perform(parseTrack(score));
  assert.equal(p.warnings.length, 1);
  const notes = p.events.map(e => e.pitch);
  assert.equal(notes[5], notes[10]);
  assert.deepEqual(notes.slice(6, 11), notes.slice(11, 16));
  assert.deepEqual(grip('Cno3no5', 8), [60]);
  assert.equal(grip('F', 8).length, 6);
});

test('editing the top note in the roll keeps the following grip and strum timing', () => {
  const score = 'v19/human=0/p:steel.reg55.vo=guitar.n5.strum9/A=chords:C,G,Am,F;p:VD-..';
  const scope = {part: 'p', section: 0, start: 1, end: 3};
  const before = editorPerformance(score);
  const notes = roll(before, scope);
  assert.equal(notes.length, 10);
  const clip = stepEdit(selectedClip(before, scope), notes[4], 'velocity', 77);
  const after = editorPerformance(replaceClip(score, {...scope, clip}));
  const expected = before.events.map(e => e === notes[4].event ? {...e, vel: 77 / 127, velocity: 77} : e);
  assert.deepEqual(after.events, expected);
});

test('deleting the first V degree keeps later comping in place when the hand would shift', () => {
  const score = 'v19/human=0/p:nylon.vo=guitar.n3.reg65.strum9/A=chords:Dm9,G13,Cmaj9;p:V1-..,D-..,x-..';
  const scope = {part: 'p', section: 0, start: 0, end: 3};
  const before = editorPerformance(score);
  const [first] = roll(before, scope);
  const clip = stepEdit(selectedClip(before, scope), first, 'delete');
  assert.ok(clip.includes('+'));
  const after = editorPerformance(replaceClip(score, {...scope, clip}));
  assert.deepEqual(after.events, before.events.slice(1));
});

test('a guitar patch uses full voicing unless the score opts in', () => {
  const pitches = vo => perform(parseTrack('v19/human=0/p:steel.reg55.strum9' + vo + '/A=chords:C;p:VD')).events.map(e => e.pitch);
  assert.deepEqual(pitches(''), [48, 55, 64, 72]);
  assert.deepEqual(pitches(''), pitches('.vo=full'));
  assert.deepEqual(pitches('.vo=guitar'), [48, 52, 55, 60, 64]);
});

test('the arranger gives strummers a whole grip and rhythm players room for the bass', async () => {
  const {generate} = await import('../compose/index.mjs');
  const {produce} = await import('../compose/production.mjs');
  for (const [style,id,n,spread] of [
    ['folk','gtr',5,10], ['celtic','gtr',5,9], ['bossa','gtr',3,3],
    ['reggae','skank',3,6], ['dub','skank',3,6], ['disco','clav',3,4],
    ['funk','gtr',3,4], ['citypop','gtr',4,6],
  ]) {
    let grips = 0;
    for (const seed of [2,9,19]) for (const make of [generate,produce]) {
      const hand = new Map();
      const p = perform(parseTrack(make({style,seed,instrumental:true})), {
        onAttack(e,_i,_end,v) { if (v?.style === 'guitar') hand.set(e,v.hand); },
      });
      const part = p.parts.find(part=>part.id===id);
      if (!part) continue;
      const params = part.params;
      if (!['clean','jazzgtr','steel','muted','nylon','crunch'].includes(part.inst)) {
        assert.notEqual(params.get('vo')?.[0],'guitar');
        continue;
      }
      const hint = [style,id,seed,make.name].join(' ');
      assert.equal(params.get('vo')?.[0],'guitar',hint);
      assert.equal(+params.get('n')[0],n,hint);
      assert.equal(+params.get('strum')[0],spread,hint);
      const notes = p.events.filter(e=>e.part===part.index);
      const gripsSeen = new Set(notes.map(e => hand.get(e)).filter(Boolean));
      for (const pitches of gripsSeen) {
        assert.ok(playable(pitches),hint+' '+pitches);
        assert.equal(pitches.length,n,hint);
        grips++;
      }
      const groups = new Map();
      for (const note of notes) {
        if (!groups.has(note.beat)) groups.set(note.beat, []);
        groups.get(note.beat).push(note);
      }
      for (const group of groups.values()) {
        if (group.length < 3) continue;
        // At a held chord change only the moving fingers reattack.
        if (group.length === n) assert.ok(playable(group.map(e=>e.pitch).sort((a,b)=>a-b)),hint);
        assert.ok(group.length <= n,hint);
        assert.ok(group.at(-1).t - group[0].t < .066,hint);
      }
    }
    assert.ok(grips>5,style);
  }
});

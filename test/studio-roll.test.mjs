// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceClip, selectedClip, performanceFor} from '../studio/core.mjs';
import {editorPerformance, roll, stepEdit, drumSteps, hitEdit, insertAt} from '../studio/roll.mjs';

const scope = {section: 0, part: 'p', start: 0, end: 2};
const song = 'v19/human=0/p:piano/A=chords:C,F;p:';
function edit(text, index, action, value) {
  const p = editorPerformance(text),
    clip = selectedClip(p, scope);
  const notes = roll(p, scope);
  const note = notes.find((n) => n.event === p.events[index]);
  const next = stepEdit(clip, note, action, value);
  return replaceClip(text, {...scope, clip: next});
}
test('an expanded repeat keeps its first bar, changes one chord voice, and retains its accent', () => {
  const text = song + 'aG4+C4-..*2';
  const next = edit(text, 3, 'pitch', 68);
  assert.equal(selectedClip(performanceFor(next), scope), 'aG4+C4-..,aAb4+C4-..');
  const expected = performanceFor(text).events;
  expected[3].pitch = 68;
  assert.deepEqual(performanceFor(next).events, expected);
});
test('a keyboard hand can change one finger without shifting a later hand', () => {
  const text = song + 'x-..,x-..';
  const p = editorPerformance(text);
  const notes = roll(p, scope);
  assert.ok(notes.length >= 6 && notes.every((n) => n.step));
  const event = p.events[1],
    i = p.events.indexOf(event);
  const next = edit(text, i, 'pitch', event.pitch + 1);
  const expected = performanceFor(text).events;
  expected[i].pitch++;
  assert.deepEqual(performanceFor(next).events, expected);
});
test('one finger keeps the later K and R voicings until automatic chords agree again', () => {
  const range = {...scope, end: 4};
  for (const frame of ['K', 'R']) {
    const text = 'v19/human=0/p:piano.strum17/A=chords:Cmaj7,Abmaj7,Dm7,Cmaj7;p:' +
      frame + 'x-..,v073l08D-..,ux-..,x-..';
    const p = editorPerformance(text);
    const [note] = roll(p, range);
    const clip = stepEdit(selectedClip(p, range), note, 'velocity', 56);
    const next = performanceFor(replaceClip(text, {...range, clip}));
    const expected = performanceFor(text).events;
    expected[0].velocity = 56;
    expected[0].vel = 56 / 127;
    assert.deepEqual(next.events, expected);
    assert.ok(clip.endsWith(',x-..'));
  }
});
test('a partial R edit uses the hand before the selection and preserves the strum after it', () => {
  const text = 'v19/human=37/p:piano.strum19/A=chords:G,Cmaj7,Abmaj7,Dm7;p:Rx-..,x-..,D-..,x-..';
  const range = {...scope, start: 1, end: 4};
  const p = editorPerformance(text);
  const note = roll(p, range).find(n => n.event.beat === 4 && n.voice === 1);
  const clip = stepEdit(selectedClip(p, range), note, 'pitch', note.event.pitch + 1);
  const next = performanceFor(replaceClip(text, {...range, clip}));
  const expected = performanceFor(text).events;
  expected[p.events.indexOf(note.event)].pitch++;
  assert.deepEqual(next.events, expected);
});
test('an edit keeps the octave and accidental on a shifted V hand', () => {
  for (const shift of ['u', 'b', 'ds']) {
    const text = 'v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7;p:V.' + shift + 'D-.,x-..';
    const next = edit(text, 0, 'offset', -7);
    const expected = performanceFor(text).events;
    expected[0].offset = -7;
    expected[0].t -= .007;
    assert.deepEqual(performanceFor(next).events, expected);
    assert.equal(selectedClip(performanceFor(next), scope), 'V.e07' + shift + '1+' +
      shift + '2+' + shift + '3+' + shift + '4-.,x-..');
  }
});
test('an upstroke that would move blocks the edit, and an unchanged upstroke stays automatic', () => {
  const text = 'v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7;p:Kx-..,U-..';
  assert.throws(() => edit(text, 0, 'velocity', 65), /upstroke/);
  const next = edit(text.replace('Abmaj7', 'Cmaj7'), 0, 'velocity', 65);
  assert.ok(selectedClip(performanceFor(next), scope).endsWith(',U-..'));
});
test('a full V hand tied across harmony stays in Clip, and a held K chord remains editable', () => {
  const text = 'v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7;p:Vux---,----';
  const notes = roll(editorPerformance(text), scope);
  assert.ok(notes.length > 4 && notes.every(note => !note.step));
  assert.throws(() => edit(text, 0, 'velocity', 58), /tie/);
  const alternate = text.replace('Vux', 'Kux');
  const expected = performanceFor(alternate).events;
  expected[0].velocity = 58;
  expected[0].vel = 58 / 127;
  assert.deepEqual(performanceFor(edit(alternate, 0, 'velocity', 58)).events, expected);
});
test('retuning a single V finger leaves the next hand in its original octave', () => {
  for (const attack of ['x', '1', 'v073bu1']) {
    const text = 'v19/human=0/p:piano.n1/A=chords:C,A;p:V' + attack + '-..,x-..';
    const expected = performanceFor(text).events;
    const next = edit(text, 0, 'pitch', ++expected[0].pitch);
    assert.deepEqual(performanceFor(next).events, expected);
  }
});
test('moving a hand outside the selection still fails before a take is staged', () => {
  const text = 'v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7;p:Kx-..,x-..';
  const range = {...scope, end: 1};
  const p = editorPerformance(text);
  const clip = stepEdit(selectedClip(p, range), roll(p, range)[0], 'velocity', 65);
  assert.throws(() => replaceClip(text, {...range, clip}), /outside the selection in bar 2/);
});
test('a horizontal move across a chord boundary keeps both K and R hands on their keys', () => {
  for (const frame of ['K', 'R']) {
    const range = {...scope, end: 3};
    const text = 'v19/human=0/p:piano.strum17/A=chords:Cmaj7,Abmaj7,Dm7;p:' + frame + '...v094l05D,....,x...';
    const p = editorPerformance(text);
    const original = selectedClip(p, range);
    const [note] = roll(p, range);
    assert.equal(stepEdit(original, note, 'move', -1), frame + '..v094l05D.,....,x...');
    const clip = stepEdit(original, note, 'move', 1);
    const next = performanceFor(replaceClip(text, {...range, clip}));
    assert.deepEqual(next.events.map(e => e.pitch), p.events.map(e => e.pitch));
    assert.deepEqual(next.events.filter(e => e.beat === 8), p.events.filter(e => e.beat === 8));
    const moved = next.events.filter(e => e.beat === 4);
    assert.equal(moved.length, 4);
    assert.ok(moved.every(e => e.velocity === 94 && e.offset === 5));
  }
});
test('erasing the last V degree in a span leaves later chords in the same octave', () => {
  for (const attack of ['x', '1', '1+G4']) {
    const text = 'v19/human=0/p:piano.n1/A=chords:C,A;p:V' + attack + '-..,x-..';
    const before = performanceFor(text).events.filter(e => e.beat === 4);
    const next = edit(text, 0, 'delete');
    assert.deepEqual(performanceFor(next).events.filter(e => e.beat === 4), before);
  }
  const text = 'v19/human=0/p:piano.n1/A=chords:C,A;p:V1.x.,x-..';
  assert.equal(selectedClip(performanceFor(edit(text, 0, 'delete')), scope), 'V..x.,x-..');
});
test('moving V fingers across harmony keeps the played notes of a later arpeggio', () => {
  const range = {...scope, end: 3};
  for (const attack of ['x', '1+3', 'u2+v073G4']) {
    const text = 'v19/human=0/p:piano.strum11/A=chords:Cmaj7,Abmaj7,Dm7;p:V...' + attack + ',....,1v0942l0334';
    const p = editorPerformance(text);
    const clip = stepEdit(selectedClip(p, range), roll(p, range)[0], 'move', 1);
    const after = performanceFor(replaceClip(text, {...range, clip}));
    assert.deepEqual(after.events.map(e => e.pitch), p.events.map(e => e.pitch));
    assert.deepEqual(after.events.filter(e => e.beat >= 8), p.events.filter(e => e.beat >= 8));
  }
});
test('a pickup cannot silently reverse the order in which V hands were chosen', () => {
  const text = 'v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7;p:V';
  for (const clip of ['1n11.,x...', '...1,n1+2...', '...1,n1...'])
    assert.throws(() => edit(text + clip, 0, 'delete'), /anticipated/);
  assert.throws(() => edit(text + '...n1,....', 0, 'move', 1), /anticipated/);
});
test('a V edit honors the pitches already held by another part', () => {
  const text = 'v19/human=0/q:piano.vo=quartal/p:piano/A=chords:Abmaj7,Dm7;q:V.,x-..;p:V1-..,x-..';
  const before = performanceFor(text).events;
  const next = edit(text, 0, 'delete');
  assert.deepEqual(performanceFor(next).events, before.slice(1));
});
test('splitting a hand after a downstroke cannot turn D and a degree into one pitch', () => {
  const prefix = 'v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7;p:V';
  for (const attack of ['Dx', 'D-x', 'Dbx', 'Dsx']) {
    const text = prefix + attack + '-.,x-..';
    const expected = performanceFor(text).events;
    expected[5].velocity = 56;
    expected[5].vel = 56 / 127;
    assert.deepEqual(performanceFor(edit(text, 5, 'velocity', 56)).events, expected);
  }
  const text = prefix + 'Dv0681-.,x-..';
  const next = edit(text, 4, 'velocity', null);
  assert.deepEqual(performanceFor(next).events, performanceFor(prefix + 'De001-.,x-..').events);
  const held = edit(prefix + 'D.1.,x-..', 0, 'length', 1);
  assert.equal(selectedClip(performanceFor(held), scope), 'VD-e001.,x-..');
  const moved = edit(prefix + '.D.1,x-..', 0, 'move', 1);
  assert.equal(selectedClip(performanceFor(moved), scope), 'V..De001,x-..');
  const grouped = prefix + 'D_v0681,x-..';
  assert.equal(selectedClip(performanceFor(edit(grouped, 4, 'velocity', null)), scope), 'VD_1,x-..');
});
test('move, lengthen, shorten, remove, or add an attack without overwriting another one', () => {
  const original = song + 'C4-..,D4..E4';
  const clip = (index, action, n) => selectedClip(performanceFor(edit(original, index, action, n)), scope);
  assert.equal(clip(0, 'move', 1), '.C4-.,D4..E4');
  assert.equal(clip(0, 'length', 1), 'C4--.,D4..E4');
  assert.equal(clip(0, 'length', -1), 'C4...,D4..E4');
  assert.equal(clip(0, 'delete'), '....,D4..E4');
  assert.throws(() => clip(1, 'move', 3));
  assert.throws(() => clip(0, 'move', -1));
  assert.equal(insertAt('C4-..,D4..E4', 0.5, 66), 'C4-Fs4.,D4..E4');
  assert.equal(insertAt('.,.', 1.25, 63), '.,....Eb4...........');
  assert.throws(() => insertAt('C4-..,D4..E4', 0.25, 60));
});
test('a drum hit can move, cycle its accent, or toggle on a grouped triplet grid', () => {
  const clip = 'x-._.o._r--_..f,.';
  assert.equal(drumSteps(clip)[0].length, 12);
  assert.equal(drumSteps(clip)[1].length, 16);
  assert.equal(hitEdit(clip, 0, 4, 'move', 1), 'x-._..o_r--_..f,.');
  assert.equal(hitEdit(clip, 0, 0, 'accent'), 'X-._.o._r--_..f,.');
  assert.equal(hitEdit(clip, 0, 4, 'toggle'), 'x-._..._r--_..f,.');
  assert.equal(hitEdit(clip, 1, 4, 'toggle'), 'x-._.o._r--_..f,....x...........');
  assert.throws(() => hitEdit(clip, 0, 0, 'move', -1));
  assert.throws(() => hitEdit(clip, 0, 4, 'move', 2));
});

test('implicit silent groups and bars open as editable rests at the written beat', () => {
  const score = song + 'K1__2,';
  const p = editorPerformance(score);
  const text = selectedClip(p, scope);
  assert.equal(text, 'K1_._2,.');
  const notes = roll(p, scope);
  assert.equal(notes.length, 2);
  assert.equal(stepEdit(text, notes[1], 'pitch', 62), 'K1_._D4,.');
  assert.equal(insertAt(text, 0.5, 64), 'K1_E4_2,.');
  assert.deepEqual(performanceFor(song + text).events, p.events);
});

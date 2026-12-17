// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor, replaceClip, selectedClip} from '../studio/core.mjs';
import {manualTake} from '../studio/live-revision.mjs';
import {openProject} from '../studio/project.mjs';
import {editorPerformance, roll, stepEdit} from '../studio/roll.mjs';

const scope = {section: 0, part: 'p', start: 0, end: 2};
const guitar = 'v19/human=0/p:steel/A=chords:C13,Abmaj7;p:';
function edit(text, index, voice, action, value, range = scope) {
  const p = editorPerformance(text);
  const note = roll(p, range).find(n => n.index === index && n.voice === voice);
  const clip = stepEdit(selectedClip(p, range), note, action, value);
  return replaceClip(text, {...range, clip});
}

test('moving and resizing a guitar upstroke keeps its four upper strings and descending attack', () => {
  const text = guitar + 'V.gU-..,D-..';
  const strings = roll(editorPerformance(text), scope).filter(n => n.index === 1);
  assert.equal(strings.length, 4);
  assert.ok(strings.every(n => n.step));
  assert.deepEqual(strings.map(n => n.event.pitch), [52, 58, 69, 72]);
  for (const [action, delta, clip] of [
    ['move', 1, 'V..gU-.,D-..'],
    ['length', 1, 'V.gU--.,D-..'],
    ['length', -1, 'V.gU...,D-..'],
  ]) {
    const changed = edit(text, 1, 2, action, delta);
    const played = performanceFor(changed);
    assert.equal(selectedClip(played, scope), clip);
    assert.deepEqual(played.events, performanceFor(guitar + clip).events);
    assert.deepEqual(played.events.slice(0, 4).map(e => e.pitch), [72, 69, 58, 52]);
    assert.deepEqual(played.events.slice(4), performanceFor(text).events.slice(4));
  }
});

test('a single string keeps the upstroke touch and the automatic hand in every pitch frame', () => {
  for (const frame of ['V', 'K', 'R']) {
    const prefix = 'v19/human=0/p:piano.n1.strum22/A=chords:C,A;p:' + frame;
    const text = prefix + '.guU-.,x-..';
    const next = edit(text, 1, 0, 'pitch', 65);
    assert.equal(selectedClip(performanceFor(next), scope), frame + '.gusU-.,x-..');
    const expected = performanceFor(text).events;
    expected[0].pitch++;
    assert.deepEqual(performanceFor(next).events, expected);
    const late = edit(next, 1, 0, 'offset', 11);
    const hard = edit(late, 1, 0, 'velocity', 87);
    assert.deepEqual(performanceFor(hard).events, performanceFor(prefix + '.v087l11usU-.,x-..').events);
    const reset = edit(hard, 1, 0, 'velocity', null);
    assert.deepEqual(performanceFor(reset).events, performanceFor(prefix + '.l11usU-.,x-..').events);
    assert.deepEqual(performanceFor(edit(text, 1, 0, 'delete')).events, expected.slice(1));
  }
});

test('a simultaneous upstroke with written velocity uses the upper degrees of a seven-note hand', () => {
  const text = 'v19/human=0/p:steel.n7/A=chords:C13,Abmaj7;p.strum:0;p:V.v071l06uU-.,D-..';
  for (const [action, value] of [['pitch', 94], ['velocity', 53], ['offset', -9], ['delete']]) {
    const next = edit(text, 1, 1, action, value);
    const expected = performanceFor(text).events;
    if (action === 'pitch') expected[1].pitch = value;
    if (action === 'velocity') Object.assign(expected[1], {velocity: 53, vel: 53 / 127});
    if (action === 'offset') {
      Object.assign(expected[1], {offset: -9, t: .6 - .009});
      expected.sort((a, b) => a.t - b.t || a.pitch - b.pitch);
    }
    if (action === 'delete') expected.splice(1, 1);
    assert.deepEqual(performanceFor(next).events, expected, action);
    const clip = selectedClip(performanceFor(next), scope);
    assert.match(clip, /^V\.v071l06u4\+.*v071l06u7-\.,D-\.\.$/);
  }
});

test('a partial take changes one string on the repeat, keeping the first pass and the other player', () => {
  const text = 'v19/human=37/p:steel.n7.strum0/q:piano/A=chords:C13,Abmaj7;p:V.v071l06uU-.*2;q:x-..*2/form=A.A';
  const source = openProject(text);
  const p = editorPerformance(source.score);
  const range = {...scope, section: 1, start: 2, end: 3};
  const note = roll(p, range)[1];
  const clip = stepEdit(selectedClip(p, range), note, 'pitch', note.event.pitch + 1);
  const take = manualTake(source, range, clip);
  const expected = performanceFor(text).events;
  expected[p.events.indexOf(note.event)].pitch++;
  assert.deepEqual(performanceFor(take.project.score).events, expected);
  assert.equal(source.score, text);
});

test('a written velocity on the grid can keep a strum by playing the highest string first', () => {
  for (const frame of ['V', 'K', 'R']) {
    const text = 'v19/human=37/p:steel.n7/A=chords:C13,Abmaj7;p.human:0;p:' + frame + '.v071l06uU-.,D-..';
    const strings = roll(editorPerformance(text), scope).filter(n => n.index === 1);
    assert.deepEqual(strings.map(n => n.event.pitch), [98, 96, 93, 82]);
    for (const [action, value] of [['pitch', 94], ['velocity', 53], ['offset', -9], ['delete']]) {
      const voice = action === 'delete' ? 3 : 2;
      const next = edit(text, 1, voice, action, value);
      const expected = performanceFor(text).events;
      if (action === 'pitch') expected[2].pitch = value;
      if (action === 'velocity') Object.assign(expected[2], {velocity: 53, vel: 53 / 127});
      if (action === 'offset') Object.assign(expected[2], {offset: -9, t: .6 + .044 - .009});
      if (action === 'delete') expected.splice(3, 1);
      const played = editorPerformance(next);
      assert.deepEqual(played.events, expected, frame + ' ' + action);
      if (action !== 'delete') assert.equal(roll(played, scope)[voice].event, played.events[2]);
    }
    assert.throws(() => edit(text, 1, 1, 'delete'), /upstroke/);
  }
});

test('a later upstroke can freeze its four played pitches without adding the lower strings', () => {
  for (const frame of ['V', 'K', 'R']) {
    const text = 'v19/human=0/p:piano.vo=quartal.n7.strum17/A=chords:C13,Abmaj7;p:' +
      frame + (frame === 'V' ? '1' : 'x') + '-..,v071l08U-..';
    const after = performanceFor(edit(text, 0, 0, frame === 'V' ? 'delete' : 'velocity', 53));
    const expected = performanceFor(text).events;
    if (frame === 'V') expected.shift();
    else Object.assign(expected[0], {velocity: 53, vel: 53 / 127});
    assert.deepEqual(after.events, expected, frame);
    assert.ok(!selectedClip(after, scope).includes('U'));
  }
});

test('an octave change keeps the upstroke and its automatic touch on every repeat in the span', () => {
  const text = 'v19/human=0/p:piano.n1.strum22/A=chords:C,A;p:V1-..,gU-ql09U-';
  const after = performanceFor(edit(text, 0, 0, 'delete'));
  assert.deepEqual(after.events, performanceFor(text).events.slice(1));
  assert.equal(selectedClip(after, scope), 'V....,gdU-l09qdU-');
});

test('a transposed upstroke leads into the next chord from its new automatic hand', () => {
  const range = {...scope, end: 3};
  for (const frame of ['K', 'R']) {
    const text = 'v19/human=37/p:piano.n2.strum22/A=chords:C,D7,C;p:' + frame + 'x-..,ql09U-..,D-..';
    const p = editorPerformance(text);
    const first = roll(p, range)[0];
    const next = edit(text, 0, 0, 'pitch', first.event.pitch + 1, range);
    first.event.pitch++;
    assert.deepEqual(performanceFor(next).events, p.events);
    assert.match(selectedClip(performanceFor(next), range), /U-\.\.,/);
  }
});

test('a separate finger cannot change the strum or the automatic dynamics of the other strings', () => {
  for (const clip of ['V.U-.,D-..', 'V.v067U-.,D-..;p.human:34', 'V.gU-.,D-..;p.strum:0']) {
    for (const action of ['pitch', 'offset', 'delete', 'velocity'])
      assert.throws(() => edit(guitar + clip, 1, 0, action, 65), /upstroke/);
  }
  const earlier = 'v19/human=34/p:piano.strum0/A=chords:Cmaj7,Abmaj7;p:Kx-..,v080U-..;p.strum:15';
  assert.throws(() => edit(earlier, 0, 0, 'velocity', 65), /upstroke/);
  assert.throws(() => edit(guitar + 'V.v080U-.,D-..', 1, 0, 'velocity', null), /upstroke/);
});

test('moves keep the hand across a matching chord and reject a different voicing or a new tie', () => {
  const changed = guitar + 'V...U,....';
  const repeated = changed.replace('Abmaj7', 'C13');
  assert.equal(selectedClip(performanceFor(edit(repeated, 3, 1, 'move', 1)), scope), 'V....,U...');
  assert.throws(() => edit(changed, 3, 1, 'move', 1), /upstroke/);
  assert.throws(() => edit(changed, 3, 1, 'length', 1), /tie/);
  assert.throws(() => edit(guitar + 'V..U-,....', 2, 1, 'move', 1), /tie/);
  assert.throws(() => edit(guitar + 'V.U.D,....', 1, 0, 'move', 2), /empty/);
  assert.throws(() => edit(guitar + 'VU.-.,....', 0, 0, 'length', 1), /hold/);
});

test('moving into a transposed hand keeps the pitches and plays the upstroke on the new beat', () => {
  for (const frame of ['V', 'K', 'R']) {
    const prefix = 'v19/human=38/p:steel/A=chords:C13,Db13;p:' + frame;
    const text = prefix + '...ge05qU,...D';
    const after = performanceFor(edit(text, 3, 2, 'move', 1));
    const before = performanceFor(text);
    assert.deepEqual(after.events.slice(0, 4).map(e => e.pitch), before.events.slice(0, 4).map(e => e.pitch));
    assert.deepEqual(after.events.slice(4), before.events.slice(4));
    assert.deepEqual(after.events, performanceFor(prefix + '....,ge05qubU..D').events);
  }
});

test('ties, anticipated upstrokes, mixed chords, and a cut strum stay in Clip', () => {
  for (const clip of ['VU---,----', 'VnU...,D...', 'VU+1...,D...', 'V....,...e24U;into:stop']) {
    const notes = roll(editorPerformance(guitar + clip), scope);
    const first = notes.filter(n => n.index === notes[0].index);
    assert.ok(first.length && first.every(n => !n.step), clip);
  }
});

test('an upstroke edit cannot change a glide, shift human timing, or lose notes at a stop', () => {
  assert.throws(() => edit(guitar + 'VC4pU..,D...', 1, 1, 'move', 1), /upstroke/);
  const timed = guitar.replace('human=0', 'human=42') + 'V.v081U..,D...;p.strum:0';
  assert.throws(() => edit(timed, 1, 1, 'delete'), /upstroke/);
  assert.throws(() => edit(guitar + 'VD...,..U.;into:stop', 6, 1, 'move', 1), /upstroke/);
});

test('writing the strings in reverse order cannot change the starting pitch of a glide', () => {
  const text = 'v19/human=0/p:piano.strum15/A=chords:Cmaj7,Abmaj7;p:Kx-..,v080U.pG4.';
  assert.throws(() => edit(text, 4, 0, 'velocity', 53), /upstroke/);
  assert.throws(() => edit(text, 0, 0, 'velocity', 53), /upstroke/);
});

test('keeping the pitches of an upstroke also keeps its human timing and the timing after it', () => {
  const prior = 'v19/human=54/p:piano.vo=quartal.n7/A=chords:C13,Abmaj7;p:V1-..,v071l08U-..';
  assert.throws(() => edit(prior, 0, 0, 'delete'), /upstroke/);
  const mark = 'v19/human=54/p:steel/A=chords:C13,-;p:V...U,.D..;p.timing:2.14';
  assert.throws(() => edit(mark, 3, 0, 'move', 1), /upstroke/);
  assert.throws(() => edit(mark.replace('.D..', '....'), 3, 0, 'move', 1), /upstroke/);
});

test('the roll offers chord gestures on a strum and restores finger controls on the next note', async t => {
  const {drawDetail} = await import('../studio/inspector.mjs');
  const nodes = {}, buttons = [], touch = {};
  let width = 320;
  const element = tag => {
    const node = {
      style: {setProperty() {}}, dataset: {}, isConnected: true,
      append() {}, replaceChildren() {}, setAttribute() {}, querySelectorAll: () => [],
      querySelector: selector => selector === '.touchPair' ? touch : null,
      setPointerCapture() {}, getBoundingClientRect: () => ({width, right: width, height: 120}),
    };
    if (tag === 'button') buttons.push(node);
    return node;
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => original ? Object.defineProperty(globalThis, 'document', original) : delete globalThis.document);
  globalThis.document = {getElementById: id => nodes[id] ??= element(), createElement: element};
  const clip = 'V.U-..,C4...';
  let staged;
  drawDetail([editorPerformance(guitar + clip)], 0, scope, clip, {
    edit(make) { staged = make(); },
  });
  const string = buttons.find(b => b.dataset.index === 1);
  string.onfocus();
  assert.ok(touch.hidden && nodes.removeNote.hidden && nodes.up.hidden && nodes.down.hidden);
  assert.ok(!nodes.earlier.hidden && !nodes.longer.hidden);
  const pointer = {button: 0, pointerId: 3, clientX: 22, clientY: 25};
  string.onpointerdown(pointer);
  string.onpointermove({...pointer, clientX: 54});
  string.onpointercancel();
  string.onpointerup({...pointer, clientX: 54});
  assert.equal(staged, undefined);
  assert.equal(string.style.translate, '');
  string.onkeydown({key: 'ArrowRight', preventDefault() {}});
  assert.equal(staged, 'V..U-.,C4...');
  staged = undefined;
  width = 960;
  string.onpointerdown(pointer);
  string.onpointerup({...pointer, clientX: 118});
  assert.equal(staged, 'V..U-.,C4...');
  staged = undefined;
  string.isConnected = false;
  string.onkeydown({key: 'ArrowLeft', preventDefault() {}});
  assert.equal(staged, undefined);
  buttons.at(-1).onfocus();
  assert.ok(!touch.hidden && !nodes.removeNote.hidden && !nodes.up.hidden && !nodes.down.hidden);
  buttons.length = 0;
  const strummed = 'V.v080U-..,C4...';
  drawDetail([editorPerformance(guitar + strummed)], 0, scope, strummed, {});
  buttons[0].onfocus();
  assert.ok(!touch.hidden && !nodes.up.hidden && nodes.removeNote.hidden && nodes.velocity.required);
  buttons[3].onfocus();
  assert.equal(nodes.removeNote.hidden, false);
  buttons.at(-1).onfocus();
  assert.equal(nodes.velocity.required, false);
  buttons.length = 0;
  const loose = guitar.replace('human=0', 'human=42') + strummed + ';p.strum:0';
  drawDetail([editorPerformance(loose)], 0, scope, strummed, {});
  buttons[0].onfocus();
  assert.ok(!touch.hidden && nodes.removeNote.hidden);
});

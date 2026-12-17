// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {installSound} from '../studio/editor-sound.mjs';
import {installFaders} from '../studio/editor-faders.mjs';
import {performanceFor} from '../studio/core.mjs';

test('a canceled range gesture ignores subsequent pointer motion through release', (t) => {
  const level = {style: {setProperty() {}}, setAttribute() {}, matches: () => true};
  const nodes = {level, balance: {...level}, gain: {}, pan: {}, raise: {}, lower: {}};
  let focused = true;
  const document = {
    getElementById: (id) => nodes[id], activeElement: level, hasFocus: () => focused, addEventListener() {},
  };
  for (const [key, value] of Object.entries({
    document,
    window: {addEventListener() {}},
    cancelAnimationFrame() {},
    requestAnimationFrame(fn) {
      fn();
    },
  })) {
    const prior = globalThis[key];
    globalThis[key] = value;
    t.after(() => (prior === undefined ? delete globalThis[key] : (globalThis[key] = prior)));
  }
  const edits = [],
    moves = [];
  const show = installFaders(
    {
      cancelPrime() {},
      previewMix(control) {
        moves.push(control.delta);
      },
      endMix() {},
    },
    (word, delta) => edits.push([word, delta]),
    assert.fail,
  );
  const song = performanceFor('v19/p:tri/A=chords:C;p:C4');
  show(song, song.parts[0]);
  const drag = (value) => {
    level.value = level.valueAsNumber = value;
    level.oninput();
  };
  const release = () => {
    level.onpointerup?.();
    level.onchange();
  };
  level.onpointerdown();
  drag(-8);
  level.onkeydown({key: 'Escape', preventDefault() {}});
  drag(-14);
  release();
  assert.equal(level.value, 0);
  assert.deepEqual(edits, []);

  level.onpointerdown();
  drag(-5);
  // Chromium dispatches change before blur if focus leaves a held slider.
  document.activeElement = null;
  level.onchange();
  level.onblur();
  drag(-7);
  release();
  assert.equal(level.value, 0);
  assert.deepEqual(edits, []);
  assert.deepEqual(moves, [-8, -5]);

  document.activeElement = level;
  level.onpointerdown();
  drag(-6);
  // On a window switch the control stays active, even during change.
  focused = false;
  level.onchange();
  level.onblur();
  focused = true;
  drag(-11);
  release();
  assert.equal(level.value, 0);
  assert.deepEqual(edits, []);

  // Press on the thumb at its present value. Chromium has yet to send
  // input when the musician auditions a take or changes projects.
  const other = performanceFor('v19/p:tri.vol-1/q:epiano.vol-2/A=chords:C;p:C4;q:C3');
  for (const cancel of [
    () => show(other,other.parts[1]),
    () => show(other,other.parts[0]),
    () => level.onkeydown({key:'Escape',preventDefault() {}}),
    () => level.onpointercancel(),
    () => level.onblur(),
  ]) {
    show(song,song.parts[0]);
    level.onpointerdown();
    cancel();
    const initial = level.value, heard = moves.length;
    drag(-10);
    release();
    assert.equal(level.value,initial);
    assert.equal(moves.length,heard);
    assert.deepEqual(edits,[]);
  }

  show(song,song.parts[0]);
  level.onpointerdown();
  show(song,song.parts[0]); // A background redraw keeps the same binding.
  drag(-2);
  drag(-3);
  release();
  assert.deepEqual(edits, [['vol', -3]]);
});

test('switching windows while holding a sound slider leaves no edit on release', (t) => {
  const nodes = {};
  let focused = true;
  class Element {
    style = {setProperty() {}};
    get valueAsNumber() { return Number(this.value); }
    append(node) { this.lastChild = node; }
    setAttribute() {}
    replaceChildren() { this.lastChild = null; }
  }
  const document = {
    getElementById: id => nodes[id] ??= new Element(),
    createElement: () => new Element(),
    hasFocus: () => focused,
    addEventListener() {},
  };
  for (const [key,value] of Object.entries({document, window:{addEventListener() {}}, Option:Element})) {
    const prior = globalThis[key];
    globalThis[key] = value;
    t.after(() => (prior === undefined ? delete globalThis[key] : (globalThis[key] = prior)));
  }
  const edits = [];
  const report = error => { if (error) assert.fail(error); };
  const editor = installSound(edit => edits.push(edit), assert.fail, assert.fail, report, () => {});
  editor.show(performanceFor('v19/p:tri.rev12/A=chords:C;p:C4'), {part:'p',section:0});
  const input = nodes.soundFrom;
  const drag = value => {
    input.value = value;
    input.oninput();
  };
  input.onpointerdown();
  drag(40);
  focused = false;
  input.onchange();
  input.onblur();
  focused = true;
  drag(71);
  input.onpointerup();
  input.onchange();
  assert.equal(input.value,12);
  assert.equal(edits.length,0);

  const arrow = {key:'ArrowRight'};
  input.onkeydown(arrow);
  drag(13);
  input.onchange();
  focused = false;
  input.onblur();
  focused = true;
  input.onkeyup(arrow);
  assert.equal(input.value,12);
  assert.equal(edits.length,0);

  input.onpointerdown();
  drag(36);
  input.onpointerup();
  input.onchange();
  assert.equal(edits.length,1);

  input.onkeydown(arrow);
  drag(37);
  input.onchange();
  input.onkeyup(arrow);
  assert.equal(edits.length,2);
});

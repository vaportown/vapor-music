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
    attributes = new Map();
    setAttribute(key, value) { this.attributes.set(key, value); }
    toggleAttribute(key, on) {
      if (on) this.attributes.set(key, '');
      else this.attributes.delete(key);
    }
    replaceChildren() { this.lastChild = null; }
  }
  const document = {
    getElementById: id => nodes[id] ??= Object.assign(new Element(), {id}),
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

  const {soundWord, soundFromValue} = nodes;
  editor.show(performanceFor('v19/p:choir.vowel=mo.port34.melisma100/A=chords:C;p:KC4-pE4-'), {part:'p',section:0});
  soundWord.value = 'melisma';
  soundWord.onchange();
  assert.equal(soundFromValue.textContent, '100 · o');
  assert.equal(input.attributes.get('aria-valuetext'), '100 percent, o');
  assert.ok(soundFromValue.attributes.has('data-vowel'));
  input.onpointerdown();
  drag(50);
  assert.equal(input.attributes.get('aria-valuetext'), '50 percent, m toward o');
  focused = false;
  input.onblur();
  focused = true;
  input.onpointerup();
  input.onchange();
  assert.equal(input.value, 100);
  assert.equal(soundFromValue.textContent, '100 · o');
  assert.equal(edits.length, 2);
  soundWord.value = 'rev';
  soundWord.onchange();
  assert.ok(!soundFromValue.attributes.has('data-vowel'));
});

test('gain buttons prepare only a sustained mouse hover, and never commit an edit', t => {
  const level = {style:{setProperty() {}}, setAttribute() {}, matches: () => true};
  const nodes = {level, balance:{...level}, gain:{}, pan:{}, raise:{matches:()=>true}, lower:{matches:()=>true}};
  const timers = new Map();
  const handlers = new Map();
  let sequence = 0;
  for (const [name, value] of Object.entries({
    document: {getElementById: id => nodes[id], addEventListener() {}},
    window: {addEventListener(type, handler) { handlers.set(type, handler); }},
    setTimeout(fn, ms) { timers.set(++sequence, {fn,ms}); return sequence; },
    clearTimeout(id) { timers.delete(id); },
  })) {
    const prior = globalThis[name];
    globalThis[name] = value;
    t.after(() => prior === undefined ? delete globalThis[name] : (globalThis[name] = prior));
  }
  function advance() {
    assert.equal(timers.size,1);
    const [id,{fn,ms}] = timers.entries().next().value;
    timers.delete(id);
    fn();
    return ms;
  }
  let prepared;
  const audio = {playing:true, primeStep(text) { prepared = text; }, cancelPrime() { prepared = null; }};
  const show = installFaders(audio, assert.fail, assert.fail, delta => String(delta));
  const song = performanceFor('v19/p:tri/A=chords:C;p:C4');
  show(song,song.parts[0]);
  const {lower, raise} = nodes;
  const mouse = {pointerType:'mouse'};
  lower.onpointerenter({pointerType:'touch'});
  assert.equal(timers.size,0);
  lower.onpointerenter(mouse);
  lower.onpointerleave();
  assert.equal(timers.size,0);
  lower.onpointerenter(mouse);
  assert.ok(advance() > 0);
  assert.equal(prepared,'-1');
  assert.ok(advance() <= 1800);
  assert.equal(prepared,null);
  raise.onpointerenter(mouse);
  advance();
  assert.equal(prepared,'1');
  handlers.get('blur')();
  assert.equal(prepared,null);
  assert.equal(timers.size,0);
  assert.equal(nodes.gain.textContent,'0 dB');
});

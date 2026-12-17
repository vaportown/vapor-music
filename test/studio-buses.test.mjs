// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {parseTrack} from '../track/parse.mjs';
import {describeBuses} from '../audio/describe.mjs';
import {spaces, busWords} from '../audio/fx.mjs';
import {listeningSet} from '../examples/listening.mjs';
import {applyBus, mixControls} from '../studio/buses.mjs';

const score = 'v19.Light/space=chamber.mod44/echo=8d.fb50.ping35/master=pump55/p:piano.rev60.dly48/A=chords:C;p:E4';
const controls = s => mixControls(parseTrack(s));
const knob = (s, word) => controls(s).find(k => k.word === word);
const buses = s => describeBuses(parseTrack(s));

test('mix controls write one shared setting and reset to the active preset', () => {
  const decay = knob(score,'space.decay');
  assert.equal(decay.start,spaces.chamber.decay);
  assert.equal(decay.override,false);
  assert.equal(applyBus(score,'space.decay',null),score);
  const wet = applyBus(score,'space.decay',37);
  assert.equal(knob(wet,'space.decay').start,37);
  assert.equal(knob(wet,'space.decay').override,true);
  assert.deepEqual(buses(wet),{...buses(score),space:{...buses(score).space,decay:37}});
  assert.deepEqual(parseTrack(wet).parts,parseTrack(score).parts);
  assert.equal(applyBus(wet,'space.decay',37),wet);
  assert.deepEqual(buses(applyBus(wet,'space.decay',null)),buses(score));
  assert.equal(knob(wet,'master.pump').start,55);
  assert.equal(knob(wet,'master.wide').start,100);
});

test('echo time, stereo width, and independent repeats leave each other in place', () => {
  const old = score.replace('8d.fb50.ping35','8d.fb50.4.ping49.ping1');
  assert.equal(knob(old,'echo.time').start,'4');
  assert.equal(knob(old,'echo.ping').start,100);
  const dotted = applyBus(old,'echo.time','8t');
  assert.deepEqual(buses(dotted).echo,{time:'8t',beats:1/3,fb:50,ping:1});
  assert.doesNotMatch(dotted,/8d|\.4\./);
  const straight = applyBus(dotted,'echo.ping',1);
  assert.match(straight,/ping0/);
  assert.equal(knob(straight,'echo.ping').start,1);
  assert.equal(knob(straight,'echo.time').start,'8t');
  assert.equal(buses(applyBus(straight,'echo.ping',29)).echo.ping,29);
  const timed = applyBus(straight,'echo.time',null);
  assert.equal(knob(timed,'echo.time').start,'8d');
  assert.equal(knob(timed,'echo.time').override,false);
  assert.equal(knob(applyBus(timed,'echo.ping',null),'echo.ping').start,100);
});

test('every mix slider writes a legal endpoint, rejects an invalid step, and allows reset', () => {
  const clean = 'v19.Dry/p:piano/A=chords:C;p:C4';
  const available = controls(clean);
  for (const [bus, names] of Object.entries(busWords)) {
    for (const name of names) assert.ok(available.some(k => k.word === bus + '.' + name), name);
  }
  for (const k of available) {
    const {word,min,max,choices} = k;
    const good = choices ? choices.map(([value]) => value) : [min,max];
    const bad = choices ? [0,'20','4.fb20'] : [min-1,max+1,.2,NaN,Infinity,'15',[min,max]];
    for (const n of good) {
      const value = applyBus(clean,word,n);
      assert.deepEqual(check(value).warnings,[],value);
      assert.equal(knob(value,word).start,n,word);
      assert.equal(knob(applyBus(value,word,null),word).override,false);
    }
    for (const n of bad) assert.throws(() => applyBus(clean,word,n),RangeError,word);
  }
  for (const word of ['constructor','space','master.type','echo.fx.fb','p.rev'])
    assert.throws(() => applyBus(score,word,21),RangeError);
});

test('no mix edit rewrites a scene or part in any of the listening scores', () => {
  for (const {a,title} of listeningSet) {
    const track = parseTrack(a);
    for (const word of ['echo.time','space.pre','master.pump','cloud.spread']) {
      const next = parseTrack(applyBus(a,word,word === 'echo.time' ? '8t' : 30));
      assert.deepEqual(next, {...track,[word.split('.')[0]]:next[word.split('.')[0]]}, title + ' ' + word);
    }
  }
});

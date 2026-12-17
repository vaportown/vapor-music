// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {readClip} from '../track/clips.mjs';
import {renderAll} from '../audio/mixer.mjs';
import {excerpt, performanceFor, replaceClip, selectedClip} from '../studio/core.mjs';
import {editorPerformance, roll, stepEdit} from '../studio/roll.mjs';

const song = 'v19.Hand/tempo=120/key=C/human=0/p:piano.strum0.gate100/A=chords:C,C;bars:2;p:';
const scope = {section: 0, part: 'p', start: 0, end: 2};
const marked = 'Kv087C4+e13v044E4+l09v108G4---,e21v001u2-v127G4-';
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);

test('explicit touch applies per finger, retaining its written grid and a complete sounding gate', () => {
  const score = song + marked;
  const p = performanceFor(score);
  const strikes = p.events.map(e => [e.pitch, e.beat, Math.round(e.vel * 127), Math.round(1000 * e.t)]);
  assert.deepEqual(strikes, [[60,0,87,0],[64,0,44,0],[67,0,108,9],[74,4,1,1979],[67,6,127,3000]]);
  assert.deepEqual(p.events.map(e => e.d), [2,2,2,1,1]);
  const cut = performanceFor(excerpt(score, {start: 1, end: 2}));
  assert.equal(cut.events.length, 2);
  assert.equal(cut.events[0].t, 0);
  assert.equal(cut.events[0].vel, 1 / 127);
  const scaled = performanceFor(score.replace('strum0','strum0.vel80').replace('bars:2','energy:80;bars:2'));
  close(scaled.events[2].vel, 108 / 127 * .8 * .91);
});

test('stage one late finger, change its pitch, and reset it without rewriting other notes', () => {
  const change = (clip, pitch, action, value) => {
    const p = editorPerformance(song + clip);
    const note = roll(p, scope).find(n => n.event.pitch === pitch);
    return stepEdit(clip, note, action, value);
  };
  let clip = change('Ka1+g3+q5---,x---', 64, 'velocity', 76);
  assert.equal(clip, 'Ka1+v0763+q5---,x---');
  clip = change(clip, 64, 'offset', -26);
  clip = change(clip, 64, 'pitch', 63);
  assert.equal(clip, 'Ka1+v076e26Eb4+q5---,x---');
  clip = change(clip, 63, 'offset', 4);
  assert.equal(clip, 'Ka1+v076l04Eb4+q5---,x---');
  clip = change(clip, 63, 'velocity', null);
  assert.equal(change(clip, 63, 'offset', 0), 'Ka1+Eb4+q5---,x---');
});

test('a note can anticipate a bar while adjacent human timing stays identical', () => {
  const source = song.replace('human=0', 'human=44') + 'C4-..,E4-..';
  const target = {...scope, start: 1};
  const update = replaceClip(source, {...target, clip: 'v064e37E4-..'});
  const [a,b] = performanceFor(source).events;
  const p = performanceFor(update);
  assert.deepEqual(p.events[0], a);
  close(p.events[1].t, b.t - .037);
  assert.equal(p.events[1].d, b.d);
  assert.equal(selectedClip(p, target), 'v064e37E4-..');
});

test('neighboring MIDI velocities do not collide in the audio cache', () => {
  const cache = new Map();
  const render = n => renderAll(performanceFor(song + 'v0' + n + 'D4-..,.'), {rate:12000, cache});
  const first = render(71);
  const next = render(72);
  assert.notDeepEqual(next.left, first.left);
  assert.deepEqual(render(71).left, first.left);
  assert.equal(cache.size, 2);
});

test('bad, duplicate, and contradictory marks give a diagnostic without confusing the octave', () => {
  const note = readClip('Kqv041e02u3').bars[0][0].notes[0];
  assert.deepEqual([note.short, note.octave, note.degree, note.velocity, note.offset], [true,1,3,41,-2]);
  for (const text of ['v000D4','v128G4','v77E4','v001v0021','e8C4','l99e01D4','av0813','v081g3']) {
    assert.ok(check(song + text + ',C4').warnings.some(w => /velocity|timing/i.test(w)), text);
  }
});

test('a portamento keeps its source until the next finger lands, including two touch offsets', () => {
  const play = clip => performanceFor(song.replace('gate100', 'gate50') + clip + ',.').events;
  const [source, destination] = play('Kl21C4e12pD4..');
  close(source.t, .021);
  close(destination.t, .488);
  close(source.t + source.d, destination.t);
  assert.equal(destination.glideFrom, 60);
  close(destination.d, .25);
  const notes = play('KC4+G4-pA4.');
  close(notes[0].d, .5);
  close(notes[1].d, 1);
  assert.equal(notes[2].glideFrom, 67);
  const [rest, fromRest] = play('KC4.pD4.');
  close(rest.d, .25);
  assert.equal(fromRest.glideFrom, 60);
  close(play('KqC4pD4..')[0].d, .225);
  close(play('KC4D4..')[0].d, .25);
  const [before, after] = performanceFor(song.replace('gate100', 'gate50').replace('human=0','human=62') + 'K...G3,pC4---').events;
  close(before.t + before.d, after.t);
});


test('a partial edit cannot lengthen a slide source across its left edge', () => {
  const score = song.replace('gate100', 'gate50') + 'K...G3,C4---';
  const edit = {section: 0, part: 'p', start: 1, end: 2, clip: 'KpC4---'};
  assert.throws(() => replaceClip(score, edit), /a held note outside the selection in bar 1/);
  const next = replaceClip(score, {...edit, start: 0, clip: 'K...G3,pC4---'});
  const [source, destination] = performanceFor(next).events;
  close(source.t + source.d, destination.t);
});

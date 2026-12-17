// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {compose, composeFromPlan} from '../compose/index.mjs';
import {check} from '../check.mjs';
import {perform} from '../track/perform.mjs';
import {parseTrack} from '../track/parse.mjs';

const periodStyles = ['baroque', 'classical', 'romantic', 'impressionist', 'renaissance', 'process'];
const mood = {energy: 0, valence: 0, space: 0, density: 0, complexity: 0, warmth: 0};
const plan = (extra) => ({title: 'Test', styles: [{style: 'baroque', weight: 1}], mood, tempo: 80, tonic: 'C', mode: 'minor', meter: '4/4', texture: 'contrapuntal', ...extra});
const performed = text => perform(parseTrack(text));
const notesOf = (performance, id) => performance.events.filter(e => e.lane === undefined && performance.parts[e.part].id === id).sort((a, b) => a.beat - b.beat);

test('a numbered scene keeps its music when the same name occurs later', () => {
  const section = (name, role) => ({name, role, bars: 2, play: ['comp']});
  const write = sections => composeFromPlan(plan({
    band: [{role:'bass',instrument:'sub'}, {role:'comp',instrument:'upright'}], sections,
  }), {seed:15}).text;
  const start = [section('A2','intro'), section('A','verse')];
  const opening = performed(write(start));
  const more = performed(write([...start, {...section('A','chorus'), play:['comp','bass']},
    section('A3','verse'), section('A','chorus')]));
  assert.deepEqual(more.sections.map(s => s.name), ['A2', 'A', 'A3', 'A32', 'A4']);
  const notes = p => p.events.filter(e => e.section === 0).map(e => [p.parts[e.part].id, e.t, e.pitch, e.vel, e.d]);
  assert.deepEqual(notes(more), notes(opening));
});

test('every concert style writes clean, repeatable scores', () => {
  for (const style of periodStyles) for (let seed = 1; seed <= 10; seed++) {
    const a = compose({style, seed}).text;
    assert.equal(compose({style, seed}).text, a, style + ' ' + seed + ' is deterministic');
    const {warnings, performance} = check(a);
    assert.deepEqual(warnings, [], style + ' ' + seed);
    assert.ok(!performance.events.some(e => e.lane !== undefined), style + ' has no drums by default');
  }
});

test('a fugue exposition brings its voices in one by one, the answer a fifth above the subject', () => {
  const piece = composeFromPlan(plan({
    band: [{role: 'lead', instrument: 'violin'}, {role: 'voice2', instrument: 'viola'}, {role: 'bass', instrument: 'cello'}],
    sections: [{role: 'exposition', bars: 8, energy: .5, play: ['lead', 'voice2', 'bass'], devices: ['fugue-exposition']}]
  }));
  const performance = performed(piece.text);
  const ids = piece.plan.band.map(s => s.id);
  const [lead, alto, bass] = ['lead', 'voice', 'bass'].map(role => notesOf(performance, piece.plan.band.find(s => s.role === role).id));
  assert.ok(ids.length === 3 && lead.length && alto.length && bass.length);
  // Staggered entries: the middle voice alone, then the top, then the bass, two bars apart.
  assert.equal(alto[0].beat, 0);
  assert.equal(lead[0].beat, 8);
  assert.equal(bass[0].beat, 16);
  // The answer is the subject a fifth higher, note for note and in the same rhythm (the first note may be tonal).
  const subject = alto.filter(n => n.beat < 8), answer = lead.filter(n => n.beat < 16);
  assert.equal(answer.length, subject.length);
  for (let i = 1; i < subject.length; i++) {
    assert.equal(answer[i].beat - 8, subject[i].beat);
    assert.equal(((answer[i].pitch - subject[i].pitch) % 12 + 12) % 12, 7, 'note ' + i + ' of the answer');
  }
  // The third entry is the subject again, an octave or two down.
  const third = bass.filter(n => n.beat < 24);
  for (let i = 0; i < subject.length; i++) assert.equal(((subject[i].pitch - third[i].pitch) % 12 + 12) % 12, 0);
});

test('a chorale moves its outer voices without parallel fifths or octaves', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const piece = composeFromPlan(plan({
      styles: [{style: 'renaissance', weight: 1}], mode: seed % 2 ? 'major' : 'minor', tonic: ['C', 'G', 'D', 'F', 'A', 'E'][seed - 1],
      band: [{role: 'lead', instrument: 'choir'}, {role: 'voice2', instrument: 'choir'}, {role: 'voice3', instrument: 'choir'}, {role: 'bass', instrument: 'choir'}],
      sections: [{role: 'theme', bars: 8, energy: .5, play: ['lead', 'voice2', 'voice3', 'bass'], devices: ['chorale']}]
    }), {seed});
    const performance = performed(piece.text);
    const soprano = notesOf(performance, 'lead'), bass = notesOf(performance, 'bass');
    assert.ok(soprano.length >= 8 && bass.length >= 8);
    const at = (line, beat) => line.filter(n => n.beat <= beat + 1e-6).at(-1)?.pitch;
    const onsets = [...new Set([...soprano, ...bass].map(n => n.beat))].sort((a, b) => a - b);
    for (let i = 1; i < onsets.length; i++) {
      const [s0, b0, s1, b1] = [at(soprano, onsets[i - 1]), at(bass, onsets[i - 1]), at(soprano, onsets[i]), at(bass, onsets[i])];
      if (s0 === s1 || b0 === b1 || Math.sign(s1 - s0) !== Math.sign(b1 - b0)) continue;
      const before = (s0 - b0) % 12, after = (s1 - b1) % 12;
      assert.ok(!(before === after && (after === 0 || after === 7)), 'parallel ' + (after ? 'fifths' : 'octaves') + ' at beat ' + onsets[i] + ', seed ' + seed);
    }
    // Every voice stays in its own register: soprano over alto over tenor over bass.
    const mean = id => { const n = notesOf(performance, id); return n.reduce((a, e) => a + e.pitch, 0) / n.length; };
    assert.ok(mean('lead') > mean('v2') && mean('v2') > mean('v3') && mean('v3') > mean('bass'));
  }
});

test('pieces in three and in six perform with bars of the right length', () => {
  for (const [meter, beats] of [['3/4', 3], ['6/8', 3], ['2/4', 2], ['12/8', 6]]) {
    const piece = composeFromPlan(plan({
      styles: [{style: 'classical', weight: 1}], meter, mode: 'major',
      band: [{role: 'lead', instrument: 'flute'}, {role: 'arp', instrument: 'piano'}, {role: 'bass', instrument: 'cello'}, {role: 'drums', instrument: 'kit'}],
      sections: [{role: 'theme', bars: 8, energy: .6, play: ['lead', 'arp', 'bass', 'drums']}, {role: 'coda', bars: 4, energy: .4, play: ['lead', 'arp', 'bass']}]
    }));
    assert.match(piece.text, new RegExp('/meter=' + meter.replace('/', '\\.') + '/'));
    const {warnings, performance} = check(piece.text);
    assert.deepEqual(warnings, [], meter);
    for (const section of performance.sections) {
      assert.equal(section.beatsPerBar, beats, meter);
      assert.equal(section.startBeat % beats, 0);
    }
    assert.equal(performance.beats, 12 * beats);
    // The drums play the meter: a kick on each downbeat and nowhere else.
    const kicks = performance.events.filter(e => e.lane === 'k').map(e => e.beat);
    assert.ok(kicks.length >= 8 && kicks.every(b => Math.abs(b / beats - Math.round(b / beats)) < 1e-6 || (beats === 6 && b % 3 === 0)), meter + ' kicks');
  }
  // A minuet is in three without being asked.
  const minuets = Array.from({length: 12}, (_, i) => compose({style: 'classical', seed: i + 1})).filter(p => p.plan.form.includes('Minuet'));
  assert.ok(minuets.length && minuets.every(p => /\/meter=3\.4\//.test(p.text)));
});

test('the devices of a plan each change what is written', () => {
  const band = [{role: 'lead', instrument: 'violin'}, {role: 'counter', instrument: 'viola'}, {role: 'bass', instrument: 'cello'}, {role: 'arp', instrument: 'harpsi'}, {role: 'pad', instrument: 'strings'}];
  const base = {role: 'theme', bars: 8, energy: .6, play: ['lead', 'counter', 'bass', 'arp', 'pad'], lead: 'state'};
  const plain = composeFromPlan(plan({band, sections: [{...base}]})).text;
  for (const device of ['imitation', 'canon', 'stretto', 'inversion', 'augmentation', 'diminution', 'contrary-motion', 'countersubject', 'ground-bass',
    'pedal-point', 'suspensions', 'walking-bass', 'hocket', 'call-response', 'unison', 'octave-doubling', 'ostinato', 'drone', 'stop-time', 'swell', 'solo-break']) {
    const text = composeFromPlan(plan({band, sections: [{...base, devices: [device]}]})).text;
    assert.notEqual(text, plain, device);
    assert.deepEqual(check(text).warnings, [], device);
  }
});

test('extra voices sing their own lines in their own registers', () => {
  const piece = composeFromPlan(plan({
    styles: [{style: 'lofi', weight: 1}], mode: 'major',
    band: [{role: 'lead', instrument: 'flute'}, {role: 'voice2', instrument: 'clarinet'}, {role: 'voice3', instrument: 'bassoon'}, {role: 'comp', instrument: 'epiano'}],
    sections: [{role: 'verse', bars: 8, energy: .5, play: ['lead', 'voice2', 'voice3', 'comp'], lead: 'state'}]
  }));
  const performance = performed(piece.text);
  const mean = id => { const n = notesOf(performance, id); assert.ok(n.length > 4, id + ' plays'); return n.reduce((a, e) => a + e.pitch, 0) / n.length; };
  assert.ok(mean('lead') > mean('v2') && mean('v2') > mean('v3'));
});

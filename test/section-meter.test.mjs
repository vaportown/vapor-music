// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../check.mjs';
import {analyzeScore, completeScore} from '../track/language.mjs';
import {formatTrack, parseTrack, sceneChanges} from '../track/index.mjs';
import {djContext, planTransition} from '../track/dj.mjs';
import {parseSet} from '../compose/set.mjs';
import {clipFor, excerpt, performanceFor, replaceClip} from '../studio/core.mjs';
import {editorPerformance, roll} from '../studio/roll.mjs';
import {createBrief} from '../studio/project.mjs';
import {timeline} from '../studio/transport.mjs';
import {writtenPosition} from '../studio/live-score.mjs';

const song = 'v19.Courtyard/tempo=120/meter=10.8/human=0/meter:piano.gate100/d:brushes'
  + '/A=chords:Dm,C;meter:D4E4F4G4A4,Bb4A4G4E4D4;d.rd:x....x.x..'
  + '/B=bars.meter:6.8;chords:Dm.A7,Dm;tempo:90;tempo.rubato:-9_4_-12_11_0;meter:D4E4F4G4A4Bb4,C5A4F4D4--;d.rd:x..x..'
  + '/C=B;bars:1;meter:D5-----'
  + '/D=C;bars.meter:.;tempo:.;tempo.rubato:.;meter:F4---G4----;d.rd:x....x.x..'
  + '/form=A.B.C.D.B.A';
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);

test('a scene changes the meter without reserving a part name or stretching the next refrain', () => {
  const {warnings, performance: p} = check(song);
  assert.deepEqual(warnings, []);
  assert.deepEqual(p.sections.map(s => s.meter), [[10,8],[6,8],[6,8],[10,8],[6,8],[10,8]]);
  assert.deepEqual(p.sections.map(s => s.startBeat), [0,10,16,19,24,30]);
  assert.deepEqual(p.sections.map(s => s.start), [0,5,9,11,13.5,17.5]);
  assert.equal(p.beats, 40);
  close(p.seconds, 22.5);
  const t = timeline(p);
  assert.deepEqual(t.starts, [0,2.5,5,7,9,11,13.5,15.5,17.5,20,22.5]);
  const second = p.events.find(e => e.section === 1 && e.pitch === 64);
  close(second.t, 5 + 1/3 - .009);
  for (const [time, bar, beat] of [[4.99,1,10], [second.t,2,2], [6.99,2,6], [9,4,1], [13.49,5,10], [13.5,6,1]]) {
    assert.equal(t.beatAt(time), beat);
    assert.equal(writtenPosition(p, time).beat, beat);
    assert.equal(writtenPosition(p, time).bar, bar);
  }
  assert.equal(performanceFor(formatTrack(parseTrack(song))).seconds, p.seconds);
});

test('beats identify the same notes in the roll, the selection, a reply, and a cut across both changes', async () => {
  const p = editorPerformance(song);
  const scope = {part: 'meter', section: 4, start: 7, end: 8};
  const notes = roll(p, scope);
  assert.deepEqual(notes.map(n => n.event.beat), [27,27.5,28,28.5]);
  const brief = await createBrief(song, scope, 'Hold D.');
  assert.deepEqual(brief.meter, [6,8]);
  assert.deepEqual(brief.beatOffsetsMs, [[0,-9,4,-12,11,0]]);
  const edit = replaceClip(song, {...scope, clip: 'C5A4F4E4D4-'});
  assert.equal(clipFor(edit, scope), 'C5A4F4E4D4-');
  assert.equal(clipFor(edit, {...scope,section:1,start:3,end:4}), 'C5A4F4D4--');
  const cut = performanceFor(excerpt(song, {start:1, end:7}));
  close(cut.seconds, 13);
  const before = p.events.filter(e => e.beat >= 5 && e.beat < 27);
  assert.equal(before.length, cut.events.length);
  for (const [i, event] of cut.events.entries()) {
    assert.equal(event.pitch, before[i].pitch);
    close(event.beat, before[i].beat - 5);
    close(event.t, before[i].t - 2.5);
    close(event.d, before[i].d);
  }
});

test('the deck matches signatures at the cue even when quarter counts coincide', () => {
  const score = (meter, local) => 'v19.Pulse/tempo=120/human=0/meter=' + meter +
    '/p:piano/A=bars:8;bars.meter:' + local + ';chords:C;p:C4E4G4';
  const six = score('4.4','6.8'), outgoing = performanceFor(six);
  assert.deepEqual(djContext(song, performanceFor(song), 9).meter, [6,8]);
  assert.deepEqual(djContext(song, performanceFor(song), 11).meter, [10,8]);
  const plan = (meter, local) => planTransition(outgoing, performanceFor(score(meter,local)), {at:0,leadSeconds:1});
  assert.notEqual(plan('4.4','3.4').strategy, 'blend');
  assert.equal(plan('3.4','6.8').strategy, 'blend');
  const original = parseSet(JSON.stringify({setId:'manual', revision:1, tracks:[{score:six}]}),'manual');
  assert.deepEqual(original.tracks[0].meter, [6,8]);
});

test('a misspelled scene meter has a local diagnostic and a correction leaves earlier parts intact', () => {
  const old = 'v19.Test/meter:piano/A=chords:C;meter:C4';
  assert.deepEqual(check(old).warnings, []);
  for (const value of ['0.4', '1.3', '6', '25.16', '3.8.4', '-2.4']) {
    const score = old + ';bars.meter:' + value;
    const {diagnostics} = analyzeScore(score);
    assert.equal(diagnostics.length, 1);
    assert.match(diagnostics[0].message, /meter/);
    assert.ok(score.slice(diagnostics[0].from, diagnostics[0].to).includes(value));
    assert.throws(() => performanceFor(score), /meter/);
  }
  const prompt = old + ';bars';
  assert.ok(completeScore(prompt, prompt.length).options.some(o => o.label === 'bars.meter'));
  const track = parseTrack(song);
  for (const [from, to, signature] of [['A','B','6/8'], ['C','D','10/8']])
    assert.ok(sceneChanges(track, from, to).some(v => v.kind === 'meter' && v.text.includes(signature)));
});

test('the fourth khana leaves ten, dances in six, and resolves to the same taslim', async () => {
  const {generate} = await import('../compose/generate.mjs');
  const {listeningSet} = await import('../examples/listening.mjs');
  const song = listeningSet.find(s => s.source.style === 'samai');
  for (const source of [generate({style:'samai', seed:29}), song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(source);
    assert.deepEqual(p.sections.map(s => s.meter.join('/')),
      ['10/8','10/8','10/8','10/8','10/8','10/8','6/8','10/8']);
    const first = (index, lane) => {
      const s = p.sections[index];
      return p.events.filter(e => e.section === index && e.lane === lane && e.beat < s.startBeat + s.beatsPerBar)
        .map(e => (e.beat - s.startBeat) * 2 + 1);
    };
    assert.deepEqual(first(0,'lt'), [1,6,7]);
    assert.deepEqual(first(0,'ht'), [4,8]);
    assert.deepEqual(first(6,'lt'), [1,4]);
    assert.deepEqual(first(6,'ht'), [2,3,5]);
    assert.deepEqual(first(7,'lt'), [1,6,7]);
    const refrain = i => clipFor(source, {part:'oud', section:i});
    assert.deepEqual([3,5,7].map(refrain), Array(3).fill(refrain(1)));
  }
});

test('the DJ and score agree on a chord anticipated by the performers, while the editor keeps its written beat', async () => {
  // Beat four in bar one of B is twelve milliseconds early.
  const p = performanceFor(song);
  const time = 5.995, chord = p.sections[1].chords[1];
  assert.equal(writtenPosition(p, time).chord.symbol, 'A7');
  assert.equal(djContext(song, p, time).chord, 'A7');
  close(chord.start, 5.988);
  const brief = await createBrief(song, {part:'meter', section:1}, 'Lean into the new chord.');
  close(brief.chords[1].beat, 1.5);
});

test('a two-bar pan reaches the centre on the downbeat after a change from ten to six', async () => {
  const {createInserts} = await import('../audio/fx.mjs');
  const ctx = {bar:2, beat:10, beatsPerBar:3, beatStep:.001};
  const L = new Float32Array(2).fill(1), R = L.slice();
  createInserts(8000).process(L, R, 2, name => name === 'apan' && [100,2], ctx);
  close(L[0], 1);
  close(R[0], 1);
  assert.ok(R[1] > L[1]);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack} from '../track/parse.mjs';
import {instrument, instruments} from '../track/catalog.mjs';
import {performanceFor} from '../studio/core.mjs';
import {check} from '../check.mjs';
import {demos} from '../studio/demos.mjs';
import {
  barTime, editLabel, keepList, tempoChars, tempoRefusal, instrumentChoices, setInstrument, setTempo, tempoHint, tempoSpot, tempoView,
} from '../studio/score-edit.mjs';

const one = 'v19.One/tempo=96/key=Am/keys:piano.rev20/d:kit/A=chords:Am,F;keys:A3...;d.k:x...';
const several = 'v19.Two/t=100/keys:piano/A=chords:C;keys:C4.../B=A;tempo:140/C=B/D=C;t:./form=A.B.C.D';
const others = (a, b) => {
  const x = parseTrack(a), y = parseTrack(b);
  delete x.tempo;
  delete y.tempo;
  assert.deepEqual(x, y);
};

test('a tempo edit rewrites only the tempo setting and keeps the bounds of the language', () => {
  const next = setTempo(one, 120);
  assert.equal(next, one.replace('tempo=96', 'tempo=120'));
  assert.equal(parseTrack(next).tempo, 120);
  assert.equal(setTempo(several, 97.5), several.replace('t=100', 't=97.5'));
  assert.equal(setTempo(one, '20').split('/')[1], 'tempo=20');
  assert.equal(setTempo(one, 300).split('/')[1], 'tempo=300');
  for (const bad of [19, 301, 0, -4, NaN, '', 'fast', Infinity, null])
    assert.throws(() => setTempo(one, bad), /Tempo runs from 20 to 300/, String(bad));
  // A score at the default tempo writes none.
  const bare = 'v19.Bare/keys:piano/A=chords:C;keys:C4...';
  assert.equal(setTempo(bare, 84), 'v19.Bare/tempo=84/keys:piano/A=chords:C;keys:C4...');
  assert.equal(setTempo(bare, 100), bare);
  // When the setting is written twice the reader takes the later one.
  const twice = setTempo('v19.T/tempo=90/keys:piano/tempo=110/A=chords:C', 72);
  assert.equal(parseTrack(twice).tempo, 72);
  for (const demo of demos.slice(0, 12)) {
    const edited = setTempo(demo.a, 133);
    assert.equal(parseTrack(edited).tempo, 133, demo.a.slice(0, 30));
    others(demo.a, edited);
  }
});

test('the tempo shown is editable only where the scene follows the tempo of the score', () => {
  const p = performanceFor(one);
  assert.deepEqual(tempoView(p, 'A'), {bpm: 96, own: false, others: 0});
  const q = performanceFor(several);
  assert.deepEqual(tempoView(q, 'A'), {bpm: 100, own: false, others: 2});
  assert.deepEqual(tempoView(q, 'B'), {bpm: 140, own: true, others: 2});
  // C is built on B and keeps its tempo. D hands it back to the score.
  assert.deepEqual(tempoView(q, 'C'), {bpm: 140, own: true, others: 2});
  assert.deepEqual(tempoView(q, 'D'), {bpm: 100, own: false, others: 2});
  // The rule agrees with the performer: a scene follows the score exactly
  // when a new score tempo moves it. A faster tempo keeps the piece under
  // the four minutes a project may last.
  for (const demo of demos) {
    const before = performanceFor(demo.a), after = performanceFor(setTempo(demo.a, before.track.tempo + 7));
    for (const [i, section] of before.sections.entries())
      assert.equal(tempoView(before, section.name).own, after.sections[i].tempo === section.tempo,
        before.track.title + ' ' + section.name);
  }
});

test('the tempo control says which tempo it sets', () => {
  assert.equal(tempoHint({own: false, others: 0}, 'A'), 'Tempo, 20 to 300. Enter sets it for every take');
  assert.equal(tempoHint({own: false, others: 1}, 'A'), 'Tempo of the score, 20 to 300. 1 scene keeps its own');
  assert.equal(tempoHint({own: false, others: 3}, 'A'), 'Tempo of the score, 20 to 300. 3 scenes keep their own');
  assert.equal(tempoHint({own: true, others: 3}, 'Outro'), 'Outro sets its own tempo. Edit it in the score');
});

test('the score editor opens at the tempo a scene plays', () => {
  const at = (score, scene) => {
    const {start, end} = tempoSpot(score, scene);
    return [score.slice(0, start).split('/').length, score.slice(start, end)];
  };
  assert.deepEqual(at(one, 'A'), [2, '96']);
  assert.deepEqual(at(several, 'B'), [5, '140']);
  assert.deepEqual(at(several, 'C'), [5, '140']);
  assert.deepEqual(at(several, 'D'), [2, '100']);
  assert.deepEqual(tempoSpot('v19.Bare/keys:piano/A=chords:C', 'A'), {start: 0, end: 0});
  assert.deepEqual(tempoSpot('not a score', 'A'), {start: 0, end: 0});
});

test('an instrument edit rewrites one word of the part line and stays within the kind', () => {
  const next = setInstrument(one, 'keys', 'epiano');
  assert.equal(next, one.replace('keys:piano.rev20', 'keys:epiano.rev20'));
  assert.equal(setInstrument(one, 'd', 'k909'), one.replace('d:kit', 'd:k909'));
  assert.equal(setInstrument(one, 'keys', 'piano'), one);
  assert.throws(() => setInstrument(one, 'keys', 'kit'), /Choose an instrument of the same kind/);
  assert.throws(() => setInstrument(one, 'd', 'piano'), /Choose an instrument of the same kind/);
  assert.throws(() => setInstrument(one, 'keys', 'nothing'), /Choose an instrument of the same kind/);
  assert.throws(() => setInstrument(one, 'bass', 'sub'), /has no part named bass/);
  // An older name on the part line is replaced too.
  assert.equal(setInstrument('v19.R/keys:rhodes.cho30/A=chords:C', 'keys', 'organ'), 'v19.R/keys:organ.cho30/A=chords:C');
  for (const demo of demos.slice(0, 12)) {
    const track = parseTrack(demo.a);
    for (const part of track.parts) {
      const current = instrument(part.inst);
      const other = instruments.find(v => v.kind === current.kind && v.id !== current.id);
      const edited = parseTrack(setInstrument(demo.a, part.id, other.id));
      assert.equal(edited.parts.find(v => v.id === part.id).inst, other.id);
      edited.parts.find(v => v.id === part.id).inst = part.inst;
      assert.deepEqual(edited, track);
    }
  }
});

test('the picker lists the instruments of the same kind that take the words of the part', () => {
  const ids = groups => groups.flatMap(g => g.options.map(v => v.id));
  // A part with no sound words of its own can become any instrument of its kind.
  const bare = 'v19.P/keys:piano/d:kit/A=chords:C;keys:C4...;d.k:x...';
  const pitched = instrumentChoices(bare, 'keys');
  assert.deepEqual(ids(pitched), instruments.filter(v => v.kind === 'pitched').map(v => v.id)
    .sort((a, b) => ids(pitched).indexOf(a) - ids(pitched).indexOf(b)));
  assert.equal(ids(pitched).length, instruments.filter(v => v.kind === 'pitched').length);
  assert.equal(pitched[0].family, 'Keys');
  assert.deepEqual(pitched[0].options[0], {id: 'piano', name: 'Grand piano'});
  assert.deepEqual(ids(instrumentChoices(bare, 'd')), instruments.filter(v => v.kind === 'kit').map(v => v.id));
  assert.deepEqual(instrumentChoices(bare, 'nobody'), []);
  // A pedal belongs to the two pianos, and a filter sweep to a synthesizer.
  assert.deepEqual(ids(instrumentChoices('v19.P/keys:piano/A=chords:C;keys:C4...;keys.pedal:9900', 'keys')), ['piano', 'upright']);
  const synth = ids(instrumentChoices('v19.P/b:moog.cut40/A=chords:C;b:C2...', 'b'));
  assert.ok(synth.includes('moog') && !synth.includes('piano') && synth.length > 1, synth.join(' '));
  // Every choice offered opens in the editor, and the current one is among them.
  for (const demo of demos.slice(0, 6)) {
    for (const part of parseTrack(demo.a).parts) {
      const offered = ids(instrumentChoices(demo.a, part.id));
      assert.ok(offered.includes(instrument(part.inst).id), part.id);
      for (const id of [offered[0], offered.at(-1), offered[offered.length >> 1]])
        assert.deepEqual(check(setInstrument(demo.a, part.id, id)).warnings, [], part.id + ' as ' + id);
    }
  }
});

test('a bar keeps its place when the tempo moves the clock', () => {
  const starts = [0, 2, 4, 7];
  assert.equal(barTime(starts, 0), 0);
  assert.equal(barTime(starts, 1.5), 3);
  assert.equal(barTime(starts, 2.5), 5.5);
  assert.equal(barTime(starts, 3), 7);
  assert.equal(barTime(starts, 9), 7);
  assert.equal(barTime(starts, -1), 0);
});

test('undo names a tempo or instrument edit', () => {
  assert.equal(editLabel('take'), ' take edit');
  assert.equal(editLabel('score'), ' score edit');
  assert.equal(editLabel('score', 'tempo'), ' tempo change');
  assert.equal(editLabel('score', 'instrument'), ' instrument change');
  assert.equal(editLabel(null), '');
});

test('a saved project remembers which edits were tempo and instrument changes', async () => {
  const {commit, documentFor, restore} = await import('../studio/workspace.mjs');
  const {openProject} = await import('../studio/project.mjs');
  const book = documentFor([openProject(one)]);
  commit(book, openProject(setTempo(one, 120)), 'tempo');
  commit(book, openProject(setInstrument(setTempo(one, 120), 'keys', 'organ')), 'instrument');
  commit(book, openProject(setTempo(one, 90)));
  commit(book, openProject(setTempo(one, 91)), 'anything');
  assert.deepEqual(book.history.map(page => page.edit), [undefined, 'tempo', 'instrument', undefined, undefined]);
  const saved = JSON.parse(JSON.stringify(book));
  saved.history[0].edit = 'made up';
  assert.deepEqual(restore(JSON.stringify(saved)).history.map(page => page.edit),
    [undefined, 'tempo', 'instrument', undefined, undefined]);
});

test('a refused tempo is explained in terms of the score', () => {
  assert.deepEqual(tempoRefusal('Tempo runs from 20 to 300', 999, 96), {text: 'Tempo runs from 20 to 300', score: false});
  assert.deepEqual(tempoRefusal('Use a score with music, up to four minutes, 128 scenes, and 20,000 notes', 30, 96),
    {text: 'At 30 bpm the score runs past four minutes', score: false});
  const rubato = 'Scene Touch: tempo.rubato needs a millisecond offset for every beat after the downbeat, up to 120 ms or one sixth of a beat';
  assert.deepEqual(tempoRefusal(rubato, 100, 48),
    {text: 'Touch has beat timing written for 48 bpm. Change both in the score.', score: true});
  assert.deepEqual(tempoRefusal('pad: some other word', 100, 48),
    {text: 'This score has timing written for 48 bpm. Change both in the score.', score: true});
  // Every demo that refuses a tempo in range gets one of these sentences.
  const read = score => performanceFor(score);
  for (const demo of demos)
    for (const bpm of [100, 300]) {
      let message = '';
      try {
        const {warnings} = check(setTempo(demo.a, bpm));
        message = warnings[0] ?? '';
        if (!message) read(setTempo(demo.a, bpm));
      } catch (error) {
        message = error.message;
      }
      if (message) assert.doesNotMatch(tempoRefusal(message, bpm, 90).text, /rubato|millisecond|Scene /, demo.a.slice(0, 24));
    }
});

test('the tempo field is as wide as its number', () => {
  assert.equal(tempoChars(96), 3);
  assert.equal(tempoChars(120), 3);
  assert.equal(tempoChars('97.5'), 4);
  assert.equal(tempoChars(121.25), 6);
  assert.equal(tempoChars(''), 3);
  assert.equal(tempoChars('1234567890123'), 8);
});

test('the instrument list is rebuilt for another part even while it has focus', () => {
  const shown = {part: 'lead', score: 'v19.A'};
  assert.equal(keepList(shown, {part: 'lead', score: 'v19.A'}, false), true);
  assert.equal(keepList(shown, {part: 'lead', score: 'v19.A'}, true), true);
  // The person is choosing: the list stays while the score moves under it.
  assert.equal(keepList(shown, {part: 'lead', score: 'v19.B'}, true), true);
  assert.equal(keepList(shown, {part: 'lead', score: 'v19.B'}, false), false);
  assert.equal(keepList(shown, {part: 'bass', score: 'v19.A'}, true), false);
  assert.equal(keepList(shown, {part: 'bass', score: 'v19.A'}, false), false);
  assert.equal(keepList({}, {part: 'lead', score: 'v19.A'}, true), false);
});

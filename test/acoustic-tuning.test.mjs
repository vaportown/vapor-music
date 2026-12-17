// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {check} from '../check.mjs';
import {formatTrack, trackMidi} from '../track/index.mjs';
import {analyzeScore} from '../track/language.mjs';
import {renderAll, renderStems, shapePatch, renderNote, shaperChanges} from '../audio/index.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';
import {createSamplePack, takeHash} from '../samples/index.mjs';
import {createVoiceBank} from '../voice/bank.mjs';
import {bank} from './voice-fixture.mjs';

const major = '0_0_0_0_-14_0_0_2_0_0_0_0';
const zero = Array(12).fill(0).join('_');
const settings = name => name + ':sine.reg66.vib0.rev0.dly0.hp0.comp0.pan0';
const score = 'v19.Tones/key=D/tempo=180/human=0/auto=off/' + settings('a') + '/' + settings('b')
  + '/A=chords:D;a:K3---;b:K3---/B=A;key:F;chords:F/C=B/D=C/form=A.B.C.D';
const rate = 12000, options = {rate, tail: 0};
function interval(channel, event) {
  const start = Math.round((event.t + .2) * rate), end = start + Math.round(.5 * rate);
  let first, last, cycles = -1;
  for (let i = start; i < end; i++) {
    if (channel[i] <= 0 && channel[i + 1] > 0) {
      last = i - channel[i] / (channel[i + 1] - channel[i]);
      first ??= last;
      cycles++;
    }
  }
  return 1200 * Math.log2(cycles * rate / (last - first) / midiHz(event.pitch));
}

test('a part follows each tonic, a scene overrides or restores it, and MIDI remains integral', () => {
  const text = score.replace('/b:', '.tune=' + major + '/b:')
    .replace('/C=B/D=C', '/C=B;a.tune:' + zero + '/D=C;a.tune:.');
  const {performance, warnings, track} = check(text);
  assert.deepEqual(warnings, []);
  assert.deepEqual(check(formatTrack(track)).track.parts, track.parts);
  const ordinary = check(score).performance, cache = new Map();
  const original = renderAll(ordinary, {...options, cache});
  const tuned = renderStems(performance, {...options, cache});
  for (const [id, offsets] of [['a', [-14, -14, 0, -14]], ['b', [0, 0, 0, 0]]]) {
    const channel = tuned.stems.get(id).left;
    for (const event of performance.events.filter(e => performance.parts[e.part].id === id)) {
      const cents = interval(channel, event);
      assert.ok(Math.abs(cents - offsets[event.section]) < .02, id + ' in ' + event.section + ' measured ' + cents);
    }
  }
  assert.deepEqual(performance.events, ordinary.events);
  assert.deepEqual(trackMidi(performance), trackMidi(ordinary));
  assert.ok(isDeepStrictEqual(renderAll(performance, {...options, cache}).left, renderAll(performance, options).left));
  assert.ok(isDeepStrictEqual(renderAll(ordinary, {...options, cache}).left, original.left));
  const flat = check(score.replace('/b:', '.tune=' + zero + '/b:')).performance;
  assert.ok(isDeepStrictEqual(renderAll(flat, options).left, original.left));
});

test('tuning takes twelve integer offsets of up to one semitone on a pitched part', () => {
  for (const bad of ['', '1', zero.slice(2), zero + '_0', ...['', 'oops', '101', '-101', '2~4', '3e1', '0x10', 'NaN'].map(x => zero.slice(0, -1) + x)]) {
    const text = 'v19.Bad/a:erhu.tune=' + bad + '/A=chords:D;a:K1---;a.tune:' + bad;
    const {warnings, performance} = check(text);
    assert.equal(warnings.filter(w => /tune/.test(w)).length, 2, JSON.stringify(warnings));
    assert.equal(performance.events.length, 1);
    assert.equal(shapePatch('erhu', [['tune', bad.split('_')]]), shapePatch('erhu'));
  }
  assert.equal(shapePatch('erhu', [['tune', Array(12).fill(1.2)]]), shapePatch('erhu'));
  assert.deepEqual(check('v19.Edge/a:erhu.tune=-100_+100_0_0_0_0_0_0_0_0_0_0/A=chords:D;a:K1---').warnings, []);
  for (const id of ['skins', 'rain']) assert.equal(shaperChanges(id, 'tune'), false);
  for (const id of ['tabla', 'sine', 'piano', 'erhu', 'glide', 'emma', 'nylon', 'wurli']) assert.ok(shaperChanges(id, 'tune'), id);
});

test('invalid tuning points to the edit and preserves a valid inherited table', () => {
  const text = 'v19.Edit/a:erhu.tune=1_2_3/A=chords:C;a:K1---;a.tune:0_0';
  assert.deepEqual(analyzeScore(text).diagnostics.map(d => text.slice(d.from, d.to)), ['tune', 'a.tune:0_0']);
  const valid = ['tune', major.split('_')], broken = ['tune', ['0', '0']];
  assert.deepEqual(shapePatch('bansuri', [valid, broken], 9), shapePatch('bansuri', [valid], 9));
  assert.deepEqual(shapePatch('bansuri', [valid, ['tune', zero.split('_')]]), shapePatch('bansuri'));
});

test('twelve-step rotations follow each key without moving the written keyboard', () => {
  const offsets = [10, -4, 1, 0, 11, 15, -100, 100, -5, 7, 8, -13];
  for (let root = 0; root < 12; root++) {
    const patch = shapePatch('sine', [['tune', offsets]], root);
    for (let step = 0; step < 12; step++) {
      const pitch = root + 48 + step, hz = midiHz(pitch);
      const note = {pitch, hz, vel: .72, seed: step, dur: .02};
      const expected = renderNote(shapePatch('sine'), {...note, hz: hz * 2 ** (offsets[step] / 1200)}, rate);
      assert.ok(isDeepStrictEqual(renderNote(patch, note, rate), expected), root + ' step ' + step);
    }
  }
});

test('bends and syllables move from the tuned source to the tuned destination', () => {
  const offsets = Array(12).fill(0);
  offsets[5] = -100;
  offsets[9] = 100;
  const input = Object.freeze({pitch: 69, glideFrom: 65, hz: 440, vel: .77, seed: 5, dur: .8});
  const source = createVoiceBank(bank);
  for (const id of ['emma', 'glide', 'nylon', 'heavy', 'erhu', 'bansuri', 'sine']) {
    for (const voiceBank of id === 'emma' ? [undefined, source] : [undefined]) {
      const params = [['port', [480]], ['vib', [0]]];
      const note = Object.freeze({...input, voiceBank});
      const actual = renderNote(shapePatch(id, [...params, ['tune', offsets]]), note, rate);
      // The oscillators use absolute pitch. The other engines slide by an interval.
      const glideFrom = ['erhu', 'bansuri', 'sine'].includes(id) ? 64 : 63;
      const reference = renderNote(shapePatch(id, params), {...note, hz: midiHz(70), glideFrom}, rate);
      assert.ok(isDeepStrictEqual(actual, reference), id);
    }
  }
});

test('cent offsets preserve the selected course, drum head, and register', () => {
  for (const [id, pitch] of [['tabla', 52], ['charango', 67], ['oud', 43], ['piano', 90], ['gamelan', 56]]) {
    const note = Object.freeze({pitch, hz: midiHz(pitch), vel: .7, dur: .19, seed: 3});
    const offsets = Array(12).fill(0);
    offsets[pitch % 12] = -61;
    const actual = renderNote(shapePatch(id, [['tune', offsets]]), note, rate);
    const reference = renderNote(shapePatch(id), {...note, hz: note.hz * 2 ** (-61 / 1200)}, rate);
    assert.ok(isDeepStrictEqual(actual, reference), id);
  }
});

test('a slide retuned to MIDI zero has a source frequency', () => {
  const offsets = Array(12).fill(0);
  offsets[1] = -100;
  const note = {pitch: 48, hz: midiHz(48), vel: .74, dur: .15, seed: 16};
  for (const id of ['sine', 'organ']) {
    const patch = shapePatch(id, [['tune', offsets]]);
    const direct = renderNote(patch, note, rate);
    const slide = renderNote(patch, {...note, glideFrom: 1}, rate);
    assert.ok(!isDeepStrictEqual(slide, direct), id);
  }
});

test('take hashes and the local singer follow the notes that the part actually uses', () => {
  const text = 'v19.Tones/key=D/tempo=144/a:emma.port300/A=chords:D;a:K1-p3-/B=A;key:F;chords:F/form=A.B';
  const tune = values => text.replace('port300', 'port300.tune=' + values);
  const hash = s => takeHash(check(s).performance, 'a');
  // Without a slide the v1 take remains valid. With a slide the singer
  // holds each first note until the second attack, including its timing.
  assert.equal(hash(text.replace('K1-p3-', 'K1-3-')), '5441edb312ab1c8fe8f33caf1770a1a96f55644f84565218b4d9cbfddfb55a60');
  const original = 'cdba293ffe3827ac37c5173150d4b660a6bb9bd5a9f38e66969c7de8bb88b004';
  assert.equal(hash(text), original);
  assert.equal(hash(tune(zero)), original);
  assert.equal(hash(tune(zero.slice(0, -1) + '4')), original);
  const tuned = tune('7' + major.slice(1));
  assert.notEqual(hash(tuned), original);
  const file = fileURLToPath(new URL('../voice/line.mjs', import.meta.url));
  const {notes} = JSON.parse(execFileSync(process.execPath, [file, 'a'], {input: tuned}));
  assert.deepEqual(notes.map(n => [n.pitch, n.glideFrom]), [[62.07, undefined], [65.86, 62.07], [65.07, undefined], [68.86, 65.07]]);
});

test('sample slices follow the part tuning and a full take keeps its recorded rate', () => {
  const text = 'v19.Cuts/key=D/human=0/auto=off/' + settings('a') + '/A=chords:D;a:K3---';
  const tuned = check(text.replace('/A=', '.tune=' + major + '/A=')).performance;
  const file = 'tone.wav', root = tuned.events[0].pitch;
  const left = Float32Array.from({length: rate * 2}, (_, i) => .2 * Math.sin(tau * midiHz(root) * i / rate));
  const pack = a => createSamplePack({version: 1, parts: {a}}, new Map([[file, {left, rate}]]));
  const play = samples => interval(renderStems(tuned, {...options, samples}).stems.get('a').left, tuned.events[0]);
  assert.ok(Math.abs(play(pack({slices: {default: {file, root}}})) + 14) < .02);
  assert.ok(Math.abs(play(pack({take: file}))) < .02);
  const stale = pack({take: file, hash: takeHash(check(text).performance, 'a')});
  assert.throws(() => renderAll(tuned, {...options, samples: stale}), /take/i);
});

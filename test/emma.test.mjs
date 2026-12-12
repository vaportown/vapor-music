// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {check, createVoiceBank, emmaWords, formatTrack, noteCache, render, renderNote, shapePatch, trackMidi} from 'vapor-music';
import {analyzeScore, completeScore} from '../track/language.mjs';
import {bank} from './voice-fixture.mjs';

const line = 'v19.Hang/tempo=162/key=Fm/human=0/v:emma.words=you,me,oh.port77/A=chords:Fm;v:1+3--.p5.1-/B=A;v.words:go,low/C=A';
const rate = 24000;
const voice = (word, pitch, params = {}, dur = .35, extras = {}) =>
  renderNote(shapePatch('emma', Object.entries({vib: 0, ...params}).map(([k, v]) => [k, [v]])),
    {pitch, hz: 440 * 2 ** ((pitch - 69) / 12), dur, vel: .8, word, ...extras}, rate);

test('syllables advance on attacks, skip holds and rests, and restart on scene changes', () => {
  const {performance, track, warnings} = check(line);
  assert.deepEqual(warnings, []);
  assert.deepEqual(performance.events.map(e => e.word), ['you', 'you', 'me', 'oh', 'go', 'go', 'low', 'go', 'you', 'you', 'me', 'oh']);
  assert.equal(performance.events[2].glideFrom, performance.events[1].pitch);
  assert.deepEqual(check(formatTrack(track)).performance.events, performance.events);
  // MIDI carries a single lyric meta event per chord, even when several notes share that word.
  const midi = Buffer.from(trackMidi(performance)).toString('latin1');
  assert.equal(midi.split('\xff\x05\x03you').length - 1, 2);
  assert.equal(midi.split('\xff\x05\x02go').length - 1, 2);
});

test('overlapping strums write one MIDI lyric per attack, in onset order', () => {
  const {performance, warnings} = check('v19.Lyric/human=0/tempo=180/v:emma.words=go,high,low,oh.strum90/A=chords:Am;v:xx--xx-x');
  assert.deepEqual(warnings, []);
  const midi = Buffer.from(trackMidi(performance)).toString('latin1');
  const lyrics = [...midi.matchAll(/\xff\x05.([a-z]+)/g)].map(m => m[1]);
  assert.deepEqual(lyrics, ['go', 'high', 'low', 'oh', 'go']);
});

test('the editor accepts local labels, flags malformed labels, and offers no preset words', () => {
  for (const prefix of ['v19.T/v:emma.words=hey,', 'v19.T\nv:emma\nA=chords:C;v.words:go,']) {
    const text = prefix + 'sta,me';
    const result = completeScore(text, prefix.length + 2);
    assert.equal(text.slice(result.from, result.to), 'sta');
    assert.deepEqual(result.options, []);
    assert.deepEqual(completeScore(prefix, prefix.length).options, []);
  }
  assert.deepEqual(analyzeScore(line.replace('go,low', 'go,moon')).diagnostics, []);
  const source = line.replace('go,low', 'go,moon2');
  const [d] = analyzeScore(source).diagnostics;
  assert.match(d.message, /moon/);
  assert.match(source.slice(d.from, d.to), /v.words:go,moon/);
  assert.ok(check(line.replace('emma', 'piano')).warnings.some(w => w.includes('Use words')));
  assert.deepEqual(voice('constructor', 62), voice('oh', 62));
});

test('all pronunciation labels give a finite, tapered guide, including rapid retriggers', () => {
  const dictionary = JSON.parse(readFileSync(new URL('../voice/words.json', import.meta.url)));
  assert.deepEqual(emmaWords, Object.keys(dictionary));
  for (const word of emmaWords) for (const dur of [.044, .327, .329]) {
    const x = voice(word, 64, {}, dur);
    assert.equal(x.length, Math.round(rate * dur));
    assert.ok(Math.abs(x[0]) === 0 && Math.abs(x.at(-1)) === 0);
    let sum = 0;
    for (const v of x) sum += v * v;
    assert.ok(sum / x.length > .0001 && sum / x.length < .09, word);
  }
});

function periodicity(x, hz) {
  const lag = Math.round(rate / hz);
  let aa = 0, bb = 0, ab = 0;
  for (let i = Math.floor(x.length * .32); i < x.length * .65; i++) {
    aa += x[i] ** 2; bb += x[i + lag] ** 2; ab += x[i] * x[i + lag];
  }
  return ab / Math.sqrt(aa * bb);
}

test('pitch holds across registers when formants move and gestures affect the intended end', () => {
  for (const pitch of [50, 62, 74, 81]) for (const formant of [-3, 0, 3]) {
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    const x = voice('ah', pitch, {formant});
    assert.ok(periodicity(x, hz) > .75, pitch + ' / ' + formant);
    assert.ok(periodicity(x, hz) > periodicity(x, hz * 1.3));
  }
  const voiceBank = createVoiceBank(bank);
  const sung = (params, dur = .35) => voice('stay', 64, params, dur, {voiceBank});
  assert.deepEqual(sung({flip: 100}), sung({}).slice().reverse());
  assert.notDeepEqual(sung({formant: 3}), sung({}));
  assert.ok(periodicity(sung({}), 440 * 2 ** (-5 / 12)) > .75);
  for (const dur of [.044, .327, .329]) {
    const note = sung({}, dur);
    assert.ok(!note[0] && !note.at(-1) && note.every(Number.isFinite));
  }
  const original = voice('stay', 64), reverse = voice('stay', 64, {flip: 100}), bend = voice('stay', 64, {bend: -7});
  assert.deepEqual(reverse, original.slice().reverse());
  assert.notDeepEqual(bend, original);
  assert.notDeepEqual(voice('ah', 64, {port: 90}, .35, {glideFrom: 52}), voice('ah', 64));
  assert.notDeepEqual(voice('ah', 64, {formant: 4}), voice('ah', 64));
});

test('a private bank is isolated from the score, shared note cache, and other banks', () => {
  const input = {...bank, samples: {mine: structuredClone(bank.samples.stay)}};
  const voiceBank = createVoiceBank(input);
  input.samples.mine.pulses.fill(0);
  const other = createVoiceBank({...bank, samples: {mine: bank.samples.light}});
  const cache = noteCache(), options = {rate: 16000, tail: .1, cache};
  const text = 'v19.Mine/v:emma.words=mine/A=chords:Am;v:5';
  assert.equal(check(text, {voiceBank}).warnings.length, 0);
  assert.deepEqual(check(text).warnings, []);
  assert.match(check(text.replace('mine', 'theirs'), {voiceBank}).warnings[0], /theirs/);
  const a = render(text, {...options, voiceBank});
  const b = render(text, {...options, voiceBank: other});
  const c = render(text.replace('mine', 'stay'), {...options, voiceBank: createVoiceBank(bank)});
  assert.notDeepEqual(a.left, render(text, options).left);
  assert.deepEqual(render(text.replace('mine', 'theirs'), {...options, voiceBank}).left, render(text, options).left);
  assert.deepEqual(a.left, c.left);
  assert.notDeepEqual(a.left, b.left);
  assert.deepEqual(render(text, options).left, render(text.replace('mine', 'oh'), options).left);
  assert.throws(() => render(text, {...options, voiceBank: input}), TypeError);
});

test('reject malformed and oversized samples before decoding or playback', () => {
  const source = bank.samples.oh;
  for (const value of [null, {}, {...bank, rate: 0}, {...bank, samples: {}}, {...bank, samples: {'../bad': source}},
    ...[null, {...source, pcm: '*'.repeat(2400)}, {...source, pcm: 'A'.repeat(64004)},
      ...[[], [0, 10, 20, 30, 40, 50], [0, 100, 220, 320, 310, 500], [0, 120, 240, 360, 480, 1e8],
        [0, 100, 200, 300, 400, NaN], Array(1401).fill(0)].map(pulses => ({...source, pulses}))]
      .map(sample => ({...bank, samples: {oh: sample}}))]) {
    assert.throws(() => createVoiceBank(value), RangeError);
  }
});

test('a vocal can stay on the grid while another part humanizes its timing and touch', () => {
  const result = check('v19.Grid/tempo=120/human=92/v:emma.human0/p:piano/A=chords:C;v:1111;p:xxxx');
  assert.deepEqual(result.warnings, []);
  const by = index => result.performance.events.filter(e => e.part === index).map(e => e.t);
  assert.deepEqual(by(0), [0, .5, 1, 1.5]);
  assert.ok(by(1).some(t => Math.abs(t - .5 * Math.round(t * 2)) > 1e-4));
});

test('a bank must include the default label only if the performance uses it', () => {
  const voiceBank = createVoiceBank({...bank, samples: {stay: bank.samples.stay}});
  const text = 'v19.Guide/v:emma/A=chords:C;v:1';
  assert.match(check(text, {voiceBank}).warnings[0], /oh/);
  assert.deepEqual(check(text + ';v.words:stay', {voiceBank}).warnings, []);
});

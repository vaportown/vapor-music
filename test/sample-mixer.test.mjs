// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check, createRenderer, createVoiceBank, lint, noteCache, render, renderAll, renderStems} from 'vapor-music';
import * as browser from '../index.mjs';
import {registerSamples} from '../audio/sources.mjs';
import {bank} from './voice-fixture.mjs';

const rate = 16000, opts = {rate, tail: 0};
const score = 'v19.Hook/tempo=120/human=0/auto=off/v:emma.words=go.rev0.dly0.hp0.comp0.pan0/A=chords:C;v:1-..';
const wave = (hz, seconds = 1, rate = 16000) => ({rate,
  left: Float32Array.from({length: rate * seconds}, (_, i) => .3 * Math.sin(2 * Math.PI * hz * i / rate))});
const clip = (audio, settings) => ({audio, start: 0, end: audio.left.length / audio.rate, root: 60, ...settings});
const pack = bindings => registerSamples(new Map(Object.entries(bindings)));
const cuts = slices => ({slices: new Map(Object.entries(slices))});
const example = clip(wave(220));

test('check and render validate the pack against the performed notes and visible parts', () => {
  const {performance} = check(score);
  for (const [samples, error] of [
    [{}, TypeError],
    [pack({other: {take: example.audio}}), /Unknown sample part.*other/],
    [pack({v: cuts({miss: example})}), /Missing slice.*go.*v/],
    [pack({v: {take: example.audio, verify(p) {
      assert.equal(p.events[0].word, 'go');
      throw new RangeError('stale take');
    }}}), /stale take/],
  ]) {
    assert.throws(() => check(score, {samples}), error);
    assert.throws(() => lint(score, {samples}), error);
    assert.throws(() => render(score, {...opts, samples}), error);
    assert.throws(() => renderStems(performance, {...opts, samples}), error);
    assert.throws(() => createRenderer(performance, {...opts, samples}), error);
  }
  const hidden = score + ';into:rise';
  assert.ok(check(hidden).performance.parts.some(part => part.hidden && part.id === 'fx'));
  assert.throws(() => check(hidden, {samples: pack({fx: {take: example.audio}})}), /Unknown sample part.*fx/);
  assert.deepEqual(check(score, {samples: pack({v: cuts({default: example})})}).warnings, []);
});

function stem(text, samples, id = 'v', options = opts) {
  return renderStems(check(text).performance, {...options, samples}).stems.get(id);
}

function frequency(channel, from, seconds, hz = rate) {
  const lo = Math.round(from * hz) + 1, hi = lo + Math.round(seconds * hz);
  let crossings = 0;
  for (let i = lo; i < hi; i++) if (channel[i] <= 0 && channel[i + 1] > 0) crossings++;
  return crossings / seconds;
}
const audible = xs => xs.some(x => Math.abs(x) > .001);
const silent = xs => xs.every(x => Math.abs(x) < 1e-7);

test('a take starts at zero before the first note and plays once even with no notes', () => {
  const take = {...wave(220, .5, 24000), right: wave(330, .5, 24000).left};
  const samples = pack({v: {take}}), delayed = score.replace('1-..', '..1-'), rest = score.replace('1-..', '....');
  assert.deepEqual(check(rest, {samples}).warnings, []);
  const {left, right} = stem(delayed, samples);
  assert.equal(frequency(left, .1, .3), 220);
  assert.equal(frequency(right, .1, .3), 330);
  assert.ok(silent(left.subarray(rate / 2)) && silent(right.subarray(rate / 2)));
  assert.deepEqual(stem(rest, samples).left, left);
  assert.ok(check(rest).warnings.some(w => /Nothing plays/.test(w)));
  assert.ok(silent(stem(rest, undefined).left));
});

test('scene edits, inserts, sends, and the fader process the recording before mastering', () => {
  const text = score.replace('rev0', 'rev60').replace('pan0', 'pan-100') + '/B=A;v.vol:-12;into:cut';
  const samples = pack({v: {take: wave(330, 4)}});
  const {performance} = check(text, {samples});
  const mix = renderStems(performance, {...opts, samples}), {left, right} = mix.stems.get('v');
  const reference = renderAll(performance, {...opts, samples});
  assert.deepEqual(mix.left, reference.left);
  assert.deepEqual(mix.right, reference.right);
  assert.ok(silent(right) && audible(left) && audible(mix.returns.right));
  assert.ok(Math.abs(left[2 * rate + 10] / left[10] - 10 ** (-12 / 20)) < 1e-5);
  assert.ok(silent(left.subarray(-rate / 10)) && silent(mix.returns.left.subarray(-rate / 10)));
});

test('the same slice follows note pitch, gates, velocity, and the natural end', () => {
  const text = score.replace('1-..', '1-..8-..'), samples = pack({v: cuts({go: clip(wave(220, .7, 24000))})});
  const {left} = stem(text, samples);
  assert.equal(frequency(left, .1, .3), 220);
  assert.equal(frequency(left, 1.05, .2), 440);
  assert.ok(audible(left.subarray(.4 * rate, .48 * rate)));
  assert.ok(silent(left.subarray(.48 * rate - 1, rate + 1)));
  assert.ok(silent(left.subarray(1.35 * rate - 1)));
  const ring = text.replace('emma', 'emma.gate0');
  assert.ok(audible(stem(ring, samples).left.subarray(.58 * rate, .65 * rate)));
  const {left: accents} = stem(score.replace('1-..', '1-..1-..'), samples);
  assert.ok(Math.abs(accents[rate + 1500] / accents[1500] - .715 / .74) < 1e-4);
});

test('slice boundaries exclude neighboring sounds, with reverse, gain, and tapered edges', () => {
  const audio = wave(220);
  audio.left.fill(.8, 0, rate / 4);
  audio.left.fill(-.8, rate / 2);
  audio.left[rate / 4] = .5;
  audio.left[rate / 2 - 1] = -.5;
  const play = (reverse, gain) => stem(score, pack({v: cuts({go: clip(audio, {start: .25, end: .5, reverse, gain})})})).left;
  const forward = play(false, 1), backward = play(true, 1), quiet = play(true, .5);
  for (const x of [forward, backward]) {
    assert.ok(!x[0] && audible(x) && silent(x.subarray(rate / 4 - 1)));
  }
  const trim = backward[50] / forward[rate / 4 - 51];
  for (let i = 50; i < rate / 4 - 50; i++) {
    assert.ok(Math.abs(backward[i] - forward[rate / 4 - 1 - i] * trim) < 1e-6);
    assert.equal(quiet[i], backward[i] / 2);
  }
  const gap = wave(0, 1, 24000);
  gap.left.fill(1, 0, 6000);
  gap.left.fill(1, 12000);
  const sample = clip(gap, {start: .25, end: .5, reverse: true});
  assert.ok(silent(stem(score, pack({v: cuts({go: sample})})).left));
});

test('the sampler attenuates harmonics above the output Nyquist frequency', () => {
  const text = score.replace('1-..', '8-..');
  const power = hz => {
    const {left} = stem(text, pack({v: cuts({go: clip(wave(hz))})}));
    return left.subarray(100, rate / 3).reduce((sum, x) => sum + x * x, 0);
  };
  assert.ok(power(6000) < power(2000) * 1e-5);
});


test('only the bound part bypasses the local voice bank and its label checks', () => {
  const voiceBank = createVoiceBank({...bank, samples: {stay: bank.samples.stay}});
  const text = score.replace('/A=', '/b:emma.words=stay/A=') + ';b:5/B=A;v.words:out';
  const samples = pack({v: cuts({go: example, out: clip(wave(320))})});
  const {warnings, performance} = check(text, {samples, voiceBank});
  assert.deepEqual(warnings, []);
  assert.deepEqual(lint(text, {samples, voiceBank}), []);
  const mute = text.replace('.words=go', ''), take = pack({v: {take: example.audio}});
  assert.deepEqual(check(mute, {samples: take, voiceBank}).warnings, []);
  assert.match(check(mute.replace('.words=stay', ''), {samples: take, voiceBank}).warnings[0], /oh/);
  assert.match(check(text.replace('stay', 'other'), {samples, voiceBank}).warnings[0], /other/);
  const solo = (index, options) => renderAll(performance, {...opts, solo: index, ...options}).left;
  assert.deepEqual(solo(0, {samples, voiceBank}), solo(0, {samples}));
  assert.deepEqual(solo(1, {samples, voiceBank}), solo(1, {voiceBank}));
  assert.notDeepEqual(solo(1, {samples, voiceBank}), solo(1, {samples}));
  const {left} = stem(text, samples);
  assert.equal(frequency(left, .1, .3), 220);
  assert.equal(frequency(left, 2.1, .3), 320);
});

test('sample readers and the shared note cache isolate packs, output rates, and the guide', () => {
  const cache = noteCache(), options = {...opts, cache};
  const a = pack({v: cuts({go: example})}), b = pack({v: cuts({go: clip(wave(380))})});
  const guide = render(score, options), bytes = cache.bytes;
  const play = (samples, hz = rate) => render(score, {...options, rate: hz, samples});
  const first = play(a), second = play(b);
  assert.notDeepEqual(first.left, second.left);
  assert.notDeepEqual(first.left, guide.left);
  assert.deepEqual(first.performance, guide.performance);
  assert.deepEqual(play(a).left, first.left);
  assert.deepEqual(play().left, guide.left);
  assert.equal(frequency(play(a, 24000).left, .1, .3, 24000), 220);
  assert.equal(cache.bytes, bytes);
  assert.deepEqual(Object.keys(a), []);
  for (const fn of ['registerSamples', 'createSamplePack', 'readSamplePack']) assert.equal(fn in browser, false);
});

test('kits use lane names, natural one-shot lengths, and open-hat choking', () => {
  const text = 'v19.Kit/tempo=120/human=0/d:kimpact.rev0.drive0.comp0/A=chords:C;d.o:x.......;d.h:..x.....';
  const hat = clip(wave(770), {root: 100}), closed = clip(wave(350, .05));
  assert.throws(() => check(text, {samples: pack({d: cuts({o: hat})})}), /Missing slice.*h.*d/);
  const samples = pack({d: cuts({o: hat, h: closed})});
  const {left} = stem(text, samples, 'd');
  assert.equal(frequency(left, .1, .3), 770);
  assert.ok(audible(left.subarray(.4 * rate, .5 * rate)) && silent(left.subarray(.8 * rate)));
  const defaulted = stem(text, pack({d: cuts({o: hat, default: closed})}), 'd');
  assert.deepEqual(left, defaulted.left);
  const other = score.replace('emma.words=go', 'sine');
  assert.throws(() => check(other, {samples: pack({v: cuts({go: example})})}), /Missing slice.*default.*v/);
  assert.equal(frequency(stem(other, pack({v: cuts({default: example})})).left, .1, .3), 440);
});

test('seek reaches the same frame inside a long stereo recording across block boundaries', () => {
  const text = score + '/B=A/C=A/D=A/E=A/F=A';
  const {performance} = check(text), take = {...wave(303, 12, 24000), right: wave(229, 12, 24000).left};
  const samples = pack({v: {take}});
  const at = 10 * rate + 971;
  const full = createRenderer(performance, {...opts, samples});
  const seek = createRenderer(performance, {...opts, from: at / rate, samples});
  full.render(at);
  assert.equal(seek.position, at);
  for (const n of [17, 256, 93]) {
    full.render(n);
    seek.render(n);
    assert.ok(seek.levels()[0] > 0);
    for (const channel of ['L', 'R'])
      assert.deepEqual(seek.parts[0][channel].subarray(0, n), full.parts[0][channel].subarray(0, n));
  }
  assert.equal(full.cacheBytes(), 0);
});


test('seeking past a short closed-hat hit does not reopen a longer slice', () => {
  const text = 'v19.Kit/tempo=120/human=0/d:kimpact.rev0.drive0.comp0/A=chords:C;d.o:x.......;d.h:..x.....';
  const samples = pack({d: cuts({o: clip(wave(770)), h: clip(wave(350, .01))})});
  const player = createRenderer(check(text).performance, {...opts, from: .85, samples});
  assert.ok(silent(player.render(512)[0]));
});

test('a four-frame cut keeps its interior and tapers both boundaries', () => {
  const short = clip({rate, left: Float32Array.of(.5, .5, -.5, -.5)});
  const {left} = stem(score, pack({v: cuts({go: short})}));
  assert.ok(!left[0] && !left[3]);
  assert.ok(left[1] > .1 && left[2] === -left[1]);
  assert.ok(silent(left.subarray(4)));
});

test('a stereo take with only right-channel audio drives the part meter', () => {
  const take = {...wave(0), right: wave(330).left};
  const player = createRenderer(check(score).performance, {...opts, samples: pack({v: {take}})});
  player.render(1024);
  assert.ok(player.levels()[0] > .01);
});

test('a part named fx can use a take alongside the hidden transition kit', () => {
  const text = 'v19.Rise/human=0/tempo=120/fx:sine/A=chords:C;fx:1;into:rise';
  const samples = pack({fx: {take: wave(0)}}), {performance} = check(text, {samples});
  const {stems} = renderStems(performance, {...opts, samples});
  assert.ok(silent(stems.get('fx').left));
  assert.ok(audible(stems.get('@fx').left));
});

test('only the mix follows master tape drift while the take stays on its original frames', () => {
  for (const rate of [8000, 44100, 48000, 96000]) {
    const left = new Float32Array(2 * rate);
    left[8] = left[rate + 8] = .35;
    const samples = pack({v: {take: {rate, left}}});
    const print = tape => renderStems(check(score.replace('/v:', '/master=tape' + tape + '/v:')).performance,
      {rate, tail: 0, samples});
    const dry = print(0), tape = print(100);
    assert.deepEqual(tape.stems.get('v'), dry.stems.get('v'));
    // Ignore the tape hiss and measure the first sample of each click.
    const delays = [0, rate].map(start => {
      const onset = channel => channel.subarray(start).findIndex(x => Math.abs(x) > .01);
      assert.equal(onset(tape.stems.get('v').left), 8);
      assert.equal(onset(dry.left), 8);
      return (onset(tape.left) - 8) * 1000 / rate;
    });
    assert.ok(delays.every(ms => Math.abs(ms - 8) < 1), rate + ' Hz ' + delays);
    assert.notEqual(delays[0], delays[1]);
  }
});

test('the limiter preserves the frame of a take in the mix, including seeks inside its last window', () => {
  const {performance} = check(score);
  for (const rate of [8000, 16000, 44100, 48000, 96000]) {
    const take = wave(231, 2, rate);
    const options = {rate, tail: 0, samples: pack({v: {take}})};
    const mix = renderStems(performance, options);
    const dry = mix.stems.get('v');
    const onset = channel => channel.findIndex(v => v !== 0);
    assert.ok(onset(dry.left) <= 1);
    for (const side of ['left', 'right']) assert.equal(onset(mix[side]), onset(dry[side]), rate + ' Hz ' + side);
    const render = createRenderer(performance, options);
    for (const n of [1, 4, 97, 512, render.length - 615, 1]) {
      const at = render.position, chunk = render.render(n);
      assert.equal(render.position, at + n);
      assert.deepEqual(chunk[0], mix.left.slice(at, at + n));
      assert.deepEqual(chunk[1], mix.right.slice(at, at + n));
    }
    assert.equal(render.render(1), null);
    const last = createRenderer(performance, {...options, from: (render.length - 5) / rate});
    assert.equal(last.position, render.length - 5);
    const [tail] = last.render(8);
    assert.equal(tail.length, 5);
    assert.ok(tail.every(Number.isFinite) && tail.some(v => Math.abs(v) > 1e-5));
    assert.equal(last.render(1), null);
  }
});

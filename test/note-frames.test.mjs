// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {performanceFor} from '../check.mjs';
import {createRenderer, noteCache} from '../audio/mixer.mjs';
import {renderNote} from '../audio/patches.mjs';

const rate = 12000;

function attack(song, cache) {
  const player = createRenderer(song, {rate, cache});
  player.render(1);
  return player.parts[0].voices[0].pcm.L;
}

test('neighboring release frames stay distinct across live edits in either order', () => {
  const song = performanceFor('v19/tempo=120/human=0/auto=off/p:pulse.gate100/A=chords:C;p:v093C4-..');
  const withGate = frames => ({...song, events: [{...song.events[0], d: frames / rate}]});
  const a = withGate(rate), b = withGate(rate + 1);
  const short = attack(a), long = attack(b);
  assert.ok(short.length !== long.length || short.some((sample, i) => sample !== long[i]));
  for (const [first, second, expected] of [[a, b, long], [b, a, short]]) {
    const cache = noteCache(1);
    attack(first, cache);
    assert.deepEqual(attack(second, cache), expected);
    assert.equal(cache.size, 2);
    assert.equal(attack(withGate(rate + .2), cache), attack(a, cache));
    assert.equal(cache.size, 2);
  }
});

test('moving a repeated gate half a sample keeps its sound and cache entry', () => {
  const cache = noteCache(1);
  const song = performanceFor('v19/tempo=120/human=0/p:pulse.gate100/A=chords:C;p:v093C4-..');
  const note = song.events[0];
  const at = t => attack({...song, events: [{...note, t, d: (rate + .5) / rate}]}, cache);
  assert.equal(at(0), at(.5 / rate));
  assert.equal(cache.size, 1);
});

test('texture loops and piano keys without dampers can share different written lengths', () => {
  for (const [instrument, pitch] of [['hiss', '1'], ['piano', 'C7']]) {
    const cache = noteCache(4);
    const at = bpm => attack(performanceFor('v19/tempo=' + bpm + '/human=0/p:' + instrument +
      '.gate100/A=chords:C;p:' + pitch + '...'), cache);
    assert.equal(at(120), at(94));
    assert.equal(cache.size, 1);
  }
});

test('a long gate releases when the next finger starts its slide', () => {
  const song = performanceFor('v19/tempo=77/human=0/auto=off/p:pulse.gate91/A=chords:C,C,C,C;p:v093C4,-,-,pE4');
  const [first, next] = song.events;
  assert.equal(next.glideFrom, first.pitch);
  const player = createRenderer(song, {rate});
  const [voice, slide] = player.parts[0].voices;
  player.render(1);
  const expected = renderNote(voice.patch, {
    dur: (slide.start - voice.start) / rate, vel: first.vel,
    pitch: first.pitch, hz: 440 * 2 ** ((first.pitch - 69) / 12), seed: 1009 + first.pitch * 31,
  }, rate);
  const actual = voice.pcm.L;
  assert.equal(actual.length, expected.length);
  assert.ok(actual.every((sample, i) => sample === expected[i]));
});

test('a reverse cymbal follows a one BPM edit to the downbeat', () => {
  const cache = noteCache(1);
  for (const tempo of [120, 121, 120]) {
    const song = performanceFor('v19/tempo=' + tempo + '/human=0/d:k909/A=chords:C;d.rev:x.');
    const sweep = attack(song, cache);
    const downbeat = Math.round(song.events[0].d * rate);
    assert.equal(sweep.length, Math.ceil((downbeat / rate + .05) * rate));
  }
  assert.equal(cache.size, 2);
});

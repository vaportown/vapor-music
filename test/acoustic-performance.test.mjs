// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseTrack, patches, perform, renderAll, renderNote} from '../index.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';

function strike(id, pitch, seed = 0, rate = 44100, vel = .75) {
  return renderNote(patches[id], {pitch, hz: midiHz(pitch), vel, dur: .8, seed: 1009 + pitch * 31 + seed * 7919}, rate);
}

// Project onto the written frequency. Compare phases in adjacent windows to
// measure tuning independently of the relative loudness of the overtones.
function partial(samples, rate, hz, start, length) {
  let re = 0, im = 0, energy = 0;
  for (let i = 0; i < length; i++) {
    const x = samples[start + i], weight = 1 - Math.cos(tau * i / length);
    const angle = tau * (start + i) * hz / rate;
    re += weight * x * Math.cos(angle);
    im -= weight * x * Math.sin(angle);
    energy += weight * x * x;
  }
  return {phase: Math.atan2(im, re), fraction: 2 * (re * re + im * im) / (length * energy)};
}

const guitars = ['nylon', 'steel', 'jazzgtr', 'clean', 'muted', 'crunch', 'shoegaze'];

test('the plucked string settles on the written note at different output rates', () => {
  for (const rate of [22050, 44100, 48000]) for (const id of guitars) {
    const samples = strike(id, 69, 1, rate), frames = Math.round(.06 * rate);
    const early = partial(samples, rate, 440, frames, frames);
    const late = partial(samples, rate, 440, frames * 2, frames);
    const drift = (late.phase - early.phase) / tau;
    const hz = 440 + (drift - Math.round(drift)) * rate / frames;
    const cents = 1200 * Math.log2(hz / 440);
    assert.ok(Math.abs(cents) < 2, id + ' at ' + rate + ' drifted by ' + cents + ' cents');
  }
});

test('each guitar stroke carries a stable fundamental through the pick noise', () => {
  for (const id of guitars) for (const pitch of [45, 55, 64, 72]) {
    for (let i = 0; i < 3; i++) {
      const clip = strike(id, pitch, i);
      const {fraction} = partial(clip, 44100, midiHz(pitch), 2205, 4410);
      assert.ok(fraction > .08, id + ' at ' + pitch + ' has ' + fraction + ' of its energy on the root');
    }
    assert.deepEqual(strike(id, pitch), strike(id, pitch));
    assert.notDeepEqual(strike(id, pitch), strike(id, pitch, 1));
  }
});

test('repeated triads cycle through three reproducible strokes per string, including after a seek', () => {
  for (const id of ['nylon', 'strings', 'piano', 'upright', 'epiano', 'wurli']) {
    const score = 'v19.Test/tempo=160/human=0/g:' + id + '.strum0.vo=triad.n3/A=chords:C,C,C,C;g:x';
    const song = perform(parseTrack(score)), cache = new Map();
    renderAll(song, {rate: 12000, cache, tail: 0});
    assert.equal(cache.size, 9, id + ' should reuse the first three strokes on bar four');
    const starts = [...cache.values()].map(pcm => pcm.L.slice(0, 1200));
    for (let i = 0; i < 3; i++) {
      assert.notDeepEqual(starts[i], starts[i + 3]);
      assert.notDeepEqual(starts[i + 3], starts[i + 6]);
    }
    const resumed = new Map();
    renderAll(song, {rate: 12000, from: 3, cache: resumed, tail: 0});
    assert.ok(resumed.size >= 6);
    for (const [key, pcm] of resumed) assert.deepEqual(pcm.L, cache.get(key).L);
  }
});

// The colour of a sustained bow stroke should evolve even on a fixed
// pitch. Measure relative high-frequency energy, without tracing vibrato.
function edge(samples, start, frames) {
  let slope = 0, power = 0;
  for (let i = start; i < start + frames; i++) {
    slope += (samples[i] - samples[i - 1]) ** 2;
    power += samples[i] ** 2;
  }
  return 10 * Math.log10(slope / power);
}

test('a held bow changes colour with pressure, and a harder stroke opens the sound', () => {
  for (const [id, pitch] of [['violin', 69], ['viola', 60], ['cello', 53], ['contrabass', 43], ['strings', 62]]) {
    const play = vel => {
      const result = renderNote({...patches[id], vib: 0, breath: 0, voices: 1}, {
        pitch, hz: midiHz(pitch), vel, seed: 73, dur: 2.5,
      }, 24000);
      return Array.from({length: 15}, (_, i) => edge(result, 12000 + i * 3000, 3000));
    };
    const soft = play(.4), firm = play(.85);
    const mean = data => data.reduce((sum, x) => sum + x, 0) / data.length;
    assert.ok(Math.max(...soft) - Math.min(...soft) > .65, id + ' needs movement through the sustain');
    assert.ok(mean(firm) > mean(soft) + 1, id + ' needs a brighter forte');
  }
});

test('bowed patches can morph between two vowels in a single stroke', () => {
  const play = vowels => renderNote({...patches.viola, vowels}, {
    pitch: 62, hz: midiHz(62), vel: .7, seed: 73, dur: .7,
  }, 24000).slice(9600, 10800);
  assert.notDeepEqual(play(['a', 'i']), play(['a', 'u']));
});

test('the log drum has a pitched attack, a short tail, and room for a glide', () => {
  const rate = 24000;
  const note = {pitch: 45, hz: 110, vel: .85, dur: .75, seed: 19};
  const hit = renderNote(patches.logdrum, note, rate);
  const slide = renderNote(patches.logdrum, {...note, glideFrom: 40}, rate);
  assert.notDeepEqual(hit.slice(0, 1000), slide.slice(0, 1000));
  const power = start => hit.subarray(start, start + 2400).reduce((sum, x) => sum + x * x, 0);
  assert.ok(power(0) > 16 * power(12000));
  assert.ok(partial(hit, rate, 110, 3000, 2400).fraction > .65);
  assert.ok(edge(hit, 1, 1000) > edge(hit, 4000, 1000) + 3);
});

test('a hard log drum keeps the root under its knock and clears the next offbeat', () => {
  for (const rate of [8000, 24000, 44100, 96000]) for (const pitch of [33, 40, 45]) {
    const hz = midiHz(pitch);
    const sound = warp => renderNote({...patches.logdrum, warp}, {
      pitch, hz, vel: .96, dur: .7, seed: 19,
    }, rate);
    const hard = sound(1), soft = sound(.36), attack = Math.round(.045 * rate);
    const root = partial(hard, rate, hz, 0, attack).fraction;
    assert.ok(root > .27, [rate, pitch, root].join(' '));
    assert.ok(edge(hard, 1, attack) > edge(soft, 1, attack) + 2);
    const power = a => a.reduce((sum, x) => sum + x * x, 0);
    assert.ok(power(hard.subarray(Math.round(.25 * rate))) < .065 * power(hard));
  }
});

test('a drawbar lead leaves room for a soft attack and keeps the top partials below the octave', () => {
  const clip = strike('organ', 69);
  const tone = hz => partial(clip, 44100, hz, 4410, 4410).fraction;
  assert.ok(tone(880) < tone(440) * .45);
  assert.ok(tone(1320) < tone(880) * .35);
  const peak = (start, end) => Math.max(...clip.subarray(start, end).map(Math.abs));
  assert.ok(peak(0, 176) < peak(2000, 3000) * .55);
});

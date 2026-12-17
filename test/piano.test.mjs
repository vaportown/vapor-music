// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {midiHz, noiseSource, tau} from '../audio/dsp.mjs';
import {strikePiano} from '../audio/engines/piano-hammer.mjs';
import {pianoModes} from '../audio/engines/piano-modes.mjs';
import {renderNote, shapePatch} from '../audio/patches.mjs';

const rate = 22050;
function sound(pitch, options = {}, params = [], inst = 'piano', sampleRate = rate) {
  const note = {pitch, hz: midiHz(pitch), dur: .65, vel: .625, seed: 1009 + pitch * 31, ...options};
  const pcm = renderNote(shapePatch(inst, params), note, sampleRate);
  return Array.isArray(pcm) ? pcm : [pcm, pcm];
}

function measure(samples, pitch, start = .026, stop = .186) {
  const w = 2 * Math.PI * midiHz(pitch) / rate;
  let power = 0, highs = 0, x = 0, y = 0;
  const a = Math.round(rate * start), b = Math.round(rate * stop);
  for (let i = a; i < b; i++) {
    const v = samples[i];
    power += v * v;
    highs += (v - 2 * samples[i-1] + samples[i-2]) ** 2;
    x += v * Math.cos(i * w);
    y += v * Math.sin(i * w);
  }
  return {power: power / (b - a), highs: highs / power, fundamental: 2 * (x*x + y*y) / (power * (b-a))};
}

test('the bridge carries upper partials in the bass and a strong fundamental in the treble', () => {
  const bass = measure(sound(36)[0], 36), treble = measure(sound(72)[0], 72);
  assert.ok(bass.fundamental < .11, bass.fundamental);
  assert.ok(treble.fundamental > .67, treble.fundamental);
  assert.ok(treble.highs < .012, treble.highs);
});

test('a firm hammer stroke is louder and brighter than a soft one', () => {
  const soft = measure(sound(60, {vel: .24})[0], 60);
  const firm = measure(sound(60, {vel: .97})[0], 60);
  assert.ok(firm.power > 4.3 * soft.power);
  assert.ok(firm.highs > 3 * soft.highs);
});

test('a soft A2 has a pitched body and C5 carries through the first half second', () => {
  const bass = measure(sound(45, {vel: .44})[0], 45, .02, .26);
  assert.ok(bass.fundamental > .06 && bass.fundamental < .6, bass.fundamental);

  // Exclude the pressure pulse. Listen for upper partials in the note
  // itself and for a sustained melody once the board transient is gone.
  const [c] = sound(72, {vel: .44});
  const body = measure(c, 72, .02, .26);
  const sustain = measure(c, 72, .35, .54);
  assert.ok(body.highs > .0012, body.highs);
  assert.ok(sustain.power > .06 * body.power, sustain.power / body.power);
});

test('C6 gets brighter as the hammer compresses the felt more deeply', () => {
  const soft = measure(sound(84, {vel: .25})[0], 84, .02, .26);
  const firm = measure(sound(84, {vel: .88})[0], 84, .02, .26);
  assert.ok(firm.power > 6 * soft.power);
  assert.ok(firm.highs > 1.6 * soft.highs);
});

test('the top C has a short case knock followed by an audible string', () => {
  const [c] = sound(108, {vel: .675});
  const attack = measure(c, 108, .004, .018);
  const body = measure(c, 108, .02, .26);
  const tail = measure(c, 108, .35, .54);
  assert.ok(attack.power > 8 * body.power, attack.power / body.power);
  assert.ok(tail.power > .003 * body.power, tail.power / body.power);
});

test('the unison rings beyond the first drop in level', () => {
  const [p] = sound(69, {dur: 1.7});
  const level = at => measure(p, 69, at, at + .13).power;
  const start = level(.035), middle = level(.42), late = level(1.34);
  assert.ok(middle < start * .15);
  assert.ok(late > start * .00008 && late < start * .05);
});

test('the seed changes the strings as well as the contact noise', () => {
  for (const id of ['piano', 'upright']) {
    const take = seed => sound(57, {seed}, [], id)[0].subarray(2600, 3000);
    const first = take(811), second = take(9230);
    assert.deepEqual(take(811), first);
    assert.ok(first.some((v, i) => Math.abs(v - second[i]) > .001));
  }
});

test('the soundboard control changes the sustain in both pianos', () => {
  for (const id of ['piano', 'upright']) {
    const take = value => sound(65, {}, [['body', [value]]], id)[0];
    const dry = take(0), wet = take(95);
    assert.ok(dry.subarray(1200, 3300).some((v, i) => Math.abs(v - wet[i+1200]) > .01));
  }
});

test('the damper releases a held bass note and leaves the open treble strings alone', () => {
  const short = sound(40, {dur: .075})[0], held = sound(40, {dur: .7})[0];
  assert.deepEqual(short.subarray(0, 1500), held.subarray(0, 1500));
  assert.ok(measure(short, 40, .48, .65).power < measure(held, 40, .48, .65).power * .001);
  const high = sound(96, {dur: .075})[0];
  assert.deepEqual(high, sound(96, {dur: .7})[0]);
  assert.ok(high.subarray(-32).every(v => Math.abs(v) < .00001));
});


test('the felt compresses for less time under a stronger blow', () => {
  const hit = vel => strikePiano({hz: midiHz(60), pitch: 60, vel, hammer: 1, felt: 0}, noiseSource(42));
  const soft = hit(.22), firm = hit(.93);
  assert.ok(firm.peak > soft.peak * 2);
  assert.ok(firm.force.length < soft.force.length);
  for (const h of [soft, firm]) {
    assert.ok(h.force.every(x => x >= 0 && Number.isFinite(x)));
    assert.equal(h.partials[0].f, midiHz(60));
    assert.ok(h.partials[5].f > 6 * midiHz(60));
  }
});

test('felt absorbs energy before the hammer parts from the string', () => {
  for (const pitch of [0, 21, 60, 96, 108, 127]) {
    const key = Math.min(108, Math.max(21, pitch));
    const mass = .009 - (key - 60) / 12000;
    const ratio = 1.42 * 2 ** ((key - 60) / (key < 60 ? 10.5 : 12.8));
    const hz = midiHz(pitch);
    for (const [hammer, felt, vel] of [[0, .75, 0], [1, 0, .44], [2, 0, 1]]) {
      const hit = strikePiano({pitch, hz, vel, hammer, felt}, noiseSource(1234));
      assert.ok(hit.force.length < .016 * hit.rate);
      assert.ok(hit.force.every(x => x >= 0 && Number.isFinite(x)));
      const incoming = .4 + 4.8 * vel ** 1.94;
      const rebound = incoming - hit.force.reduce((a, b) => a + b, 0) / (mass * hit.rate);
      assert.ok(rebound < 0);

      // Undo the bridge slope correction. Divide all energies by half
      // the hammer mass so the hammer terms become squared velocities.
      const strings = hit.partials.reduce((sum, m) => sum + (m.gain * m.f / (hz * m.k)) ** 2, 0) / ratio;
      const retained = (rebound ** 2 + strings) / incoming ** 2;
      assert.ok(retained > 0 && retained < .99, `${pitch} retained ${retained}`);
    }
  }
});

test('stereo modes keep phase and decay across every rate change, including both ends', () => {
  const count = 2039, phase = .84, decay = .25, pan = -.17, offset = .41;
  const edges = [1, 2, 4, 8].flatMap(n => [.1419 / n, .1421 / n]);
  for (const fraction of [.009, .0578, .0581, .19, ...edges]) {
    const voices = pianoModes(count, rate), hz = fraction * rate;
    voices.add(hz, 1, phase, decay, pan, offset);
    const channels = voices.finish();
    for (const side of [-1, 1]) {
      const samples = channels[(side + 1) / 2];
      assert.equal(samples.length, count);
      assert.ok(samples.every(Number.isFinite));
      let energy = 0, error = 0;
      for (let i = 0; i < count; i++) {
        const ideal = (1 + side * pan) * Math.exp(-i / (rate * decay))
          * Math.sin(phase + side * offset / 2 + tau * fraction * i);
        energy += ideal ** 2;
        error += (samples[i] - ideal) ** 2;
      }
      assert.ok(error < energy * 1e-7, hz + ' Hz, channel ' + side);
    }
  }
});

test('a short key release and extreme shapers stay finite at mix and preview rates', () => {
  for (const [pitch, inst, sampleRate] of [[21, 'piano', 11025], [89, 'upright', 48000], [100, 'piano', 22050]]) {
    const chord = sound(pitch, {dur: .016, vel: 1}, [
      ['bright', [100]], ['rel', [1]], ['body', [100]], ['det', [1200]]
    ], inst, sampleRate);
    for (const channel of chord) {
      assert.ok(channel.some(v => Math.abs(v) > .01));
      assert.ok(channel.every(v => Number.isFinite(v) && Math.abs(v) < 4));
    }
  }
});

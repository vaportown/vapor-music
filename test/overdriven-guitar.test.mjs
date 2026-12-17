// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {midiHz, tau} from '../audio/dsp.mjs';
import {electricPickup} from '../audio/engines/archtop.mjs';
import {maxFrames} from '../audio/engines/string.mjs';
import {patches, renderNote} from '../audio/patches.mjs';

function played(pitch, seed = 0, rate = 44100) {
  const note = {pitch, hz: midiHz(pitch), vel: .75, dur: .9, direct: true, seed: 1009 + pitch * 31 + seed * 7919};
  return renderNote({...patches.crunch, pick: .11, bright: .66, vib: 0}, note, rate);
}

function partial(x, rate, hz, from) {
  const start = Math.round(rate * from);
  const length = Math.round(rate * .065);
  let re = 0, im = 0;
  for (let i = 0; i < length; i++) {
    const v = x[start + i] * (1 - Math.cos(tau * i / length));
    const angle = tau * hz * i / rate;
    re += v * Math.cos(angle);
    im -= v * Math.sin(angle);
  }
  return Math.hypot(re, im) / length;
}

test('the upper strings carry their overtones through a half-second note', () => {
  for (const rate of [16000, 44100, 48000]) {
    const losses = [64, 67, 71, 72, 74, 77, 80].map(pitch => {
      const x = played(pitch, 0, rate);
      const hz = midiHz(pitch), center = Math.round(2800 / hz);
      const band = at => Math.hypot(...[center - 1, center, center + 1].map(h => partial(x, rate, h * hz, at)));
      return 20 * Math.log10(band(.5) / band(.06));
    });
    losses.sort((a, b) => a - b);
    assert.ok(losses[3] > -17 && losses[3] < -3, rate + ' Hz median change ' + losses[3]);
  }
});

test('a repeated stroke changes the pluck notch as the pick moves along the string', () => {
  let changes = 0;
  for (const pitch of [64, 67, 71, 72, 74, 77, 80]) {
    const colors = [0, 1, 2].map(seed => {
      const x = played(pitch, seed);
      const tone = h => partial(x, 44100, h * midiHz(pitch), .06);
      return 20 * Math.log10(tone(4) / tone(1));
    });
    if (Math.max(...colors) - Math.min(...colors) > 2) changes++;
  }
  assert.ok(changes >= 4, 'different attacks on ' + changes + ' notes');
});

test('the load on two coils shifts the resonance independently of the speaking length', () => {
  const patch = patches.crunch, pickup = patch.coils;
  const rate = 44100;
  function level(hz, farad) {
    const note = {pitch: 69, hz: 440, vel: .72, seed: 61, dur: .12};
    const input = Float32Array.from({length: Math.round(rate * note.dur)}, (_, i) => Math.sin(tau * hz * i / rate));
    const circuit = {...pickup, series: {...pickup.series, farad}};
    const {volts} = electricPickup({...patch, vib: 0}, circuit, note, rate, input, true);
    return partial(volts, rate, hz, .03);
  }
  assert.ok(level(2860, 1.8e-9) < .5 * level(2860, 560e-12));
  assert.ok(level(440, 1.8e-9) > .9 * level(440, 560e-12));
});

test('a ringing note fits the seek bound at different written durations', () => {
  for (const rate of [16000, 44100]) {
    const pitch = 79;
    const note = {pitch, hz: midiHz(pitch), vel: .7, dur: .12, seed: 7507, direct: true, ring: true};
    const x = renderNote(patches.crunch, note, rate);
    assert.ok(x.length <= maxFrames(patches.crunch, note, rate));
    assert.deepEqual(x, renderNote(patches.crunch, {...note, dur: .86}, rate));
  }
});

test('a held whole-step slide keeps its upper partials at preview and export rates', () => {
  const patch = {...patches.crunch, pick: .11, bright: .58, hard: .58, vib: 0, glide: .146};
  const note = {pitch: 69, hz: 440, vel: .75, dur: .7, seed: 3148, direct: true};
  for (const glideFrom of [67, 71]) {
    const losses = [16000, 44100, 48000].map(rate => {
      const x = renderNote(patch, {...note, glideFrom}, rate);
      const power = at => Math.hypot(...[5, 6, 7].map(h => partial(x, rate, h * 440, at)));
      return 20 * Math.log10(power(.51) / power(.19));
    });
    assert.ok(Math.max(...losses) - Math.min(...losses) < 2, 'dB lost through a slide ' + losses);
  }
});

test('a wide vibrato reaches a short accent without bending the pick attack', () => {
  const rate = 16000, pitch = 74;
  const note = {pitch, hz: midiHz(pitch), dur: .165, seed: 3303, vel: .8, direct: true};
  const hit = vib => renderNote({...patches.crunch, vib}, note, rate);
  const straight = hit(0), wide = hit(45);
  assert.deepEqual(hit(11), straight);
  const early = Math.round(.03 * rate), held = Math.round(note.dur * rate);
  assert.deepEqual(straight.subarray(0, early), wide.subarray(0, early));
  assert.notDeepEqual(straight.subarray(early, held), wide.subarray(early, held));
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {midiHz, tau} from '../audio/dsp.mjs';
import {electricPickup} from '../audio/engines/archtop.mjs';
import {patches, renderNote, shapePatch} from '../audio/patches.mjs';

const power = x => x.reduce((acc, y) => acc + y * y, 0) / x.length;

test('a fixed pickup puts its first notch at different harmonics on the same string', () => {
  const patch = patches.clean;
  assert.ok(patch.coils?.single);
  for (const rate of [16000, 44100, 48000]) {
    const gain = (pitch, h, coil = patch.coils) => {
      // The third and tenth frets on the high E string. Put the
      // pickup a sixth of the G's speaking length from the bridge.
      const pickup = {...coil, position: 1 / (6 * 2 ** (3 / 12))};
      const note = {pitch, hz: midiHz(pitch), seed: 61, vel: .72, dur: .1};
      const signal = Float32Array.from({length: Math.round(rate * note.dur)},
        (_, i) => Math.sin(tau * note.hz * h * i / rate));
      const {volts} = electricPickup({...patch, vib: 0}, pickup, note, rate, signal, true);
      return power(volts.subarray(Math.round(.02 * rate)));
    };
    assert.ok(gain(67, 6) < .001 * gain(67, 4));
    assert.ok(gain(74, 4) < .001 * gain(74, 6));
    const load = {...patch.coils, single: {...patch.coils.single, farad: 1.8e-9}};
    assert.ok(gain(67, 10, load) < .25 * gain(67, 10));
  }
});

test('a muted high string gives way to a second stroke without losing its attack', () => {
  const rate = 24000;
  const hit = (patch, pitch) => renderNote(patch, {
    hz: midiHz(pitch), pitch, dur: .55, seed: 7172, vel: .73,
  }, rate);
  for (const pitch of [55, 61, 69, 74]) {
    const open = hit(patches.clean, pitch);
    for (const muted of [patches.muted, shapePatch('clean', [['palm', [70]]])]) {
      const x = hit(muted, pitch);
      const energy = a => power(a.subarray(0, 960));
      const decay = a => power(a.subarray(3120, 4080)) / energy(a);
      assert.ok(energy(x) > .01 * energy(open));
      assert.ok(decay(x) < .18 * decay(open), pitch + ' ' + decay(x));
      assert.equal(Math.abs(x.at(-1)), 0);
    }
  }
});

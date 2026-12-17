// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {triWave, tau} from '../audio/dsp.mjs';
import {patches, renderNote, shaperChanges} from '../audio/patches.mjs';
import {check} from '../check.mjs';

test('an assigned starting width follows pulse modulation during a held note and a bend', () => {
  for (const id of ['prism','shard','pluck','chip','square','moog']) {
    assert.ok(shaperChanges(id, 'pw'), id);
    assert.deepEqual(check('v19.P/a:' + id + '.pw64/A=chords:C;a:C4').warnings, []);
  }
  assert.ok(!shaperChanges('tri','pw'));
  const note = {pitch: 69, hz: 440, seed: 9, vel: .81, dur: .51};
  for (const rate of [22050,44100,48000]) for (const bend of [0,-2]) {
    const render = (pwm, width) => renderNote({...patches.chip, osc: [{wave:'pulse',width}], bend, pwm}, note, rate);
    const fixed = render(0,.25), sweep = render(1,.25), centered = render(1,.5);
    let dif = 0, bias = 0;
    for (let i = 0; i < sweep.length; i++) {
      dif += (sweep[i] - fixed[i]) ** 2;
      bias += (sweep[i] - centered[i]) ** 2;
    }
    assert.ok(dif > .001 * sweep.length && bias > .001 * sweep.length);
    assert.deepEqual(centered,render(1,undefined));
    assert.ok(sweep.every(Number.isFinite));
  }
});

test('triangle corners suppress folded harmonics without losing the fundamental', () => {
  const period = 4096;
  for (const bin of [311, 521, 739, 1171]) {
    // An odd bin visits every phase. The Fourier series contains only odd partials.
    const step = bin / period;
    let fundamental = 0, reference = 0, folded = 0;
    const bins = Array.from({length: 12}, (_,i) => i*2+1).filter(k => k*step > .5);
    const residual = new Float64Array(bins.length);
    const original = new Float64Array(bins.length);
    for (let i = 0; i < period; i++) {
      const phase = i * step % 1;
      const old = triWave(phase), x = triWave(phase,step);
      assert.equal(old, 4 * Math.abs(phase - .5) - 1);
      fundamental += x * Math.cos(tau * phase);
      bins.forEach((k, j) => {
        const angle = Math.cos(tau * k * phase);
        original[j] += old * angle;
        residual[j] += x * angle;
      });
    }
    for (let i = 0; i < bins.length; i++) {
      reference += original[i] ** 2;
      folded += residual[i] ** 2;
    }
    assert.ok(Math.abs(2 * fundamental / period - 8 / Math.PI ** 2) < .009);
    assert.ok(folded < .04 * reference, step + ' folded power ratio ' + folded/reference);
  }
});

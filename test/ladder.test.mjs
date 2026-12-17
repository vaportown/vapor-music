// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor} from '../check.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';
import {ladder} from '../audio/engines/ladder.mjs';
import {patches, renderNote, shapePatch} from '../audio/patches.mjs';
import {noteCache} from '../audio/mixer.mjs';
import {readLoop} from '../audio/live-loop.mjs';
import {rate as liveRate} from '../audio/live-clock.mjs';

const ids = ['acid', 'moog'];

test('small signals follow the coupled diode and equal-pole transistor responses', () => {
  const rate = 48000, cutoff = 2400;
  for (const id of ids) {
    // Measure whole periods after the integrators have settled.
    function amplitude(res, hz) {
      const filter = ladder(rate, {...patches[id], res}, .75, 16);
      filter.set(cutoff);
      let energy = 0;
      for (let i = 0; i < 1920; i++) {
        const y = filter.run(1e-5 * Math.cos(tau * hz * i / rate));
        if (i >= 960) energy += y * y;
      }
      return Math.sqrt(energy);
    }
    // Both controls reach half power near .435 of the dial at zero feedback.
    assert.ok(Math.abs(amplitude(0, 1050) / amplitude(0, 100) - Math.SQRT1_2) < .015);
    const diode = id === 'acid';
    for (const res of [.56, .82]) {
      const k = (diode ? 17 : 4) * .985 * res;
      function response(hz) {
        const w = Math.PI * hz / rate, x = Math.tan(w) / Math.tan(Math.PI * cutoff / rate);
        const re = diode ? 1 - 20 * x ** 2 + 2 * x ** 4 : 1 - 6 * x ** 2 + x ** 4;
        const im = (diode ? 8 * Math.SQRT2 : 4) * (x - x ** 3);
        // At low drive each antiderivative stage averages two samples.
        return Math.cos(w) ** 2 / Math.hypot(re + k, im);
      }
      const reference = amplitude(res, 600) / response(600);
      for (const hz of [2400, 3900, 6000]) {
        assert.ok(Math.abs(amplitude(res, hz) / reference / response(hz) - 1) < .005, id + ' at ' + hz);
      }
    }
  }
});

test('velocity opens both attacks and an acid slide softens the second strike', () => {
  for (const id of ids) {
    const pitch = id === 'acid' ? 40 : 38, rate = 44100;
    const note = {pitch, hz: midiHz(pitch), dur: .3, seed: 1009};
    function attack(vel, glideFrom) {
      const x = renderNote(patches[id], {...note, vel, glideFrom}, rate);
      let power = 0, slope = 0;
      for (let i = 220; i < 2205; i++) {
        power += x[i] ** 2;
        slope += (x[i] - x[i - 1]) ** 2;
      }
      return {power, brightness: slope / power};
    }
    const soft = attack(id === 'acid' ? .75 : 5 / 12), hard = attack(11 / 12);
    assert.ok(hard.power > soft.power * (id === 'acid' ? 1.4 : 2.5), id);
    assert.ok(hard.brightness > 1.45 * soft.brightness, id);
    // Hold pitch constant to isolate the change in articulation.
    if (id === 'acid') assert.ok(attack(.75, pitch).brightness < soft.brightness * .6);
    const dry = shapePatch(id, [['port', [0]]]);
    const direct = renderNote(dry, {...note, vel: .8}, rate);
    assert.deepEqual(renderNote(dry, {...note, vel: .8, glideFrom: 104}, rate), direct);
  }
});

test('upper saw and pulse notes suppress DC and folded harmonics', () => {
  // Use whole cycles. Close the filter on the first pitch, where
  // folded partials can otherwise dominate the attenuated carrier.
  // At the highest pitch only the fundamental fits below Nyquist.
  const rate = 11025, n = 1024;
  for (const id of ids) for (const wave of ['saw', 'pulse']) for (const bin of [35, 119, 271]) {
    const step = bin / n, hz = rate * step, closed = bin === 35;
    const note = {pitch: 69 + 12 * Math.log2(hz / 440), hz, vel: .75, dur: 4 * n / rate, seed: 314};
    const patch = {...patches[id], osc: [{wave}], pwm: 0, sub: 0, track: 0, velCut: 0,
      env: 0, cutoff: (closed ? .015 : .35) * rate, res: .68, aenv: {a: .002, d: .01, s: 1, r: .01}};
    const x = renderNote(patch, note, rate).subarray(3 * n, 4 * n);
    const power = x.reduce((sum, y) => sum + y * y, 0);
    let tones = 0;
    for (let k = 1; k * step < .5; k++) {
      let a = 0, b = 0;
      for (let i = 0; i < n; i++) {
        a += x[i] * Math.cos(tau * step * k * i);
        b += x[i] * Math.sin(tau * step * k * i);
      }
      tones += 2 * (a * a + b * b) / n;
    }
    assert.ok(tones > (closed ? .0005 : .01) * n && power - tones < .0002 * power, id + ' ' + wave + ' ' + bin);
  }
});

test('high feedback stays bounded through bends and a bad slide leaves silence', () => {
  for (const id of ids) {
    const note = {pitch: 82, hz: midiHz(82), dur: .18, vel: 1, seed: 41, glideFrom: 37};
    const patch = shapePatch(id, [['res', [100]], ['cut', [20000]], ['env', [-100]],
      ['bend', [24]], ['uni', [3]], ['det', [1200]], ['nz', [100]], ['sub', [100]]]);
    for (const rate of [8000, 44100, 96000]) {
      const good = renderNote(patch, note, rate);
      for (const channel of good) {
        assert.ok(channel.every(y => Math.abs(y) < 4));
        assert.ok(channel.some(y => Math.abs(y) > .1));
        assert.ok(Math.abs(channel.at(-1)) < .002);
      }
      assert.notDeepEqual(good[0], good[1]);
      for (const bad of [{hz: rate}, {hz: NaN}, {glideFrom: Infinity}, {dur: 0}]) {
        const silent = renderNote(patch, {...note, ...bad}, rate);
        assert.ok(silent.every(channel => channel.every(y => y === 0)));
      }
      assert.deepEqual(renderNote(patch, note, rate), good);
    }
  }
});

test('live edits resume a cached accent at the same sample partway through a slide', () => {
  const at = .49, start = Math.round(at * liveRate), n = 2048;
  for (const id of ids) {
    const cache = noteCache(4);
    const player = (cut, from) => {
      const song = performanceFor('v19/tempo=180/human=0/auto=off/p:' + id + '.cut' + cut +
        '.port85.rev0.dly0/A=chords:C;p:v080C2-v120pG2-v096A2-');
      return readLoop(song, cache, [0, 1], from);
    };
    const direct = player(420, 0)(start + n)[0].slice(start);
    const edit = player(1200, at);
    assert.equal(edit(n, true), undefined);
    const updated = edit(n)[0], size = cache.size;
    assert.ok(direct.some((x, i) => Math.abs(x - updated[i]) > .01));
    assert.deepEqual(player(420, at)(n)[0], direct);
    assert.equal(cache.size, size);
  }
});

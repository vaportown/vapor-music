// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {biquad, midiHz, section, tau} from '../audio/dsp.mjs';
import {patches, renderNote, shapePatch} from '../audio/patches.mjs';

const rates = [22050, 44100, 48000];
const median = values => values.sort((a, b) => a - b)[values.length >> 1];

function stroke(rate, pitch, rr, options = {}, patch = patches.jazzgtr) {
  return renderNote(patch, {
    pitch, hz: midiHz(pitch), seed: 1009 + pitch * 31 + rr * 7919, dur: .38, vel: .71, ...options
  }, rate);
}

function measure(samples, rate, start, seconds, hz = 0) {
  const at = Math.round(start * rate), n = Math.round(seconds * rate);
  let energy = 0, re = 0, im = 0;
  for (let i = 0; i < n; i++) {
    const x = samples[at + i], window = 1 - Math.cos(tau * i / n);
    if (hz) {
      const phase = tau * hz * i / rate;
      re += x * window * Math.cos(phase);
      im += x * window * Math.sin(phase);
    } else energy += x * x * window;
  }
  return hz
    ? {power: 2 * (re * re + im * im) / (n * n), phase: Math.atan2(im, re)}
    : {power: energy / n};
}

// The neck pickup approaches the midpoint of the high E's sounding
// length near fret twelve. The second partial has a node there. The
// third passes through its own minimum several frets earlier.
test('the archtop pickup loses the octave and recovers the third partial up the neck', () => {
  for (const rate of rates) {
    const balance = (pitches, h) => median(pitches.flatMap(pitch => [0, 1, 2].map(rr => {
      const x = stroke(rate, pitch, rr);
      const partial = n => measure(x, rate, .062, .099, n * midiHz(pitch)).power;
      return 10 * Math.log10(partial(h) / partial(1));
    })));
    const octave = balance([66, 67, 68], 2) - balance([74, 75, 76], 2);
    const third = balance([72, 73], 3) - balance([68, 69], 3);
    assert.ok(octave > 8, rate + ' Hz octave loss ' + octave + ' dB');
    assert.ok(third > 5, rate + ' Hz third partial gain ' + third + ' dB');
  }
});

test('the archtop pick releases once and a slur leaves out the stroke', () => {
  for (const rate of rates) {
    const strokes = (vel, slide) => [55, 60, 62, 65, 69, 72].map((pitch, i) => {
      const x = stroke(rate, pitch, i % 3, {vel, glideFrom: slide ? pitch - 1 : undefined});
      const high = x.slice();
      section(biquad('highpass', 2200, rate)).block(high);
      const edge = (t, d) => 10 * Math.log10(measure(high, rate, t, d).power / measure(x, rate, t, d).power);
      return {pick: edge(0, .018), held: edge(.105, .11)};
    });
    const firm = strokes(.81, false), pick = median(firm.map(s => s.pick));
    const soft = median(strokes(.43, false).map(s => s.pick));
    const slur = median(strokes(.81, true).map(s => s.pick));
    assert.ok(pick - median(firm.map(s => s.held)) > 7, rate + ' Hz pick persisted');
    assert.ok(pick - slur > 7, rate + ' Hz slur acquired a pick');
    assert.ok(pick - soft > 1.5, rate + ' Hz soft stroke too bright');
  }
});

test('fretting-hand vibrato starts after the pick and can be silenced', () => {
  const rate = 22050, play = patch => stroke(rate, 62, 1, {dur: .79}, patch);
  const natural = play(), straight = play(shapePatch('jazzgtr', [['vib', [0]]]));
  assert.deepEqual(play(), natural);
  const split = Math.round(rate * .15);
  assert.deepEqual(natural.subarray(0, split), straight.subarray(0, split));
  // Compare the two phases at each step, then unwrap their difference
  // over time. A constant delay would produce zero pitch modulation.
  const hop = .025, hz = midiHz(62);
  const phase = (x, i) => measure(x, rate, .38 + i * hop, .04, hz).phase;
  const offsets = Array.from({length: 15}, (_, i) => (phase(natural, i) - phase(straight, i)) / tau);
  const cents = offsets.slice(1).map((current, i) => {
    const turns = current - offsets[i];
    return 1200 * Math.log2(1 + (turns - Math.round(turns)) / (hop * hz));
  });
  const range = Math.max(...cents) - Math.min(...cents);
  assert.ok(range > 11 && range < 24, 'vibrato range ' + range + ' cents');
});

test('short decay leaves the filtered archtop at rest', () => {
  const patch = shapePatch('jazzgtr', [['dec', [1]], ['cut', [300]]]);
  for (const rate of rates) {
    const x = stroke(rate, 69, 1, {vel: .86}, patch);
    assert.ok(x.some(sample => Math.abs(sample) > .001), 'the note disappeared');
    assert.ok(Math.abs(x.at(-1)) < 1e-6, rate + ' Hz final sample ' + x.at(-1));
  }
});

test('a hard stroke near the bridge leaves headroom for the plate', () => {
  const patch = shapePatch('jazzgtr', [['bright', [100]], ['body', [100]], ['pick', [3]], ['cut', [20000]]]);
  for (const rate of rates) {
    const x = stroke(rate, 69, 2, {vel: 1}, patch);
    const peak = x.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    assert.ok(peak < 6, rate + ' Hz untrimmed peak ' + peak);
  }
});

// A nine-cent oscillation on E5 moves the fundamental by under 4 Hz.
// A kink each time the read head passes a sample produces wider skirts.
test('the archtop vibrato stays narrow at 12 kHz', () => {
  const rate = 12000, hz = midiHz(76), x = stroke(rate, 76, 2, {dur: .83, vel: .78});
  const at = f => measure(x, rate, .38, .3, f).power;
  let sidebands = 0;
  for (let bin = 12; bin < 36; bin++) sidebands += at(hz + bin / .3) + at(hz - bin / .3);
  const relative = 10 * Math.log10(sidebands / at(0));
  assert.ok(relative < -57, 'energy 40 to 120 Hz from the fundamental ' + relative + ' dB');
});

// On a high neck position the wire keeps ringing above the third partial
// after the scrape ends. Measure the pitched partials, not broadband noise.
test('the upper archtop strings keep a treble ring after the pick clears', () => {
  const patch = shapePatch('jazzgtr', [['pick', [18]], ['bright', [72]], ['vib', [0]]]);
  for (const rate of rates) {
    const levels = [69, 72, 75, 78].flatMap(pitch => [0, 1, 2].map(rr => {
      const x = stroke(rate, pitch, rr, {vel: .73}, patch), hz = midiHz(pitch);
      const ring = start => {
        const power = f => measure(x, rate, start, .06, f).power;
        let upper = 0;
        for (let h = Math.ceil(2200 / hz); h * hz < 4300; h++) upper += power(h * hz);
        return 10 * Math.log10(upper / power(0));
      };
      const late = ring(.195);
      return {late, loss: ring(.035) - late};
    }));
    const late = median(levels.map(v => v.late)), loss = median(levels.map(v => v.loss));
    assert.ok(late > -20 && late < -5, rate + ' Hz treble level ' + late + ' dB');
    assert.ok(loss < 8, rate + ' Hz treble loss ' + loss + ' dB');
  }
});

test('a slow archtop slide crosses individual frets on the way up and down', () => {
  const patch = shapePatch('jazzgtr', [['port', [400]], ['vib', [0]]]);
  for (const rate of rates) {
    for (const [from, to] of [[74, 78], [78, 74]]) {
      const play = dur => stroke(rate, to, 0, {dur, glideFrom: from}, patch);
      const x = play(.56);
      // Changing the stop leaves the earlier contacts intact.
      const split = Math.floor(.21 * rate);
      assert.deepEqual(play(.24).subarray(0, split), x.subarray(0, split));
      for (const [start, count] of [[.098, 1], [.179, 2], [.265, 3], [.41, 4]]) {
        const hz = midiHz(from + count * Math.sign(to - from)), hop = Math.round(.013 * rate) / rate;
        const phase = t => measure(x, rate, t, .012, hz).phase / tau;
        const offset = phase(start) - phase(start + hop) - hz * hop;
        const cents = 1200 * Math.log2(1 + (offset - Math.round(offset)) / (hz * hop));
        assert.ok(Math.abs(cents) < 6, rate + ' Hz fret ' + count + ' off by ' + cents + ' cents');
      }
    }
  }
});

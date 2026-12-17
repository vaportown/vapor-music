// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {render} from '../audio/engines/drums.mjs';
import {filterBuffer} from '../audio/dsp.mjs';
import {balance, stats} from '../audio/meter.mjs';

const rate = 44100;
const hit = (style, lane, vel = .67, seed = 7, sr = rate) =>
  render({style}, {lane, vel, seed, dur: .19}, sr);
const mono = out => Array.isArray(out) ? out[0] : out;
const range = (x, from, to) => x.subarray(Math.round(from * rate), Math.round(to * rate));
const bands = (x, from = 0, to = 3) => {
  const samples = range(x, from, to);
  return balance(samples, samples, rate);
};
const level = (x, from, to) => {
  const samples = range(x, from, to);
  return stats(samples, samples, rate).rmsDb;
};

test('soft brushes sweep across the head while an accent lifts away', () => {
  const sweep = hit('brush', 's', .3), accent = hit('brush', 's', .9);
  const sustain = x => level(x, .11, .21) - level(x, 0, .03);
  assert.ok(sustain(sweep) > sustain(accent) + 8);
  assert.ok(sustain(sweep) > -17 && sustain(accent) < -17);
  assert.ok(bands(sweep, .09, .18).mid > -10);
  assert.ok(bands(accent).lowmid > -11 && bands(accent).air < -14);
});

test('the snare head and cross-stick cut through before the next sixteenth at 170 BPM', () => {
  const snare = hit('acoustic', 's'), rim = hit('acoustic', 'r');
  const sixteenth = 15 / 170;
  assert.ok(bands(snare, 0, .04).mid > -13);
  assert.ok(level(snare, sixteenth, sixteenth + .03) < level(snare, 0, .03) - 15);
  assert.ok(bands(rim).presence > -14);
  assert.ok(level(rim, .055, .09) < level(rim, 0, .02) - 17);
});

test('ride and bell strikes excite different parts of the plate on repeated hits', () => {
  for (const style of ['brush', 'acoustic']) for (const lane of ['rd', 'rb']) {
    const x = mono(hit(style, lane));
    const y = mono(hit(style, lane, .67, 7926));
    const tail = v => range(v, .08, .5);
    assert.ok(Math.abs(stats(tail(x), tail(y), rate).correlation) < .85, style + ' ' + lane);
    assert.ok(bands(x, .2, .55).mid > -19);
    assert.ok(bands(x, 0, .03).air > bands(x, .2, .55).air + 2);
    assert.ok(level(x, 0, .03) > level(x, .08, .18) + 5);
  }
  assert.notDeepEqual(hit('brush', 'rd'), hit('acoustic', 'rd'));
});

test('pedal closes with a thump and the open plates keep ringing after a closed hat dies', () => {
  for (const style of ['brush', 'acoustic']) {
    const closed = hit(style, 'h'), pedal = hit(style, 'p'), open = mono(hit(style, 'o'));
    assert.ok(bands(pedal).lowmid > -16);
    const tone = bands(closed);
    assert.ok(tone.presence > -11 && tone.air > -13);
    if (style === 'acoustic') assert.ok(tone.mid < -13);
    const tail = x => level(x, .11, .17) - level(x, 0, .025);
    assert.ok(tail(open) > tail(closed) + 8);
    assert.ok(bands(open, .18, .32).mid > -19);
  }
});

test('the crash sustains the body of the cymbal as the high wash builds', () => {
  const x = mono(hit('acoustic', 'cr', .9));
  assert.ok(bands(x).mid > -14);
  assert.ok(bands(x, .13, .3).presence > bands(x, 0, .03).presence + 2);
  assert.ok(level(x, .5, .7) > level(x, .03, .12) - 16);
});

test('harder strokes raise the tom pitch during the attack and leave its tuning intact', () => {
  const pitch = (x, start, end) => {
    const crossings = [];
    for (let i = Math.ceil(start * rate); i < end * rate; i++)
      if (x[i - 1] <= 0 && x[i] > 0) crossings.push(i);
    return (crossings.length - 1) * rate / (crossings.at(-1) - crossings[0]);
  };
  const body = vel => filterBuffer(hit('acoustic', 'ht', vel), 'lowpass', 240, rate, .675);
  const soft = body(.27), accent = body(.97);
  assert.ok(pitch(accent, .008, .06) > 1.035 * pitch(soft, .008, .06));
  assert.ok(Math.abs(pitch(accent, .16, .31) / pitch(soft, .16, .31) - 1) < .02);
  const decay = lane => {
    const x = hit('acoustic', lane);
    return level(x, .23, .34) - level(x, .03, .09);
  };
  assert.ok(decay('lt') > decay('mt') + 1);
  assert.ok(decay('mt') > decay('ht') + 1);
});

test('kick and tom bodies vary with the strike and leave room above the beater', () => {
  for (const style of ['acoustic', 'brush']) {
    for (const lane of ['k', 'lt', 'mt', 'ht']) {
      const x = hit(style, lane), y = hit(style, lane, .67, 7926);
      assert.ok(stats(range(x, .06, .19), range(y, .06, .19), rate).correlation < .999, lane);
      assert.ok(bands(x).bass > -8);
      assert.ok(bands(x, 0, .02).presence > bands(x, .06, .15).presence + 7);
    }
  }
});

test('the cymbal filter opens gradually across the middle velocities', () => {
  for (const style of ['brush', 'acoustic']) for (const lane of ['h', 'p', 'o', 'rd', 'rb', 'cr']) {
    for (const velocity of [.5, .75]) {
      const a = mono(hit(style, lane, velocity - 1e-6)), b = mono(hit(style, lane, velocity));
      assert.ok(stats(a, b, rate).correlation > .995, style + ' ' + lane);
      assert.ok(Math.abs(level(a, 0, .1) - level(b, 0, .1)) < .1, style + ' ' + lane);
    }
  }
});

test('stereo cymbals do not replay the right channel on the left of the next stroke', () => {
  for (const style of ['brush', 'acoustic']) for (const lane of ['o', 'rd', 'cr']) {
    const [, right] = hit(style, lane);
    const [left] = hit(style, lane, .67, 7 + 7919);
    assert.ok(Math.abs(stats(right, left, rate).correlation) < .5, style + ' ' + lane);
  }
});

test('omitting the seed preserves stereo and replays the default stroke', () => {
  for (const style of ['brush', 'acoustic']) for (const lane of ['o', 'rd', 'cr']) {
    const out = render({style}, {lane, vel: .67, dur: .19}, 11025);
    assert.ok(stats(out[0], out[1], 11025).correlation < .98, style + ' ' + lane);
    assert.deepEqual(out, hit(style, lane, .67, 1, 11025));
  }
});

test('soft drum tails reach zero after the velocity filter', () => {
  for (const style of ['brush', 'acoustic']) for (const lane of ['s', 'r', 'h', 'p', 'o', 'rd', 'rb', 'cr', 'lt', 'mt', 'ht']) {
    const out = hit(style, lane, .25);
    for (const channel of Array.isArray(out) ? out : [out]) assert.equal(Math.abs(channel.at(-1)), 0, style + ' ' + lane);
  }
});

test('acoustic percussion stays finite and replays from the seed at preview and mix rates', () => {
  for (const sr of [8000, 48000, 96000]) for (const style of ['brush', 'acoustic']) {
    for (const lane of ['k', 's', 'r', 'h', 'p', 'o', 'rd', 'rb', 'cr', 'lt', 'mt', 'ht']) {
      const out = hit(style, lane, 1, 173, sr);
      assert.deepEqual(out, hit(style, lane, 1, 173, sr));
      for (const channel of Array.isArray(out) ? out : [out]) {
        const {finite, peakDb, dc} = stats(channel, channel, sr);
        assert.ok(finite && peakDb > -54 && peakDb < 12 && Math.abs(dc) < .003, style + ' ' + lane + ' ' + sr);
        assert.ok(Math.abs(channel.at(-1)) < .0001);
      }
    }
  }
});

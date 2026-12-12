// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {render} from '../audio/engines/drums.mjs';
import {balance, stats} from '../audio/meter.mjs';
import {lanes} from '../track/catalog.mjs';

const rate = 44100;
const hit = (lane, vel = .8, seed = 7, sr = rate) =>
  render({style: 'impact'}, {lane, vel, seed, dur: .2}, sr);

function rms(x, start, end) {
  const a = Math.round(start * rate), b = Math.round(end * rate);
  let sum = 0;
  for (let i = a; i < b; i++) sum += (x[i] ?? 0) ** 2;
  return Math.sqrt(sum / (b - a));
}

test('Impact covers the drum lanes and replays each strike from its seed', () => {
  for (const lane of Object.keys(lanes)) {
    const pcm = hit(lane, .8, 7, 11025);
    for (const channel of Array.isArray(pcm) ? pcm : [pcm]) {
      let peak = 0;
      for (const x of channel) peak = Math.max(peak, Math.abs(x));
      assert.ok(peak > .001 && peak < 4, lane + ' peaks at ' + peak);
    }
    assert.deepEqual(pcm, hit(lane, .8, 7, 11025));
  }
  for (const lane of ['k', 's', 'c', 'h', 'p', 'o', 'lt', 'mt', 'ht', 'r', 'rb']) {
    assert.notDeepEqual(hit(lane), hit(lane, .8, 8), lane + ' varies on a repeated strike');
    assert.notDeepEqual(hit(lane), hit(lane, .3), lane + ' responds to softer hits');
  }
});

test('the kick settles into the sub band and leaves space for the offbeat at 165 BPM', () => {
  const kick = hit('k'), halfBeat = 30 / 165;
  const body = rms(kick, .015, .065), bands = balance(kick, kick, rate);
  assert.ok(rms(kick, 0, .012) > .8 * body);
  assert.ok(rms(kick, halfBeat, halfBeat + .05) < .15 * body);
  assert.ok(kick.length < 2 * halfBeat * rate);
  assert.ok(bands.sub > -8 && bands.mid > -28);
  assert.ok(Math.abs(stats(kick, kick, rate).dc) < .002);
});

test('the kick and three shell pitches settle to G, G, D, and G at each sample rate', () => {
  for (const sr of [11025, 44100, 48000]) {
    for (const [lane, hz] of [['k', 49], ['lt', 98], ['mt', 147], ['ht', 196]]) {
      const x = hit(lane, .8, 7, sr), rising = [];
      for (let i = Math.ceil(.07 * sr); i < .15 * sr; i++)
        if (x[i - 1] <= 0 && x[i] > 0) rising.push(i);
      const frequency = (rising.length - 1) * sr / (rising.at(-1) - rising[0]);
      assert.ok(Math.abs(frequency / hz - 1) < .025, lane + ' at ' + sr + ' measures ' + frequency + ' Hz');
    }
  }
});

test('a short snare, stereo clap, and two hat lengths separate fast backbeats', () => {
  const snare = hit('s'), [left, right] = hit('c'), closed = hit('h'), [open] = hit('o');
  const {correlation} = stats(left, right, rate);
  assert.ok(correlation > .15 && correlation < .65);
  assert.ok(rms(snare, .15, .18) < .08 * rms(snare, 0, .03));
  assert.ok(rms(left, .02, .027) > rms(left, .07, .077));
  assert.ok(rms(closed, .05, .075) < .2 * rms(closed, 0, .025));
  assert.ok(rms(open, .10, .125) > .25 * rms(open, 0, .025));
  assert.ok(balance(closed, closed, rate).air > -5);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack, formatTrack} from '../track/index.mjs';
import {describeBuses} from '../audio/describe.mjs';
import {createEcho} from '../audio/fx.mjs';

const rate = 8000;
function bounce(word) {
  const text = 'v19.Swing/echo=8.fb65.wow0' + word + '/p:piano.dly70/A=chords:C;p:x';
  const saved = formatTrack(parseTrack(text));
  const {echo} = describeBuses(parseTrack(saved));
  const impulse = new Float32Array(rate), zero = new Float32Array(rate);
  const left = new Float32Array(rate), right = new Float32Array(rate);
  impulse[0] = 1;
  createEcho(rate, echo).process(impulse, zero, left, right, rate, {time: 0, secondsPerBeat: .5});
  return [left, right];
}

test('a left send crosses on the second repeat unless ping is off', () => {
  const [l, r] = bounce('');
  const loud = sample => Math.abs(sample) > .01;
  assert.ok(l.subarray(rate / 4, rate / 2).some(loud));
  assert.ok(!r.subarray(0, rate / 2).some(loud));
  assert.ok(r.subarray(rate / 2).some(loud));
  for (const word of ['.ping', '.ping1', '.ping100']) assert.deepEqual(bounce(word), [l, r], word);
  const [straight, silent] = bounce('.ping0');
  assert.ok(straight.subarray(rate / 2).some(loud));
  assert.ok(!silent.some(Boolean));
});

test('a narrower echo keeps each repeat in the mono mix and scales the stereo difference', () => {
  const [l, r] = bounce('.ping');
  for (const width of [2, 27, 50, 92, 99]) {
    const [left, right] = bounce('.ping' + width);
    for (let i = 0; i < rate; i++) {
      if (Math.abs(left[i] + right[i] - (l[i] + r[i])) > 1e-6)
        assert.fail('mono echo changed at ' + i + ' with ping' + width);
      if (Math.abs(left[i] - right[i] - (l[i] - r[i]) * width / 100) > 1e-6)
        assert.fail('stereo difference at ' + i + ' ignores ping' + width);
    }
  }
});

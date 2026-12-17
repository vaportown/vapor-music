// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createRenderer, noteCache, renderStems} from '../audio/mixer.mjs';
import {performanceFor} from '../check.mjs';

const rate = 12000;
function field(inst, clip, bars = 12) {
  return performanceFor('v19.Shore/human=0/tempo=100/auto=off/bed:' + inst +
    '/A=bars:' + bars + ';bed:' + clip);
}

function similarity(samples, seconds, lag) {
  let x = 0, y = 0, dot = 0;
  const start = Math.round(seconds * rate), shift = Math.round(lag * rate);
  for (let i = start; i < start + rate; i++) {
    const a = samples[i], b = samples[i+shift];
    dot += a*b;
    x += a*a;
    y += b*b;
  }
  assert.ok(x > 0 && y > 0);
  return dot / Math.sqrt(x*y);
}

test('field sounds keep moving past the bar and the end of the noise buffer', () => {
  for (const inst of ['surf', 'vinyl', 'wind']) {
    const run = clip => renderStems(field(inst,clip), {rate,tail:1}).stems.get('bed').left;
    const bars = run('x');
    const held = run('x,-*11');
    assert.ok(Math.abs(similarity(bars,1,2.4)) < .1, inst);
    assert.ok(Math.abs(similarity(held,1,8.4)) < .1, inst);
    assert.ok(held.every((v,i) => Math.abs(v - bars[i]) < .000001), inst);
    const gap = run('x,.,x,-*9');
    assert.ok(gap.slice(rate*4,rate*4.6).every(v => v === 0), inst);
  }
});

test('a late audition reaches the same wave as a continuous read without caching every bar', () => {
  const p = field('surf', 'x');
  const cache = noteCache(4);
  const read = createRenderer(p,{rate,cache,tail:0});
  const [all] = read.render(rate * 28);
  const from = 22.759;
  const seek = createRenderer(p,{rate,cache,from,tail:0});
  const [part] = seek.render(rate * 4);
  // A seek starts with a fresh master envelope. Compare the signal after
  // attack, allowing a relative error of -65 dB for that gain difference.
  let power = 0, error = 0;
  for (let i = rate; i < part.length; i++) {
    const sample = all[Math.round(from*rate) + i];
    power += sample ** 2;
    error += (sample - part[i]) ** 2;
  }
  assert.ok(10 * Math.log10(error / power) < -65);
  assert.equal(cache.size,1);
});

test('the wave itself follows absolute frames across a crossfade on a cold read', async () => {
  const {mixTexture, render} = await import('../audio/engines/field.mjs');
  const [L,R] = render({texture:'surf'}, {}, rate);
  const wave = (start, at, length) => {
    const l = new Float32Array(length), r = new Float32Array(length);
    mixTexture({start, at, loop:rate * 30, pcm:{L,R}}, l, r, 0, length, rate, 1, 1);
    return [l,r];
  };
  const full = wave(0,0,rate*18);
  for (const start of [0, 7*rate]) {
    const fragment = wave(start,10*rate-start,6*rate);
    for (const [i, samples] of fragment.entries())
      assert.ok(samples.every((v,j) => v === full[i][10*rate+j]));
  }
});

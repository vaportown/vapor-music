// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {midiHz, tau} from '../audio/dsp.mjs';
import {patches, renderNote} from '../audio/patches.mjs';
import {renderStems, createRenderer, noteCache} from '../audio/mixer.mjs';
import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';

function level(x, rate, f, t, width = .032) {
  const length = Math.round(width * rate), at = Math.round(t * rate) - Math.floor(length / 2);
  let a = 0, b = 0;
  for (let i = 0; i < length; i++) {
    const phase = tau * f * i / rate;
    const sample = x[at + i] * (1 - Math.cos(tau * i / length));
    a += sample * Math.sin(phase); b += sample * Math.cos(phase);
  }
  return 2 * Math.hypot(a, b) / length;
}

const patch = patches.vibes;
const strike = (pitch, rate, vel, params = {}, p = patch) =>
  renderNote(p, {pitch, hz:midiHz(pitch), vel, dur:1, seed:31, ...params}, rate);

test('a vibraphone tube builds after the mallet strike and the motor shades the upper modes in opposition', () => {
  for (const rate of [11025, 48000]) {
    const hz = midiHz(60), x = strike(60, rate, 1);
    const power = (mode, t) => level(x, rate, mode * hz, t, .022);
    assert.ok(power(1, .09) > 1.25 * power(1, .012), 'tube buildup at ' + rate);
    assert.ok(power(10, .012) > .3 * power(1, .012), 'tip at ' + rate);
    assert.ok(power(10, .25) < .1 * power(10, .012), 'brief high mode at ' + rate);
    const turn = 1 / patch.tremRate;
    const a = .75 * turn, b = 1.25 * turn, c = 1.75 * turn;
    const change = mode => Math.sqrt(power(mode,a) * power(mode,c)) / power(mode,b);
    assert.ok(change(1) > 1.25 && change(4) < .8, 'fin opening at ' + rate);
  }
});

test('two ringing bars struck half a pulse apart share one motor across seeks and cache hits', () => {
  const rate = 22050, half = .5 / patch.tremRate;
  const p = perform(parseTrack('v19.R/human=0/master=glue0.sat0.gain-10/a:vibes.rev0/A=chords:C;a:KC4-A4-'));
  assert.equal(p.events.length, 2);
  p.events = p.events.map((e,i) => ({...e, t:.131 + half*i, d:1.5, ring:false, vel:.8}));
  const cache = noteCache();
  const print = () => renderStems(p,{rate,tail:0,cache}).stems.get('a').left;
  const x = print(), bytes = cache.bytes;
  const phase = t => level(x,rate,midiHz(60),t,.05) / level(x,rate,440,t,.05);
  const ratios = Array.from({length:21},(_,i) => phase(.52+i*.02));
  assert.ok(Math.max(...ratios)/Math.min(...ratios) < 1.28, 'shared fan');
  const from = .687, at = Math.round(from * rate);
  const whole = createRenderer(p, {rate,cache,tail:0}).render(rate)[0];
  const seek = createRenderer(p, {rate,cache,from,tail:0}).render(rate-at)[0];
  const error = seek.slice(2500).reduce((max,s,i)=>Math.max(max, Math.abs(s-whole[at+2500+i])),0);
  assert.ok(error < .0003, 'seek at the same motor phase');
  for (const e of p.events) e.t += half;
  print();
  assert.equal(cache.bytes,bytes);
  assert.equal(cache.size,2);
});

test('a tuned bar keeps ringing after the upper modes finish, including a seek past the cached attack', () => {
  const rate = 11025, from = 7.3;
  const track = 'v19.R/human=0/tempo=120/master=glue0.sat0.gain-10/a:vibes.rev0.tune=33_0_0_0_0_0_0_0_0_0_0_0/A=chords:C*5;a:KC4...,.*4';
  const song = perform(parseTrack(track)), cache = noteCache();
  assert.equal(song.events.length, 1);
  assert.ok(song.events[0].ring);
  const continuous = createRenderer(song, {rate, cache});
  continuous.render(Math.round(from * rate));
  const x = continuous.render(rate)[0];
  const seek = createRenderer(song, {rate, cache, from});
  const y = seek.render(rate)[0];
  const hz = midiHz(60 + .33);
  assert.ok(level(y, rate, hz, .5, .6) > 4 * level(y, rate, midiHz(60), .5, .6));
  assert.ok(y.slice(rate / 3).every((v, i) => Math.abs(v - x[Math.floor(rate / 3) + i]) < 1e-5));
  assert.equal(cache.size, 1);
  assert.ok(cache.bytes < 4 * rate * from);
});

test('a stopped fan leaves the mallet, strike dynamics, and written release audible', () => {
  const rate = 16000, quiet = {...patch, tremolo:0};
  const hit = strike(60, rate, .85, {}, quiet);
  assert.deepEqual(hit, strike(60, rate, .85, {}, {...patch, tremRate:0}));
  const soft = strike(60, rate, .33, {}, quiet), hz = midiHz(60);
  const ratio = x => level(x,rate,10*hz,.028)/level(x,rate,hz,.028);
  assert.ok(ratio(hit) > 2 * ratio(soft));
  const other = strike(60, rate, .85, {seed:7104}, quiet);
  assert.notDeepEqual(hit.subarray(0,140),other.subarray(0,140));
  const damped = strike(60, rate, .85, {dur:.1}, quiet);
  assert.deepEqual(hit.slice(0,1600),damped.slice(0,1600));
  assert.ok(level(damped,rate,hz,.47) < .05 * level(hit,rate,hz,.47));
  assert.equal(Math.abs(damped.at(-1)),0);
  assert.ok(strike(127,8000,1).every(v=>v===0));
});

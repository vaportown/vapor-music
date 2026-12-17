// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {instrument, lanes} from '../track/catalog.mjs';
import {patches, renderNote, shapePatch, shaperChanges} from '../audio/patches.mjs';
import {insertOrder, spaces} from '../audio/fx.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';
import {balance} from '../audio/meter.mjs';
import {check} from '../check.mjs';
import {render} from '../index.mjs';

const plucked = ['mandolin', 'oud', 'kora', 'charango', 'heavy', 'pipa', 'tanpura'];
const colors = [...plucked, 'bandoneon', 'erhu', 'bansuri', 'quena', 'dizi', 'coranglais', 'tabla', 'balafon', 'gong'];
function play(id, rate, {pitch = instrument(id).center, vel = .76, seed = 7, dur = .54, lane, glideFrom, ...params} = {}) {
  const patch = shapePatch(id, Object.entries(params).map(([name, v]) => [name, [v]]));
  const out = renderNote(patch, {pitch, hz: midiHz(pitch), dur, vel, seed, lane, glideFrom}, rate);
  return Array.isArray(out) ? out[0] : out;
}

test('both strings of a ringing course finish without contaminating the next part', () => {
  const pitches = {harpsi:65, mandolin:67, oud:57, charango:60};
  for (const [id, pitch] of Object.entries(pitches)) {
    for (const rate of [44100, 48000]) {
      const note = {pitch, hz:midiHz(pitch), vel:.8, dur:1, seed:7, ring:true};
      const out = renderNote(patches[id], note, rate);
      assert.ok(out.every(Number.isFinite), id + ' at ' + rate);
    }
  }
  const {left, rate} = render('v19.P/tempo=80/a:mandolin/b:piano/A=chords:C,C,C;a:KG4,.,.;b:x-x-,x-x-,x-x-');
  for (const bar of [1,2]) {
    const piano = left.subarray(bar * 3 * rate, (bar + 1) * 3 * rate);
    assert.ok(piano.some(v => Math.abs(v) > .01), 'missing piano in bar ' + (bar + 1));
  }
});

function projection(signal, rate, hz, center, length) {
  const n = Math.round(length * rate), first = Math.round(center * rate - n / 2);
  let a = 0, b = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const w = 1 - Math.cos(tau * i / n), sample = signal[first + i];
    const phase = tau * hz * (first + i) / rate;
    a += w * sample * Math.cos(phase);
    b += w * sample * Math.sin(phase);
    sum += w * sample * sample;
  }
  return {fraction: 2 * (a * a + b * b) / (n * sum), phase: Math.atan2(-b, a) / tau};
}
const portion = (signal, rate, hz, center, length = .05) => projection(signal, rate, hz, center, length).fraction;
function energy(signal, i = 0, n = signal.length - i) {
  let e = 0;
  for (const end = Math.min(i + n, signal.length); i < end; i++) e += signal[i] ** 2;
  return e;
}

test('the ensemble plays from the score at preview and export rates', () => {
  for (const id of colors) {
    assert.ok(patches[id], id);
    assert.deepEqual(check('v19.Tune/a:' + id + '/A=chords:C;a:K1-3-5-6-').warnings, [], id);
    for (const rate of [11025, 48000]) {
      const sound = play(id, rate);
      const e = energy(sound);
      assert.ok(e > .001 * rate && e < rate && sound.every(v => Math.abs(v) < 4), id + ' at ' + rate);
      assert.deepEqual(sound, play(id, rate));
      assert.notDeepEqual(sound, play(id, rate, {seed: 884}));
    }
  }
});

test('the skins kit responds on every lane and changes the stroke for each hand position', () => {
  const signatures = new Set();
  for (const [lane, {gm}] of Object.entries(lanes)) {
    const hit = play('skins', 16000, {lane, pitch: gm});
    assert.ok(energy(hit) > .01 && hit.every(Number.isFinite), lane);
    if (['k', 's', 'r', 'c', 'lt', 'mt', 'ht', 'h', 'p', 'o'].includes(lane)) {
      assert.notDeepEqual(hit, play('perc', 16000, {lane, pitch: gm}), lane);
      signatures.add(energy(hit));
    }
  }
  assert.equal(signatures.size, 10);
});

test('playing controls change the instrument and keep unsupported controls visible to the linter', () => {
  for (const id of ['nylon', 'steel', 'pizz', ...plucked]) assert.ok(shaperChanges(id, 'pick'), id);
  for (const id of ['violin', 'erhu', 'strings', 'clarinet', 'flute', 'bansuri', 'quena', 'coranglais', 'bandoneon', 'dizi', 'harmonica']) {
    assert.ok(shaperChanges(id, 'pressure'), id);
    assert.ok(shaperChanges(id, 'body'), id);
    assert.ok(shaperChanges(id, 'port'), id);
  }
  assert.ok(!shaperChanges('sub', 'pressure') && !shaperChanges('flute', 'pick'));
  for (const id of ['booth', 'chamber', 'courtyard', 'scoring', 'spring']) assert.ok(spaces[id], id);
  for (const name of ['tape', 'double']) assert.ok(insertOrder.some(w => w.name === name));
  assert.deepEqual(check('v19.Touch/space=chamber/a:oud.pick19.body60.tape20/b:erhu.pressure68.double25/A=chords:Dm;a:K1-5-;b:K3-2-').warnings, []);
  assert.deepEqual(check('v19.Slide/a:bansuri.port160/b:erhu.port75/A=chords:Dm;a:K1-p3-;b:K4-p2-').warnings, []);
});

test('a marked slide passes through the midpoint in cents and settles within the port time', () => {
  const rate = 22050;
  for (const id of ['bansuri', 'erhu', 'quena', 'clarinet', 'harmonica', 'dizi']) {
    const note = {pitch: 69, dur: .8, port: 600, vib: 0};
    const slide = play(id, rate, {...note, glideFrom: 57});
    const direct = play(id, rate, {...note, port: 0});
    assert.deepEqual(direct, play(id, rate, {...note, glideFrom: 57, port: 0}));
    for (const [hz, center] of [[220, .04], [midiHz(63), .3], [440, .7]]) {
      const fraction = portion(slide, rate, hz, center, .036);
      assert.ok(fraction > .025, id + ' at ' + hz + ' Hz has ' + fraction);
    }
    assert.ok(portion(direct, rate, 220, .04) < .01, id);
  }
});

test('a string bend and a trombone glissando can start above or below the target', () => {
  const rate = 22050;
  for (const id of ['crunch', 'heavy', 'trombone', 'nylon', 'harmonica']) {
    assert.ok(shaperChanges(id, 'port'), id);
    for (const start of [49, 61]) {
      const pitch = 55, note = {pitch, vel: .87, dur: .65, port: 340, vib: 0};
      const clip = play(id, rate, {...note, glideFrom: start});
      const direct = play(id, rate, {...note, port: 0});
      assert.deepEqual(direct, play(id, rate, {...note, glideFrom: start, port: 0}));
      for (const [key, center] of [[start, .028], [(start + pitch) / 2, .17], [pitch, .38]]) {
        const expected = portion(clip, rate, midiHz(key), center, .042);
        const other = portion(clip, rate, midiHz(key === start ? pitch : start), center, .042);
        assert.ok(expected > .02 && expected > other * 2, id + ' at ' + key + ' has ' + expected + ' vs ' + other);
      }
    }
  }
});

test('low bronze pairs retain upper modes and a struck bar loses treble during its tail', () => {
  const rate = 24000;
  for (const pitch of [54, 60, 66, 69]) {
    const pair = play('gamelan', rate, {pitch});
    const {presence} = balance(pair, pair, rate);
    assert.ok(presence > -25 && presence < -5, pitch + ' measured ' + presence);
    assert.ok(portion(pair, rate, midiHz(pitch), .075, .115) > .2, pitch);
  }
  for (const id of ['marimba', 'vibes', 'balafon', 'gamelan']) {
    const hit = play(id, rate, {pitch: 60, dur: .58});
    const attack = hit.subarray(0, rate * .08), tail = hit.subarray(rate * .3, rate * .42);
    const start = balance(attack, attack, rate).presence;
    assert.ok(start > -30 && start > balance(tail, tail, rate).presence + 3, id + ' starts at ' + start);
  }
});

test('wrist pressure lifts the low tabla, a ringing treble stroke holds its pitch', () => {
  const rate = 24000;
  for (const pitch of [45, 57]) {
    const hit = play('tabla', rate, {pitch});
    const hz = midiHz(pitch);
    const pitchAt = t => portion(hit, rate, hz, t, .08) - portion(hit, rate, hz * .90, t, .08);
    assert.ok(pitchAt(.045) * (pitch < 52 ? -1 : 1) > .08, pitch + ' onset');
    assert.ok(pitchAt(.22) > .08, pitch + ' release');
  }
});

test('a coupled string or paired course always carries the written fundamental', () => {
  const rate = 22050;
  for (const id of ['nylon', 'steel', 'pizz', 'harp', 'clav', 'sitar', 'slap', 'pickbass', 'fingerbass', ...plucked]) {
    const center = instrument(id).center;
    for (const pitch of [center - 4, center, center + 5]) for (const seed of [7, 118]) {
      const pluck = play(id, rate, {pitch, seed});
      const fundamental = portion(pluck, rate, midiHz(pitch), .1, .088);
      assert.ok(fundamental > .045, id + ' ' + pitch + ' carries ' + fundamental + ' for seed ' + seed);
    }
  }
});

test('a high gain palm mute leaves room for the following attack', () => {
  const rate = 24000;
  const hit = play('heavy', rate, {pitch: 43, vel: 1, dur: .5});
  const edge = energy(hit, 0, .1 * rate), tail = energy(hit, .35 * rate, .1 * rate);
  const bands = balance(hit, hit, rate);
  assert.ok(bands.presence > -25 && bands.air < bands.presence - 8);
  assert.ok(edge > 55 * tail);
  assert.ok(Math.abs(hit.reduce((a, b) => a + b, 0) / hit.length) < .004);
});

test('an open bronze stroke clears the render tail while a drone string keeps ringing', () => {
  const rate = 22050;
  const hit = (id, pitch) => renderNote(patches[id], {hz: midiHz(pitch), pitch, dur: .24, ring: true, vel: .76, seed: 7}, rate);
  for (const pitch of [48, 60, 69]) {
    const bar = hit('gamelan', pitch);
    assert.ok(energy(bar, rate, rate / 4) > energy(bar, 0, rate / 4) * .01);
    assert.ok(energy(bar, 4 * rate) < energy(bar) * 1e-6, pitch);
  }
  const string = hit('tanpura', 45);
  const tail = energy(string, 2 * rate, rate / 4) / energy(string, 0, rate / 4);
  assert.ok(tail > .0003 && tail < .1, 'drone tail ' + tail);
  const root = portion(string, rate, 110, .56, .14);
  assert.ok(root > .08 && root < .72, 'drone root ' + root);
  assert.ok(portion(string, rate, 110, 2.1, .14) > .08);
});

test('dizi film, double reed, and cylindrical reed leave distinct harmonic signatures', () => {
  const rate = 44100;
  const tone = id => renderNote({...patches[id], vib: 0, breath: 0, drift: 0, pressure: .9}, {
    pitch: 69, hz: 440, dur: .6, vel: .84, seed: 7,
  }, rate);
  const bore = tone('clarinet'), pair = tone('oboe');
  const overtone = (x, multiple) => portion(x, rate, 440 * multiple, .21, .14);
  assert.ok(overtone(bore, 3) > 6 * overtone(bore, 2));
  assert.ok(overtone(pair, 2) > 8 * overtone(bore, 2));
  const film = tone('dizi'), pipe = tone('flute');
  const buzz = x => [9, 10, 11, 12, 13].reduce((sum, h) => sum + overtone(x, h), 0);
  assert.ok(buzz(film) > 12 * buzz(pipe));
});

test('extreme playable controls stay finite across registers, rates, and stroke seeds', () => {
  const ids = ['pipa', 'tanpura', 'oud', 'heavy', 'slap', 'erhu', 'bansuri', 'trombone', 'sax', 'clarinet', 'bandoneon', 'gamelan'];
  for (const [index, id] of ids.entries()) for (const offset of [-15, 12]) {
    const pitch = instrument(id).center + offset, seed = (pitch + index) * 97;
    const rate = [11025, 22050, 44100, 48000, 96000][(seed + index) % 5];
    const clip = play(id, rate, {pitch, seed, dur: .09, vel: 1, body: 6000, bright: 100, pick: -300, pressure: 150,
      glideFrom: index % 2 ? pitch - 7 : undefined, port: 1e8});
    assert.ok(energy(clip) > .001 && clip.every(v => Number.isFinite(v) && Math.abs(v) < 8), id + ' at ' + rate);
  }
});

test('an open gong or bowl clears the stock tail and an explicit release can extend it', () => {
  const rate = 11025;
  for (const id of ['bowls', 'gong']) {
    assert.ok(patches[id], id);
    const note = {pitch: 33, hz: 55, seed: 17, vel: .81, dur: .3, ring: true};
    const struck = renderNote(patches[id], note, rate);
    assert.ok(struck.length < 4 * rate && struck.length > 2 * rate, id + ' stock ring ' + struck.length / rate);
    assert.ok(Math.abs(struck.at(-1)) < 1e-6, id);
    const extended = renderNote(shapePatch(id, [['rel', [1200]]]), note, rate);
    assert.deepEqual(extended.slice(0, rate), struck.slice(0, rate));
    assert.ok(energy(extended, 4 * rate) > energy(extended) * .00001);
    const damped = renderNote(patches[id], {...note, ring: false}, rate);
    assert.ok(energy(damped, rate) < energy(struck, rate) * .003);
  }
});

test('a bronze gong settles to pitch with two audible components around its octave', () => {
  for (const rate of [11025, 48000]) {
    const sample = renderNote(patches.gong, {pitch: 35, hz: midiHz(35), dur: 2.25, vel: .9, seed: 7}, rate);
    // Resolve the 2.2 Hz doublet. At the midpoint both components are
    // two full bins away, at the first null of the Hann window.
    const hz = midiHz(35), part = f => portion(sample, rate, f, 1.15, 4 / (.036 * hz));
    assert.ok(part(hz) > .23 && part(hz) > 5 * part(hz * .98));
    const drift = projection(sample, rate, hz, .88, .32).phase - projection(sample, rate, hz, .4, .32).phase;
    const cents = 1200 * Math.log2(1 + (drift - Math.round(drift)) / (hz * .48));
    assert.ok(Math.abs(cents) < 1, rate + ' Hz output drifted by ' + cents + ' cents');
    assert.ok(part(2 * hz) > .025 && part(1.964 * hz) > .025);
    assert.ok(part(1.982 * hz) < .02);
  }
});

test('a bass marimba strike moves from the bar’s high modes to a ringing tube', () => {
  for (const rate of [11025, 44100, 48000]) {
    const root = midiHz(48);
    const x = play('marimba',rate,{pitch:48,vel:.88,dur:.67});
    const partial = (n,t) => portion(x,rate,root*n,t+.029,.057);
    assert.ok(partial(10.08,0) > partial(1,0),rate+' Hz, attack');
    assert.ok(partial(10.08,.22) < .16 * partial(1,.22),rate+' Hz, decay');
    const at = t => {
      let power = 0;
      for (let i = Math.round(t*rate); i<Math.round((t+.052)*rate); i++) power += x[i]**2;
      return power * portion(x,rate,root,t+.027,.052);
    };
    assert.ok(at(.11) > at(0) * 2,rate+' Hz, tube buildup');
  }
});

test('vowel formants follow the edited body control on a warm wavetable cache', () => {
  const voice = body => render('v19.T/a:flute.vowel=a.body' + body + '/A=chords:C;a:KC4', {rate:22050}).left;
  const dry = voice(0), resonant = voice(100);
  assert.ok(resonant.some((s, i) => Math.abs(dry[i] - s) > 1e-4));
  assert.deepEqual(voice(0), dry);
  assert.deepEqual(voice(100), resonant);
});

test('a vowel or organ above the output bandwidth cannot poison the rest of a low-rate mix', () => {
  for (const id of ['church','chop','vocoder','choirpad']) {
    const above = play(id, 8000, {pitch:127});
    assert.ok(above.every(sample => sample === 0), id);
    const descending = play(id, 8000, {pitch:69, glideFrom:127});
    assert.ok(descending.every(Number.isFinite), id);
    assert.ok(descending.subarray(1600).some(sample => Math.abs(sample) > .001), id);
  }
  const {left, right} = render('v19.C/tempo=120/a:church/p:piano/A=chords:C,C;a:KG9,.;p:x,x', {rate:8000});
  for (const channel of [left, right])
    assert.ok(channel.subarray(16000, 32000).some(sample => Math.abs(sample) > .01));
});

test('out-of-band glides cannot drive a saw or pulse phase outside its cycle', () => {
  for (const id of ['contour','glide','poly']) for (const rate of [8000,11025,16000]) {
    const above = play(id, rate, {pitch:127});
    assert.ok(above.every(v => v === 0), id + ' above bandwidth at ' + rate);
    const audible = play(id, rate, {pitch:64, glideFrom:127});
    assert.deepEqual(audible, play(id, rate, {pitch:64}), id + ' from above at ' + rate);
    assert.ok(audible.some(v => Math.abs(v) > .03));
    assert.ok(audible.every(v => Math.abs(v) < 2));
    assert.notDeepEqual(audible, play(id, rate, {pitch:64, glideFrom:52}));
  }
});

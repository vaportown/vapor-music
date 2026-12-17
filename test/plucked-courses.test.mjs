// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {patches, renderNote} from '../audio/patches.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';

const rates = [11025, 44100, 48000];
const seeds = [7, 118, 201];
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const db = ratio => 10 * Math.log10(ratio);

function pluck(id, pitch, rate, seed, changes = {}, dur = .18) {
  return renderNote({...patches[id], ...changes}, {pitch, hz: midiHz(pitch), dur, vel: .72, seed}, rate);
}

// A Hann window keeps the strong partials out of the neighboring body modes.
function measure(samples, rate, start, seconds, hz = 0) {
  const from = Math.round(start * rate), n = Math.round(seconds * rate);
  let re = 0, im = 0, sum = 0, slope = 0;
  for (let i = 0; i < n; i++) {
    const w = 1 - Math.cos(tau * i / n), y = samples[from + i];
    sum += w * y * y;
    slope += w * (y - (samples[from + i - 1] ?? 0)) ** 2;
    if (hz) {
      const theta = tau * i * hz / rate;
      re += y * w * Math.cos(theta);
      im += y * w * Math.sin(theta);
    }
  }
  return {power: sum / n, partial: 2 * (re * re + im * im) / (n * n), brightness: slope / sum};
}

function octave(id, pitches, rate, changes) {
  return db(median(pitches.flatMap(pitch => seeds.map(seed => {
    const x = pluck(id, pitch, rate, seed, changes);
    const at = h => measure(x, rate, .022, .088, h * midiHz(pitch)).partial;
    return at(2) / at(1);
  }))));
}

function decay(id, pitches, rate) {
  return db(median(pitches.map(pitch => {
    const x = pluck(id, pitch, rate, 7, {}, .7);
    const power = t => measure(x, rate, t, .1).power;
    return power(.54) / power(.02);
  })));
}

test('the body sounds below a high string at release, then fades before the string', () => {
  for (const [id, pitch, mode] of [['kora', 69, 104], ['charango', 76, 243], ['pipa', 71, 219]]) {
    for (const rate of rates) {
      const notes = [7, 8, 118].map(seed => pluck(id, pitch, rate, seed, {}, .32));
      const level = t => db(median(notes.map(samples => {
        const {partial, power} = measure(samples, rate, t, .05, mode);
        return partial / power;
      })));
      const hit = level(0), body = level(.19);
      assert.ok(hit > -36 && hit < -8 && body < hit - 14, id + ' at ' + rate + ' Hz, ' + hit + ' to ' + body + ' dB');
    }
  }
});

test('the lower charango course carries its octave even when plucked at the midpoint', () => {
  for (const rate of rates) {
    // At the midpoint the second harmonic of one string nearly disappears.
    // The upper string of the octave pair contributes its own fundamental.
    const paired = octave('charango', [64, 65], rate, {pick: .5});
    const unison = octave('charango', [67, 69], rate, {pick: .5});
    assert.ok(paired > -9 && paired < 0 && unison < paired - 10, rate + ' Hz, ' + paired + ' vs ' + unison + ' dB');
    const loss = decay('charango', [64, 67, 69, 72, 76], rate);
    assert.ok(loss > -22 && loss < -8, rate + ' Hz, open courses ' + loss + ' dB');
  }
});

test('kora treble strings bring out the second partial above the thumb part', () => {
  for (const rate of rates) {
    const middle = octave('kora', [55, 57, 59, 60, 62, 64], rate);
    const high = octave('kora', [67, 69, 71, 72, 74, 76, 79], rate);
    assert.ok(middle < -6 && high > middle + 2 && high < 1, rate + ' Hz, ' + middle + ' to ' + high + ' dB');
  }
});

test('the open pipa strings ring longer than the upper fretted notes', () => {
  for (const rate of rates) {
    const open = decay('pipa', [45, 50, 52, 57], rate);
    const fretted = decay('pipa', [62, 64, 66], rate);
    assert.ok(open > -12 && open < -2 && fretted < open - 3 && fretted > -21, rate + ' Hz, ' + open + ' vs ' + fretted + ' dB');
  }
});

test('pipa thumb strokes have a softer attack than the finger stroke for the same excitation seed', () => {
  for (const rate of rates) {
    // Compare the high-frequency energy of each attack with the thumb variation disabled.
    const change = strokes => median([62, 64, 66, 69, 71, 74].flatMap(pitch => strokes.map(seed => {
      const brightness = patch => measure(pluck('pipa', pitch, rate, seed, patch, .05), rate, 0, .023).brightness;
      return db(brightness({}) / brightness({nail: false}));
    })));
    const thumb = change([7, 121]), finger = change([8, 118]);
    assert.ok(thumb < finger - .5, rate + ' Hz, ' + thumb + ' vs ' + finger + ' dB');
  }
});

test('the lowest harp strings radiate their third harmonic through the soundboard', () => {
  for (const rate of rates) {
    const relative = (pitches,h) => db(median(pitches.flatMap(pitch => seeds.map(seed => {
      const x = pluck('harp',pitch,rate,seed,{},.66);
      const at = n => measure(x, rate,.048,.185,n * midiHz(pitch)).partial;
      return at(h)/at(1);
    }))));
    const bass = relative([35,38,41,45,48,52],3);
    const treble = relative([55,59,62,65,69,72],3);
    const second = relative([55,59,62,65,69,72],2);
    assert.ok(bass > -4 && bass < 20 && treble < bass - 6 && treble > -21, [rate,bass,treble]);
    assert.ok(second < -12 && second > -35, [rate, second]);
  }
});

test('stopping a harp string leaves a quiet pitched tail in the open strings', () => {
  for (const rate of rates) {
    const pitch = 62;
    const x = pluck('harp',pitch,rate,118,{},.14);
    const early = measure(x,rate,.023,.088);
    const late = measure(x,rate,.39,.12,midiHz(pitch));
    const level = db(late.power / early.power);
    assert.ok(level < -16 && level > -53 && late.partial > late.power * .75, [rate,level]);
    assert.ok(measure(x,rate,.74,.12).power < late.power * .45);
  }
});

test('a harpsichord jack makes a second, quieter noise after the damper falls', () => {
  for (const rate of rates) {
    const key = pluck('harpsi',59,rate,7,{},.25);
    const held = measure(key,rate,.11,.08).power;
    const thud = measure(key,rate,.307,.046).power;
    const level = db(thud / held);
    assert.ok(level < -17 && level > -49,[rate,level]);
    assert.ok(measure(key,rate,.42,.046).power < thud * .4);
  }
});

test('one harpist prepares a ringing string for a repeat without stopping the others', async () => {
  const {performanceFor} = await import('../studio/core.mjs');
  const {createRenderer} = await import('../audio/mixer.mjs');
  const score = 'v19/tempo=120/human=0/pl:harp/A=chords:I;pl:C4D4C4qE4/B=chords:I;pl:D4...';
  const p = performanceFor(score);
  const before = structuredClone(p.events);
  const renderer = createRenderer(p,{rate:16000});
  const [c,d,again,e,last] = renderer.parts[0].voices.map(v => v.e);
  assert.deepEqual([c.pitch,d.pitch,again.pitch,e.pitch,last.pitch],[60,62,60,64,62]);
  assert.deepEqual([c.ring,d.ring,again.ring,e.ring,last.ring],[false,false,true,false,true]);
  assert.ok(c.d > .9 && c.d < 1 && d.d > 1.4 && d.d < 1.5);
  assert.ok(e.d < .25);
  assert.deepEqual(p.events,before);
});

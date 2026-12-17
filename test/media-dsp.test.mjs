// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {noiseSource} from '../audio/dsp.mjs';
import {downmix, drums, melody, separate} from '../audio/media-dsp.mjs';

const signal = new AbortController().signal;
const sine = (hz, time) => Math.sin(2 * Math.PI * hz * time);

test('a short period between samples keeps the high register through resampling', async () => {
  const pitches = [77, 81, 84, 88, 91, 93, 94, 95, 91];
  for (const rate of [8000, 44100, 48000]) {
    const beat = rate / 4;
    const left = Float32Array.from({length: beat * pitches.length}, (_, i) => {
      const hz = 440 * 2 ** ((pitches[Math.floor(i / beat)] - 69) / 12);
      const t = i % beat / rate;
      const gain = Math.max(0, Math.min(1, t / .008, (.2 - t) / .02));
      // Give A-sharp a stronger second partial close to Nyquist at 8 kHz.
      const second = pitches[Math.floor(i / beat)] === 94 ? 2 : .23;
      return .3 * gain * (sine(hz,t) + second * sine(2 * hz,t));
    });
    const notes = await melody({left, rate}, 'melody', signal);
    assert.deepEqual(notes.map(n => n.pitch), pitches, rate + ' Hz');
    for (const [index,note] of notes.entries()) {
      assert.ok(Math.abs(note.cents) < 10, JSON.stringify({rate,note}));
      assert.ok(Math.abs(note.start - .25 * index) < .035);
    }
  }
});

test('vibrato crossing 2 kHz keeps a sustained high B together', async () => {
  for (const rate of [8000, 44100]) {
    let phase = 0;
    const left = Float32Array.from({length: rate}, (_, i) => {
      const t = i / rate;
      const pitch = 95.36 + .17 * sine(5, t);
      phase += 440 * 2 ** ((pitch - 69) / 12) / rate;
      return .42 * Math.max(0, Math.min(1, t / .03, (.94 - t) / .04)) * sine(1, phase);
    });
    const notes = await melody({left, rate}, 'melody', signal);
    assert.deepEqual(notes.map(n => n.pitch), [95]);
    assert.ok(Math.abs(notes[0].cents - 36) < 5);
    assert.ok(notes[0].start < .035 && notes[0].end > .9);
  }
});

test('YIN recognizes low fundamentals and high sample rates with one channel polarity reversed', async () => {
  for (const [rate, kind, pitches] of [[8000, 'bass', [24, 28, 33]], [96000, 'melody', [55, 59, 64]]]) {
    const left = Float32Array.from({length: Math.round(rate * 1.2)}, (_, i) => {
      const t = i / rate, phase = t % .4;
      const hz = 440 * 2 ** ((pitches[Math.floor(t / .4)] - 69) / 12);
      const envelope = Math.max(0, Math.min(1, phase / .01, (.33 - phase) / .03));
      return .24 * envelope * (sine(hz, t) + .3 * sine(2 * hz, t) + .14 * sine(3 * hz, t));
    });
    const right = left.map(v => -v);
    assert.equal(downmix({left, right}), left);
    const notes = await melody({left, right, rate}, kind, signal);
    assert.deepEqual(notes.map(e => e.pitch), pitches);
    for (const [index, note] of notes.entries()) {
      assert.ok(Math.abs(note.cents) < 10);
      assert.ok(Math.abs(note.start - .4 * index) < .035);
    }
  }
});

test('a bass bend keeps its attack and produces one note at the settled pitch', async () => {
  for (const rate of [16000, 44100]) {
    let phase = 0;
    const left = Float32Array.from({length: rate}, (_, i) => {
      const second = i >= rate / 2, t = i / rate - (second ? .56 : .06);
      if (t < 0 || t > .32) return 0;
      const pitch = second ? 33 - 3.5 * Math.exp(-31 * t) : 29 + 6 * Math.exp(-43 * t);
      phase += 440 * 2 ** ((pitch - 69) / 12) / rate;
      const envelope = Math.min(1, t * 250, (.32 - t) * 100);
      return .3 * envelope * (sine(1, phase) + .3 * sine(2, phase) + .15 * sine(3, phase));
    });
    const notes = await melody({left, rate}, 'bass', signal);
    assert.deepEqual(notes.map(n => n.pitch), [29, 33]);
    for (const [index, note] of notes.entries()) {
      assert.ok(Math.abs(note.start - (.06 + index * .5)) < .01);
      assert.ok(Math.abs(note.end - (.38 + index * .5)) < .02);
    }
  }
});

test('a short grace note and a repeated pitch keep separate attacks', async () => {
  const rate = 16000;
  const phrase = [[33, .04, .12], [34, .12, .42], [34, .50, .68], [33, .68, .9]];
  const left = Float32Array.from({length: rate}, (_, i) => {
    const note = phrase.find(([, a, b]) => i >= a * rate && i < b * rate);
    if (!note) return 0;
    const [pitch, start, end] = note, t = i / rate - start;
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    return .32 * Math.min(1, t * 220, (end - start - t) * 170) * (sine(hz, t) + .2 * sine(2 * hz, t));
  });
  const notes = await melody({left, rate}, 'bass', signal);
  assert.deepEqual(notes.map(n => n.pitch), phrase.map(([pitch]) => pitch));
  for (const [index, note] of notes.entries()) {
    assert.ok(Math.abs(note.start - phrase[index][1]) < .01);
    assert.ok(note.start < note.end);
    if (index) assert.ok(notes[index - 1].end <= note.start);
  }
});

test('detect a kick, hats, and a snare, then end each rapid strike before the next one', async () => {
  const rate = 16000;
  const left = Float32Array.from({length: rate}, (_, i) => {
    const kind = Math.floor(i / 4000), t = i % 4000 / rate;
    if (kind === 0) return .48 * sine(55 + 25 * Math.exp(-70 * t), t) * Math.exp(-20 * t);
    if (kind === 2) return .36 * (sine(215, t) + .4 * sine(792, t)) * Math.exp(-35 * t);
    return .2 * (sine(5214, t) + .4 * sine(4800, t)) * Math.exp(-55 * t);
  });
  const hits = await drums({left, rate}, signal);
  assert.deepEqual(hits.map(e => [e.lane, e.pitch]), [['k', 36], ['h', 42], ['s', 38], ['h', 42]]);
  const roll = Float32Array.from({length: 4800}, (_, i) => {
    const t = i % 960 / rate;
    return .3 * sine(5440, t) * Math.exp(-140 * t);
  });
  const rapid = await drums({left: roll, rate}, signal);
  assert.equal(rapid.length, 5);
  for (let i = 1; i < rapid.length; i++) assert.ok(rapid[i - 1].end <= rapid[i].start);
});

test('a delayed kick body carries the velocity but the first attack sets the time', async () => {
  const rate = 16000;
  const left = Float32Array.from({length: rate}, (_, i) => {
    const t = i / rate - .2;
    if (t < 0) return 0;
    const attack = .17 * sine(61, t) * Math.exp(-37 * t);
    const body = t < .03 ? 0 : .7 * sine(61, t - .03) * Math.exp(-10 * (t - .03));
    return (attack + body) * Math.max(0, Math.min(1, (.65 - t) / .05));
  });
  const hits = await drums({left, rate}, signal);
  assert.deepEqual(hits.map(e => e.lane), ['k']);
  assert.ok(Math.abs(hits[0].start - .2) < .01);
  assert.equal(hits[0].velocity, 120);
});

test('quiet hats survive a loud accent and a snare can strike with the kick', async () => {
  const rate = 16000;
  const left = Float32Array.from({length: rate}, (_, i) => {
    const beat = Math.floor(i * 4 / rate), t = i / rate - beat * .25;
    if (beat === 0 || beat === 2)
      return (beat === 0 ? .24 : .015) * sine(5200, t) * Math.exp(-75 * t);
    const kick = .32 * sine(61, t) * Math.exp(-16 * t);
    if (beat === 1) return kick;
    return kick + .23 * (sine(235, t) + .26 * sine(4620, t)) * Math.exp(-17 * t);
  });
  const hits = await drums({left, rate}, signal);
  assert.deepEqual(hits.map(e => e.lane), ['h', 'k', 'h', 'k', 's']);
  assert.ok(Math.abs(hits[2].start - .5) < .01);
  assert.ok(hits[2].velocity < hits[0].velocity / 2);
  assert.equal(hits[3].start, hits[4].start);
});

test('distinguish a bright hat over a kick from a quieter hat over a snare', async () => {
  for (const [rate, hz] of [[16000, 6050], [44100, 9100]]) {
    const left = Float32Array.from({length: rate}, (_, i) => {
      const second = i >= rate / 2, t = i / rate - (second ? .56 : .06);
      if (t < 0 || t > .39) return 0;
      const hat = .08 * sine(hz, t) * Math.exp(-(second ? 75 : 19) * t);
      const drum = second ? .24 * (sine(217, t) + .22 * sine(4550, t))
        : .42 * sine(61, t) + .19 * sine(195, t);
      return (hat + drum * Math.exp(-17 * t)) * Math.min(1, (.39 - t) / .03);
    });
    const hits = await drums({left, rate}, signal);
    assert.deepEqual(hits.map(e => e.lane), ['k', 'h', 's', 'h']);
    assert.equal(hits[0].start, hits[1].start);
    assert.equal(hits[2].start, hits[3].start);
  }
});

test('bright snare wires sustain over a faint head while a closed hat fades', async () => {
  for (const rate of [44100, 48000]) {
    const left = Float32Array.from({length: rate}, (_, i) => {
      const beat = Math.floor(4 * i / rate), t = i / rate - .25 * beat - .04;
      if (t < 0 || t > .195) return 0;
      const treble = .21 * sine(9130, t) + .084 * sine(7140, t);
      const head = .11 * sine(219, t) * Math.exp(-18 * t);
      const hit = beat % 2 ? treble * Math.exp(-10 * t) + head : treble * Math.exp(-64 * t);
      return hit * Math.min(1, t * 1800, (.195 - t) * 110) * (beat > 1 ? .3 : 1);
    });
    const hits = await drums({left, rate}, signal);
    assert.deepEqual(hits.map(e => e.lane), ['h', 's', 'h', 's']);
    for (const [i, hit] of hits.entries()) assert.ok(Math.abs(hit.start - (.04 + .25 * i)) < .01);
    assert.ok(hits[3].velocity < hits[1].velocity);
  }
});

test('kick retriggers keep both strikes without turning the beater into a hat', async () => {
  for (const rate of [16000, 44100, 48000]) {
    const left = Float32Array.from({length: rate * .75}, (_, i) => {
      const time = i / rate - .05, t = time < .1 ? time : time - .1;
      if (t < 0 || t > .45) return 0;
      const body = .42 * sine(55, t) * Math.exp(-3 * t);
      const beater = .13 * sine(234, t) * Math.exp(-28 * t) + .15 * sine(7100, t) * Math.exp(-235 * t);
      return (body + beater) * Math.min(1, t * 500, (.45 - t) * 80);
    });
    const hits = await drums({left, rate}, signal);
    assert.deepEqual(hits.map(e => e.lane), ['k', 'k']);
    assert.ok(Math.abs(hits[0].start - .05) < .01);
    assert.ok(Math.abs(hits[1].start - .15) < .01);
  }
});

test('a soft hat retriggers while a louder hat rings', async () => {
  for (const rate of [16000, 44100, 48000]) {
    const left = Float32Array.from({length: rate * .6}, (_, i) => {
      const t = i / rate - .04, next = t - .15;
      if (t < 0) return 0;
      const accent = .2 * sine(5250, t) * Math.exp(-17 * t);
      return next < 0 ? accent : accent + .04 * sine(6350, next) * Math.exp(-40 * next);
    });
    const hits = await drums({left, rate}, signal);
    assert.deepEqual(hits.map(e => e.lane), ['h', 'h']);
    assert.ok(Math.abs(hits[1].start - .19) < .01);
    assert.ok(hits[1].velocity < hits[0].velocity / 2);
  }
});

test('a ringing hat keeps its onset with and without leading silence', async () => {
  for (const rate of [16000, 44100, 48000]) for (const start of [0, .04]) {
    const noise = noiseSource(), offset = Math.round(start * rate);
    let previous = 0;
    const left = Float32Array.from({length: rate / 2}, (_, i) => {
      const t = (i - offset) / rate;
      if (t < 0 || t >= .45) return 0;
      const sample = noise(), hat = sample - previous + .5 * sine(5700, t);
      previous = sample;
      return .16 * hat * Math.exp(-2 * t) * Math.min(1, t * 250, (.45 - t) * 25);
    });
    const hits = await drums({left, rate}, signal);
    assert.deepEqual(hits.map(e => e.lane), ['h']);
    assert.ok(Math.abs(hits[0].start - start) < .01);
  }
});

test('steady noise produces no drum notes', async () => {
  for (const rate of [16000, 44100, 96000]) {
    const noise = noiseSource();
    const left = Float32Array.from({length: rate * 2}, () => .01 * noise());
    assert.deepEqual(await drums({left, rate}, signal), []);
  }
});

test('a quiet first kick survives a louder accent and a cut through its decay', async () => {
  const rate = 44100, hit = t => .36 * sine(61, t) * Math.exp(-8 * t);
  const left = Float32Array.from({length: rate * .58}, (_, i) => {
    const t = i / rate;
    return .13 * hit(t) + (t < .09 ? 0 : hit(t - .09));
  });
  const hits = await drums({left, rate}, signal);
  assert.deepEqual(hits.map(e => e.lane), ['k', 'k']);
  assert.ok(hits[0].start < .01);
  assert.ok(hits[0].velocity < hits[1].velocity);
});

test('a hat struck in the last partial window keeps its onset', async () => {
  const rate = 44100, start = .495;
  const left = Float32Array.from({length: rate / 2}, (_, i) => {
    const t = i / rate - start;
    return t <= 0 ? 0 : .19 * sine(5700, t) * Math.exp(-75 * t);
  });
  const hits = await drums({left, rate}, signal);
  assert.deepEqual(hits.map(e => e.lane), ['h']);
  assert.ok(Math.abs(hits[0].start - start) < .01);
  assert.equal(hits[0].end, .5);
});

test('a sustained note releases at the decay instead of including the quiet tail', async () => {
  const rate = 16000, release = .24;
  const left = Float32Array.from({length: rate / 2}, (_, i) => {
    const t = i / rate;
    return .3 * sine(523.25, t) * Math.exp(-40 * Math.max(0, t - release));
  });
  const result = await melody({left, rate}, 'melody', signal);
  assert.equal(result.length, 1);
  assert.equal(result[0].pitch, 72);
  assert.ok(Math.abs(result[0].end - release) <= .05, result[0].end);
});

test('median masks keep a panned tone in the harmonic stem and clicks in the percussive stem', async () => {
  const rate = 16000;
  const left = Float32Array.from({length: rate}, (_, i) => i % 2500 === 1200 ? .9 : 0);
  const right = Float32Array.from({length: rate}, (_, i) => .35 * sine(440, i / rate));
  const {harmonic, percussive} = await separate({left, right, rate}, signal);
  const energy = a => a.reduce((sum, x) => sum + x * x, 0);
  assert.ok(energy(percussive.right) / energy(right) < .01);
  assert.ok(energy(harmonic.left) / energy(left) < .05);
  let error = 0;
  for (let i = 0; i < rate; i++) error = Math.max(error,
    Math.abs(left[i] - harmonic.left[i] - percussive.left[i]),
    Math.abs(right[i] - harmonic.right[i] - percussive.right[i]));
  assert.ok(error < 1e-6);
});

test('a low kick retains attack energy beside a sustained tone near the spectrum boundary', async () => {
  const rate = 16000;
  const left = Float32Array.from({length: rate}, (_, i) => .2 * sine(330, i / rate));
  const right = Float32Array.from({length: rate}, (_, i) => {
    const t = i / rate % .5;
    return .6 * sine(58 + 30 * Math.exp(-35 * t), t) * Math.exp(-20 * t);
  });
  const {harmonic, percussive} = await separate({left, right, rate}, signal);
  const energy = a => a.reduce((s, x) => s + x * x, 0);
  assert.ok(energy(percussive.right) / energy(right) > .28);
  assert.ok(energy(harmonic.left) / energy(left) > .95);
});

test('silence has no pitch or drum notes, and each analysis accepts cancellation', async () => {
  const audio = {left: new Float32Array(2000), rate: 8000};
  assert.deepEqual(await melody(audio, 'melody', signal), []);
  assert.deepEqual(await drums(audio, signal), []);
  const control = new AbortController();
  for (const analysis of [separate(audio, control.signal), drums(audio, control.signal), melody(audio, 'bass', control.signal)]) {
    control.abort();
    await assert.rejects(analysis, {name: 'AbortError'});
  }
});

test('a semitone trill returns to its first note after a short upper neighbor', async () => {
  const rate = 11025;
  let phase = 0;
  const left = Float32Array.from({length: Math.ceil(rate * .52)}, (_, i) => {
    const t = i / rate, pitch = t >= .21 && t < .3 ? 41 : 40;
    phase += 440 * 2 ** ((pitch - 69) / 12) / rate;
    return .32 * sine(1, phase) + .075 * sine(2, phase);
  });
  const notes = await melody({left, rate}, 'bass', signal);
  assert.deepEqual(notes.map(n => n.pitch), [40, 41, 40]);
  assert.ok(Math.abs(notes[1].start - .21) < .035);
  assert.ok(Math.abs(notes[2].start - .3) < .035);
});

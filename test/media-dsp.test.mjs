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

function bassBurst(rate, pitch, duration, low = 0, until = 0) {
  const hz = 440 * 2 ** ((pitch - 69) / 12);
  const left = Float32Array.from({length: Math.round(rate * .32)}, (_, i) => {
    const t = i / rate - .04;
    if (t < 0 || t > duration) return 0;
    const gain = .35 * Math.min(1, t / .004, (duration - t) / .009);
    const lower = low * Math.max(0, Math.min(1, (until - t) / .02));
    return gain * (sine(hz, t) + .25 * sine(2 * hz, t) + lower * sine(hz / 2, t));
  });
  return melody({left, rate}, 'bass', signal);
}

test('a brief bass note survives the silence in a longer pitch window', async () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    const notes = await bassBurst(rate, 36, .055);
    assert.deepEqual(notes.map(n => n.pitch), [36]);
    assert.ok(Math.abs(notes[0].start - .04) < .005);
    assert.ok(Math.abs(notes[0].end - .095) < .01);
    assert.ok(notes[0].confidence < .8);
    assert.deepEqual(await bassBurst(rate, 36, .025), []);
  }
});

test('a short lower partial at the attack does not drop the bass by an octave', async () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    for (const [pitch, low, until] of [[38, .36, .07], [47, .4, .05]]) {
      const notes = await bassBurst(rate, pitch, .1, low, until);
      assert.deepEqual(notes.map(n => n.pitch), [pitch]);
      assert.ok(Math.abs(notes[0].start - .04) < .005);
      assert.ok(Math.abs(notes[0].end - .14) < .01);
    }
  }
});

test('a low fundamental with a loud second harmonic can hold or move up an octave', async () => {
  for (const rate of [8000, 44100]) {
    const held = await bassBurst(rate, 47, .18, .32, .2);
    assert.deepEqual(held.map(n => n.pitch), [35]);
    const jump = await bassBurst(rate, 47, .17, .3, .075);
    assert.deepEqual(jump.map(n => n.pitch), [35, 47]);
    assert.ok(Math.abs(jump[1].start - .105) < .02);
    assert.ok(jump[0].end <= jump[1].start);
  }
});

test('a short bass bend lands on the pitch of its final cycles', async () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    for (const [target, bend, decay, length] of [[29, 8, .025, .125], [33, -10, .03, .15]]) {
      let phase = 0;
      const left = Float32Array.from({length: Math.round(rate * .35)}, (_, i) => {
        const t = i / rate - .06;
        if (t < 0 || t >= length) return 0;
        const pitch = target + bend * Math.exp(-t / decay);
        phase += 440 * 2 ** ((pitch - 69) / 12) / rate;
        return .3 * Math.min(1, t / .004, (length - t) / .012) * sine(1, phase);
      });
      const notes = await melody({left, rate}, 'bass', signal);
      assert.deepEqual(notes.map(n => n.pitch), [target]);
      assert.ok(Math.abs(notes[0].start - .06) < .005);
      assert.ok(Math.abs(notes[0].end - .06 - length) < .01);
    }
  }
});

test('a quiet stretch within a low cycle does not start another note', async () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    const hz = 440 * 2 ** ((28 - 69) / 12);
    const left = Float32Array.from({length: rate / 2}, (_, i) => {
      const t = i / rate - .04;
      if (t < 0 || t > .32) return 0;
      return .3 * Math.min(1, t / .004, (.32 - t) / .01) *
        (sine(hz, t) + .7 * sine(2 * hz, t) + .2 * sine(3 * hz, t));
    });
    const notes = await melody({left, rate}, 'bass', signal);
    assert.deepEqual(notes.map(n => n.pitch), [28]);
    assert.ok(Math.abs(notes[0].start - .04) < .005);
    assert.ok(Math.abs(notes[0].end - .36) < .03);
  }
});

test('a noisy pluck starts before the new pitch settles over a ringing tail', async () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    const left = Float32Array.from({length: Math.round(rate * .8)}, (_, i) => {
      const t = i / rate - .04, next = t - .27;
      if (t < 0) return 0;
      const first = Math.min(1, t / .005) * sine(49, t) * Math.exp(-4 * t) *
        Math.max(0, Math.min(1, (.32 - t) / .08));
      const bite = 1.4 * Math.exp(-Math.max(next, 0) / .031) * (sine(127, next) + .55 * sine(190, next));
      const second = next > 0 ? Math.min(1, next / .003) * Math.exp(-4 * next) * (sine(55, next) + bite) : 0;
      return .21 * (first + second) * Math.max(0, Math.min(1, (.7 - t) / .08));
    });
    const notes = await melody({left, rate}, 'bass', signal);
    assert.deepEqual(notes.map(n => n.pitch), [31, 33]);
    assert.ok(Math.abs(notes[1].start - .31) < .01);
    assert.ok(notes[0].end <= notes[1].start);
  }
});

test('two close bass notes stay separate through a repeat or a semitone step', async () => {
  for (const rate of [8000, 16000, 44100, 48000]) {
    for (const [pitch, length, rest, phase, fade] of [[41, .11, .012, 0, .006], [40, .06, .003, .5, .002]]) {
      const first = 440 * 2 ** ((41 - 69) / 12), next = 440 * 2 ** ((pitch - 69) / 12);
      const left = Float32Array.from({length: Math.round(rate * .36)}, (_, i) => {
        const x = i / rate - .04, second = x >= length + rest;
        const t = second ? x - (length + rest) : x;
        if (t < 0 || t >= length) return 0;
        const angle = phase + (second ? first * length + next * t : first * t);
        return .3 * Math.min(1, t / fade, (length - t) / fade) * (sine(1, angle) + .15 * sine(2, angle));
      });
      const notes = await melody({left, rate}, 'bass', signal);
      assert.deepEqual(notes.map(n => n.pitch), [41, pitch]);
      assert.ok(notes[0].end <= notes[1].start);
      assert.ok(Math.abs(notes[1].start - .04 - length - rest) < .025);
    }
  }
});

test('a short slur keeps the onset of the second bass note', async () => {
  for (const rate of [8000, 11025, 16000]) {
    let phase = .78;
    const left = Float32Array.from({length: Math.round(rate * .25)}, (_, i) => {
      const t = i / rate - .044;
      if (t < 0 || t >= .129) return 0;
      const second = t >= .054, angle = second ? .71 : .16;
      const vibrato = .1 * sine(1, 5 * (second ? t - .054 : t) + angle);
      const pitch = (second ? 52 : 54) + vibrato;
      phase += 440 * 2 ** ((pitch - 69) / 12) / rate;
      const gain = (second ? .31 : .24) * Math.min(1, t / .003, (.129 - t) / .003);
      return gain * (sine(1, phase) + (second ? .12 : .18) * sine(1, 2 * phase + angle));
    });
    const notes = await melody({left, rate}, 'bass', signal);
    assert.equal(notes.at(-1)?.pitch, 52);
    assert.ok(Math.abs(notes.at(-1).start - .098) < .01);
  }
});

test('a sustained bass note can lean toward the next semitone before the change', async () => {
  for (const rate of [8000, 44100]) {
    for (const direction of [-1, 1]) {
      let phase = 0;
      const left = Float32Array.from({length: rate}, (_, i) => {
        const t = i / rate, pitch = 45 + direction * (t < .45 ? .25 : 1);
        phase += 440 * 2 ** ((pitch - 69) / 12) / rate;
        const gain = .24 * Math.max(0, Math.min(1, (t - .04) / .01, (.93 - t) / .03));
        return gain * (sine(1, phase) + .3 * sine(2, phase));
      });
      const notes = await melody({left, rate}, 'bass', signal);
      assert.deepEqual(notes.map(n => n.pitch), [45, 45 + direction]);
      assert.equal(notes[0].end, notes[1].start);
      assert.ok(Math.abs(notes[1].start - .45) < .02);
    }
  }
});

// Keep the same noise spectrum across sample rates.
function bassNoise() {
  const random = noiseSource();
  let previous = -1, value = 0;
  return t => {
    const index = Math.floor(4000 * t);
    if (index !== previous) { previous = index; value = random(); }
    return value;
  };
}

test('a scrape before the bass attack can carry a quiet pitched prefix', async () => {
  for (const rate of [8000, 44100]) {
    for (const soft of [false, true]) {
      const noise = bassNoise();
      const left = Float32Array.from({length: Math.round(rate * .62)}, (_, i) => {
        const t = i / rate, hiss = (t < .12 ? .075 : .18) * noise(t);
        const floor = soft && t >= .12 ? .12 : 0;
        const gain = Math.max(floor, Math.min(1, (t - .22) / .015));
        const sound = hiss + gain * (sine(110, t) + .25 * sine(220, t));
        return .28 * Math.max(0, Math.min(1, (.56 - t) / .035)) * sound;
      });
      const notes = await melody({left, rate}, 'bass', signal);
      assert.deepEqual(notes.map(n => n.pitch), [45]);
      assert.ok(Math.abs(notes[0].start - (soft ? .12 : .22)) < .035);
    }
  }
});

test('the new bass period distinguishes a legato change from a noisy rest', async () => {
  for (const rate of [8000, 44100]) {
    for (const rest of [false, true]) {
      const noise = bassNoise();
      const left = Float32Array.from({length: rate}, (_, i) => {
        const t = i / rate, x = t - .45;
        const mix = Math.max(0, Math.min(1, (x + .06) / .12));
        const first = rest ? Math.max(0, Math.min(1, (-.055 - x) / .01)) : 1 - mix;
        const next = rest ? Math.max(0, Math.min(1, (x - .055) / .01)) : mix;
        const hiss = Math.abs(x) < .06 ? .6 * noise(t) : 0;
        const gain = .24 * Math.max(0, Math.min(1, (t - .04) / .01, (.93 - t) / .03));
        return gain * (first * sine(110, t) + next * sine(82.41, t) + hiss);
      });
      const notes = await melody({left, rate}, 'bass', signal);
      assert.deepEqual(notes.map(n => n.pitch), [45, 40]);
      assert.ok(notes[0].end <= notes[1].start);
      assert.ok(Math.abs(notes[1].start - (rest ? .505 : .45)) < .025);
    }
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

test('recover quiet snare wires under hats when the kit has matching accents', async () => {
  for (const rate of [8000, 16000, 44100, 96000]) {
    const low = Math.min(4170, rate * .42), high = Math.min(8030, rate * .47);
    function phrase({accents = true, sustained = false, muffled = false} = {}) {
      const left = Float32Array.from({length: 2 * rate}, (_, i) => {
        const beat = Math.floor(5 * i / rate), t = i / rate - beat * .2 - .04;
        if (t < 0 || t > .15) return 0;
        const metal = sine(high, t) + .5 * sine(low, t) + (muffled ? 1.34 : .1) * sine(1477, t);
        const hat = .1 * metal * Math.exp(-58 * t);
        const buzz = (muffled ? 3.5 : .75) * sine(1463, t) + sine(low, t) + .2 * sine(high, t);
        const snare = .1 * (2 * sine(227, t) + buzz) * Math.exp(-17 * t);
        // Simulate a separated stroke with the head missing, or a
        // sustained tone with the same spectrum at the attack.
        const quiet = .02 * buzz * Math.exp((sustained ? -4 : -17) * t) + .08 * hat;
        const sound = beat === 9 ? .3 * sine(64, t) * Math.exp(-17 * t)
          : (beat === 1 || beat === 6) && accents ? snare : beat === 4 || beat === 8 ? quiet : hat;
        return sound * Math.min(1, t * 1500, (.15 - t) * 100);
      });
      return drums({left, rate}, signal);
    }
    const strikes = notes => Array.from({length: 10}, (_, i) =>
      notes.filter(e => Math.floor(5 * e.start) === i).map(e => e.lane).join('')).join(' ');
    const hits = await phrase();
    assert.equal(strikes(hits), 'h s h h sh h s h sh k');
    const snares = hits.filter(e => e.lane === 's');
    for (const [j, beat] of [1, 4, 6, 8].entries()) {
      const note = snares[j];
      assert.ok(Math.abs(note.start - (.2 * beat + .04)) < .015);
      assert.ok(note.confidence > 0 && note.confidence <= 1);
      if (j % 2) assert.ok(note.velocity < snares[j - 1].velocity);
    }
    assert.equal(strikes(await phrase({accents: false})), 'h h h h h h h h h k');
    assert.equal(strikes(await phrase({sustained: true})), 'h s h h h h s h h k');
    assert.equal(strikes(await phrase({muffled: true})), 'h s h h h h s h h k');
  }
});

test('a sustained hat becomes open when a new strike cuts off its ring', async () => {
  for (const rate of [8000, 16000, 44100, 96000]) {
    const low = Math.min(rate * .42, 4210), high = Math.min(rate * .47, 8170);
    function phrase({choke = true, ride = false, duration = 2} = {}) {
      const left = new Float32Array(Math.round(rate * duration));
      for (let beat = 0; beat < 10; beat++) {
        const start = Math.round(rate * (.04 + .2 * beat)), long = beat === 2 || beat === 6;
        for (let i = start; i < left.length; i++) {
          const t = (i - start) / rate;
          const tone = ride && long ? sine(low, t) : sine(high, t) + .67 * sine(low, t);
          const close = choke ? Math.exp(-Math.max(0, t - .2) / .014) : 1;
          const decay = long ? close * Math.exp(-3.5 * t) : Math.exp(-48 * t);
          left[i] += .12 * tone * Math.min(1, t * 1500) * decay;
        }
      }
      return drums({left, rate}, signal);
    }
    const hits = await phrase();
    assert.deepEqual(hits.map(e => e.pitch), [42, 42, 46, 42, 42, 42, 46, 42, 42, 42]);
    for (const [i, hit] of hits.entries()) {
      assert.equal(hit.lane, i === 2 || i === 6 ? 'o' : 'h');
      if (hit.lane === 'o') {
        assert.ok(hit.end <= hits[i + 1].start);
        assert.ok(Math.abs(hit.end - (.24 + .2 * i)) < .018);
      }
      assert.ok(Math.abs(hit.start - (.04 + .2 * i)) < .015);
    }
    // A ringing note alone, a different cymbal, and a cut just after
    // the next strike each leave too little evidence of a closure.
    for (const options of [{choke: false}, {ride: true}, {duration: .68}]) {
      const control = await phrase(options);
      assert.equal(control.length, options.duration ? 4 : 10);
      assert.ok(control.every(e => e.lane === 'h' && e.pitch === 42));
    }
  }
});

test('closing the pedal can damp a sustained hat without another strike', async () => {
  for (const rate of [8000, 16000, 44100, 96000]) {
    function phrase({close = true, ride = false, kick = false, duration = 2.4} = {}) {
      const left = new Float32Array(Math.round(rate * duration));
      const low = Math.min(rate * .42, 4300), high = Math.min(rate * .47, 8500);
      for (let beat = 0; beat < 7; beat++) {
        const start = Math.round(rate * (.04 + .34 * beat)), long = beat === 2;
        for (let i = start; i < left.length; i++) {
          const t = (i - start) / rate;
          // The muted ride shares the hat's treble but has a lower partial.
          const bell = long && ride ? .5 * sine(1470, t) : 0;
          const tone = sine(high, t) + .65 * sine(low, t) + bell;
          const mute = close ? Math.exp(-Math.max(0, t - .18) / .025) : 1;
          const decay = long ? mute * Math.exp(-3 * t) : Math.exp(-48 * t);
          left[i] += .16 * tone * Math.min(1, 1500 * t) * decay;
          if (long && kick)
            left[i] += .65 * sine(58, t) * Math.exp(-8 * t) + .48 * sine(223, t) * Math.exp(-70 * t);
        }
      }
      return drums({left, rate}, signal);
    }
    for (const kick of [false, true]) {
      const part = await phrase({kick}), hits = part.filter(e => e.lane !== 'k');
      assert.equal(part.some(e => e.lane === 'k'), kick);
      assert.deepEqual(hits.map(e => e.pitch), [42, 42, 46, 42, 42, 42, 42]);
      assert.ok(Math.abs(hits[2].start - .72) < .015);
      assert.ok(Math.abs(hits[2].end - .9) < .025);
    }
    for (const options of [{close: false}, {ride: true}, {duration: .94}]) {
      const control = await phrase(options);
      assert.ok(control.some(e => e.lane === 'h' && Math.abs(e.start - .72) < .015));
      assert.ok(control.every(e => e.lane !== 'o'));
    }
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

test('a soft pitched pluck between backbeats does not count as a snare', async () => {
  const rate = 44100, left = new Float32Array(8 * rate);
  for (let j = 0; j < 16; ++j) {
    const strong = Math.round((.125 + .5 * j) * rate);
    const weak = Math.round((.375 + .5 * j) * rate);
    for (let n = 0; n < .125 * rate; ++n) {
      const t = n / rate, a = .25 * Math.min(1, t / .001), f = 246.94;
      left[strong + n] = a * Math.exp(-t / .031) *
        (sine(235,t) + .26*sine(387,t) + .23*sine(1400,t) + .11*sine(2200,t));
      left[weak + n] = a / 64 * Math.exp(-t / .027) * (sine(f,t) + .41*sine(2*f,t) +
        .27*sine(3*f,t) + .19*sine(4*f,t) + .15*sine(5*f,t));
    }
  }
  const hits = (await drums({left, rate})).filter(n => n.lane === 's');
  assert.equal(hits.length, 16);
  for (const [i, hit] of hits.entries()) assert.ok(Math.abs(hit.start - .125 - i * .5) < .01);
});

test('snare velocities follow the same scale when the player eases off', async () => {
  const rate = 44100, left = new Float32Array(8 * rate), noise = noiseSource(71);
  const pulse = Float32Array.from({length:Math.floor(.125 * rate)}, (_, n) => {
    const t = n / rate;
    return Math.min(1, t / .001) * (Math.exp(-t / .031) *
      (sine(235,t) + .26*sine(387,t) + .23*sine(1400,t)) + .26 * noise() * Math.exp(-t / .051));
  });
  for (let j = 0; j < 16; ++j) {
    const gain = .25 * 10 ** ((j < 6 ? 0 : -16) / 20);
    const soft = gain * 10 ** ((j % 2 ? -30 : -35) / 20);
    left.set(pulse.map(y => gain * y), Math.round((.125 + .5 * j) * rate));
    left.set(pulse.map(y => soft * y), Math.round((.375 + .5 * j) * rate));
  }
  const hits = (await drums({left, rate})).filter(n => n.lane === 's');
  const at = j => hits.find(n => Math.abs(n.start - .375 - j * .5) < .01)?.velocity;
  assert.ok(at(3) > at(4), 'a copy at -30 dB should be louder than one at -35 dB');
});

test('a repeated delay copies the accent noise while a played ghost changes it', async () => {
  const rate = 44100;
  for (const mode of ['player', 'sampler', 'alternating', 'muted', 'delay']) {
    const left = new Float32Array(6 * rate);
    function strike(seed, time, gain, muted = false) {
      const noise = noiseSource(seed), start = Math.round(time * rate);
      for (let i = 0; i < .125 * rate; i++) {
        const t = i / rate;
        const gate = muted ? Math.max(0, Math.min(1, (.045 - t) / .01)) : 1;
        left[start + i] = gate * gain * Math.min(1, t / .001) * (
          (sine(235,t) + .26*sine(387,t) + .23*sine(1400,t)) * Math.exp(-t / .031) +
          .26 * noise() * Math.exp(-t / .051));
      }
    }
    for (let i = 0; i < 12; i++) {
      const seed = 81 + (mode === 'sampler' ? i % 3 : i), time = .125 + .5 * i;
      strike(seed, time, .25);
      const quiet = mode === 'alternating' && i % 2 ? .001 : .002;
      strike(mode === 'player' ? seed + 31 : seed, time + .25, quiet, mode === 'muted');
    }
    const hits = (await drums({left, rate})).filter(h => h.lane === 's');
    assert.equal(hits.length, mode === 'delay' ? 12 : 24, mode);
    const interval = mode === 'delay' ? .5 : .25;
    for (const [i, hit] of hits.entries()) assert.ok(Math.abs(hit.start - .125 - i * interval) < .01, mode);
  }
});

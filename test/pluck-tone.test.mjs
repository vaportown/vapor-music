// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {patches, renderNote} from '../index.mjs';
import {midiHz, tau} from '../audio/dsp.mjs';

function pluck(pitch, rate, vel=.71, id='nylon') {
  return renderNote(patches[id], {pitch, hz:midiHz(pitch), dur:1.1, vel, seed:7403+37*pitch}, rate);
}

function windowPower(x, rate, t, duration, hz) {
  const start=Math.round(t*rate), n=Math.round(duration*rate);
  let power=0, re=0, im=0;
  for (let i=0;i<n;i++) {
    const w=1-Math.cos(tau*i/n);
    const s=x[start+i] ?? 0;
    power+=s*s*w;
    if (hz) {
      const angle=tau*hz*i/rate;
      re+=s*w*Math.cos(angle);
      im+=s*w*Math.sin(angle);
    }
  }
  return hz ? 2*(re*re+im*im)/n/n : power/n;
}
const median = list => list.sort((a,b)=>a-b)[Math.floor(list.length/2)];
const notes = (start,n) => Array.from({length:n},(_,i)=>start+i);

// A bridge sends energy into the plate even when the open string is
// below the plate resonance. The second partial then carries more of
// the bass than it does in the middle of the instrument.
test('the first two partials trade weight across the nylon guitar body', () => {
  for (const rate of [22050,44100,48000]) {
    const balance = pitch => {
      const x=pluck(pitch,rate);
      const power = h => windowPower(x,rate,.025,.10,h*midiHz(pitch));
      return 10*Math.log10(power(2)/power(1));
    };
    const low=median(notes(40,11).map(balance)), mid=median(notes(53,11).map(balance));
    assert.ok(low>-6 && low<7, rate+' bass second harmonic '+low+' dB');
    assert.ok(mid<low-6, rate+' middle second harmonic '+mid+' dB');
  }
});

test('the upper nylon string keeps singing after the nail clears', () => {
  for (const rate of [22050,44100,48000]) {
    const levels=notes(64,11).map(pitch=>{
      const x=pluck(pitch,rate);
      const energy = t => windowPower(x,rate,t,.12);
      return 10*Math.log10(energy(.78)/energy(.02));
    });
    const decay = median(levels);
    assert.ok(decay < -10 && decay > -21,rate+' treble change '+decay+' dB');
  }
});

test('pizzicato low notes have a short body pulse before the slower string decay', () => {
  for (const rate of [22050, 44100, 48000]) {
    const low = notes(28, 8).map(pitch => pluck(pitch, rate, .71, 'ubass'));
    const drop = (x, last) => 10 * Math.log10(
      windowPower(x, rate, last, .105) / windowPower(x, rate, .014, .105));
    const body = median(low.map(x => drop(x, .21)));
    assert.ok(body < -4.5 && body > -12, rate + ' low string at 210 ms ' + body + ' dB');
    const tail = median(low.map(x => drop(x, .77)));
    assert.ok(tail < -14 && tail > -27, rate + ' low string at 770 ms ' + tail + ' dB');
    const harmonic = median(low.map((x, i) => {
      const power = h => windowPower(x, rate, .025, .13, h * midiHz(i + 28));
      return 10 * Math.log10(power(2) / power(1));
    }));
    assert.ok(harmonic > .6 && harmonic < 16, rate + ' low octave ' + harmonic + ' dB');
  }
});

test('the risha releases both strings without nulling every third partial', () => {
  for (const rate of [12000, 22050, 44100, 48000]) {
    const pitches = notes(55, 14);
    const attacks = pitches.map(pitch => pluck(pitch, rate, .74, 'oud'));
    const partial = h => median(attacks.map((x, i) => {
      const power = windowPower(x, rate, .03, .123, h * midiHz(pitches[i]));
      return 10 * Math.log10(power / windowPower(x, rate, .03, .123));
    }));
    assert.ok(partial(1) < -1.2 && partial(1) > -10, rate + ' root ' + partial(1));
    assert.ok(partial(3) > -16, rate + ' third partial ' + partial(3));
    const levels = attacks.map(x => 10 * Math.log10(
      windowPower(x, rate, .19, .09) / windowPower(x, rate, .004, .07)));
    assert.ok(median(levels) > -13 && median(levels) < -2, rate + ' decay ' + median(levels));
  }
});

test('a soft oud stroke leaves room for the answer, and the returning risha changes the course attack', () => {
  for (const rate of [16000,44100,48000]) {
    const run = (pitch, vel, stroke) => renderNote(patches.oud,
      {pitch, hz:midiHz(pitch), vel, dur:.48, seed:3263 + 47 * pitch, stroke}, rate);
    const series = notes(55,14).map(pitch => {
      const down = run(pitch,.76,0), up = run(pitch,.76,1), light = run(pitch,.27,0);
      assert.equal(up.length,down.length);
      const energy = x => windowPower(x,rate,0,.064);
      const relative = x => 10*Math.log10(energy(x)/energy(down));
      const motion = down.slice(0,Math.ceil(rate*.064)).map((v,i) => v-up[i]);
      return [relative(light),relative(up),relative(motion)];
    });
    const [soft, up, motion]=[0,1,2].map(index => median(series.map(v => v[index])));
    assert.ok(up < -.35 && up > -5, rate + ' return ' + up + ' dB');
    assert.ok(soft < -8 && soft > -17, rate + ' soft ' + soft + ' dB');
    assert.ok(motion > -12, rate + ' pick crossing ' + motion + ' dB');
  }
});

test('upper oud courses do not beat away their fundamental before a held note can sound', () => {
  for (const rate of [16000, 44100, 48000]) {
    const dip = median(notes(67, 7).map(pitch => {
      const x = pluck(pitch,rate,.74,'oud'), root = midiHz(pitch);
      return 10*Math.log10(windowPower(x,rate,.34,.09,root)/windowPower(x,rate,.034,.09,root));
    }));
    assert.ok(dip > -12 && dip < -3, rate + ' upper course change ' + dip + ' dB');
  }
});

// A high string first excites the low air and plate modes through the
// bridge. Separate that pulse from the fingertip noise above the note.
test('the sound hole and top respond to a high acoustic guitar stroke', () => {
  for (const id of ['nylon', 'steel']) for (const rate of [16000, 44100, 48000]) {
    const notesPlayed = notes(66, 9).map(pitch => pluck(pitch, rate, .71, id));
    const body = (at, duration) => median(notesPlayed.map(x => {
      const energy = windowPower(x, rate, at, duration, 105)
        + windowPower(x, rate, at, duration, 211);
      return 10 * Math.log10(energy / windowPower(x, rate, at, duration));
    }));
    const attack = body(0, .026), early = body(.026, .038);
    assert.ok(attack > -17 && attack < -3, id + ' air and plate at ' + rate + ' Hz ' + attack);
    assert.ok(early > -32 && early < attack - 2, id + ' after contact at ' + rate + ' Hz ' + early);
  }
});

test('bass, middle, and treble guitar strings give each partial its own decay', () => {
  for (const rate of [22050, 44100, 48000]) {
    const compare = pitch => {
      const x = pluck(pitch, rate, .71);
      const power = (h, t) => windowPower(x, rate, t, .095, h * midiHz(pitch));
      const octave = t => 10 * Math.log10(power(2, t) / power(1, t));
      return [octave(.025), octave(.395) - octave(.025)];
    };
    const low = median(notes(40, 10).map(pitch => compare(pitch)[1]));
    const middle = median(notes(53, 11).map(pitch => compare(pitch)[1]));
    const high = median(notes(65, 10).map(pitch => compare(pitch)[0]));
    assert.ok(low < -1 && middle > low + 1.5, rate + ' decay difference ' + low + ' and ' + middle);
    assert.ok(high < -11 && high > -25, rate + ' upper octave ' + high + ' dB');
  }
});

// A narrow air peak can pull the lowest notes away from the pitch
// of the string. Measure the peak after the initial stretch settles.
test('the air resonance leaves the low guitar strings in tune', () => {
  for (const id of ['nylon', 'steel']) for (const pitch of [40, 43, 44, 45, 46]) {
    const x = pluck(pitch, 44100, .71, id);
    const power = cents => windowPower(x, 44100, .14, .14, midiHz(pitch + cents / 100));
    assert.ok(power(0) > Math.max(power(-6), power(6)), id + ' bass pitch ' + pitch);
  }
});

test('damping a guitar string preserves its attack', () => {
  const rate = 16000, dur = .24, off = Math.round(rate * dur);
  for (const id of ['nylon', 'steel']) for (const pitch of [45, 69]) {
    const play = ring => renderNote(patches[id], {
      pitch, hz: midiHz(pitch), dur, vel: .72, seed: 3557, ring,
    }, rate);
    const damped = play(false), held = play(true);
    const prefix = damped.slice(0, off);
    assert.ok(prefix.every((x, i) => x === held[i]), id + ' attack depends on gate ' + pitch);
    const change = at => 10 * Math.log10(windowPower(damped, rate, at, .035)
      / windowPower(held, rate, at, .035));
    const first = change(dur + .01);
    assert.ok(first > -28 && first < -3, id + ' finger contact ' + pitch + ' at ' + first + ' dB');
    assert.ok(change(dur + .13) < -25, id + ' ringing after contact ' + pitch);
  }
});

// Follow pitched overtones after the pick has gone. A burst of
// broadband noise at the start cannot keep the steel string bright.
test('steel holds more of its upper harmonics than nylon', () => {
  for (const rate of [22050, 44100, 48000]) {
    const overtones = id => median(notes(65, 10).map(pitch => {
      const x = pluck(pitch, rate, .71, id), f = midiHz(pitch);
      let power = 0;
      for (let h = 7; h <= 12; h++) power += windowPower(x, rate, .16, .056, h * f);
      return 10 * Math.log10(power / windowPower(x, rate, .16, .056));
    }));
    const wire = overtones('steel'), nylon = overtones('nylon');
    assert.ok(wire > -22 && wire < -6, rate + ' steel overtones ' + wire);
    assert.ok(wire > nylon + 11, rate + ' steel and nylon overtones ' + wire + ' and ' + nylon);
  }
});

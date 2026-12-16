// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {check, render} from 'vapor-music';
import {describeBuses, divisionBeats} from 'vapor-music/audio';

const skill = readFileSync(new URL('../skill/SKILL.md', import.meta.url), 'utf8').split('\n');
const buses = skill.find(line => line.includes('**Buses**'));
const form = skill.find(line => line.includes('`form=') && line.includes('`into:fade`'));

function score(text) {
  const result = check(text);
  assert.deepEqual(result.warnings, [], text);
  return result;
}

test('the skill gives separate durations for the printed form and a longer arrangement', () => {
  const names = form.match(/`form=([A-Za-z.]+)`/)[1].split('.');
  const example = skill.find(line => line.startsWith('https://vapor.town/music/v19.') && line.endsWith('/form=' + names.join('.')));
  assert.ok(example, 'the skill includes a playable score with the printed form');
  const durations = [...form.matchAll(/(\d+) four-bar scenes\b[^.]*?(\d+) seconds/g)];
  assert.equal(durations.length, 2);
  const [, bpm, meter] = form.match(/(\d+) bpm in (\d+\/\d+)/);
  const extended = [...names.slice(0, -1), 'A', 'A', 'B', 'A', 'Break', 'Peak', names.at(-1)];
  for (const [i, sequence] of [names, extended].entries()) {
    const [, count, seconds] = durations[i];
    assert.equal(sequence.length, Number(count));
    for (const [tempo, setting, beats] of [[Number(bpm), '', 4], [120, '/meter=3.4', 3], [96, '/meter=4.4', 4], [96, '/meter=6.8', 3]]) {
      const text = example.replace(/tempo=\d+/, 'tempo=' + tempo + setting).replace(/form=[^/]+$/, 'form=' + sequence.join('.'));
      const {track, performance} = score(text);
      const {sections} = performance;
      assert.deepEqual(sections.map(s => s.name), sequence);
      assert.ok(sections.every(s => s.bars === 4));
      assert.equal(sections.at(-1).into, 'fade');
      const length = 4 * beats * 60 / tempo;
      assert.deepEqual(sections.map(s => s.start), sequence.map((_, index) => index * length));
      assert.equal(performance.beats, sequence.length * 4 * beats);
      assert.equal(performance.seconds, sequence.length * length);
      if (!setting) {
        assert.equal(track.meter.join('/'), meter);
        assert.equal(performance.seconds, Number(seconds));
      }
    }
  }
});

test('the printed guitar, answer, turn, and build land on the intended beats', () => {
  const code = prefix => {
    const line = skill.find(text => text.startsWith(prefix));
    assert.ok(line, prefix);
    return [...line.matchAll(/\x60([^\x60]+)\x60/g)].map(m => m[1]);
  };
  const [voice, pairs] = code('- For a guitar,');
  const [answer] = code('3. Give a second player');
  const [turn] = code('| Celtic reel |');
  const endings = code('4. Try a gap');
  assert.deepEqual(endings, ['into:build2', 'into:chop6', 'into:brake', 'into:cut']);
  const {performance: p} = score('v19.Phrase/human=0/auto=off/tempo=120/g:' + voice + '/a:viola/f:violin/d:k909/' +
    'A=chords:C*4;g:' + pairs + ';a:' + answer + ';f:' + turn + ';d.k:x---;' + endings[0]);
  const notes = id => p.events.filter(e => p.parts[e.part].id === id);
  const guitar = notes('g');
  assert.equal(guitar[0].beat, guitar[1].beat);
  assert.notEqual(guitar[0].pitch, guitar[1].pitch);
  assert.equal(guitar[1].t - guitar[0].t, .008);
  assert.deepEqual(notes('a').map(e => e.beat), [6, 7, 14, 15]);
  const ornament = notes('f').filter(e => e.beat >= 1 && e.beat < 2);
  assert.equal(ornament.length, 3);
  ornament.forEach((e, i) => assert.ok(Math.abs(e.beat - (1 + i / 3)) < 1e-6));
  assert.equal(ornament[0].pitch, ornament[2].pitch);
  assert.ok(ornament[1].pitch > ornament[0].pitch);
  assert.equal(notes('d').find(e => e.lane === 's').beat, 8);
});

const busScore = (settings, lane = 'k', tempo = 120) => score('v19.Bus/tempo=' + tempo + '/human=0/' + settings +
  '/d:k909/a:sub/A=chords:C;d.' + lane + ':.x......;a:1---');

test('the skill bus examples set the room, echo divisions, and master controls', () => {
  const [space, echo, tape, pump] = [...buses.matchAll(/`((?:space|echo|master)=[^`]+)`/g)].map(m => m[1]);
  const mix = describeBuses(busScore([space, echo, tape].join('/')).track);
  assert.equal(mix.space.type, 'hall');
  assert.equal(mix.space.decay, 34);
  assert.deepEqual(mix.echo, {time: '8d', fb: 40, beats: .75});
  assert.deepEqual(mix.master, {tape: 25, glue: 40});
  assert.deepEqual(describeBuses(busScore(pump).track).master, {pump: 55, recover: 130});
  const divisions = buses.match(/time `([\d dt]+)`/)[1].split(' ');
  assert.deepEqual(divisions.map(divisionBeats), [1, .5, .75, 1 / 3, .25]);
});

test('describeBuses retains numeric and unknown settings on scores with warnings', () => {
  function warned(settings) {
    const {track, warnings} = check('v19.Bus/' + settings + '/d:k909/A=d:~four');
    assert.ok(warnings.length > 0, settings);
    return describeBuses(track);
  }
  assert.deepEqual(warned('echo=time8').echo, {time: 8, fb: 42, beats: .5});
  assert.deepEqual(warned('space=type2').space, {type: 2});
  assert.equal(warned('space=room.about2').space.about, 2);
  assert.deepEqual(warned('master=custom1.ping.8t').master, {custom: 1, ping: true, time: '8t'});
  assert.deepEqual(warned('cloud=warp21').cloud, {warp: 21});
});

test('the printed master setting passes the kick attack, dips, and recovers on both channels', () => {
  const word = buses.match(/`(master=pump\d+\.recover\d+)`/)[1];
  const [attack, recovery] = [...buses.matchAll(/(\d+) ms/g)].map(m => Number(m[1]));
  assert.equal(attack, 8);
  assert.equal(recovery, describeBuses(busScore(word).track).master.recover);
  // Disable compression and saturation so their gain changes cannot mask the recovery.
  const rate = 16000;
  const play = (setting, lane, tempo) => render(busScore(setting + '.glue0.sat0', lane, tempo).track, {rate, tail: 0});
  const wet = play(word), dry = play('master=pump0');
  for (const [tempo, ms] of [[120, 360], [96, 450]]) {
    const byTempo = play('master=pump55', 'k', tempo), byTime = play('master=pump55.recover' + ms, 'k', tempo);
    for (const channel of ['left', 'right'])
      assert.ok(byTempo[channel].every((v, i) => v === byTime[channel][i]), '0.72 beats at ' + tempo + ' bpm');
  }
  const kicks = wet.performance.events.filter(e => e.lane === 'k').map(e => e.t);
  assert.deepEqual(kicks, [.25]);
  const at = ms => Math.round((kicks[0] + ms / 1000) * rate);
  const hat = play(word, 'h'), unpumped = play('master=pump0', 'h');
  for (const channel of ['left', 'right']) {
    const level = (mix, ms) => Math.hypot(...mix[channel].subarray(at(ms), at(ms + 4)));
    const ratio = ms => level(wet, ms) / level(dry, ms);
    // The bass starts at zero. Its first nonzero sample measures the limiter's lookahead delay.
    const onset = dry[channel].findIndex(v => v !== 0);
    const changed = wet[channel].findIndex((v, i) => v !== dry[channel][i]);
    assert.ok(onset >= 0 && Math.abs(changed - onset - at(attack)) <= 2, 'pump onset on ' + channel);
    assert.ok(ratio(40) < .75 && ratio(40) > .4);
    assert.ok(ratio(recovery - 30) < .97);
    assert.ok(Math.abs(ratio(recovery + 10) - 1) < .02);
    assert.ok(level(hat, 40) > 0 && hat[channel].every((v, i) => v === unpumped[channel][i]));
  }
});

test('the printed pump and recovery limits clamp only outside each endpoint', () => {
  const limits = [...buses.matchAll(/`(pump|recover)` (\d+)–(\d+)/g)];
  assert.deepEqual(limits.map(m => m[1]), ['pump', 'recover']);
  for (const [, name, lo, hi] of limits) {
    const values = n => name === 'pump' ? 'master=pump' + n + '.recover130' : 'master=pump55.recover' + n;
    const wave = n => render(busScore(values(n)).track, {rate: 16000, tail: 0}).left;
    for (const [limit, step] of [[Number(lo), 1], [Number(hi), -1]]) {
      const edge = wave(limit), inside = wave(limit + step), outside = wave(limit - step);
      assert.ok(edge.every((v, i) => v === outside[i]), values(limit) + ' must clamp');
      assert.ok(edge.some((v, i) => v !== inside[i]), values(limit) + ' must allow its neighbor');
    }
  }
});

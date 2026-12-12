// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import * as player from '../index.mjs';
import {styleNames} from '../compose/styles.mjs';
import {completeScore} from '../track/language.mjs';

test('the browser and its workers ship synthesis without vocal recordings or a bank decoder', () => {
  assert.equal('createVoiceBank' in player, false);
  assert.equal('emmaWords' in player, false);
  for (const name of ['audio/engines/emma-bank.mjs', 'voice/pack.mjs'])
    assert.ok(!existsSync(new URL('../' + name, import.meta.url)), name);
  const audio = new URL('../audio/', import.meta.url);
  for (const name of readdirSync(audio, {recursive: true})) {
    assert.doesNotMatch(name, /\.(?:wav|flac|mp3|ogg|m4a|pcm|aac)$/i);
    if (name.endsWith('.mjs')) {
      const source = readFileSync(new URL(name, audio), 'utf8');
      assert.ok(!/\batob\(|decodeAudioData|data:audio[^,]*,[A-Za-z0-9+/]|[A-Za-z0-9+/]{1024}/.test(source), name);
    }
  }
  const prefix = 'v19.Hook/v:';
  assert.ok(!completeScore(prefix, prefix.length).options.some(o => o.label === 'emma'));
});

test('old lyric links play a pitched instrumental guide without decoding or fetching audio', t => {
  t.mock.method(globalThis, 'atob', () => assert.fail('Decoded an audio bank'));
  t.mock.method(globalThis, 'fetch', () => assert.fail('Fetched audio'));
  const text = 'v19.Guide/human=0/v:emma.words=go,high,low.port90/A=chords:Em;v:1-p8-p1--.';
  const a = player.render(text, {rate: 16000, tail: 0});
  const b = player.render(text.replace('go,high,low', 'up,down,in'), {rate: 16000, tail: 0});
  assert.ok(a.left.some(x => Math.abs(x) > .01));
  assert.deepEqual(a.left, b.left);
  assert.deepEqual(a.performance.events.map(e => e.word), ['go', 'high', 'low']);
  assert.deepEqual(player.check(text).warnings, []);
  assert.throws(() => player.render(text, {voiceBank: {samples: {}}}), TypeError);
});

test('hyperpop and industrial trade arpeggio notes across parts, including in a loop and a blend', () => {
  for (const style of ['hyperpop', 'industrial']) for (const seed of [1, 2, 8, 21]) {
    for (const opts of [{style}, {style, with: 'trap'}, {prompt: style + ' instrumental loop'}]) {
      const score = player.generate({...opts, seed});
      const {warnings, performance: p} = player.check(score);
      assert.deepEqual(warnings, [], score);
      assert.ok(p.parts.every(part => part.family !== 'voice' && part.inst !== 'choirpad'), score);
      assert.ok(!p.events.some(note => note.word), score);
      const a = p.parts.find(s => s.id === 'arp'), b = p.parts.find(s => s.id === 'reply');
      assert.ok(a && b, score);
      const sections = p.sections.filter(s => [a, b].every(part => p.events.some(e => e.section === s.index && e.part === part.index)));
      assert.ok(sections.length, score);
      for (const s of sections) {
        const line = p.events.filter(e => e.section === s.index && (e.part === a.index || e.part === b.index));
        assert.ok(line.some(e => e.part === a.index) && line.some(e => e.part === b.index), score);
        assert.equal(new Set(line.map(e => e.beat)).size, line.length, score);
        assert.ok(new Set(line.map(e => e.pitch)).size >= 3, score);
      }
    }
  }
});

test('the instrumental option keeps the band audible across every style', () => {
  for (const style of styleNames) {
    const text = player.generate({style, seed: 8, instrumental: true});
    const {performance, warnings} = player.check(text);
    assert.deepEqual(warnings, [], style);
    assert.ok(performance.events.length, style);
    assert.ok(performance.parts.every(p => p.family !== 'voice' && p.inst !== 'choirpad'), style);
  }
});

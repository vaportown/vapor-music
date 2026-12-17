// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose, generate, interpret, styleNames, styles} from '../compose/index.mjs';
import {listeningSet} from '../examples/listening.mjs';
import {performanceFor} from '../studio/core.mjs';

const examples = {
  afro: ['Afrobeat', 'barisax', [4,4]],
  gamelan: ['Gamelan','gamelan',[4,4]],
  highlife: ['Guitar-band highlife', 'nylon', [4,4]],
  amapiano: ['Amapiano', 'logdrum', [4,4]],
  bluegrass: ['Bluegrass', 'mandolin', [4,4]],
  mande: ['Mande kora', 'kora', [12,8]],
  yaman: ['Yaman', 'bansuri', [4,4]],
  samai: ['Samai', 'oud', [10,8]],
  huayno: ['Huayno', 'charango', [2,4]],
  tango: ['Tango', 'bandoneon', [4,4]],
  flamenco: ['Solea', 'nylon', [12,8]],
  gospel: ['Gospel', 'organ', [12,8]],
  metal: ['Thrash metal', 'heavy', [4,4]],
  garage: ['UK garage', 'sub', [4,4]],
  footwork: ['Chicago footwork', 'k808', [4,4]],
  klezmer: ['Klezmer', 'clarinet', [2,4]],
  secondline: ['Second line', 'tuba', [4,4]],
  sizhu: ['Jiangnan sizhu', 'erhu', [4,4]],
  blues: ['Chicago blues', 'harmonica', [12,8]],
  kopanitsa: ['Kopanitsa', 'accordion', [11,8]]
};

test('all ensemble styles have a prompt, plan, and editable scores', () => {
  assert.equal(styleNames.length, 52);
  assert.equal(new Set(styleNames).size, 52);
  for (const [id,[prompt, patch, meter]] of Object.entries(examples)) {
    assert.equal(interpret(prompt).blend[0]?.style, id, prompt);
    assert.ok(styles[id].seats.some(s => s.inst.some(v => v.split('.')[0] === patch)), id);
    const {plan, text} = compose({prompt, seed: 17, instrumental: true});
    const perf = performanceFor(text);
    assert.equal(plan.rhythm, id);
    assert.deepEqual(perf.track.meter, meter);
    assert.deepEqual(plan.form, perf.sections.map(s => s.name));
    assert.ok(perf.parts.some(v => v.inst === patch && perf.events.some(e => e.part === v.index)), id);
    assert.ok(perf.seconds > 80 && perf.seconds <= 240, id);
  }
});

for (const [style,[,patch,meter]] of Object.entries(examples)) {
  test(style + ' seeds vary the writing inside the same meter, key, and tempo', () => {
    const opts = {style, instrumental: true};
    const first = compose({...opts, seed: 1});
    const {key, tempo} = first.plan;
    const patterns = new Set();
    for (const seed of [1,2,3,4,5,6,7,8]) {
      const p = performanceFor(generate({...opts, seed, key, tempo, title: 'Study'}));
      assert.deepEqual(p.track.meter, meter);
      assert.equal(p.track.tempo, tempo);
      assert.ok(p.parts.some(v => v.inst === patch));
      patterns.add(JSON.stringify(p.events.map(e => [e.part, e.pitch, e.lane, Math.round(e.beat * 48)])));
    }
    assert.ok(patterns.size >= 6, style + ' had only ' + patterns.size + ' distinct performances');
  });
}

test('asking for a tempo keeps the whole chart in time, including the slow opening', () => {
  for (const style of ['yaman', 'sizhu', 'metal', 'tango']) {
    const natural = performanceFor(generate({style, seed: 1053}));
    assert.ok(new Set(natural.sections.map(s => s.tempo)).size > 1, style);
    for (const options of [{style, tempo: 141}, {prompt: style + ' 141 bpm'}]) {
      const fixed = performanceFor(generate({...options, seed: 1053}));
      assert.deepEqual([...new Set(fixed.sections.map(s => s.tempo))], [141], style);
    }
  }
});

test('each library name, style ID, and menu label selects the named band', () => {
  const failures = [];
  for (const song of listeningSet) {
    const id = song.source.style;
    for (const label of new Set([id, song.style, styles[id].name])) {
      const request = interpret(label);
      if (request.blend.length !== 1 || request.blend[0]?.style !== id) failures.push(label);
    }
  }
  assert.deepEqual(failures,[]);
  for (const prompt of ['lo-fi hip-hop','lofi hip hop','lo-fi hip hop','lofi hiphop','lo fi hip hop','boom bap'])
    assert.deepEqual(interpret(prompt).blend,[{style:'hiphop', weight:1}]);
  assert.equal(interpret('romantic bossa').blend[0].style,'bossa');
  assert.equal(interpret('samaʿi').blend[0].style,'samai');
});

test('a mood or tonic leaves the ensemble mode in place unless the writer asks for another scale', () => {
  for (const [prompt, mode] of [['sad Yaman','lyd'],['bright tango','hm'],['warm, bright Mande','maj'],
    ['bright freylekhs','phd'],['angry soleá','phd'],['dark gamelan','pent']]) {
    const {text} = compose({prompt, seed:18});
    assert.equal(performanceFor(text).track.key.scale,mode,prompt);
  }
  for (const [prompt,key] of [['Yaman in D','D.lyd'],['gamelan in F sharp','Fs.pent'],['tango in A','A.hm'],
    ['tango in A major','A'], ['flamenco in E','E.phd'],['flamenco in E minor','Em']]) {
    assert.equal(compose({prompt,seed:11}).plan.key,key,prompt);
  }
  assert.equal(interpret('in a small room').key,null);
  assert.equal(interpret('in a quiet mood').key,null);
  assert.equal(interpret('solo gamelan').only,true);
  assert.equal(compose({prompt:'bluegrass mandolin',seed:1}).plan.form.includes('Banjo'),true);
});

test('only registered style names can select a band or a guest ensemble', () => {
  const options = {seed: 23, prompt: 'bluegrass', instrumental: true};
  const bluegrass = generate(options);
  for (const style of ['constructor', '__proto__', 'write', ['tango'], {toString: 'tango'}]) {
    assert.equal(generate({...options, style}), bluegrass);
    assert.equal(generate({...options, style: 'bluegrass', with: style}), bluegrass);
    assert.equal(generate({...options, intent: {blend: [{style, weight: 1}]}}), bluegrass);
  }
});

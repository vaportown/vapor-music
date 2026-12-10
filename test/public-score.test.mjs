// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {createScore, addressOf, readAddress, replay, midiFile, loadConductor,
  createBar, instruments, instrument} from 'vapor-music/score';

test('a rule changes the performed phrase and its printed decisions replay without the rule', async () => {
  const heard = [], seen = [];
  const score = createScore({seed: 21, density: 4, rule(cue, plan, random) {
    seen.push(random());
    return {figure: 'wait', answer: 'rest', color: 'moon', interplay: 'meet'};
  }});
  const stock = createScore({seed: 21, density: 4});
  for (let i = 0; i < 4; i++) heard.push(...score.nextPair());
  const original = Array.from({length:4}, () => stock.nextPair()).flat();
  assert.notDeepEqual(heard.map(b => b.notes), original.map(b => b.notes));
  const restored = replay(await readAddress(await addressOf(score.take())));
  assert.deepEqual(restored, heard);
  assert.deepEqual(midiFile(restored), midiFile(heard));
  assert.equal(new Set(seen).size, 4);
  const again = [];
  const repeat = createScore({seed:21, density:4, rule(cue, plan, random) {
    again.push(random());
    return {figure:'wait', answer:'rest', color:'moon', interplay:'meet'};
  }});
  for (let i = 0; i < 4; i++) repeat.nextPair();
  assert.deepEqual(again, seen);
});

test('changing guides and skipping into a new movement supports a self-contained bookmark', async () => {
  const score = createScore({seed:5});
  score.nextPair();
  score.nextPair({harmony:4, density:1, atmosphere:3, skip:true});
  const before = score.take();
  const after = score.nextPair({atmosphere:2, mood:'Still'});
  const current = score.take();
  assert.equal(before.entries.length,2);
  assert.equal(current.entries.length,1);
  assert.ok(current.origin);
  assert.deepEqual(replay(await readAddress(await addressOf(current))), after);
});

test('the shared instrument vocabulary covers all stock sounds, with unambiguous historical names', () => {
  assert.equal(instruments.length,60);
  assert.equal(new Set(instruments.map(p => p.id)).size,60);
  assert.deepEqual(instruments.slice(53, 56).map(p => p.id), ['acoustic-strum', 'electric-strum', 'glide-synth']);
  for (const p of instruments) assert.equal(instrument(p.id), instrument(p.tone));
  assert.equal(instrument('vocal-tract-choir').tone,33);
  assert.equal(instrument('drum-kit').program,undefined);
  const note = {voice:0, instrument:'sine-pluck', pitch:72, velocity:58, at:0, length:.5};
  const bar = createBar({notes:[note],meter:[6,8]});
  assert.equal(bar.beats,3);
  assert.equal(bar.notes[0].tone,49);
  assert.deepEqual(bar.palette,[49]);
  assert.equal(new TextDecoder().decode(midiFile([bar]).subarray(0,4)),'MThd');
  assert.throws(() => createBar({notes:[note,{...note, instrument:'cello', at:1}]}),/one instrument/);
  assert.throws(() => createBar({notes:[{...note,voice:14}]}),/Voice 14/);
  assert.throws(() => createBar({notes:[{...note,at:3.9}]}),/exceeds/);
});

test('loader rejects truncated or corrupted data before inference; rules work offline', async () => {
  await assert.rejects(loadConductor({model:new Uint8Array(23), tokenizer:new Uint8Array(6227)}), /size/);
  await assert.rejects(loadConductor({model:new Uint8Array(1056540),tokenizer:new Uint8Array(6227)}),/checksum/);
  await assert.rejects(loadConductor({}),/exactly one/);
  assert.equal(createScore({seed:22}).nextPair().length,2);
});

test('verified caller-owned model bytes and a base-URL fetch make identical real decisions',
  {skip: !process.env.VAPOR_MODEL_DIR}, async () => {
    const [model,tokenizer] = await Promise.all(['stories260K.bin','tok512.bin'].map(
      name => readFile(join(process.env.VAPOR_MODEL_DIR,name))));
    // Include prefix/suffix bytes outside the supplied view.
    const view = data => Buffer.concat([Buffer.from([0]),data,Buffer.from([0])]).subarray(1,-1);
    const direct = await loadConductor({model:view(model),tokenizer:view(tokenizer)});
    const {createServer} = await import('node:http');
    const fetched = [], server = createServer((request,response) => {
      fetched.push(request.url);
      const bytes = {'/weights/stories260K.bin':model,'/weights/tok512.bin':tokenizer}[request.url];
      response.writeHead(bytes ? 200 : 404);
      response.end(bytes);
    });
    await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
    try {
      const hosted = await loadConductor({baseURL:'http://127.0.0.1:' + server.address().port + '/weights'});
      const cue = createScore({seed:16}).cue();
      assert.deepEqual(hosted(cue),direct(cue));
      assert.deepEqual(fetched.sort(),['/weights/stories260K.bin','/weights/tok512.bin']);
      let heardChanges = 0;
      for (const seed of [1, 4, 5, 6]) {
        const same = createScore({seed, edition: 17}).cue();
        const repeated = direct({...same, motif: {stage: 'development', relation: 'recalled',
          closure: 'open', occupancy: 'crowded'}});
        const quiet = direct({...same, motif: {stage: 'space', relation: 'silent',
          closure: 'resolved', occupancy: 'sparse'}});
        if (repeated.technique !== quiet.technique || repeated.cadential !== quiet.cadential) heardChanges++;
        assert.equal(repeated.figure, quiet.figure);
      }
      assert.ok(heardChanges >= 2, 'the performed context must affect fixed-seed model choices');
    } finally { await new Promise(resolve => server.close(resolve)); }
});

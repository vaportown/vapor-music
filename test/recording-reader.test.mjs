// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeWav, encodeFloatWav} from 'vapor-music/recording';
import {recordingReader} from '../studio/recording-reader.mjs';

function tone(seconds=2) {
  const rate = 12000;
  const left = Float32Array.from({length:seconds*rate}, (_,i) =>
    (i%6000 < 4000) ? .43*Math.sin(i*2*Math.PI*440/rate) : 0);
  const right = left.map(x => x*.75);
  right[2017] = -1.2;
  return new Blob([encodeFloatWav({rate,left,right})]);
}
function harness() {
  const received = [];
  const send = recordingReader((msg,transfer) => received.push(structuredClone(msg,{transfer})));
  return {received,send, async request(action, extra) {
    const id = received.length;
    await send({action,id,...extra});
    assert.equal(received[id].id,id);
    return received[id];
  }};
}
test('decoding transfers an overview of both channels, including single-sample transients', async () => {
  const {request} = harness();
  const {overview,rate,frames,stereo} = await request('decode',{file:tone(35)});
  assert.equal(rate,12000);
  assert.equal(frames,420000);
  assert.equal(stereo,true);
  assert.equal(overview.length,4096);
  assert.equal(Math.min(...overview),Math.fround(-1.2));
  const {channels,peak} = await request('preview');
  assert.equal(peak,Math.fround(-1.2)*-1);
  assert.equal(channels.length,2);
  assert.equal(channels[0].length,360000);
  assert.deepEqual((await request('preview')).channels,channels);
  assert.equal(decodeWav((await request('wav')).bytes).left.length,frames);
});
test('preview, audio, MIDI, and both stems refer to the same half-open sample interval', async () => {
  const {request} = harness();
  await request('decode',{file:tone()});
  const range = {from:.5,to:1.5};
  assert.match((await request('preview',{...range,source:'harmonic'})).error,/Split/);
  await request('split',range);
  const [mix,a,b] = await Promise.all(['original','harmonic','percussive'].map(async source =>
    decodeWav((await request('wav',{...range,source})).bytes)));
  assert.equal(mix.left.length,12000);
  for (let i=0; i<mix.left.length; ++i)
    assert.ok(Math.abs(mix.right[i]-a.right[i]-b.right[i])<.000001);
  assert.deepEqual((await request('preview',{...range,source:'harmonic'})).channels,[a.left,a.right]);
  const {take} = await request('notes',{...range,source:'harmonic',options:{bpm:120}});
  assert.deepEqual(take.notes.map(n=>n.pitch),[69,69]);
  assert.ok(take.midi.length>40);
  assert.match((await request('wav',{...range,from:.501,source:'harmonic'})).error,/Split/);
  assert.match((await request('decode',{file:new Blob(['bad'])})).error,/WAV/);
  assert.match((await request('preview')).error,/Open/);
});
test('replace during a file read, cancel analysis, then start another take without stale replies', async () => {
  const {send,received} = harness();
  const file = tone();
  await Promise.all([send({action:'decode',id:0,file:tone(3)}), send({action:'decode',id:1,file})]);
  assert.deepEqual(received.map(m=>m.id),[1]);
  for (const action of ['notes','split']) {
    const pending = send({action,id:2});
    await send({action:'cancel',id:2});
    await pending;
    assert.deepEqual(received.map(m=>m.id),[1]);
  }
  await send({action:'notes',id:3});
  assert.deepEqual(received.map(m=>m.id),[1,3]);
  assert.equal(received[1].take.notes.length,4);
});

test('a take beyond the Studio score limit keeps its MIDI and can be trimmed into a project', async () => {
  const {request} = harness();
  const rate = 8000, left = new Float32Array(241 * rate);
  for (const start of [0,240.5]) {
    for (let i = start * rate; i < (start+.36) * rate; i++)
      left[i] = .5 * Math.sin(i * 2 * Math.PI * 440 / rate);
  }
  await request('decode',{file:new Blob([encodeFloatWav({rate,left})])});
  const options = {bpm:120, timing:'played'};
  const {take} = await request('notes',{options});
  assert.deepEqual(take.notes.map(note => note.pitch),[69,69]);
  assert.equal(new TextDecoder().decode(take.midi.slice(0,4)),'MThd');
  assert.equal(take.score,null);
  assert.match(take.warnings.join(' '),/shorter.*new project/i);
  const {take:trim} = await request('notes',{options,from:240,to:241});
  assert.match(trim.score,/^v19/);
  assert.equal(trim.notes.length,1);
});

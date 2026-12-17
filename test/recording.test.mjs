// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeWav, encodeFloatWav, splitRecording, transcribeRecording} from 'vapor-music/recording';
import {performanceFor} from '../studio/core.mjs';

function sample() {
  const rate = 16000;
  const left = Float32Array.from({length:rate*2},(_,i) => {
    const t = i / rate, pitch = [55,59,62,66][Math.floor(t*2)];
    return t % .5 < .36 ? .52 * Math.sin(2*Math.PI * 440 * 2**((pitch-69)/12)*t) : 0;
  });
  return {rate,left};
}

test('byte views decode at the view offset and preserve float peaks and polarity', () => {
  const left = Float32Array.of(.125,1.5,-2,.01), right = left.map(x => -x);
  const original = {rate:96000,left,right};
  const bytes = encodeFloatWav(original);
  const envelope = new Uint8Array(bytes.length+15);
  envelope.set(bytes,11);
  assert.deepEqual(decodeWav(bytes.buffer), original);
  assert.deepEqual(decodeWav(envelope.subarray(11,11+bytes.length)),original);
  assert.throws(()=>decodeWav(envelope),RangeError);
  assert.throws(()=>decodeWav(envelope.subarray(11,11+bytes.length-1)),RangeError);
});

test('a host can refill its buffers while MIDI and stems are being computed', async () => {
  const audio = sample(), original = audio.left.slice();
  const options = {from:.5, to:1.5, kind:'bass', patch:'ubass', bpm:120, timing:'played', grid:8};
  const take = transcribeRecording(audio,options);
  const layers = splitRecording(audio,options);
  audio.left.fill(0);
  const {notes,score,tempo,midi} = await take;
  assert.equal(tempo.source,'given');
  assert.deepEqual(notes.map(n=>n.pitch),[59,62]);
  assert.ok(notes[0].start < .025);
  assert.deepEqual(performanceFor(score).events.map(e=>e.pitch),[59,62]);
  assert.equal(String.fromCharCode(...midi.slice(0,4)), 'MThd');
  const {harmonic,percussive} = await layers;
  assert.equal(harmonic.left.length,audio.rate);
  assert.notEqual(harmonic.left.buffer,harmonic.right.buffer);
  for (let i=0; i<audio.rate; ++i)
    assert.ok(Math.abs(harmonic.right[i]+percussive.right[i]-original[i+audio.rate/2]) < 1e-6);
});

test('reject impossible channel layouts, bad ranges, and incompatible options before analysis', async () => {
  const audio = sample(), left = audio.left;
  for (const invalid of [
    {}, {left, rate:0}, {...audio,right:left.subarray(1)}, {...audio,left:[1]}, {...audio,left:Float32Array.of(NaN)}
  ]) {
    assert.throws(()=>encodeFloatWav(invalid),RangeError);
    await assert.rejects(splitRecording(invalid),RangeError);
  }
  for (const options of [
    {from:-.000001}, {from:1,to:1}, {to:Infinity}, {from:.4,to:9}, {kind:'synth'}, {kind:'drums',patch:'harp'},
    {grid:7}, {bpm:301}, {beats:1.5}, {timing:'loose'}, {minConfidence:NaN}
  ]) await assert.rejects(transcribeRecording(audio,options),RangeError);
});

test('interrupt both recording operations and start the next take with fresh state', async () => {
  const audio = sample(), controller = new AbortController();
  const split = splitRecording(audio,controller);
  const take = transcribeRecording(audio,controller);
  controller.abort();
  await assert.rejects(split,{name:'AbortError'});
  await assert.rejects(take,{name:'AbortError'});
  await assert.rejects(transcribeRecording(audio,controller),{name:'AbortError'});
  assert.equal((await transcribeRecording(audio)).notes.length,4);
});

test('preserve the selected time signature in a score, MIDI and bar metadata', async () => {
  for (const [meter, beats, clocks] of [
    [[7,8],3.5,12], [[6,8],3,36], [[3,16],.75,6], [[2,2],4,48], [[24,2],48,48],
  ]) {
    const {tempo,score,midi,notes} = await transcribeRecording(sample(),{meter,bpm:120,timing:'played'});
    assert.deepEqual(tempo.meter,meter);
    assert.equal(tempo.beats,beats);
    assert.deepEqual(performanceFor(score).track.meter,meter);
    const header = [0xff,0x58,4,meter[0],Math.log2(meter[1]),clocks,8];
    assert.ok(Buffer.from(midi).includes(Buffer.from(header)));
    for (const n of notes) assert.equal(n.bar,1+Math.floor(n.step/4/beats));
  }
  for (const options of [
    {meter:[3,4],beats:4},{meter:[1,16],grid:6},{meter:[7,8],grid:3},{meter:[3,'4']},{meter:[2,0]},
    {meter:null},{meter:'6/8'},{meter:[1,4,8]},{meter:[1.1,4]},{meter:[-1,4]},{meter:[25,2]},
  ]) await assert.rejects(transcribeRecording(sample(),options),RangeError);
});

test('key and changes describe the harmony while measured notes and MIDI stay intact', async () => {
  const opts = {bpm:120,beats:1,grid:8,timing:'played'};
  const plain = await transcribeRecording(sample(),opts);
  assert.ok(!('harmony' in plain));
  const take = await transcribeRecording(sample(),{...opts,key:'F♯m',chords:' F#m7*2, B♭13.C#7 , - '});
  assert.deepEqual(take.harmony,{key:'Fsm',chords:'Fsm7*2,Bb13.Cs7,-'});
  assert.deepEqual(plain.notes,take.notes);
  assert.deepEqual(plain.midi,take.midi);
  const p = performanceFor(take.score);
  assert.deepEqual(p.events,performanceFor(plain.score).events);
  assert.equal(p.sections[0].key.tonic,6);
  assert.deepEqual(p.sections[0].chords.map(c => [c.startBeat,c.symbol,c.endBeat]),
    [[0,'Fsm7',1],[1,'Fsm7',2],[2,'Bb13',2.5],[2.5,'Cs7',4]]);
  const minor = await transcribeRecording(sample(),{...opts,key:'Dm'});
  assert.deepEqual(minor.harmony,{key:'Dm'});
  assert.deepEqual(performanceFor(minor.score).sections[0].chords.map(c => [c.root,c.symbol]), [[2,'i']]);
  await assert.rejects(transcribeRecording(sample(),{chords:'Dm7/tempo=40'}), /chord/i);
});

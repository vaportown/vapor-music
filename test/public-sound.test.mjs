// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createBar, createInstrument} from 'vapor-music/sound';
import {softBell} from '../examples/patch.mjs';
import {handwritten} from '../examples/handwritten.mjs';

// For testing the Web Audio scheduling contract without an audio device.
// The browser example also exercises generated zones in a real module worker.
function testContext() {
  const sources = [];
  const param = () => ({value:0, setValueAtTime(){}, linearRampToValueAtTime(){},
    exponentialRampToValueAtTime(){}, setTargetAtTime(){}});
  const node = () => ({connect(to){return to;},disconnect(){}, gain:param(), pan:param(), frequency:param(),
    Q:param(), threshold:param(), knee:param(), ratio:param(), attack:param(), release:param()});
  return {
    currentTime:0, sampleRate:22050, destination:node(), sources,
    createGain:node, createDynamicsCompressor:node, createStereoPanner:node, createBiquadFilter:node,
    createWaveShaper:node, createConvolver:node,
    createBuffer(channels,length,sampleRate) {
      const data = Array.from({length:channels}, () => new Float32Array(length));
      return {length, sampleRate, getChannelData:i => data[i], copyToChannel:(v,i) => data[i].set(v)};
    },
    createBufferSource(){
      const src = {...node(), playbackRate:param(), start(when){this.begin=when;},stop(when){this.end=when;}};
      sources.push(src);
      return src;
    }
  };
}

test('a registered PCM instrument actually supplies scheduled audio, timing, cache and release', async () => {
  const ctx = testContext(), calls = [];
  const engine = createInstrument(ctx, {patches:{bell(params){calls.push(params); return softBell(params);}}});
  const bar = createBar({edition:1,qpm:120,notes:[
    {voice:0, instrument:'celesta', patch:'bell', pitch:72, at:.5, length:.75, velocity:58},
    {voice:0, instrument:'celesta', patch:'bell', pitch:72, at:2, length:.75, velocity:58}
  ]});
  await engine.prepare([bar]);
  assert.equal(calls.length,1);
  engine.bar(bar,1);
  assert.equal(calls.length,1);
  assert.deepEqual(ctx.sources.map(s => s.begin),[1.25,2]);
  assert.ok(ctx.sources.every(s => s.end > s.begin + .375));
  assert.equal(ctx.sources[0].buffer,ctx.sources[1].buffer);
  assert.ok(ctx.sources[0].buffer.getChannelData(0).some(x => Math.abs(x) > .2));
  assert.equal(engine.diagnostics().activeSources,2);
  engine.close();
  assert.equal(engine.diagnostics().activeSources,0);
  await assert.rejects(engine.prepare([bar]),{name:'AbortError'});
  assert.throws(() => engine.bar(bar,3),{name:'AbortError'});
});

test('an unsupported patch and invalid PCM fail during preparation', async () => {
  const bar = handwritten()[0];
  const n = bar.notes[0];
  const engine = createInstrument(testContext(),{patches:{bad:() => Float32Array.of(NaN)}});
  try {
    n.patch = 'missing';
    await assert.rejects(engine.prepare([bar]),/Unknown PCM patch/);
    n.patch = 'bad';
    await assert.rejects(engine.prepare([{...bar,notes:[n]}]),/finite mono/);
  } finally { engine.close(); }
});

function attackPrograms(bytes, channel) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset = 14;
  const attacks = [];
  while (offset < bytes.length) {
    const end = offset + 8 + view.getUint32(offset + 4);
    offset += 8;
    const quantity = () => {
      let v = 0, b;
      do { b = bytes[offset++]; v = v * 128 + (b & 127); } while (b & 128);
      return v;
    };
    let program = 0;
    while (offset < end) {
      quantity();
      const status = bytes[offset++], kind = status >> 4;
      if (status === 255) { offset++; const length = quantity(); offset += length; continue; }
      const first = bytes[offset++];
      if (kind === 12 && (status & 15) === channel) program = first;
      if (kind !== 12 && kind !== 13) {
        const second = bytes[offset++];
        if (kind === 9 && (status & 15) === channel && second) attacks.push({pitch:first,program});
      }
    }
  }
  return attacks;
}

test('descriptor controls change audible PCM and its explicit GM fallback restores at the next bar', async () => {
  const {bell} = await import('../examples/patch.mjs');
  const {midiFile} = await import('vapor-music/score');
  const note = {voice:0,instrument:bell,pitch:72,velocity:61,length:.4,at:0};
  const custom = createBar({edition:1,notes:[note,{...note,at:1,controls:{brightness:.3}}]});
  assert.deepEqual(custom.notes.map(n => [n.patch,n.midiProgram,n.tone,n.controls.brightness]),
    [['soft-bell',14,0,.16],['soft-bell',14,0,.3]]);
  const plain = createBar({edition:1,notes:[{...note,instrument:'celesta'}]});
  assert.deepEqual(attackPrograms(midiFile([JSON.parse(JSON.stringify(custom)),plain]),0),
    [{pitch:72,program:14},{pitch:72,program:14},{pitch:72,program:8}]);
  const ctx = testContext(), sound = createInstrument(ctx,{patches:[bell]});
  await sound.prepare([custom]);
  sound.bar(custom,0);
  assert.notDeepEqual(ctx.sources[0].buffer.getChannelData(0),ctx.sources[1].buffer.getChannelData(0));
  sound.close();
  assert.throws(() => createBar({notes:[{...note,pitch:120}]}),/outside the range/);
  assert.throws(() => createBar({notes:[{...note,controls:{brightness:.7}}]}),/Invalid patch control/);
  assert.throws(() => createBar({notes:[{...note,controls:{unknown:.1}}]}),/Unknown patch control/);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import assert from 'node:assert/strict';
import test from 'node:test';
import {parseTrack, perform, renderAll} from '../index.mjs';

for (const instrument of ['piano', 'steel', 'marimba']) {
  test(instrument + ' never confuses an open gate with a one-second release between live edits', () => {
    const render = (gate, cache = new Map()) => {
      const score = 'v19.Release/tempo=60/human=0/p:' + instrument + '.gate' + gate + '/A=chords:C;p:1...';
      const performance = perform(parseTrack(score));
      assert.equal(!!performance.events[0].ring, gate === 0);
      return renderAll(performance, {rate: 12000, tail: 0, cache});
    };
    const open = render(0);
    const stopped = render(100);
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    assert.ok(!same(open.left, stopped.left));
    for (const [first, second, expected] of [[0, 100, stopped], [100, 0, open]]) {
      const cache = new Map();
      render(first, cache);
      const out = render(second, cache);
      for (const side of ['left', 'right']) assert.ok(same(out[side], expected[side]), side + ' gate=' + second);
    }
  });
}

test('the same ride can serve two grid sizes, a timed rise has its own length', () => {
  const render = (lane, pattern, cache = new Map()) => {
    const score = 'v19.P/tempo=115/human=0/d:brushes/A=bars:1;d.' + lane + ':' + pattern;
    return renderAll(perform(parseTrack(score)), {rate: 11025, tail: 0, cache});
  };
  for (const [lane, count] of [['rd', 1], ['rise', 2]]) {
    const cache = new Map();
    render(lane, 'x...', cache);
    const revised = render(lane, 'x.......', cache);
    assert.equal(cache.size, count);
    const cold = render(lane, 'x.......');
    for (const side of ['left', 'right']) assert.ok(cold[side].every((v, i) => revised[side][i] === v));
  }
});

test('the playback cache is the sole owner of finished buffers after a long session', async () => {
  const {createRenderer,noteCache} = await import('../audio/mixer.mjs');
  const score = 'v19.Loop/human=0/p:piano.pedal=9990/q:violin/A=chords:C,G,F,G;p:C3E4G4C5;q:1-5-/form=A.A';
  const p=perform(parseTrack(score));
  const cache=noteCache(1);
  const r=createRenderer(p,{cache,rate:12000,tail:4});
  while (r.render(6001)) {
    const active=new Set(r.parts.flatMap(part=>part.active));
    for (const voice of r.parts.flatMap(part=>part.voices)) {
      if (voice.pcm) assert.ok(active.has(voice),'inactive voice still pins audio');
    }
  }
  assert.ok(cache.size && r.cacheBytes() <= 1048576);
});

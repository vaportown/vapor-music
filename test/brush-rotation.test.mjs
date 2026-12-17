// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createRenderer} from '../audio/mixer.mjs';
import {parseTrack, perform} from '../track/index.mjs';

function beat(kit, lanes) {
  const hits = lanes.map(lane => 'd.' + lane + ':6666').join(';');
  const score = 'v19.Strokes/tempo=150/human=0/auto=off/d:' + kit + '.rev0.dly0/A=chords:C;' + hits + '/form=A.A';
  const performance = perform(parseTrack(score));
  assert.deepEqual(performance.warnings, []);
  return createRenderer(performance, {rate: 11025, tail: 0});
}

test('a three-piece unison leaves each acoustic drum free to rotate through its strokes', () => {
  for (const kit of ['kit', 'brushes']) {
    for (const lanes of [['k', 's', 'h'], ['rd', 'r', 'o'], ['lt', 'mt', 'ht'], ['cr', 'p', 'rb']]) {
      const renderer = beat(kit, lanes);
      for (const lane of lanes) {
        const sequence = renderer.parts[0].voices.filter(v => v.lane === lane).map(v => v.rr);
        assert.deepEqual(sequence, [0, 1, 2, 0, 1, 2, 0, 1], kit + ' ' + lane);
      }
    }
  }
});

test('adding a kick and snare leaves the synthesized hat attacks intact', () => {
  const attacks = lanes => {
    const renderer = beat('brushes', lanes);
    return renderer.parts[0].voices.filter(v => v.lane === 'h').map(v => {
      renderer.render(v.start + 1 - renderer.position);
      return v.pcm.L;
    });
  };
  const alone = attacks(['h']), together = attacks(['h', 'k', 's']);
  assert.notDeepEqual(together[1], together[2]);
  assert.deepEqual(together, alone);
});

test('machine kits, hand percussion, and transitions keep their event order', () => {
  for (const kit of ['k808', 'k909', 'k80s', 'klofi', 'kimpact', 'perc', 'skins', 'kit', 'brushes']) {
    const lanes = kit === 'kit' || kit === 'brushes' ? ['k', 'sh', 'imp'] : ['k', 's', 'h'];
    const voices = beat(kit, lanes).parts[0].voices;
    voices.forEach((v, index) => {
      if (lanes.includes('sh') && v.lane === 'k') return;
      assert.equal(v.rr, index % 3, kit + ' ' + v.lane);
    });
  }
});

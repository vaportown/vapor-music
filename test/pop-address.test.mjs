// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {addressOf, createScore, fallbackPlan, midiFile, readAddress, replay} from '../score.mjs';

test('the new writing choices fit the existing plan byte and sign the music actually played', async () => {
  const paths = [];
  for (const writing of ['phase', 'city-pop', 'electro-pop']) {
    const score = createScore({seed: 42, edition: 18, atmosphere: 1, rule: () => ({writing})});
    const bars = [...score.nextPair(), ...score.nextPair()];
    assert.ok(bars.every(bar => bar.writing === writing));
    const path = await addressOf(score.take());
    const decoded = await readAddress(path);
    assert.ok(decoded.entries.every(entry => entry.plan.writing === writing));
    assert.equal(await addressOf(decoded), path);
    assert.deepEqual(midiFile(replay(decoded)), midiFile(bars));
    paths.push(path);
  }
  assert.equal(new Set(paths.map(path => path.length)).size, 1);
  assert.equal(new Set(paths).size, paths.length);
});

test('the published edition 17 grammar still rejects newer writing values', async () => {
  const score = createScore({seed: 42, edition: 17});
  score.nextPair({plan: fallbackPlan(16, 17)});
  for (const writing of ['city-pop', 'electro-pop']) {
    const before = score.take();
    before.entries[0].plan.writing = writing;
    await assert.rejects(addressOf(before), /Invalid Musicbox address/);
  }
});

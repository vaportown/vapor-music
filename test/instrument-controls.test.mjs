// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {check} from '../check.mjs';
import {engines, patches, shapers, shaperChanges} from '../audio/patches.mjs';
import {instruments} from '../track/catalog.mjs';
import {changesSound} from '../tools/probe-shapers.mjs';

test('opening a score with new instruments asks no synth to play a test note', () => {
  const original = {...engines};
  try {
    for (const id of Object.keys(engines)) {
      engines[id] = {...engines[id], render: () => assert.fail('rendered ' + id + ' on the editor thread')};
    }
    const score = 'v19.Key/p:piano.action30/q:nylon.pick19/r:flute.pressure46/A=chords:C;p:E3;q:G3;r:G4;r.body:55';
    assert.deepEqual(check(score).warnings, []);
    assert.ok(check(score.replace('flute','piano')).warnings.some(message => message.includes('pressure')));
    for (const {id} of instruments) {
      assert.ok(patches[id]);
      for (const word of Object.keys(shapers)) assert.equal(typeof shaperChanges(id,word),'boolean');
    }
    for (const bad of ['__proto__','toString','constructor','',null]) {
      assert.equal(shaperChanges(bad,'tune'),false);
      assert.equal(shaperChanges('piano',bad),false);
    }
  } finally {
    Object.assign(engines, original);
  }
});

test('the editor and the reference agree with the sound of physical controls', () => {
  for (const [id,word] of [['violin','pressure'],['ubass','pick'],['piano','action'],['nylon','palm'],
    ['piano','pressure'],['k909','body'],['flute','body'],['fingerbass','palm'],['dizi','tune']]) {
    assert.equal(shaperChanges(id,word),changesSound(id,word),id + '.' + word);
  }
});

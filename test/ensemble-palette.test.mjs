// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {instruments} from '../track/catalog.mjs';
import {parseTrack} from '../track/parse.mjs';

const colors = {
  pipa: 'plucked', tanpura: 'plucked', mandolin: 'plucked', oud: 'plucked', kora: 'plucked', charango: 'plucked',
  erhu: 'bowed', dizi: 'winds', coranglais: 'winds', bansuri: 'winds', quena: 'winds',
  gong: 'mallets', tabla: 'mallets', balafon: 'mallets', bandoneon: 'keys', heavy: 'plucked', skins: 'drums'
};
test('a score can name each ensemble voice and keep its written register', () => {
  for (const [id, family] of Object.entries(colors)) {
    const item = instruments.find(instrument => instrument.id === id);
    assert.equal(item?.family, family, id);
    const phrase = item.kind === 'kit' ? 'a.k:x..x;a.ht:..x.' : 'a:K1--3';
    const song = parseTrack('v19/a:' + id + '/A=chords:C;' + phrase);
    assert.equal(song.parts[0].inst, id);
    if (item.kind !== 'kit') assert.ok(item.center >= 36 && item.center <= 84, id);
  }
});

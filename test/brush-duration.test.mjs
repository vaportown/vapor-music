// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {isDeepStrictEqual} from 'node:util';
import {render, usesDuration} from '../audio/engines/drums.mjs';
import {patches} from '../audio/patches.mjs';
import {lanes} from '../track/catalog.mjs';

test('only hits with duration-dependent audio need separate notes for two grid sizes', () => {
  for (const patch of Object.values(patches).filter(p => p.engine === 'drums')) {
    for (const lane of Object.keys(lanes)) {
      const hit = dur => render(patch, {lane, vel: .71, seed: 814, dur}, 11025);
      const changed = !isDeepStrictEqual(hit(.125), hit(.95));
      assert.equal(usesDuration(lane), changed, patch.style + ' ' + lane);
    }
  }
});

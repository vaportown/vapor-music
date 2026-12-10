// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {resonator} from './resonators.mjs';

self.onmessage = ({data: {key, family, root, firm, open, touch, pickup, strike, gate, variant}}) => {
  const samples = resonator(family, root, firm, open, touch, pickup, strike, gate, variant);
  self.postMessage({key, samples}, [samples.buffer]);
};

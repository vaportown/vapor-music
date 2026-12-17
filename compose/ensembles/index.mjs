// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {repertory} from './parts.mjs';
import {bluegrass, mande, yaman, sizhu} from './strings.mjs';
import {samai, kopanitsa, klezmer, tango, huayno, flamenco} from './dance.mjs';
import {gospel, blues, secondline} from './bands.mjs';
import {metal, garage, footwork} from './clubs.mjs';

import {gamelan} from './bronze.mjs';
import {afro, highlife, amapiano} from './guitars.mjs';

export const {palettes, parts, ensembles} = repertory({
  bluegrass, mande, yaman, sizhu, samai, kopanitsa, klezmer, tango,
  huayno, flamenco, gospel, blues, secondline, metal, garage, footwork, afro, highlife, amapiano, gamelan
});

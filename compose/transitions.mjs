// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {splitBars} from '../track/clips.mjs';
import {kitIdioms} from '../track/idioms.mjs';

// A pickup quotes a single lane from the incoming groove. Keep its own grid
// (including swing and triplets) and leave every earlier bar empty.
function pickup(random, clip, bars) {
  const pattern = kitIdioms[clip?.slice(1)];
  if (!clip?.startsWith('~') || !pattern || !(bars >= 1 && bars <= 8)) return null;
  const fraction = random.pick([.5, .75]);
  const lanes = [];
  for (const [lane, line] of Object.entries(pattern)) {
    const lastBar = splitBars(line).at(-1);
    const from = Math.floor(lastBar.length * fraction);
    const tail = lastBar.slice(from);
    if (/[^.-]/.test(tail)) lanes.push([lane, '.,'.repeat(bars - 1) + '-'.repeat(from) + tail]);
  }
  return lanes.length ? random.pick(lanes) : null;
}

const buildGrooves = new Set(['~house', '~deep', '~four', '~techno', '~trance', '~synthpop', '~dnb', '~breaks', '~jungle', '~garage', '~trap', '~drill']);
const chopGrooves = new Set(['~hyperpop', '~digicore', '~industrial', '~hardtechno', '~overrun']);

// Each choice is resolved into ordinary score fields. A shared URL already
// contains the decision, so playback never needs to guess how it was made.
export function writeEnding(fields, random, {kit, groove, entering = false, lift = false, repeat = false, canStop = true}) {
  let choices;
  if (groove?.startsWith('~bodhran') || groove === '~sweep' || groove === '~skipbeat') {
    choices = entering ? ['none', 'pickup', 'pickup'] : ['none'];
    if (canStop) choices.push('stop');
  } else if (chopGrooves.has(groove) && (entering || (kit && !repeat))) {
    choices = entering ? ['none', 'pickup', 'chop4', lift ? 'chop8' : 'chop6'] : ['none', 'none', 'fill', 'chop4'];
    if (canStop) choices.push('cut', 'brake');
  } else if (entering) {
    choices = ['none', 'pickup', 'pickup', 'crash'];
    if (canStop) choices.push('stop');
    if (buildGrooves.has(groove)) choices.push('rise', lift ? 'build2' : 'build');
  } else if (kit) {
    choices = repeat ? ['none', 'none', 'none', 'fill'] : ['none', 'none', 'fill', 'crash'];
    if (canStop && !repeat) choices.push('stop');
  } else {
    choices = lift ? ['none', 'none', 'none', 'rise'] : ['none'];
  }
  const ending = random.pick(choices);
  fields.set('into', ending === 'pickup' ? 'none' : ending);
  if (ending !== 'pickup') return;
  // The generator supplies chord bars; handwritten scores may specify bars or
  // derive them from parts alone. Only write a pickup when its end is known.
  const count = fields.get('bars');
  const chords = fields.get('chords');
  const bars = count && count !== '.' ? Number(count) : chords && chords !== '.' ? splitBars(chords).length : 0;
  if (!Number.isInteger(bars)) return;
  const hit = pickup(random, groove, bars);
  if (hit) fields.set(kit + '.' + hit[0], hit[1]);
}

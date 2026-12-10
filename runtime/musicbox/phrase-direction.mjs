// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {randomFor} from './forms.mjs';

// These four words share the signed rhythm byte with the drum and swing choices.
export const interplayWords = ['hold', 'follow', 'turn', 'meet'];

export function phrasingDesign(seed, index, style) {
  const r = randomFor(seed, index, 'two players');
  return {
    affinity: {chamber: .78, mixed: .51, club: .23}[style] + (r() - .5) * .22,
    balladPulse: 72 + Math.floor(27 * r()),
    quickPulse: 112 + Math.floor(42 * r()),
    contrast: r() < .5 ? 'B' : 'C'
  };
}

export function passageCharacter(design, form, letter, blend, mood, atmosphere) {
  if (atmosphere >= 3) return atmosphere === 4 ? 'drone' : 'ambient';
  const bias = (2 - (blend === 'auto' ? 2 : blend)) * .13 +
    (mood === 'Still' ? .12 : mood === 'Bright' ? -.09 : 0);
  const home = design.affinity + bias;
  const contrast = form.includes(design.contrast) ? design.contrast : 'B';
  const affinity = letter === contrast ? home + (home < .5 ? .40 : -.40) : home;
  return affinity >= .5 ? 'ballad' : 'pulse';
}

export function phraseTempo(design, character, pulseUnit, mood, target) {
  const inflection = mood === 'Still' ? -5 : mood === 'Bright' ? 5 : 0;
  if (character === 'ballad') return (design.balladPulse + inflection) * pulseUnit;
  if (character === 'ambient') return (.86 * design.balladPulse + inflection) * pulseUnit;
  if (character === 'drone') return target;
  return target * .58 + (design.quickPulse + inflection) * pulseUnit * .42;
}

// The conductor hears performed onsets, including the gaps left when a hand
// withdraws. A genuine reunion is allowed to land on a shared attack.
export function heardHands(bar) {
  const ground = bar.notes.filter(n => n.arpHand === 'ground');
  const answers = bar.notes.filter(n => n.arpHand === 'answer');
  if (!ground.length || !answers.length) return 'space';
  const tolerance = .035 * bar.qpm / 60;
  const together = answers.filter(n => ground.some(g => Math.abs(g.at - n.at) <= tolerance)).length;
  return together >= Math.ceil(answers.length / 2) ? 'together' : 'between';
}

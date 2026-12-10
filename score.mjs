// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {Score, fallbackPlan} from './runtime/musicbox/score.mjs';
import {currentEdition} from './runtime/musicbox/address.mjs';
import {randomFor} from './runtime/musicbox/forms.mjs';
import {selectedGuides} from './runtime/musicbox/guide-preferences.mjs';
import {createConductor} from './runtime/musicbox/conductor.mjs';
import {rehearsalContext, rehearsePhrase} from './runtime/musicbox/phrase-dialogue.mjs';
import {loadTinyStoriesAssets, verifyTinyStoriesAssets} from './runtime/painter/tiny-assets.mjs';

export {Score, fallbackPlan, currentEdition};
export {inspectPhrase} from './runtime/musicbox/phrase-dialogue.mjs';
export {popHarmony} from './runtime/musicbox/pop-writing.mjs';
export {composeCounterpoint, counterpointSubject, inspectCounterpoint} from './runtime/musicbox/counterpoint.mjs';
export {addressOf, readAddress} from './runtime/musicbox/address.mjs';
export {midiFile} from './runtime/musicbox/midi.mjs';
export {createBar, definePatch, instrument, instruments, voices} from './runtime/performance.mjs';
export {createPerformance, readPerformance} from './runtime/performance-format.mjs';
export {createPhraseWriter} from './runtime/phrase-rule.mjs';

export async function loadConductor(source) {
  if (!source || typeof source !== 'object') throw new TypeError('Supply model and tokenizer bytes or a baseURL');
  const fromBytes = 'model' in source || 'tokenizer' in source;
  if (fromBytes === ('baseURL' in source)) throw new TypeError('Select exactly one TinyStories source');
  const assets = fromBytes ? await verifyTinyStoriesAssets(source.model, source.tokenizer)
    : await loadTinyStoriesAssets(source.baseURL);
  return createConductor(...assets);
}

export function createScore({seed, edition = currentEdition, conductor, rule, ...settings}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('seed must be an unsigned 32-bit integer');
  if (!Number.isInteger(edition) || edition < 1 || edition > currentEdition) throw new RangeError('Unknown edition');
  const score = Score.fromAddress({seed, edition, ...settings});
  function choices() {
    return {mood: score.mood, tuning: score.tuning, ...selectedGuides(score, edition)};
  }
  let take = {seed, edition, ...choices(), titleSlot: score.titleSlot, variation: score.variation, entries: []};
  return {
    cue: () => score.cue(),
    take: () => structuredClone(take),
    nextPair(changes = {}) {
      if (score.nextMovement) {
        take = {...take, ...choices(), origin: score.opening(), birthPlan: score.lastPlan, entries: []};
      }
      if (changes.mood !== undefined) score.setMood(changes.mood);
      if (changes.tuning !== undefined) score.setTuning(changes.tuning);
      score.setBlend(changes.blend);
      score.setHarmony(changes.harmony);
      score.setDensity(changes.density);
      score.setAtmosphere(changes.atmosphere);
      if (changes.skip) score.requestMovement();
      const cue = score.cue();
      let plan = changes.plan ?? null;
      if (changes.plan === undefined) {
        // The canonical opening is seeded, even if model inference is already warm.
        if (conductor && score.serial) {
          const context = edition >= 17 && rehearsalContext(score);
          const alternatives = context ? {} : undefined;
          plan = conductor(cue, alternatives);
          if (context) plan = rehearsePhrase(context, cue, plan, alternatives).plan;
        }
        if (rule) {
          const proposed = plan ?? fallbackPlan(cue.seed, edition);
          plan = {...proposed, ...rule(cue, {...proposed}, randomFor(cue.seed, 'public rule'))};
        }
      }
      const entry = {...choices(), skip: !!changes.skip, plan: plan && {...plan}};
      const pair = score.playEntry(entry);
      take.entries.push(entry);
      return pair;
    }
  };
}

export function replay(take) {
  const score = Score.fromAddress(take);
  return (take.entries ?? []).flatMap(entry => score.playEntry(entry));
}

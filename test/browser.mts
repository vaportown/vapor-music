// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {check, evolve, trackMidi} from 'vapor-music';
import {defineVaporScore} from 'vapor-music/element';
import {createLivePlayer} from 'vapor-music/live';
import {listeningSet, studies} from 'vapor-music/examples';
import {librarySlot, chooseSet} from 'vapor-music/set';
import {createPlayback} from 'vapor-music/play';

// @ts-expect-error Local voice banks are loaded in Node.
import {createVoiceBank} from 'vapor-music';
// @ts-expect-error File-backed sample packs are loaded in Node.
import {readSamplePack} from 'vapor-music/samples';

const {a, source} = listeningSet[0];
const notes = studies[source.style].sound;
const midi = trackMidi(check(a).performance);
const queue = chooseSet(librarySlot(source.style), {arc:'lift'});
const createWorker = () => new Worker(import.meta.resolve('vapor-music/worker'), {type:'module'});
const decks = createPlayback({worker:createWorker(), createWorker});
const player = createLivePlayer({loop:true});
defineVaporScore();
const score = document.createElement('vapor-score');
score.score = a;
async function next() {
  const {score: current, revision} = score.snapshot();
  await score.edit(evolve(current).text, {expectedRevision:revision});
}
void [notes, midi, queue, decks, player, next];

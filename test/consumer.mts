// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {addressOf, createScore, loadConductor, readAddress, replay, midiFile, popHarmony,
  type Bar, type Plan, type Rule} from 'vapor-music/score';
import {createInstrument, createBar, definePatch, instrument, type PcmPatch, type SoundEngine} from 'vapor-music/sound';

const rule: Rule = (_cue, plan, random): Partial<Plan> => ({answer: random() < .5 ? 'weave' : plan.answer});
const score = createScore({seed:21, harmony:3, rule});
const upperChord = popHarmony('electro-pop', {minor: true}, 4, {level: 3}).hand;
const generated: Bar[] = score.nextPair({atmosphere:1});
const bytes: Uint8Array = midiFile(generated);
const saved: Bar[] = replay(await readAddress(await addressOf(score.take())));
const model = await loadConductor({baseURL: new URL('https://example.com/models/')});
const next = createScore({seed:21, conductor:model}).nextPair();
const hand = createBar({qpm:96, notes:[{
  voice:0, instrument:'celestial-harp', patch:'custom', pitch:60, at:0, length:1, velocity:66
}]});
const textured = createBar({edition:16, qpm:82, notes:[
  {voice:4, instrument:'acoustic-strum', pitch:64, at:.05, length:.8, velocity:42,
   strumDirection:'up', course:5, fret:0},
  {voice:1, instrument:'glide-synth', pitch:60, at:1, length:.75, velocity:51,
   bend:[[0,-200],[.24,0]], grain:{motion:'lift', amount:.15, seed:12}}
], environment:{kind:'brook', at:2, length:.75, level:.3, seed:12, pan:.2}});
midiFile([textured]);
const patch: PcmPatch = ({sampleRate, seconds}) => new Float32Array(Math.ceil(sampleRate * seconds));
const bell = definePatch({id:'round-bell', name:'Round bell', range:[48,96],
  controls:{brightness:{min:0, max:1, default:.4}}, midi:{instrument:'celesta',program:14}, render:patch});
const custom = createBar({notes:[{voice:0, instrument:bell, controls:{brightness:.6},
  pitch:72, velocity:60, at:0, length:1}]});
const withCatalog = createInstrument(new OfflineAudioContext(2,44100,44100), {patches:[bell]});
await withCatalog.prepare([custom]);
withCatalog.close();
const sound: SoundEngine = createInstrument(new OfflineAudioContext(2,44100,44100), {patches:{custom:patch}});
await sound.prepare([hand]);
sound.bar(hand,.1);
sound.close();
void [instrument('drum-kit'), upperChord, bytes, saved, next];

import {analyzeScore, completeScore, tokenizeScore, type SourceRange} from 'vapor-music/language';
const buffer = 'v19/keys:epiano';
const editorRanges: SourceRange[] = [...tokenizeScore(buffer), ...analyzeScore(buffer).symbols, completeScore(buffer, buffer.length)];
void editorRanges;

import {generateForContext, planTransition, submissionURL, readSubmission, djContext, type DjPerformance, type DjSubmission} from 'vapor-music/dj';
declare const performedScore: DjPerformance;
const context = djContext(buffer, performedScore, 0);
const following = generateForContext(context, {style:'lofi',seed:7});
const request: DjSubmission | null = readSubmission(submissionURL(following, {sessionId:'demo'}));
void [request,planTransition(performedScore,performedScore,{at:0})];

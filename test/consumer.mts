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

import {adsr, midiHz, pulseWave, sawWave, sine, svf, triWave} from 'vapor-music/dsp';
import {envelopeCurve, harmonics, oscilloscope, spectrum, svfResponse} from 'vapor-music/analyze';
import {createVoiceBank, describeBuses, emmaWords, encodeWav, patches, renderNote, shapePatch, type RenderMix, type StemMix} from 'vapor-music/audio';
import {parseTrack, render, renderStems} from 'vapor-music';

const buses = describeBuses(parseTrack('v19.Bus/master=pump55.recover130/d:k909/A=d:~four'));
const recover: number | undefined = buses.master.recover;
const echoBeats: number = buses.echo.beats;
void [recover, echoBeats];

// A score with warnings can retain numeric values and omit the room defaults.
const warned = describeBuses(parseTrack('v19.Bus/echo=time8/space=type2/master=custom1/d:k909/A=d:~four'));
const numericTime: typeof warned.echo = {time: 8, beats: .5, fb: 42};
const sparseRoom: typeof warned.space = {type: 2};
const numericAbout: typeof warned.space = {...buses.space, about: 2};
const extra: string | number | boolean | undefined = warned.master.custom;
void [numericTime, sparseRoom, numericAbout, extra];

const hz = midiHz(69);
const filt = svf(44100);
filt.set(1200, 0.5);
const sample = filt.run(sawWave(0.25, hz / 44100) + pulseWave(0.25, hz / 44100, 0.5) + triWave(0.25) + sine(0.25));
const envFn = adsr({a: 0.01, d: 0.2, s: 0.6, r: 0.3}, 0.5);
const buf = new Float32Array(4096);
const scope = oscilloscope(buf, 44100, {fundamentalHz: hz, cycles: 2});
const spec = spectrum(buf, 44100, {bins: 48});
const harms = harmonics(buf, 44100, hz, {count: 8});
const bode = svfResponse(1200, 0.6, 44100, {mode: 'low'});
const envPlot = envelopeCurve({a: 0.02, d: 0.2, s: 0.5, r: 0.3}, 0.6);
const renderedNote = renderNote(patches['saw'] ?? {}, {hz, pitch: 69, dur: 0.5, vel: 0.8}, 44100);
const [left, right] = Array.isArray(renderedNote) ? renderedNote : [renderedNote, renderedNote];
const wavBytes: Uint8Array = encodeWav(left, right, 44100);
function sing(data: unknown) {
  const voiceBank = createVoiceBank(data);
  return renderNote(shapePatch('emma', [['formant', [-3]]]) ?? {}, {hz, pitch: 69, dur: .3, vel: .8, word: emmaWords[0], voiceBank}, 44100);
}
void sing;
const mixed = render('v19/keys:piano/A=chords:C,G');
const stems: StemMix = renderStems(mixed.performance, {rate: 48000});
const keys: RenderMix | undefined = stems.stems.get('keys');
void [sample, envFn(0.1), scope, spec, harms, bode, envPlot, wavBytes, mixed, keys, stems.returns.left];
import {createSamplePack, readSamplePack, pinSamplePack, takeHash, type SampleManifest} from 'vapor-music/samples';
import {check} from 'vapor-music';
const performanceId = takeHash(mixed.performance, 'keys');
const recordings = new Map([['piano.wav', {rate: 44100, left, right}]]);
const parts: SampleManifest['parts'] = {keys:{take:'piano.wav', hash:performanceId}};
const samples = createSamplePack({version:1, parts}, recordings);
const manifest = await pinSamplePack({version:1, parts:{keys:{slices:{default:{file:'piano.wav', root:62, reverse:true}}}}}, '.');
const take = check('v19/keys:piano/A=chords:C,G', {samples});
const keyboard = renderStems(take.performance, {samples});
const disk = render('v19/keys:piano/A=chords:C,G', {samples:await readSamplePack('pack.json')});
void [keyboard, disk, manifest.sha256['piano.wav']];

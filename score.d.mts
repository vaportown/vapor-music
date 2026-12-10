// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Bar, Key, PerformanceNote} from './performance.mjs';
export * from './performance.mjs';

export type Edition = 1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18;
export type Guide = 0|1|2|3|4;
export type Mood = 'Still' | 'Wandering' | 'Bright';
export type Tuning = 'auto' | 'open-b' | 'dadgad' | 'open-g';
export interface Guides {
  mood?: Mood; tuning?: Tuning; blend?: Guide | 'auto'; harmony?: Guide; density?: Guide; atmosphere?: Guide;
}
export interface Plan {
  a: 'rise'|'fall'|'stay'|'skip'|'turn';
  b: Plan['a'];
  figure: 'sing'|'dance'|'wait'|'run';
  answer: 'echo'|'weave'|'rest'|'hold';
  color: 'home'|'garden'|'river'|'moon';
  touch: 'pluck'|'mute'|'chime'|'snap'|'edge'|'bend'|'slide';
  space: 'dry'|'room'|'echo'|'drive'|'bloom'|'flutter';
  pickup: 'neck'|'bridge'|'pair';
  bass: 'hold'|'repeat'|'walk'|'drive'|'bounce';
  bow: 'breathe'|'swell'|'sing';
  bassColor: 'ring'|'pick'|'damp';
  vowel?: 'round'|'open'|'warm'|'clear'|'bright';
  timing?: 'straight'|'gentle'|'loose';
  rhythm?: 'step'|'skip'|'circle'|'float';
  interplay?: 'hold'|'follow'|'turn'|'meet';
  writing?: 'auto'|'phase'|'nocturne'|'breakbeat'|'dialogue'|'chorale'|'counterpoint'|'city-pop'|'electro-pop';
  development?: 'return'|'mirror'|'climb'|'pause';
  technique?: 'recall'|'displace'|'fragment'|'sequence'|'stretch';
  cadential?: 'linger'|'interrupt'|'resolve';
}
export interface MotifFeedback {
  stage: 'statement'|'answer'|'development'|'return'|'cadence'|'space';
  relation: 'first'|'recalled'|'varied'|'silent';
  closure: 'open'|'interrupted'|'resolved';
  occupancy: 'sparse'|'balanced'|'crowded';
}
export interface Cue {
  seed: number; mood: Mood; edition?: Edition; scene: string; section: string; process: string;
  phrase: number; previous: Plan; bridge: boolean; motif?: MotifFeedback; [detail: string]: unknown;
}
export interface Entry extends Guides {plan?: Plan | null; skip?: boolean}
export interface Take extends Guides {
  seed: number; edition?: Edition; legacy?: boolean; variation?: number; titleSlot?: number;
  entries?: Entry[]; origin?: unknown[] | null; birthPlan?: Plan;
}
export type Conductor = (cue: Cue, alternatives?: Partial<Plan>) => Plan;
export type Rule = (cue: Cue, plan: Plan, random: () => number) => Partial<Plan> | void;
export interface ScoreOptions extends Guides {
  seed: number; edition?: Edition; rule?: Rule; conductor?: Conductor;
}
export interface PhraseContext {
  bars: Bar[]; previous: Bar[]; index: number; seed: number; random(): number;
}
export function createPhraseWriter(options: {
  id: string; seed: number; write(context: PhraseContext): Bar[] | void;
}): (bars: readonly Bar[]) => Bar[];
export interface Composer {
  cue(): Cue;
  nextPair(changes?: Entry): [Bar, Bar];
  take(): Take;
}
export class Score {
  constructor(seed: number, mood?: Mood, edition?: Edition);
  static fromAddress(take: Take): Score;
  readonly seed: number;
  readonly edition: Edition;
  readonly mood: Mood;
  readonly tuning: Tuning;
  readonly serial: number;
  cue(): Cue;
  pair(plan?: Plan): [Bar, Bar];
  playEntry(entry: Entry): [Bar, Bar];
  requestMovement(): void;
  setMood(mood: Mood): void;
  setTuning(tuning: Tuning): void;
  setBlend(blend: Guide | 'auto'): void;
  setHarmony(guide: Guide): void;
  setDensity(guide: Guide): void;
  setAtmosphere(guide: Guide): void;
  opening(): unknown[] | null;
}
export const currentEdition: 18;
export function createScore(options: ScoreOptions): Composer;
export function fallbackPlan(seed: number, edition?: Edition): Plan;
export function addressOf(take: Take): Promise<string>;
export function readAddress(path: string): Promise<Take>;
export function replay(take: Take): Bar[];
export function midiFile(bars: Bar[]): Uint8Array;
export function inspectPhrase(bars: readonly Bar[]): {subjects: number; answers: number; masked: number; leaps: number};
export interface PopChord {
  degree: number; root: number; quality: string; hand: number[]; role: string; language: string;
  bass?: number; bassDegree?: number;
}
export function popHarmony(family: 'city-pop'|'electro-pop', key: Pick<Key, 'minor'>, position: number,
  options?: {level?: Guide; variation?: 0|1|2; section?: string; cadence?: Plan['cadential']}): PopChord;
export type ModelBytes = ArrayBuffer | ArrayBufferView;
export type ModelSource = {model: ModelBytes; tokenizer: ModelBytes} | {
  baseURL: string | {readonly href: string};
};
export function loadConductor(source: ModelSource): Promise<Conductor>;

export interface CounterpointSubject {degrees: number[]; onsets: number[]}
export interface CounterpointReading {
  contrary: number; oblique: number; similar: number; parallelPerfects: number; directPerfects: number;
  crossed: number; wide: number; outOfRange: number; overlapping: number; strongDissonances: number;
  suspensions: number; independentAttacks: number;
}
export function counterpointSubject(seed: number): CounterpointSubject;
export function composeCounterpoint(options: {
  subject: CounterpointSubject; key: Key; chord: number[]; beats?: number; position?: number;
  density?: Guide; development?: Plan['development']; previous?: PerformanceNote[];
  tones?: [number, number]; scale?: number[];
}): PerformanceNote[];
export function inspectCounterpoint(notes: PerformanceNote[], options?: {
  upperVoice?: number; lowerVoice?: number;
}): CounterpointReading;

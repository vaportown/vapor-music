// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Performance, PlayedPart, Track} from '../track/index.mjs';
export * from './analyze.mjs';

export interface RenderMix {
  left: Float32Array;
  right: Float32Array;
  rate: number;
}

export interface StemMix extends RenderMix {
  stems: Map<string, RenderMix>;
  returns: RenderMix;
}

export type RenderedNote = Float32Array | [Float32Array, Float32Array];

declare const bankToken: unique symbol;
export interface VoiceBank {
  readonly [bankToken]: true;
  readonly words: readonly string[];
}

declare const sampleToken: unique symbol;
export interface SamplePack {
  readonly [sampleToken]: true;
}

export interface RenderOptions {
  rate?: number;
  tail?: number;
  from?: number;
  solo?: number | null;
  cache?: NoteCache;
  voiceBank?: VoiceBank;
  samples?: SamplePack;
}

export interface NoteInput {
  hz: number;
  pitch: number;
  dur: number;
  vel: number;
  seed?: number;
  glideFrom?: number;
  word?: string;
  voiceBank?: VoiceBank;
  ring?: boolean;
  /** Written q on tabla. Selects the stroke independently of the gate. */
  short?: boolean;
  lane?: string;
}

export interface LoudnessMetrics {
  integrated: number;
  range: number;
  momentaryMax: number;
}

export interface MixStats {
  peakDb: number;
  rmsDb: number;
  crest: number;
  width: number;
  correlation: number;
  clipped: number;
  dc: number;
  finite: boolean;
}

export interface SpectrogramOptions {
  columns?: number;
  rows?: number;
  low?: number;
  high?: number;
  size?: number;
}

export interface SpectrogramResult {
  data: Float32Array;
  columns: number;
  rows: number;
  low: number;
  high: number;
}

export interface MixReport {
  lufs: number;
  range: number;
  peakDb: number;
  crest: number;
  width: number;
  correlation: number;
  clipped: number;
  finite: boolean;
  bands: Record<string, number>;
}

export const patches: Record<string, Record<string, unknown>>;
export const engines: Record<string, {render(patch: Record<string, unknown>, note: NoteInput, rate: number): RenderedNote}>;
export const shapers: Record<string, unknown>;
export const insertOrder: readonly {name: string; args: string; about: string}[];
export const spaces: Record<string, unknown>;
export const bands: readonly (readonly [string, number, number])[];

export function shapePatch(id: string, params?: Iterable<readonly [string, readonly (string | number)[]]>, tonic?: number): Record<string, unknown> | null;
export function shaperChanges(instrument: string, word: string): boolean;
export function renderNote(patch: Record<string, unknown>, note: NoteInput, rate: number): RenderedNote;
export interface Renderer {
  readonly rate: number;
  /** Total frames, including the effects tail. */
  readonly length: number;
  readonly seconds: number;
  readonly position: number;
  readonly parts: PlayedPart[];
  readonly performance: Performance;
  readonly trim: number;
  /** Read up to this many stereo frames. Returns null after the tail. */
  render(frames?: number): [Float32Array, Float32Array] | null;
  levels(): number[];
  cacheBytes(): number;
}
export interface CachedNote {L: Float32Array; R: Float32Array | null}
export interface NoteCache {
  readonly size: number;
  readonly bytes: number;
  get(key: string): CachedNote | undefined;
  set(key: string, note: CachedNote): void;
  values(): IterableIterator<CachedNote>;
  clear(): void;
}
export function createRenderer(performance: Performance, options?: RenderOptions): Renderer;
export function renderAll(performance: Performance, options?: RenderOptions): RenderMix & {renderer: Renderer};
export function renderStems(performance: Performance, options?: Omit<RenderOptions, 'from' | 'solo'>): StemMix;
export function noteCache(megabytes?: number): NoteCache;
export function encodeWav(left: Float32Array, right: Float32Array, rate: number): Uint8Array;
export function loudness(left: Float32Array, right: Float32Array, rate: number): LoudnessMetrics;
export function balance(left: Float32Array, right: Float32Array, rate: number): Record<string, number>;
export function stats(left: Float32Array, right: Float32Array, rate: number): MixStats;
export function spectrogram(left: Float32Array, right: Float32Array, rate: number, options?: SpectrogramOptions): SpectrogramResult;
export function report(left: Float32Array, right: Float32Array, rate: number): MixReport;
/** Parameter endpoints by part, then by scene occurrence. */
export function describeSound(performance: Performance): Record<string, [number, number]>[][];
// The parser preserves extra words even when the score reports a warning.
type BusSettings = Record<string, string | number | boolean | undefined>;
export function describeBuses(track: Track): {
  space: BusSettings & {type: string | number; size?: number; decay?: number; damp?: number; pre?: number;
    mod?: number; early?: number; about?: string | number; shim?: number; lo?: number};
  echo: BusSettings & {time: string | number; beats: number; fb: number; ping?: boolean | number;
    tone?: number; wow?: number; lo?: number; rev?: number};
  cloud: (BusSettings & Partial<Record<'size' | 'dens' | 'scatter' | 'pitch' | 'mix' | 'fb' | 'spread' | 'rev', number>>) | null;
  master: BusSettings & Partial<Record<'glue' | 'sat' | 'air' | 'low' | 'wide' | 'tape' | 'ceil' | 'gain' | 'pump' | 'recover', number>>;
};
export function effectTables(performance: Performance): Map<string, {
  ramp: (number[] | null)[];
  scope: 'track' | 'scene';
}>[][];
export function divisionBeats(division: string): number | null;
export const busWords: Readonly<Record<'space' | 'echo' | 'cloud' | 'master', readonly string[]>>;
export const roleLevels: Record<string, number>;
export const familyTrims: Record<string, number>;
export const kitMix: Record<string, unknown>;

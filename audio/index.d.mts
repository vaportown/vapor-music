// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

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
  cache?: unknown;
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
export const insertOrder: readonly string[];
export const spaces: Record<string, unknown>;
export const bands: readonly (readonly [string, number, number])[];

export function shapePatch(id: string, params?: Iterable<readonly [string, readonly (string | number)[]]>): Record<string, unknown> | null;
export function shaperChanges(instrument: string, word: string): boolean;
export function renderNote(patch: Record<string, unknown>, note: NoteInput, rate: number): RenderedNote;
export function createRenderer(performance: unknown, options?: RenderOptions): unknown;
export function renderAll(performance: unknown, options?: RenderOptions): RenderMix;
export function renderStems(performance: unknown, options?: Omit<RenderOptions, 'from' | 'solo'>): StemMix;
export function noteCache(megabytes?: number): unknown;
export function encodeWav(left: Float32Array, right: Float32Array, rate: number): Uint8Array;
export function loudness(left: Float32Array, right: Float32Array, rate: number): LoudnessMetrics;
export function balance(left: Float32Array, right: Float32Array, rate: number): Record<string, number>;
export function stats(left: Float32Array, right: Float32Array, rate: number): MixStats;
export function spectrogram(left: Float32Array, right: Float32Array, rate: number, options?: SpectrogramOptions): SpectrogramResult;
export function report(left: Float32Array, right: Float32Array, rate: number): MixReport;
export function describeSound(name: string): string;
// The parser preserves extra words even when the score reports a warning.
type BusSettings = Record<string, string | number | boolean | undefined>;
export function describeBuses(track: Record<string, unknown>): {
  space: BusSettings & {type: string | number; size?: number; decay?: number; damp?: number; pre?: number;
    mod?: number; early?: number; about?: string | number; shim?: number; lo?: number};
  echo: BusSettings & {time: string | number; beats: number; fb: number; ping?: boolean | number;
    tone?: number; wow?: number; lo?: number; rev?: number};
  cloud: (BusSettings & Partial<Record<'size' | 'dens' | 'scatter' | 'pitch' | 'mix' | 'fb' | 'spread' | 'rev', number>>) | null;
  master: BusSettings & Partial<Record<'glue' | 'sat' | 'air' | 'low' | 'wide' | 'tape' | 'ceil' | 'gain' | 'pump' | 'recover', number>>;
};
export function effectTables(): unknown;
export function divisionBeats(division: string): number;
export const busWords: readonly string[];
export const roleLevels: Record<string, number>;
export const familyTrims: Record<string, number>;
export const kitMix: Record<string, unknown>;

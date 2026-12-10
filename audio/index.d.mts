// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export * from './analyze.mjs';

export interface RenderMix {
  left: Float32Array;
  right: Float32Array;
  rate: number;
}

export interface RenderedNote {
  left: Float32Array;
  right?: Float32Array | null;
}

export interface NoteInput {
  hz: number;
  pitch: number;
  dur: number;
  vel: number;
  seed?: number;
  glideFrom?: number;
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

export function shapePatch(patch: Record<string, unknown>, shape: Record<string, unknown>): Record<string, unknown>;
export function shaperChanges(shape: Record<string, unknown>): Record<string, unknown>;
export function renderNote(patch: Record<string, unknown>, note: NoteInput, rate?: number): RenderedNote;
export function createRenderer(performance: unknown, options?: Record<string, unknown>): unknown;
export function renderAll(performance: unknown, options?: Record<string, unknown>): RenderMix;
export function noteCache(maxEntries?: number): unknown;
export function encodeWav(left: Float32Array, right?: Float32Array, rate?: number): Uint8Array;
export function loudness(left: Float32Array, right: Float32Array, rate: number): LoudnessMetrics;
export function balance(left: Float32Array, right: Float32Array, rate: number): Record<string, number>;
export function stats(left: Float32Array, right: Float32Array, rate: number): MixStats;
export function spectrogram(left: Float32Array, right: Float32Array, rate: number, options?: SpectrogramOptions): SpectrogramResult;
export function report(left: Float32Array, right: Float32Array, rate: number): MixReport;
export function describeSound(name: string): string;
export function describeBuses(): string;
export function effectTables(): unknown;
export function divisionBeats(division: string): number;
export const busWords: readonly string[];
export const roleLevels: Record<string, number>;
export const familyTrims: Record<string, number>;
export const kitMix: Record<string, unknown>;

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Change, Meter, Performance, Track} from '../track/index.mjs';
import type {Chord, Key} from '../track/theory.mjs';

export interface Style extends Record<string, unknown> {
  name: string;
  about: string;
  tempo: readonly [number, number];
  meter?: Meter;
  space: string;
  human?: number;
}
export const styles: Readonly<Record<string, Style>>;
export const styleNames: readonly string[];
export const dna: Readonly<Record<string, Readonly<Record<string, unknown>>>>;

type Axis = 'energy' | 'valence' | 'tension' | 'space' | 'density' | 'complexity' | 'warmth';
type Blend = {style: string; weight: number}[];
export const axes: readonly Axis[];
export const instrumentWords: Readonly<Record<string, string>>;
export const lexicon: Readonly<Record<string, Record<string, unknown>>>;
export interface ExpressionOptions {
  opening?: 'layered' | 'together';
  /** Section dynamics from 0 (even) to 1 (widest). */
  contrast?: number;
  contour?: 'arch' | 'rise' | 'fall' | 'wave' | 'static' | 'zigzag';
}
export interface Intent extends ExpressionOptions {
  prompt: string; blend: Blend; mood: Record<Axis, number>;
  tempo: number | null; tempoLean: number; key: string | null; mode: string | null;
  meter: Meter | null; swing: boolean | null; half: boolean; length: number;
  form: string | null; include: string[]; exclude: string[]; title: string[]; heard: string[];
  only: boolean; feel: string | null;
}
type PartialIntent = Partial<Omit<Intent, 'mood' | 'meter'>> & {
  mood?: Partial<Intent['mood']>;
  meter?: Meter | string | null;
};
export function interpret(prompt?: string): Intent;
export function mergeIntent(base: Intent, extra: PartialIntent): Intent;
export const intentSchema: Readonly<Record<string, unknown>>;
export function intentInstructions(): string;

export interface GenerateOptions extends ExpressionOptions {
  prompt?: string;
  style?: string | null;
  with?: string | null;
  seed?: number;
  key?: string | null;
  tempo?: number | null;
  title?: string | null;
  intent?: PartialIntent | null;
  length?: number;
  drafts?: number;
  instrumental?: boolean;
}
export interface ComposeOptions extends GenerateOptions {
  feel?: string | string[];
  meter?: Meter;
  planned?: Record<string, unknown>;
}
export interface Composition {
  text: string;
  plan: {
    title: string; styles: string[]; label: string; rhythm: string; colour: string; feel: string | null;
    tempo: number; key: string; band: {id: string; role: string; inst: string}[];
    form: string[]; heard: string[]; mood: Record<Axis, number>; review?: Critique;
  };
  review?: Critique;
}
export function generate(options?: GenerateOptions): string;
export function surprise(seed: number): {style: string; with?: string; seed: number};
export function plan(options?: ComposeOptions): Record<string, unknown> & {
  intent: Intent; title: string; seed: number; blend: Blend; tempo: number; key: Key; keyText: string;
  opening: NonNullable<ExpressionOptions['opening']>; contrast: number; contour: NonNullable<ExpressionOptions['contour']> | null;
  meter: Meter | null; band: {id: string; inst: string; role: string}[];
};
export function compose(options?: ComposeOptions): Composition;
export type Critique = Record<'score' | 'clash' | 'offchord' | 'mud' | 'leaps' | 'identity' | 'contrast' | 'lock', number>;
export function critique(performance: Performance, options?: {melodies?: string[] | null}): Critique;

type Degrees = (number | null)[][];
export function writeLine(options: {
  kind?: 'hook' | 'sparse' | 'line' | 'long' | 'chop'; key: Key; chords: Chord[]; seed?: number; against?: Degrees | null;
}): {text: string; degrees: Degrees};
type SceneDraft = {name: string; fields: Map<string, string>};
export function writeScenes(scenes: SceneDraft[], earlier?: SceneDraft[], kitIds?: string[]): string[];

export type Move = 'Lift' | 'Turn' | 'Break' | 'Peak' | 'Groove';
export const moves: readonly Move[];
export interface Evolution {
  text: string; track: Track; scene: string; move: Move; about: string; changes: Change[]; at: number;
}
type Choose<T> = (candidates: {move: Move; about: string}[], context: {title: string; form: string[]; last: string}) => T;
export function evolve(input: string | Track, options?: {seed?: number; choose?: Choose<number> | null}): Evolution;
export function evolve(input: string | Track, options: {seed?: number; choose: Choose<Promise<number>>}): Promise<Evolution>;
export function evolve(input: string | Track, options: {seed?: number; choose: Choose<number | Promise<number>>}): Evolution | Promise<Evolution>;

export const planSchema: Readonly<Record<string, unknown>>;
export const continueSchema: Readonly<Record<string, unknown>>;
export function planGrammar(): string;
export function continueGrammar(): string;
export function normalizePlan(raw: unknown): Record<string, unknown> & {
  title: string; styles: Blend; tempo: number | null; tonic: string | null; mode: string | null;
  opening: NonNullable<ExpressionOptions['opening']> | null; contrast: number | null;
  mood: Partial<Intent['mood']>;
  meter: string; swing: boolean | null; band: {role: string; instrument: string}[];
  sections: {name: string; role: string; bars: number; energy: number; play: string[]}[];
};
export function planOptions(raw: unknown, extra?: ComposeOptions): ComposeOptions;
export function composeFromPlan(plan: unknown, options?: ComposeOptions): Composition;
export const studentSystem: string;
export function compactPlan(plan: object): Record<string, unknown>;
export const userFor: {
  compose(prompt: string): string;
  edit(plan: object, request: string): string;
  continue(plan: object): string;
};

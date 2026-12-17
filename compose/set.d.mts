// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Meter, Performance} from '../track/index.mjs';

export const maxSlots: 8;
export const setLimit: number;
export const arcs: Readonly<Record<'keep' | 'lift' | 'ease' | 'roam', string>>;
export type Arc = keyof typeof arcs;
export type Mix = 'auto' | 'drums' | 'echo' | 'cut';
export interface OnAir {
  style: string | null;
  tempo: number;
  meter: Meter;
  key: string;
  energy: number;
}
export interface Card extends OnAir {
  style: string;
  title: string;
  name: string;
  family: string;
  cue: string;
}
export const cards: readonly Card[];
export interface Slot extends OnAir {
  score: string;
  title: string;
  name: string;
  source: string;
  family?: string;
  cue?: string;
  seed?: number;
  bar?: number;
  mix?: Mix;
}
export type Groove = Record<'kick' | 'snare' | 'percussion' | 'bass' | 'chords' | 'melody' | 'offbeat' | 'held', number>;
export interface Mark {
  track: number;
  style: string | null;
  bar: number;
  preference: 'more' | 'less';
  groove?: Groove;
}
export interface Cue {bar?: number | 'highlight'; mix?: Mix}
export interface Choice extends Cue {style: string; seed?: number}
export interface SetRequest {
  kind: 'dj-set';
  version: 1;
  instruction: string;
  onAir: OnAir;
  arc: Arc;
  queue: (string | null)[];
  pinned: string[];
  skipped: string[];
  feedback?: Mark[];
  grooveGuide: string;
  mixGuide: string;
  library: (Card & {groove: Groove})[];
  format: string;
  example: {setId: string; revision: number; tracks: Choice[]};
}
export function librarySlot(style: string, source?: string): Slot & Card;
export function withCue(entry: Slot, cue: Cue, performance?: Performance): Slot;
export function onAir(current: OnAir): OnAir;
export function chooseSet(start: OnAir, options?: {
  arc?: Arc; count?: number; seed?: number; avoid?: string[]; pinned?: string[]; feedback?: Mark[];
}): Choice[];
export function makeBrief(current: OnAir & {setId: string}, instruction: string, queue: Slot[], options?: {
  arc?: Arc; skipped?: string[]; feedback?: Mark[];
}): SetRequest;
export function parseSet(raw: string, setId: string, after?: number, source?: string): {revision: number; tracks: Slot[]};
export function applySet(incoming: Slot[], current: Slot[], options: {
  active: Slot; mixing?: boolean; veto?: string[];
}): Slot[];

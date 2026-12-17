// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Performance} from '../track/index.mjs';

export function trackUrl(track: {text: string}): string;
export const tracks: readonly {name: string; about: string; text: string}[];
export interface Arrangement {
  title: string;
  style: string;
  family: string;
  source: {style: string; with?: string; seed: number};
  cue: string;
  changes: string;
  production: string;
  highlightBar?: number;
  published: string;
  a: string;
  /** The alternate replaces this part in one occurrence, counted from zero. */
  part: string;
  section: number;
  clip: string;
  request: string;
}
export interface Study {
  writing: string;
  sound: string;
  tryIt: string;
  sources: {title: string; url: string}[];
}
export const listeningSet: readonly Arrangement[];
export const studies: Readonly<Record<string, Study>>;
/** The listening cue, with a one-based bar number and an offset in seconds. */
export function highlightFor(song: Arrangement, performance: Pick<Performance, 'sections'>): {bar: number; seconds: number};

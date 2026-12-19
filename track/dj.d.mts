// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {ExpressionOptions} from '../compose/index.mjs';

/** The fields of check(score).performance read by the DJ planner. All times are seconds. */
export interface DjPerformance {
  track: {title: string; meter: number[]};
  seconds: number;
  sections: {
    name: string; index: number; into: string | null; start: number; end: number; bars: number; startBar: number;
    tempo: number; beatsPerBar: number; meter?: number[]; key: {tonic: number; scale: string; steps: number[]};
    playing: string[]; chords: {end: number; root: number; name: string; symbol: string}[];
  }[];
  events: {t: number; d: number; vel: number}[];
}
export const scoreLimit: 32768;
export interface DjContext {
  version: 1; score: string; title: string; at: number; seconds: number; scene: string; bar: number;
  tempo: number; key: string; meter: number[]; energy: number; chord: string | null; parts: string[];
  /** Added to a copied context by the browser that owns the listening session. */
  sessionId?: string;
}
export interface DjTransition {
  version: 1; strategy: 'blend' | 'echo' | 'cut' | 'pickup'; at: number; duration: number; incomingAt: number;
  /** Number of incoming drum measures printed over two outgoing bars before incomingAt. */
  pickupBars?: 1 | 2 | 4;
  /** Length of an outgoing bar at the cue. */
  outgoingSeconds?: number; barSeconds?: number; delaySeconds?: number; outgoingBpm: number; incomingBpm: number; reason: string;
}
export interface DjSubmission {
  version: 1; sessionId: string; requestId: string; score: string; mix?: string;
}
export function planTransition(
  outgoing: DjPerformance,
  incoming: DjPerformance,
  options: {at: number; leadSeconds?: number; mode?: 'soon' | 'outro'; drums?: boolean;
    entryBar?: number; mix?: 'auto' | 'drums' | 'echo' | 'cut'},
): DjTransition;
export function djContext(score: string, performance: DjPerformance, at: number): DjContext;
export function generateForContext(
  context: DjContext,
  options?: ExpressionOptions & {style?: string; with?: string; instrumental?: boolean; seed?: number; title?: string; follow?: 'exact' | 'camelot'},
): string;
export function submissionURL(score: string, options: {sessionId: string; requestId?: string; mix?: string}): string;
export function readSubmission(input: string | URL): DjSubmission | null;

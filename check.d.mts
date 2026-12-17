// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Performance, PerformanceOptions, Track} from './track/index.mjs';
import type {RenderOptions} from './audio/index.mjs';

export type CheckOptions = PerformanceOptions & Pick<RenderOptions, 'samples' | 'voiceBank'>;
export interface CheckedScore extends Record<string, unknown> {
  track: Track;
  performance: Performance;
  warnings: string[];
}
export function check(score: string | Track, options?: CheckOptions): CheckedScore;
export function lint(score: string | Track, options?: CheckOptions, performance?: Performance): string[];
export function nearest(word: string, known: Iterable<string>): string;
export const sceneWords: readonly string[];
export function compactScore(score: unknown): score is string;
export function editablePerformance(performance: Performance): boolean;
export function performanceFor(score: string, onAttack?: PerformanceOptions['onAttack']): Performance;

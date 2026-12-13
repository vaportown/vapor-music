// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {RenderOptions} from './audio/index.mjs';
export * from './audio/index.mjs';

export interface RenderResult {
  left: Float32Array;
  right: Float32Array;
  rate: number;
  performance: Record<string, unknown>;
}

export function parseTrack(score: string): Record<string, unknown>;
export function formatTrack(track: Record<string, unknown>): string;
export function perform(track: Record<string, unknown>): Record<string, unknown>;
export function render(score: string | Record<string, unknown>, options?: RenderOptions): RenderResult;
export function generate(options?: Record<string, unknown>): string;
export function evolve(score: string, options?: Record<string, unknown>): string;
type CheckOptions = Pick<RenderOptions, 'samples' | 'voiceBank'>;
export function check(score: string | Record<string, unknown>, options?: CheckOptions): Record<string, unknown>;
export function lint(score: string | Record<string, unknown>, options?: CheckOptions): unknown[];

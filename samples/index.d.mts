// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {SamplePack} from '../audio/index.mjs';

export interface SampleAudio {
  rate: number;
  left: Float32Array;
  right?: Float32Array;
}

export interface SampleSlice {
  file: string;
  start?: number;
  end?: number;
  root?: number;
  reverse?: boolean;
  gain?: number;
}

export interface SampleManifest {
  version: 1;
  parts: Record<string,
    | {take: string; hash?: string; slices?: never}
    | {slices: Record<string, SampleSlice>; take?: never; hash?: never}>;
  sha256?: Record<string, string>;
}

export function createSamplePack(manifest: Omit<SampleManifest, 'sha256'>, files: ReadonlyMap<string, SampleAudio>): SamplePack;
export function readSamplePack(manifestPath: string): Promise<SamplePack>;
export function pinSamplePack(manifest: SampleManifest, directory: string): Promise<Required<SampleManifest>>;
export function takeHash(performance: unknown, partId: string): string;

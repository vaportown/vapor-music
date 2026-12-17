// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {RenderOptions, RenderMix, Renderer} from './audio/index.mjs';
import type {Track, Performance} from './track/index.mjs';
export * from './track/index.mjs';
export * from './audio/index.mjs';
export * from './compose/index.mjs';
export {check, lint, type CheckedScore, type CheckOptions} from './check.mjs';

export interface RenderResult extends RenderMix {
  performance: Performance;
  renderer: Renderer;
}

export function render(score: string | Track, options?: RenderOptions): RenderResult;

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import type {LiveCue, LivePlayer, LiveSnapshot} from './live.mjs';

export interface VaporScoreElement extends HTMLElement {
  /** Optional title above the controls. Defaults to the name in the score. */
  label: string;
  /** Assigning a score starts a new, stopped session. Use edit for a live replacement. */
  score: string;
  /** Changing loop restarts the session in the stopped state. */
  loop: boolean;
  readonly state: LivePlayer['state'];
  readonly pending: boolean;
  /** The accepted score's revision on this element. Zero before playback.
   * Positive revisions never restart when you assign a different score. */
  readonly revision: number;
  /** Read the score and playhead together. Before playback, score is the attribute text. */
  snapshot(): LiveSnapshot & {score: string};
  readonly bar: number;
  readonly time: number;
  readonly duration: number;
  play(options?: {bar?: number}): Promise<LiveCue>;
  edit: LivePlayer['edit'];
  cancelEdit(): boolean;
  pause(): void;
  stop(): void;
}

/** Register once per page, after the DOM is available. Importing doesn't touch the DOM. */
export function defineVaporScore(): CustomElementConstructor;

declare global {
  interface HTMLElementTagNameMap {
    'vapor-score': VaporScoreElement;
  }
}

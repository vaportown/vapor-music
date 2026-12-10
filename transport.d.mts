// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Bar, SoundEngine} from './sound.mjs';

export interface TransportOptions {
  destination?: AudioNode;
  lookaheadSeconds?: number;
  /** Creates a dedicated audio graph on each play. May supply custom synth patches. */
  createInstrument?: (context: AudioContext, destination: AudioNode) => SoundEngine;
  /** Called when the bar is submitted to Web Audio, with its exact audio-clock start. */
  onBar?: (bar: Bar, start: number) => void;
  onError?: (error: unknown) => void;
}
export interface Transport {
  readonly state: 'paused' | 'playing' | 'ended' | 'failed' | 'closed';
  /** Resolves after the first prepared bar is scheduled, or when interrupted by pause or close. */
  play(): Promise<void>;
  /** Silences this transport. The next play restarts the interrupted measure. */
  pause(): void;
  /** Disposes voices, timers and the source; the caller's audio context stays available. */
  close(): void;
}
export function createTransport(context: AudioContext, source: Iterable<Bar> | AsyncIterable<Bar>, options?: TransportOptions): Transport;

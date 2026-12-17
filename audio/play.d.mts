// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {DjTransition} from '../track/dj.mjs';

export function createAudioContext(sampleRate?: number): AudioContext;

interface PlaybackOptions {
  /** Playback takes ownership of the initial synthesis worker. */
  worker: Worker;
  context?: AudioContext;
  /** Pass a node on the playback context. Without context, playback borrows the node's clock. */
  destination?: AudioNode;
  onEnd?: () => void;
  onError?: (error: Error) => void;
  onLevels?: (levels: number[], at: number) => void;
  onTick?: (time: number) => void;
  onInterrupt?: (state: 'interrupted' | 'closed') => void;
}

export interface Playback {
  readonly time: number;
  readonly playing: boolean;
  readonly context: AudioContext | null;
  readonly levels: number[];
  readonly ended: boolean;
  text: string | null;
  load(score: string, at?: number): void;
  extend(score: string): void;
  seek(at: number): void;
  volume(value: number): void;
  unlock(): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  dispose(): void;
}

export interface StreamingPlayback extends Playback {
  readonly bufferedTo: number;
  readonly endAt: number;
  contextTime(at: number): number | null;
  timeAt(clock: number): number;
  play(when?: number, skipTo?: number): Promise<void>;
}

export interface TransitionResult {
  status: 'complete' | 'cancelled' | 'failed';
  plan: DjTransition;
  message?: string;
  replaced?: boolean;
}
export interface TransitionState {
  phase: 'preparing' | 'scheduled' | 'mixing' | TransitionResult['status'];
  origin: 'auto' | 'explicit';
  plan: DjTransition;
  text: string;
  message?: string;
  replaced?: boolean;
}
export interface DjPlayback extends Playback {
  readonly transitionState: TransitionState | null;
  readonly transitionProgress: {
    phase: TransitionState['phase']; origin: TransitionState['origin']; strategy: DjTransition['strategy'];
    duration: number; startsIn: number; progress: number;
    /** Score time when feedback follows the incoming deck. */
    incomingMarkTime?: number;
  } | null;
  transition(score: string, plan: DjTransition, options?: {
    origin?: TransitionState['origin']; replace?: boolean; cueKind?: 'soon' | 'tail' | 'outro';
  }): Promise<TransitionResult>;
  cancelTransition(): void;
}

export interface DjPlaybackOptions extends PlaybackOptions {
  /** Supply a new worker for each incoming deck. */
  createWorker: () => Worker;
  onTransition?: (state: TransitionState) => void;
  onTrace?: (action: string, state: Record<string, unknown>) => void;
}
export interface StreamingOptions extends PlaybackOptions {
  createWorker?: never;
  onBuffer?: () => void;
  clockInterval?: number;
  followBuffer?: boolean;
}

export function createPlayback(options: DjPlaybackOptions): DjPlayback;
export function createPlayback(options: StreamingOptions): StreamingPlayback;

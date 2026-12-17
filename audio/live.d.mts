// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


export interface LiveOptions {
  /** A caller-owned context stays open after dispose(). */
  context?: AudioContext;
  destination?: AudioNode;
  /** Loop the whole arrangement at its exact frame length. Default false. */
  loop?: boolean;
  /** A new module worker for each take. Default resolves the adjacent live-worker.mjs. */
  createWorker?: () => Worker;
  onTick?: (time: number, bar: number) => void;
  onEnd?: () => void;
  /** A failure on the sounding take. Rejected edits report errors to their promises. */
  onError?: (error: Error) => void;
}
export interface LiveCue {
  bar: number;
  /** Start on the Web Audio context's clock, in seconds. */
  when: number;
  revision: number;
}
export interface LiveSnapshot {
  state: LivePlayer['state'];
  score: string | null;
  revision: number;
  pending: boolean;
  bar: number;
  time: number;
  duration: number;
}
export interface LivePlayer {
  /** Read the accepted score, bar, and revision together on one clock sample. */
  snapshot(): LiveSnapshot;
  readonly state: 'idle'|'preparing'|'playing'|'paused'|'ended'|'failed'|'closed';
  readonly playing: boolean;
  readonly pending: boolean;
  readonly score: string | null;
  readonly context: AudioContext | null;
  readonly revision: number;
  readonly bar: number;
  readonly time: number;
  readonly duration: number;
  /** Start from a gesture. With no arguments, resume the last accepted score. */
  play(score?: string, options?: {bar?: number}): Promise<LiveCue>;
  /** Replace the score on a shared downbeat. Bar numbers start at one. */
  edit(score: string, options?: {bar?: number; expectedRevision?: number}): Promise<LiveCue>;
  /** Reject a pending edit with AbortError. */
  cancelEdit(): boolean;
  volume(value: number): void;
  pause(): void;
  stop(): void;
  dispose(): void;
}
export function createLivePlayer(options?: LiveOptions): LivePlayer;

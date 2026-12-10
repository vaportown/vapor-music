/// <reference lib="dom" />
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Bar, PcmPatch, PatchDefinition} from './performance.mjs';
export * from './performance.mjs';
export interface SoundOptions {
  destination?: AudioNode;
  patches?: readonly PatchDefinition[] | Readonly<Record<string, PcmPatch | PatchDefinition>>;
}
export interface InstrumentDiagnostics {
  workerZones: number; fallbackZones: number; cacheMiB: number; activeSources: number;
  tapeHeads: number; guitarAmps: number; polyChoruses: number; chokeGroups: number; droneVoices: number; droneOscillators: number;
  droneRoom: number; environmentBuffers: number; environmentVoices: number; grainHeads: number;
}
export type EnvironmentKind = 'wind' | 'brook' | 'insects' | 'surf' | 'shore';
export interface EnvironmentReading {kind: EnvironmentKind; gain: number; pan: number}
export interface EnvironmentRegion {kind: EnvironmentKind; start: number; end: number; pan: number | null; bar: number}
export function environmentRegions(records: readonly {bar: Bar; start: number; shoreStart?: number}[]): EnvironmentRegion[];
export interface SoundEngine {
  /** Scheduled channel gain and stereo position at AudioContext seconds. Silence gives an empty list. */
  environmentAt(time?: number): EnvironmentReading[];
  prepare(bars: Bar[], waitMs?: number, opening?: boolean): Promise<void>;
  bar(bar: Bar, start: number): void;
  volume(level: number): void;
  diagnostics(): InstrumentDiagnostics;
  close(): void;
}
export function createInstrument(context: BaseAudioContext, options?: SoundOptions): SoundEngine;
export function makeInstrument(context: BaseAudioContext, destination?: AudioNode): SoundEngine;
export * from './transport.mjs';

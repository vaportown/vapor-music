// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export type InstrumentId =
  | 'celesta' | 'pocket-flute' | 'silk-pulse' | 'glass-bells' | 'soft-triangle' | 'gut-lute'
  | 'reed-organ' | 'velvet-bass' | 'wire-harp' | 'air-choir' | 'bowed-silk' | 'drum-kit'
  | 'rosewood-bars' | 'bronze-keys' | 'steel-bars' | 'nylon-guitar' | 'steel-guitar' | 'wound-bass'
  | 'felt-piano' | 'electric-tines' | 'bamboo-tubes' | 'porcelain-bowls' | 'aluminium-bars'
  | 'cello' | 'viola' | 'chamber-choir' | 'long-ring-bass' | 'picked-bass' | 'felt-muted-bass'
  | 'slit-drum' | 'crotales' | 'stopped-bamboo-pipes' | 'contrabass-string' | 'vocal-tract-choir'
  | 'sine-sub' | 'rubber-bass' | 'pulse-lead' | 'sync-lead' | 'fm-keys' | 'drawbar-keys'
  | 'glass-pluck' | 'pwm-strings' | 'air-pad' | 'grain-cloud' | 'solo-voice' | 'vocal-chop'
  | 'poly-brass' | 'shoegaze-guitar' | 'pulse-pluck' | 'sine-pluck' | 'analog-drone'
  | 'celestial-harp' | 'muted-synth-bass' | 'acoustic-strum' | 'electric-strum' | 'glide-synth'
  | 'contour-bass' | 'chorus-poly' | 'fm-bell-keys' | 'circuit-kit';
export interface Instrument {
  readonly tone: number;
  readonly id: InstrumentId;
  readonly name: string;
  readonly family: string;
  readonly program?: number;
}
export interface Voice {readonly voice: number; readonly name: string; readonly pan: number; readonly channel: number}
export interface PatchNote {
  pitch: number; velocity: number; sampleRate: number; seconds: number;
  controls: Readonly<Record<string, number>>; random: () => number;
}
export type PcmPatch = (note: PatchNote) => Float32Array;
export interface PatchControl {readonly min: number; readonly max: number; readonly default: number}
export interface PatchDefinition {
  readonly id: string;
  readonly name: string;
  readonly range: readonly [number, number];
  readonly controls?: Readonly<Record<string, PatchControl>>;
  readonly midi: {readonly instrument: InstrumentId | number; readonly program?: number};
  readonly render: PcmPatch;
}
export interface PatchDescriptor extends PatchDefinition {
  readonly controls: Readonly<Record<string, PatchControl>>;
  readonly midi: {readonly instrument: InstrumentId; readonly program: number};
}
export function definePatch(input: PatchDefinition): PatchDescriptor;
export interface GrainSend {motion: 'repeat' | 'lift' | 'reverse'; amount: number; seed: number}
export interface EnvironmentGesture {
  kind: 'wind' | 'brook' | 'insects' | 'surf'; at: number; length: number;
  seed: number; pan: number; level: number;
}
export interface PerformanceGestures {
  strumDirection?: 'down' | 'up';
  course?: number;
  fret?: number;
  pickup?: string;
  bend?: [number, number][];
  grain?: GrainSend;
}
export interface PerformanceNote extends PerformanceGestures {
  voice: number;
  tone: number;
  pitch: number;
  at: number;
  length: number;
  velocity: number;
  patch?: string;
  midiProgram?: number;
  controls?: Record<string, number>;
  technique?: string;
  mix?: number;
  room?: number;
  drive?: number;
  taps?: [number, number, number, number?][];
  droneRole?: 'pedal' | 'fifth' | 'colour';
  motifRole?: 'subject' | 'answer' | 'cadence' | 'bass';
  popRole?: 'melody' | 'answer' | 'comp' | 'pad' | 'bass' | 'bass anticipation' | 'clock' | 'hocket' | 'kit' | 'kit answer';
  bassTie?: boolean;
  motifIndex?: number;
  bedEnvelope?: [number, number][];
  bassBodyDb?: number;
  [gesture: string]: unknown;
}
export type Meter = [number, number];
export type WritingFamily = 'phase' | 'nocturne' | 'breakbeat' | 'dialogue' | 'chorale' | 'counterpoint' | 'drone' | 'city-pop' | 'electro-pop';
export interface Key {pc: number; minor: boolean}
export interface Bar {
  edition?: number;
  number: number;
  movement: number;
  position: number;
  title: string;
  dance: string;
  key: Key;
  keyLabel: string;
  qpm: number;
  beats: number;
  meter: Meter;
  palette: (number | null)[];
  notes: PerformanceNote[];
  environment?: EnvironmentGesture;
  writing?: WritingFamily;
  arrangement?: string;
  motif?: {form: 'ground'|'period'|'sentence'; stage: 'statement'|'answer'|'development'|'return'|'cadence'|'space';
    technique: 'recall'|'displace'|'fragment'|'sequence'|'stretch'; cadential: 'linger'|'interrupt'|'resolve'};
  production?: {low?: 'withdrawal'|'return'; answerEcho?: boolean};
  [annotation: string]: unknown;
}
export interface NoteInput extends PerformanceGestures {
  instrument?: InstrumentId | number | PatchDescriptor;
  tone?: number;
  voice: number;
  pitch: number;
  at: number;
  length: number;
  velocity: number;
  patch?: string;
  midiProgram?: number;
  controls?: Record<string, number>;
  technique?: string;
  mix?: number;
  room?: number;
  droneRole?: PerformanceNote['droneRole'];
  [gesture: string]: unknown;
}
export interface BarInput {
  qpm?: number;
  meter?: Meter;
  key?: Key;
  notes: NoteInput[];
  palette?: (InstrumentId | number | null)[];
  number?: number;
  movement?: number;
  position?: number;
  title?: string;
  edition?: number;
  environment?: EnvironmentGesture;
  [annotation: string]: unknown;
}
export const instruments: readonly Instrument[];
export const voices: readonly Voice[];
export function instrument(id: InstrumentId | number): Instrument;
export function createBar(input: BarInput): Bar;
export interface Performance {format: 'vapor-music'; version: 1; bars: Bar[]}
export function createPerformance(bars: readonly Bar[]): Performance;
export function readPerformance(input: unknown): Performance;

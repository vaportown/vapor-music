// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {Key} from './theory.mjs';
export * as theory from './theory.mjs';

export type Meter = [number, number];
export interface Parameter {name: string; args: string[]}
export interface Part {id: string; inst: string; params: Parameter[]}
export interface Field {target: string; sub: string | null; value: string}
export interface Scene {name: string; base: string | null; fields: Field[]}
export interface Track extends Record<string, unknown> {
  version: number;
  title: string;
  tempo: number;
  key: Key;
  meter: Meter;
  swing: {grid: 8 | 16; amount: number};
  human: number;
  seed: number;
  space: Parameter[];
  echo: Parameter[];
  cloud: Parameter[];
  master: Parameter[];
  auto: Parameter[];
  by: string;
  parts: Part[];
  scenes: Scene[];
  form: string[];
  formWritten: string;
  extras: string[];
  warnings: string[];
}

export interface Instrument {
  id: string; name: string; family: string; role: string; kind: 'pitched' | 'kit' | 'field';
  gm?: number; frame?: string; center?: number; gate?: number; style?: string;
}
export interface PlayedPart extends Instrument {
  index: number;
  inst: string;
  params: Map<string, string[]>;
  hidden: boolean;
  pedal?: {t: number; depth: number}[];
}
export interface PlayedChord {
  start: number; end: number; startBeat: number; endBeat: number; symbol: string; name: string; root: number;
}
/** A scene occurrence. Indexes, bars, and quarter-note positions start at zero. */
export interface Section {
  index: number;
  name: string;
  start: number;
  end: number;
  bars: number;
  startBar: number;
  startBeat: number;
  beatsPerBar: number;
  meter: Meter;
  tempo: number;
  key: Key;
  keyLabel: string;
  into: string | null;
  rubato?: number[][];
  chords: PlayedChord[];
  params: Record<string, Record<string, string[]>>;
  playing: string[];
}
export interface Touch {velocity?: number; offset?: number}
/** Sounding time and duration are in seconds. Beat follows the written score. */
export interface PlayedNote extends Touch {
  t: number; d: number; beat: number; pitch: number; vel: number; part: number; section: number;
  lane?: string; word?: string; ring?: boolean; short?: boolean; glideFrom?: number;
}
export interface Performance extends Record<string, unknown> {
  track: Track;
  warnings: string[];
  seconds: number;
  beats: number;
  parts: PlayedPart[];
  sections: Section[];
  events: PlayedNote[];
}

export type Warning = (message: string, location?: Record<string, unknown>) => void;
export interface PerformanceOptions {
  onWarning?: Warning;
  writtenTiming?: boolean;
  onAttack?: (note: PlayedNote, index: number, endBeat: number, voicing?: unknown) => void;
}
export const version: number;
export function scoreURL(source: string, origin?: string): string;
export function parseTrack(input: string, options?: {onWarning?: Warning}): Track;
export function formatTrack(track: Track, options?: {prefix?: string}): string;
export function trackPath(track: Track): string;
export function isOpenScore(input: string): boolean;
export function resolveScene(track: Track, name: string): ReadonlyMap<string, Field>;
export function parseParams(text: string): Parameter[];
export function formatParams(params: Parameter[]): string;
export function perform(track: Track, options?: PerformanceOptions): Performance;
export function trackMidi(performance: Performance): Uint8Array;
export function sceneTime(beat: number, section: Section, track: Track): number;
export function writtenBar(seconds: number, section: Section, track: Track): {bar: number; phase: number};
export function seatParts(track: Track, warn?: Warning): {
  index: number; id: string; inst: string; entry: Instrument; params: Map<string, string[]>;
}[];
export const transitionWords: Readonly<Record<string, string>>;
export const performWords: Readonly<Record<string, string>>;
export const limits: Readonly<{seconds: number; notes: number; held: number; scenes: number}>;

export const instruments: readonly Instrument[];
export function instrument(id: string): Instrument | undefined;
export const families: readonly string[];
export const lanes: Readonly<Record<string, {name: string; gm: number; effect?: boolean}>>;
export function lane(name: string): string | undefined;
type Patterns = Readonly<Record<string, string>>;
export const kitIdioms: Readonly<Record<string, Patterns>>;
export const clipIdioms: Readonly<Record<string, Patterns>>;
export function expandIdiom(name: string, frame: 'kit', warn?: Warning): Patterns | null;
export function expandIdiom(name: string, frame: 'V' | 'K' | 'R', warn?: Warning): string | null;

export interface WrittenNote extends Touch {
  octave: number; alter: number; accent: boolean; ghost: boolean; glide: boolean; next: boolean; short: boolean;
  degree?: number; all?: boolean; name?: string; register?: number; strum?: 1 | -1; written?: string;
}
export interface Step extends Touch {
  at: number; span: number; notes?: WrittenNote[]; rest?: boolean; hold?: boolean; level?: number; roll?: 2 | 3; flam?: boolean; written?: string;
}
export function readClip(text: string, kind?: 'pitched' | 'drum', warn?: Warning, written?: boolean): {
  frame: 'V' | 'K' | 'R' | null; bars: Step[][];
};
export function readChords(text: string): {symbol: string; at: number; span: number}[][];
export interface Change {
  part: string | null;
  kind: 'enter' | 'leave' | 'notes' | 'sound' | 'harmony' | 'key' | 'tempo' | 'meter' | 'energy' | 'into';
  text: string;
}
export function sceneFields(track: Track, name: string): Map<string, string>;
export function sceneChanges(track: Track, fromName: string | null, toName: string): Change[];
export function formChanges(track: Track): Change[][];

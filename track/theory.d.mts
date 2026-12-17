// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export interface Key {tonic: number; scale: string; steps: number[]}
export interface Chord {
  symbol: string; root: number; bass: number; quality: string;
  tones: Record<number, number>; scale: number[]; spelled: string | null;
}
export function mod(n: number, m: number): number;
export function clamp(n: number, lo: number, hi: number): number;
export function pitchClass(name: string): number;
export function pitchClassName(pc: number, flat?: boolean): string;
export function displayPitchClass(pc: number, flat?: boolean): string;
export function noteName(midi: number, flat?: boolean): string;
export function displayNote(midi: number, flat?: boolean): string;
export function frequency(midi: number): number;
export const scales: Readonly<Record<string, readonly number[]>>;
export const scaleLabels: Readonly<Record<string, string>>;
export function parseKey(text: string): Key;
export function formatKey(key: Key): string;
export function keyLabel(key: Key): string;
export function degreeSemitones(steps: readonly number[], degree: number): number;
export function parseChord(symbol: string, key?: Key): Chord;
export function chordDegreeSemitones(chord: Chord, degree: number): number;
export function displayChord(chord: Chord, flat?: boolean): string;
export function prefersFlats(key: Key): boolean;
export const voicingStyles: readonly string[];
export function voiceChord(chord: Chord, options?: {
  style?: string; count?: number; center?: number; previous?: number[] | null;
  low?: number; high?: number; avoid?: readonly number[] | null;
}): number[];

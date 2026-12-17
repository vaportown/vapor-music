// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export const tau: number;
export function clamp(n: number, lo: number, hi: number): number;
export function dbToGain(db: number): number;
export function gainToDb(gain: number): number;
export function midiHz(pitch: number): number;
export function softClipper(): (x: number) => number;
export function sine(phase: number): number;
export function noiseSource(seed?: number): () => number;
export function sawWave(phase: number, step: number): number;
export function pulseWave(phase: number, step: number, width: number, fallingStep?: number): number;
export function triWave(phase: number, step?: number): number;

export interface AdsrSpec {
  a?: number;
  d?: number;
  s?: number;
  r?: number;
}
export function adsr(spec: AdsrSpec, held: number): (t: number) => number;

export interface StateVariableFilter {
  low: number;
  band: number;
  high: number;
  set(hz: number, resonance?: number): void;
  run(x: number): number;
  reset(): void;
}
export function svf(rate: number): StateVariableFilter;

export type BiquadType = 'lowpass' | 'highpass' | 'bandpass' | 'notch' | 'peak' | 'lowshelf' | 'highshelf';
export type BiquadCoefficients = [number, number, number, number, number];
export function biquad(type: BiquadType, hz: number, rate: number, q?: number, gainDb?: number): BiquadCoefficients;

export interface BiquadSection {
  set(coefficients: BiquadCoefficients): void;
  run(x: number): number;
  block(data: Float32Array, length?: number): void;
}
export function section(coefficients: BiquadCoefficients): BiquadSection;
export function filterBuffer(data: Float32Array, type: BiquadType, hz: number, rate: number, q?: number, gainDb?: number): Float32Array;
export function pole(seconds: number, rate: number): number;

export interface DelayLine {
  write(x: number): void;
  read(delay: number): number;
  tap(delay: number): number;
  clear(): void;
}
export function delayLine(maxSamples: number): DelayLine;

export interface SignalMeasure {
  peak: number;
  rms: number;
  loudness: number;
}
export function measure(left: Float32Array, right?: Float32Array, rate?: number): SignalMeasure;

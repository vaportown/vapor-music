// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import type {AdsrSpec} from './dsp.mjs';

export function fft(re: Float32Array, im: Float32Array): void;

export interface OscilloscopeOptions {
  startSec?: number;
  windowSec?: number;
  cycles?: number;
  fundamentalHz?: number;
  count?: number;
  trigger?: 'rising' | 'none';
}
export interface OscilloscopeFrame {
  samples: Float32Array;
  triggerSample: number;
  startSec: number;
  durationSec: number;
}
export function oscilloscope(samples: Float32Array, rate?: number, options?: OscilloscopeOptions): OscilloscopeFrame;

export interface SpectrumOptions {
  startSec?: number;
  size?: number;
  bins?: number;
  low?: number;
  high?: number;
  floorDb?: number;
}
export interface SpectrumFrame {
  frequencies: Float32Array;
  magnitudesDb: Float32Array;
  normalized: Float32Array;
  low: number;
  high: number;
  size: number;
}
export function spectrum(samples: Float32Array, rate?: number, options?: SpectrumOptions): SpectrumFrame;

export interface HarmonicsOptions {
  startSec?: number;
  count?: number;
  size?: number;
}
export interface HarmonicPartial {
  harmonic: number;
  hz: number;
  amplitude: number;
  db: number;
}
export interface HarmonicsFrame {
  fundamentalHz: number;
  partials: HarmonicPartial[];
}
export function harmonics(samples: Float32Array, rate?: number, fundamentalHz?: number, options?: HarmonicsOptions): HarmonicsFrame;

export type SvfMode = 'low' | 'band' | 'high';
export interface SvfResponseOptions {
  mode?: SvfMode;
  points?: number;
  low?: number;
  high?: number;
}
export interface SvfResponseCurve {
  frequencies: Float32Array;
  magnitudesDb: Float32Array;
  cutoffHz: number;
  resonance: number;
  mode: SvfMode;
}
export function svfResponse(hz: number, resonance?: number, rate?: number, options?: SvfResponseOptions): SvfResponseCurve;

export interface EnvelopeCurveOptions {
  points?: number;
  totalSec?: number;
}
export interface EnvelopeCurve {
  times: Float32Array;
  levels: Float32Array;
  heldSec: number;
  totalSec: number;
}
export function envelopeCurve(spec: AdsrSpec, heldSec?: number, options?: EnvelopeCurveOptions): EnvelopeCurve;

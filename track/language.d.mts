// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

/** Zero-based, half-open UTF-16 offsets into the exact input string. */
export interface SourceRange { from: number; to: number }
export interface ScoreToken extends SourceRange {
  kind: 'version' | 'title' | 'setting' | 'scene' | 'part' | 'instrument' | 'effect'
    | 'field' | 'chord' | 'idiom' | 'pattern' | 'number' | 'value' | 'punctuation';
}
export interface ScoreSymbol extends SourceRange { kind: 'part' | 'scene'; name: string }
export interface ScoreDiagnostic {
  severity: 'error' | 'warning';
  message: string;
  /** Both are null for findings without a source location. */
  from: number | null;
  to: number | null;
}
export interface ScoreAnalysis {
  score: string;
  tokens: ScoreToken[];
  diagnostics: ScoreDiagnostic[];
  symbols: ScoreSymbol[];
}
export interface ScoreCompletion extends SourceRange { options: {label: string; detail: string}[] }
export function tokenizeScore(source: string): ScoreToken[];
export function analyzeScore(source: string): ScoreAnalysis;
export function completeScore(source: string, offset: number): ScoreCompletion;

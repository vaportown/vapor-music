// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

/** Samples in chronological order at the native sample rate. */
export interface Recording {
  rate: number;
  left: Float32Array;
  right?: Float32Array;
}
export interface StereoLayer extends Recording {
  right: Float32Array;
}

export interface RecordingRange {
  /** Start in seconds, inclusive. Defaults to the start of the recording. */
  from?: number;
  /** End in seconds, exclusive. Defaults to the end of the recording. */
  to?: number;
  signal?: AbortSignal;
}

export type RecordingPart = 'melody' | 'bass' | 'guitar' | 'piano' | 'vocals' | 'other' | 'drums';
export type StepsPerBeat = 2 | 3 | 4 | 6 | 8;

export interface TranscriptionOptions extends RecordingRange {
  /** All pitched parts track one voice. Drums track three lanes. */
  kind?: RecordingPart;
  /** Instrument for the score and MIDI program change. */
  patch?: string;
  /** Quarter notes per minute. Leave out to estimate from note onsets. */
  bpm?: number;
  /** Quarter notes per bar. Defaults to 4. */
  beats?: number;
  /** Full time signature, e.g. [7, 8]. Use in place of beats. */
  meter?: readonly [number, 2 | 4 | 8 | 16];
  /** Score steps per quarter note. Defaults to 4. */
  grid?: StepsPerBeat;
  /** MIDI keeps the performed timing in both modes. */
  timing?: 'grid' | 'played';
  minConfidence?: number;
}

export interface DetectedNote {
  pitch: number;
  name: string;
  velocity: number;
  /** Start and end in seconds from the beginning of the selection. */
  start: number;
  end: number;
  beat: number;
  lengthBeats: number;
  step: number;
  steps: number;
  confidence: number;
  cents?: number;
  lane?: 'k' | 's' | 'h';
  /** Score locations use one-based bar and scene numbers when a score fits. */
  part?: string;
  bar?: number;
  section?: number;
}

export interface Transcription {
  engine: 'yin' | 'drums';
  kind: RecordingPart;
  patch: string;
  candidateCount: number;
  tempo: {bpm: number; source: 'given' | 'estimated' | 'fallback'; beats: number; meter?: [number, 2 | 4 | 8 | 16]; grid: StepsPerBeat};
  notes: DetectedNote[];
  warnings: string[];
  midi: Uint8Array;
  /** Null if the passage cannot fit a score. See warnings for the reason. */
  score: string | null;
}

export function decodeWav(bytes: ArrayBuffer | Uint8Array): Recording;
export function encodeFloatWav(recording: Recording): Uint8Array;
export function splitRecording(recording: Recording, options?: RecordingRange): Promise<{
  harmonic: StereoLayer;
  percussive: StereoLayer;
}>;
export function transcribeRecording(recording: Recording, options?: TranscriptionOptions): Promise<Transcription>;

/** Supply the detected notes from each take. Times are in seconds from
 * that take's start. Offset places the take on a shared clock. */
export interface TranscriptionPart {
  kind: RecordingPart;
  patch?: string;
  offset?: number;
  notes: readonly Pick<DetectedNote,'pitch'|'velocity'|'start'|'end'|'confidence'|'lane'|'cents'>[];
}

export interface Arrangement {
  tempo: Transcription['tempo'];
  tracks: {id: string; kind: RecordingPart; patch: string; offset: number; notes: DetectedNote[]}[];
  warnings: string[];
  midi: Uint8Array;
  score: string | null;
}

/** Combine two to eight parts. Timing defaults to played. */
export function arrangeTranscriptions(parts: readonly TranscriptionPart[],
  options?: Pick<TranscriptionOptions,'bpm'|'meter'|'beats'|'grid'|'timing'>): Arrangement;

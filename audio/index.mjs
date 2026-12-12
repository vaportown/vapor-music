// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The sound: every instrument as a patch, the effects, and the mixer that renders a performance.
export {createVoiceBank, emmaWords} from './engines/emma.mjs';
export {createRenderer, renderAll, renderStems, noteCache, roleLevels, familyTrims, kitMix} from './mixer.mjs';
export {patches, engines, shapers, shapePatch, shaperChanges, renderNote} from './patches.mjs';
export {insertOrder, spaces, divisionBeats, busWords} from './fx.mjs';
export {encodeWav} from './wav.mjs';
export {loudness, balance, stats, spectrogram, report, bands} from './meter.mjs';
export {fft, oscilloscope, spectrum, harmonics, svfResponse, envelopeCurve} from './analyze.mjs';
export {describeSound, describeBuses, effectTables} from './describe.mjs';

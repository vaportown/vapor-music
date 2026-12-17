// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The score language: read it, write it, perform it.
export {version, parseTrack, formatTrack, trackPath, isOpenScore, resolveScene, parseParams, formatParams} from './parse.mjs';
export {scoreURL} from './source.mjs';
export {sceneTime, writtenBar} from './pulse.mjs';
export {perform, seatParts, transitionWords, performWords, limits} from './perform.mjs';
export {instruments, instrument, families, lanes, lane} from './catalog.mjs';
export {kitIdioms, clipIdioms, expandIdiom} from './idioms.mjs';
export {readClip, readChords} from './clips.mjs';
export {sceneFields, sceneChanges, formChanges} from './changes.mjs';
export * as theory from './theory.mjs';
export {trackMidi} from './midi.mjs';

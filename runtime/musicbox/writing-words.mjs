// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

export const writingWords = ['auto','phase','nocturne','breakbeat','dialogue','chorale','counterpoint'];
// Indices are stored in signed scores. Earlier editions have the original seven choices.
const writingWords18 = [...writingWords, 'city-pop', 'electro-pop'];
export const writingFor = edition => edition >= 18 ? writingWords18 : writingWords;
export const developmentWords = ['return','mirror','climb','pause'];
// Signed score alphabets. Their order is part of the edition-17 wire format.
export const motifTechniques = ['recall', 'displace', 'fragment', 'sequence', 'stretch'];
export const cadenceDirections = ['linger', 'interrupt', 'resolve'];

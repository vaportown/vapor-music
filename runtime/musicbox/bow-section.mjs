// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Write the sustained section after the foreground and its audible tails.
import {occupied, spectralFit} from './spectral.mjs';
import {vowels} from './choir.mjs';
const register = (p, target) => p + 12 * Math.round((target - p) / 12);
const color = {round: 'oo', warm: 'oh', open: 'ah', clear: 'eh', bright: 'ee'};
function seats(bar, m, plan) {
  const phrase = Math.floor(bar.position / 4),
    beat = bar.position % 4,
    slot = (phrase + m.design.rotation) % 5;
  const solo = bar.section === 'B' || phrase % 2 ? 10 : 9;
  // In an instrumental performance a single bow can carry the long line.
  const sustain = bar.edition >= 9 ? solo : 11;
  if (bar.layer === 'Bridge') return bar.bridge === 1 ? [sustain] : [solo];
  if (bar.layer === 'Afterglow') {
    if (bar.breakStage === 'Settle') return beat < 2 ? [sustain] : [solo, sustain];
    if (bar.breakStage === 'Gather') return slot % 2 ? [10, sustain] : [9, 10];
    return slot % 3 === 0 ? [9, 10] : slot % 3 === 1 ? [sustain] : [9, sustain];
  }
  if (phrase === 0) return beat < 2 ? [] : [9];
  if (phrase === 1) return beat < 2 ? [sustain] : [10, sustain];
  if (bar.layer === 'Overlap') return slot % 2 ? [9, sustain] : [9, 10];
  if (bar.layer === 'Re-entry') return bar.build < 0.55 ? [sustain, solo] : [solo];
  if ((bar.layer === 'Phase' || bar.layer === 'Cross rhythm') && beat < 2) return [];
  return slot === 0 ? [] : slot === 1 ? [sustain] : slot === 2 && plan.bow !== 'breathe' ? [9, 10] : [solo];
}
export function addBows(bar, m, chord, plan, ringingKeys) {
  const {position, beats, layer} = bar,
    phrase = Math.floor(position / 4),
    beat = position % 4;
  if (beat === 0 || !m.padPhrase) {
    m.padPhrase = {bow: plan.bow};
    if (bar.palette[11] != null) m.padPhrase.vowel = color[plan.vowel] ?? 'oh';
  }
  const requested = [...new Set(seats(bar, m, m.padPhrase))];
  if (!requested.length) return;
  const bass = Math.max(...bar.notes.filter((n) => n.voice === 3).map((n) => n.pitch));
  const busy = bar.notes.filter((n) => [0, 1, 7, 8].includes(n.voice)).length >= 12;
  const players = busy ? requested.slice(0, 1) : requested;
  const prior = (m.padPitches ??= {}),
    sounding = [...ringingKeys, ...bar.notes];
  const placed = [];
  for (const [index, voice] of players.entries()) {
    const choir = voice === 11,
      cello = voice === 9,
      center = cello ? 57 : choir ? 64 : 68;
    const lo = Math.max(cello ? 50 : choir ? 55 : 60, bass + 5),
      hi = cello ? 65 : choir ? 74 : 76;
    const at = ((beat === 2 ? 0.19 : beat === 0 ? 0.125 : 0) + (index ? 0.12 : 0)) * beats;
    const length = beats * (beat === 3 ? 0.78 : 0.96) - at,
      load = occupied(sounding, at, length, beats);
    const preferred =
      layer === 'Afterglow' || m.padPhrase.bow === 'breathe'
        ? 'flautando'
        : m.padPhrase.bow === 'swell'
          ? 'crescendo'
          : 'legato';
    const offerPoint = !choir && layer !== 'Bridge' && (phrase + m.design.rotation) % 3 === 1;
    const strokes = choir ? ['vowel'] : offerPoint ? [preferred, 'ponticello'] : [preferred];
    const last = choir ? (m.choirAt === position - 1 ? m.lastVowel : vowels[(phrase + m.design.rotation) % 5]) : undefined;
    const intended = m.padPhrase.vowel,
      targets = choir ? (beat === 1 ? [last] : [...new Set([intended, last, ...vowels])]) : [null];
    const pitches = [
      ...new Set(
        chord.slice(0, 3).flatMap((p) => {
          const k = register(p, center);
          return [k - 12, k, k + 12];
        })
      )
    ].filter((p) => p >= lo && p <= hi);
    let best,
      cost = Infinity;
    for (const pitch of pitches) {
      if (
        placed.some(
          (n) => Math.abs(pitch - n.pitch) < 5 || (voice === 10 && n.voice === 9 && pitch <= n.pitch)
        )
      )
        continue;
      let clash = 0,
        unison = 0;
      for (const n of sounding) {
        if (n.voice === 6) continue;
        const overlap = Math.min(at + length, n.at + n.length) - Math.max(at, n.at);
        if (overlap <= 0) continue;
        const gap = Math.abs(pitch - n.pitch),
          w = ((overlap / beats) * (n.voice === 0 ? 1.8 : 1) * n.velocity) / 70;
        if (gap === 1 || gap === 13) clash += w;
        if (gap === 0) unison += w;
      }
      if (clash > 0.32) continue;
      for (const technique of strokes)
        for (const target of targets) {
          const note = {
            voice,
            tone: bar.palette[voice],
            pitch,
            at: Math.round(at * 960) / 960,
            length,
            technique
          };
          if (choir) note.vowels = [last, target];
          const {mask, pocket} = spectralFit(note, load);
          const change = technique === 'ponticello' ? (load[6] + load[7] < 0.18 ? -0.34 : 0.18) : 0;
          const costHere =
            clash * 12 +
            unison * 1.6 +
            mask * 6 +
            Math.abs(pitch - (prior[voice] ?? center)) * 0.105 +
            Math.abs(pitch - center) * 0.055 +
            change +
            (choir && target !== intended ? 0.27 : 0);
          if (costHere < cost) {
            cost = costHere;
            best = {...note, mask, pocket};
          }
        }
    }
    if (!best || (index && best.mask > 0.72)) continue;
    best.velocity = Math.round(
      (players.length === 2 ? 49 : 55) -
        (busy ? 5 : 0) -
        best.mask * 9 +
        (best.technique === 'crescendo' ? 3 : 0) +
        (beat === 2 ? 2 : 0)
    );
    if (choir) {
      m.choirAt = position;
      m.lastVowel = best.vowels[1];
    }
    placed.push(best);
    sounding.push(best);
    bar.notes.push(best);
    prior[voice] = best.pitch;
  }
  bar.notes.sort((a, b) => a.at - b.at || a.voice - b.voice || a.pitch - b.pitch);
}

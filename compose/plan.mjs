// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A model's plan, made safe and turned into the composer's own decisions.
// Anything missing, unknown or out of range falls back to a musical default, so any plan makes a piece.

import {planStyles, planInstruments, endings, planRoles, sectionRoles, harmonyMoves, leadMoves, devices, textures, meters, modes, tonics, contours, openings, moodAxes} from './plan-schema.mjs';
import {styles} from './styles.mjs';
import {parseKey, pitchClassName, mod} from '../track/theory.mjs';
import {instrument} from '../track/catalog.mjs';

const clampNumber = (value, lo, hi, fallback) => Number.isFinite(Number(value)) ? Math.max(lo, Math.min(hi, Number(value))) : fallback;
const pickFrom = (list, value, fallback) => list.includes(value) ? value : fallback;

/** Key suffixes in the score language for each plan mode. */
export const modeSuffix = {major: '', minor: 'm', dorian: '.dor', phrygian: '.phr', lydian: '.lyd', mixolydian: '.mix',
  'harmonic-minor': '.hm', pentatonic: '.pent', blues: '.blues', pelog: '.pelog', hirajoshi: '.hira'};
const minorish = new Set(['minor', 'dorian', 'phrygian', 'harmonic-minor', 'blues', 'hirajoshi']);

/** Section roles the composer's realisers know, for the roles of classical forms. */
const sectionType = {theme: 'chorus', variation: 'verse', exposition: 'verse', episode: 'bridge', development: 'build',
  recapitulation: 'chorus', trio: 'bridge', interlude: 'break', coda: 'outro'};

/** How a plan's harmony move reads as one of the composer's progression kinds. */
const harmonyKind = {home: 'home', verse: 'verse', away: 'away', pre: 'pre', turnaround: 'turnaround', pedal: 'home',
  relative: 'away', dominant: 'verse', subdominant: 'verse', 'up-step': 'home', chromatic: 'away', 'modal-drift': 'verse'};

/** A section name the score language accepts: `into the woods` becomes `IntoTheWoods`. */
function sectionName(text) {
  if (typeof text !== 'string') return null;
  const name = text.normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/^[^A-Za-z]+/, '').trim().split(/\s+/).filter(Boolean)
    .map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[0-9]+/, '').slice(0, 16);
  return name || null;
}

/** A plan with every field present and in range. Unknown values are dropped, never trusted. */
export function normalizePlan(raw) {
  const plan = raw && typeof raw === 'object' ? raw : {};
  const mood = Object.fromEntries(moodAxes.map(axis => [axis, clampNumber(plan.mood?.[axis], -1, 1, 0)]));
  if (Number.isFinite(plan.mood?.tension)) mood.tension = clampNumber(plan.mood.tension, -1, 1, 0);
  const blend = (Array.isArray(plan.styles) ? plan.styles : [])
    .filter(item => planStyles.includes(item?.style) && Number(item.weight) > 0).slice(0, 3)
    .map(item => ({style: item.style, weight: clampNumber(item.weight, .01, 1, .5)}));
  const sum = blend.reduce((a, item) => a + item.weight, 0);
  const stylesOut = blend.length ? blend.map(item => ({style: item.style, weight: item.weight / sum})) : [{style: 'lofi', weight: 1}];
  const seen = new Set();
  const band = (Array.isArray(plan.band) ? plan.band : [])
    .filter(seat => planRoles.includes(seat?.role) && planInstruments.includes(seat?.instrument))
    // Kits only drum, field recordings only lie underneath, and pitched instruments never take a drum seat.
    .filter(seat => { const kind = instrument(seat.instrument)?.kind; const drumSeat = seat.role === 'drums' || seat.role === 'perc';
      return kind === 'kit' ? drumSeat : kind === 'field' ? seat.role === 'texture' : !drumSeat; })
    .filter(seat => { const k = seat.role + ':' + seat.instrument; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 8).map(seat => ({role: seat.role, instrument: seat.instrument}));
  const roles = new Set(band.map(seat => seat.role));
  const sections = (Array.isArray(plan.sections) ? plan.sections : []).slice(0, 14).map((section, i) => {
    const play = (Array.isArray(section?.play) ? section.play : []).filter(role => planRoles.includes(role) && (roles.has(role) || !band.length));
    return {
      name: sectionName(section?.name),
      role: pickFrom(sectionRoles, section?.role, i === 0 ? 'intro' : 'verse'),
      bars: Math.round(clampNumber(section?.bars, 2, 32, 8)),
      energy: clampNumber(section?.energy, 0, 1, .5),
      play: play.length ? [...new Set(play)] : [...roles].slice(0, 3),
      harmony: pickFrom(harmonyMoves, section?.harmony, null),
      lead: pickFrom(leadMoves, section?.lead, null),
      devices: (Array.isArray(section?.devices) ? section.devices : []).filter(d => devices.includes(d)).slice(0, 4),
      drums: pickFrom(['full', 'half', 'sparse', 'none'], section?.drums, null),
      into: pickFrom(endings, section?.into, null)
    };
  });
  // A plan stays under about ten minutes: longer ones are shortened section by section.
  const meterText = pickFrom(meters, plan.meter, '4/4'), [mb, mu] = meterText.split('/').map(Number);
  // With no tempo given the style chooses one later, so the slowest likely tempo bounds the length.
  const seconds = sections.reduce((t, s) => t + s.bars * mb * 4 / mu * 60 / (typeof plan.tempo === 'number' ? clampNumber(plan.tempo, 40, 200, 100) : 56), 0);
  if (seconds > 600) for (const s of sections) s.bars = Math.max(2, Math.floor(s.bars * 600 / seconds));
  return {
    title: typeof plan.title === 'string' ? plan.title.replace(/[^A-Za-z0-9 '&-]/g, '').trim().slice(0, 40) : '',
    styles: stylesOut, mood,
    tempo: Math.round(clampNumber(plan.tempo, 40, 200, 0)) || null,
    tonic: pickFrom(tonics, plan.tonic, null),
    mode: pickFrom(modes, plan.mode, null),
    meter: pickFrom(meters, plan.meter, '4/4'),
    swing: typeof plan.swing === 'boolean' ? plan.swing : null,
    opening: pickFrom(openings, plan.opening, null),
    contrast: Number.isFinite(plan.contrast) ? clampNumber(plan.contrast, 0, 1, null) : null,
    texture: pickFrom(textures, plan.texture, null),
    band,
    motif: plan.motif && typeof plan.motif === 'object' ? {
      contour: pickFrom(contours, plan.motif.contour, null),
      rhythm: pickFrom(['long', 'even', 'dotted', 'syncopated', 'running', 'lilting'], plan.motif.rhythm, null),
      range: pickFrom(['narrow', 'medium', 'wide'], plan.motif.range, null)
    } : null,
    sections
  };
}

/** The key of a plan in the score language, such as `Dm` or `F.lyd`. */
export function planKey(plan) {
  if (!plan.tonic) return null;
  const text = plan.tonic.replace('#', 's') + (modeSuffix[plan.mode ?? 'major'] ?? '');
  try { parseKey(text); return text; } catch { return null; }
}

// Seat ids the composer writes for each plan role.
const seatId = {lead: 'lead', counter: 'counter', comp: 'keys', pad: 'pad', arp: 'arp', bass: 'bass', drums: 'drums', perc: 'perc', texture: 'air', voice2: 'v2', voice3: 'v3', voice4: 'v4'};

/** The plan's band as composer seats, with the mix words a style gives that instrument when it has one. */
export function planBand(plan) {
  const used = new Set();
  return plan.band.map(seat => {
    let id = seatId[seat.role];
    while (used.has(id)) id += '2';
    used.add(id);
    // Borrow a style's dressing for this instrument (reverb, filter, level) so a plan sounds produced.
    const order = [...plan.styles.map(s => s.style), ...Object.keys(styles)];
    let inst = seat.instrument;
    for (const name of order) {
      const found = styles[name]?.seats.flatMap(s => s.inst).find(text => text === seat.instrument || text.startsWith(seat.instrument + '.'));
      if (found) { inst = found; break; }
    }
    // Extra contrapuntal voices keep their role: compose/devices.mjs writes each as a line in its own register.
    const role = seat.role;
    return {id, role, inst, named: true, voice: seat.role};
  });
}

/** Where a section's key moves, as a key in the score language, or null to stay home. */
function sectionKey(plan, move, homeText) {
  if (!homeText) return null;
  const home = parseKey(homeText), suffix = homeText.match(/(m|\.\w+)$/)?.[0] ?? '';
  const name = semis => pitchClassName(mod(home.tonic + semis, 12));
  const minor = minorish.has(plan.mode ?? 'major');
  switch (move) {
    case 'dominant': return name(7) + suffix;
    case 'subdominant': return name(5) + suffix;
    case 'up-step': return name(minor ? 1 : 2) + suffix;
    case 'relative': return minor ? name(3) : name(9) + 'm';
    case 'modal-drift': return minor ? name(0) + '.dor' : name(0) + '.mix';
    default: return null;
  }
}

/** The composer's sections for a plan. */
export function planSections(plan) {
  const homeText = planKey(plan);
  const used = new Set();
  return plan.sections.map((section, i) => {
    const base = section.name ?? section.role[0].toUpperCase() + section.role.slice(1);
    // A name with its own number can collide with an automatic repeat.
    // Assign names in playing order so a continuation cannot rename a scene.
    let name = base;
    for (let n = 2; used.has(name); n++) name = base + n;
    used.add(name);
    const roles = new Set(section.play);
    if (section.lead === 'rest') roles.delete('lead');
    const leadMove = section.lead && section.lead !== 'rest' ? ({answer: 'state', vary: 'state'}[section.lead] ?? section.lead) : (roles.has('lead') ? 'state' : null);
    const out = {
      name, type: sectionType[section.role] ?? section.role, planRole: section.role,
      bars: section.bars, energy: section.energy, roles,
      harmony: section.harmony ? harmonyKind[section.harmony] : undefined,
      lead: leadMove ?? undefined,
      counter: section.devices.includes('call-response') ? 'answer' : section.devices.includes('octave-doubling') || section.devices.includes('unison') ? 'harmony' : undefined,
      devices: section.devices,
      drums: section.drums === 'full' ? undefined : section.drums ?? undefined,
      // A ritardando mid-piece must not fade to silence; only the last section fades.
      into: section.into === 'ritardando' ? (i === plan.sections.length - 1 ? 'fade' : 'none') : section.into ?? undefined,
      keyText: section.harmony ? sectionKey(plan, section.harmony, homeText) : null,
      pedal: section.harmony === 'pedal' || section.devices.includes('pedal-point')
    };
    if (out.harmony === undefined) delete out.harmony;
    if (i === plan.sections.length - 1 && !out.into) out.into = 'fade';
    return out;
  });
}

/** Composer options for a plan: what `compose` needs to realise it. */
export function planOptions(raw, extra = {}) {
  const plan = normalizePlan(raw);
  const key = planKey(plan);
  return {
    opening: plan.opening ?? undefined, contrast: plan.contrast ?? undefined,
    ...extra,
    intent: {blend: plan.styles, mood: plan.mood, swing: plan.swing ?? undefined, meter: plan.meter},
    tempo: plan.tempo ?? undefined, key: key ?? undefined, title: plan.title || undefined,
    planned: {plan, band: plan.band.length ? planBand(plan) : null, sections: plan.sections.length ? planSections(plan) : null,
      meter: plan.meter.split('/').map(Number), motif: plan.motif, texture: plan.texture}
  };
}

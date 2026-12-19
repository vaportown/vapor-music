// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {styles, styleNames} from './styles.mjs';
import {dna} from './dna.mjs';
import {ensembles} from './ensembles/index.mjs';
import {salsaFor} from './ensembles/salsa.mjs';
import {performEnsemble} from './ensembles/parts.mjs';
import {interpret, mergeIntent} from './prompt.mjs';
import {writeHarmony} from './harmony.mjs';
import {writeGroove, kickSteps} from './drums.mjs';
import {writeBass, writeComp, writeArp, writePad} from './parts.mjs';
import {writeEnding} from './transitions.mjs';
import {critique} from './critic.mjs';
import {editLimits, perform} from '../track/perform.mjs';
import {makeMotif, writeMelody, harmonise, guideTones, shadowTune} from './motif.mjs';
import {rng, clamp} from './write.mjs';
import {writeScenes} from './scenes.mjs';
import {parseKey, pitchClassName, mod} from '../track/theory.mjs';
import {parseTrack, formatTrack, version} from '../track/parse.mjs';
import {instrument} from '../track/catalog.mjs';
import {planOptions} from './plan.mjs';
import {contours, openings} from './plan-schema.mjs';
import {meterOf, fitChords, meterGroove} from './meter.mjs';
import {fitPlayers} from './register.mjs';
import {planSection, arrange, layerOpening, delayEntry} from './devices.mjs';
import {choosePeriodForm, periodForm, roleHarmony} from './classical.mjs';

// The composer. It reads a request (words, or a style and a seed), decides on
// a plan (a blend of styles, a tempo and key, a band, a form with an energy
// arc), and writes every section of the piece: harmony that leaves and comes
// home, grooves that breathe and fill, bass that locks to the kick, comping
// that pushes, arpeggios that drift, and a tune built from one motif that is
// stated, answered, developed and brought back. The result is a score in the
// open language: everything it decided can be read, edited and replayed from
// the URL.

const titleWords = {
  first: ['Night', 'Glass', 'Quiet', 'Soft', 'Low', 'Blue', 'Slow', 'Warm', 'Pale', 'Far', 'Salt', 'Paper', 'Neon', 'Velvet', 'Silver', 'Amber', 'Early', 'Late', 'Hollow',
    'Open', 'Still', 'Gold', 'Green', 'Small', 'Long', 'Bright', 'Dim', 'Half', 'Last', 'First', 'Violet', 'Copper', 'Indigo', 'Lucid', 'Faint', 'Northern', 'Distant', 'Paper', 'Second'],
  second: ['Bus', 'Tide', 'Harbor', 'Window', 'Engine', 'Garden', 'Signal', 'Station', 'River', 'Hours', 'Light', 'Weather', 'Rooms', 'Static', 'Arcade', 'Coast', 'Orbit', 'Stairs',
    'Pool', 'Lantern', 'Avenue', 'Machine', 'Meadow', 'Circuit', 'Shore', 'Mirror', 'Letter', 'Motel', 'Summer', 'Field', 'Atlas', 'Bloom', 'Current', 'Echo', 'Fever', 'Horizon', 'Parade']
};

// Which family each seat role belongs to when a listener names an instrument.
const roleForInstrument = entry => {
  if (!entry) return null;
  if (entry.kind === 'kit') return 'drums';
  if (entry.kind === 'field') return 'texture';
  const family = entry.family;
  if (family === 'bass' || entry.id === 'contrabass' || entry.id === 'tuba') return 'bass';
  if (family === 'pad' || ['strings', 'choir', 'oohs', 'hum', 'trem'].includes(entry.id)) return 'pad';
  if (family === 'pluck') return 'arp';
  if (family === 'keys' || (family === 'plucked' && entry.frame !== 'K') || entry.id === 'brass') return 'comp';
  return 'lead';
};
const baseRole = role => role.replace(/\d$/, '');
const pairedArps = style => style === 'hyperpop' || style === 'industrial';

const defaultContrast = .7;
export function sectionStrength(energy, contrast = defaultContrast) {
  const width = 100 * contrast;
  return Math.round(100 - width + width * energy);
}

/** Choose the styles of a piece from an intent, or by seed when it names none. */
function chooseBlend(intent, r, style, cross) {
  if (styleNames.includes(style)) {
    if (cross !== style && styleNames.includes(cross)) return [{style, weight: .6}, {style: cross, weight: .4}];
    return [{style, weight: 1}];
  }
  if (intent.blend.length) return intent.blend;
  // Nothing named: any style, sometimes crossed with a neighbour.
  const first = r.pick(styleNames);
  return r() < .3 ? [{style: first, weight: .65}, {style: r.pick(styleNames.filter(n => n !== first)), weight: .35}] : [{style: first, weight: 1}];
}

/**
 * The feel a style plays when it has several (dna `feels`): the one asked for by name, else one whose
 * tempo range holds a named tempo and whose energy suits the mood, else any by seed. Styles without
 * feels draw nothing from the seed here, so their pieces are unchanged.
 */
function chooseFeel(feels, wanted, tempo, energy, r) {
  if (!feels?.length) return null;
  const names = [].concat(wanted ?? []);
  const named = feels.find(f => names.includes(f.name));
  if (named) return named;
  let pool = tempo ? feels.filter(f => tempo >= f.tempo[0] - 4 && tempo <= f.tempo[1] + 4) : feels;
  if (!pool.length) pool = feels;
  const suited = pool.filter(f => f.energy === undefined || Math.abs(f.energy - energy) < 1);
  return r.pick(suited.length ? suited : pool);
}

/** A style and its dna as one of its feels plays them: the feel's tempo, grooves, parts and band over the style's own. */
function applyFeel(feel, style, d) {
  const seats = style.seats.flatMap(seat => {
    const change = feel.seats?.[seat.id];
    if (change === null) return [];
    return [change ? {...seat, ...change, inst: change.inst ? [].concat(change.inst) : seat.inst} : seat];
  });
  const pick = (key, base) => feel[key] !== undefined ? feel[key] : base;
  const merge = (key, base) => feel[key] && base ? {...base, ...feel[key]} : feel[key] ?? base;
  return [
    {...style, tempo: pick('tempo', style.tempo), modes: pick('modes', style.modes), tonics: pick('tonics', style.tonics), swing: pick('swing', style.swing), shuffle: pick('shuffle', style.shuffle), human: pick('human', style.human),
      space: pick('space', style.space), echo: pick('echo', style.echo), chords: pick('chords', style.chords), bridge: pick('bridge', style.bridge), seats: [...seats, ...(feel.add ?? [])]},
    {...d, form: pick('form', d.form), harmony: merge('harmony', d.harmony), drums: merge('drums', d.drums), bass: pick('bass', d.bass), comp: pick('comp', d.comp),
      arp: pick('arp', d.arp), arpRate: pick('arpRate', d.arpRate), pad: pick('pad', d.pad), lift: pick('lift', d.lift), lead: merge('lead', d.lead), roles: merge('roles', d.roles), leadInst: pick('leadInst', d.leadInst)}
  ];
}

/** A plan from an intent: everything decided before a note is written. */
export function plan(options = {}) {
  // An intent from elsewhere (a model, a caller) is folded over the vocabulary's reading so every field is present.
  const intent = options.intent ? mergeIntent(interpret(options.intent.prompt ?? options.prompt ?? ''), options.intent) : interpret(options.prompt ?? '');
  const seed = (options.seed >>> 0) || 1;
  const r = rng(seed * 2654435761 + 97);
  // Earlier callers selected these ensembles by a feel on the Afro recipe.
  const feelName = [].concat(options.feel ?? intent.feel ?? []).find(f => f === 'amapiano' || f === 'highlife');
  const style = options.style === 'afro' && feelName ? feelName : options.style;
  const blend = chooseBlend(intent, r, style, options.with);
  const rhythmName = blend[0].style;
  // Harmony and voices come from a second style when it has real weight in the blend.
  const colourName = blend[1] && blend[1].weight >= .2 ? blend[1].style : rhythmName;
  const accentName = blend[2] && blend[2].weight >= .12 ? blend[2].style : null;
  let rhythm = styles[rhythmName], colour = styles[colourName], rd = dna[rhythmName], cd = dna[colourName];
  const m = intent.mood;
  const requestedTempo = options.tempo ?? intent.tempo;
  const asked = options.planned?.meter ?? options.meter ?? intent.meter ?? null;
  // New follows the salsa study. Keep the other Latin feels available by
  // name or tempo and leave custom bands, meters, and forms to the general writer.
  const latin = rhythmName === 'latin' && blend.length === 1 && !options.planned && !intent.form
    && !intent.half && !intent.only && intent.exclude.every(role => role === 'vox')
    && (!asked || (asked[0] === 4 && asked[1] === 4));
  const salsa = latin && salsaFor(intent.include);
  const salsaFeel = salsa && rd.feels.find(f => f.name === 'salsa');
  const fallback = salsaFeel && (!requestedTempo || requestedTempo >= salsaFeel.tempo[0]) ? salsaFeel.name : null;
  const feel = chooseFeel(rd.feels, options.feel ?? intent.feel ?? fallback, requestedTempo, m.energy, r);
  if (feel) {
    [rhythm, rd] = applyFeel(feel, rhythm, rd);
    if (colourName === rhythmName) [colour, cd] = [rhythm, rd];
  }

  // Keep the Hip hop × Lo-fi player arrangement. The sampler follows
  // the shuffled grid and the electric keys answer without sustain pedal.
  if (rhythmName === 'hiphop' && colourName === 'lofi') {
    [rhythm, rd] = applyFeel({drums: {pocket: false, layers: ['sh', 'r'], loose: 1.1}, seats: {
      drums: {inst: ['kit.drive25.lp9000', 'klofi', 'kit.drive15']}
    }}, rhythm, rd);
    [colour, cd] = applyFeel({comp: ['push', 'charleston', 'gospel'], seats: {
      keys: {inst: ['upright.wow30.lp3800', 'epiano.wow25', 'wurli.wow25.lp4500']},
      lead: {inst: ['vibes.vol-2', 'flute.vol-2.wow20', 'kalimba']}
    }}, colour, cd);
  }

  // Tempo: the rhythm style's range, leaned by energy and any speed words.
  const [lo, hi] = rhythm.tempo;
  let tempo = requestedTempo;
  if (!tempo) {
    const lean = clamp(.5 + .35 * m.energy + .3 * intent.tempoLean + (r() - .5) * .35, 0, 1);
    tempo = Math.round(lo + (hi - lo) * lean + intent.tempoLean * (hi - lo) * .25);
    if (rhythmName !== colourName && styles[colourName].tempo) {
      const [clo, chi] = styles[colourName].tempo;
      if (tempo < clo - 30 || tempo > chi + 30) tempo = Math.round(tempo * .85 + (clo + chi) / 2 * .15);
    }
  }
  tempo = clamp(Math.round(tempo), 40, 200);

  // Key: named, or the colour style's tonics and a mode that suits the mood.
  let keyText = options.key ?? intent.key;
  if (!keyText) {
    const modes = colour.modes;
    let mode = intent.mode && (modes.includes(intent.mode) || ['maj', 'min', 'dor', 'lyd', 'mix', 'phr'].includes(intent.mode)) ? intent.mode : null;
    if (!mode) {
      const bright = ['maj', 'lyd', 'mix'], dark = ['min', 'phr', 'hm', 'dor'];
      const want = m.valence > .25 ? bright : m.valence < -.25 ? dark : null;
      const fitting = want ? modes.filter(x => want.includes(x)) : modes;
      mode = r.pick(fitting.length ? fitting : modes);
      if (want && !fitting.length && !ensembles[colourName]) mode = m.valence > 0 ? 'maj' : 'min';
    }
    keyText = r.pick(colour.tonics) + (mode === 'maj' ? '' : mode === 'min' ? 'm' : '.' + mode);
  }

  const key = parseKey(keyText);
  if (salsaFeel && feel === salsaFeel && ['maj', 'min'].includes(key.scale)) {
    rhythm = colour = {...rhythm, ...salsa.style};
    rd = cd = {...rd, roles: salsa.roles, ensemble: salsa};
  }
  // The band: the rhythm section from the rhythm style, everything else from the colour style.
  // The two alternating lines form a single rhythm. Keep them together in blends.
  const isRhythm = role => role === 'drums' || role === 'perc' || role === 'bass' || (pairedArps(rhythmName) && (role === 'arp' || role === 'reply'));
  const seats = [];
  const take = (style, d, filter) => {
    for (const seat of (style === rhythmName ? rhythm : style === colourName ? colour : styles[style]).seats) {
      const role = d.roles[seat.id];
      if (!role || !filter(baseRole(role))) continue;
      seats.push({id: seat.id, role, inst: seat.inst, chance: seat.chance ?? 1, from: style, ...(seat.comp && {comp: seat.comp}), ...(seat.idioms && {idioms: seat.idioms})});
    }
  };
  if (rhythmName === colourName) take(rhythmName, rd, () => true);
  else { take(rhythmName, rd, isRhythm); take(colourName, cd, role => !isRhythm(role)); }
  // A colour style without drums borrows nothing; a rhythm style keeps its arp if the colour has none.
  if (rhythmName !== colourName && !seats.some(s => baseRole(s.role) === 'arp')) take(rhythmName, rd, role => role === 'arp');
  if (rhythmName !== colourName && !seats.some(s => baseRole(s.role) === 'comp') && !seats.some(s => baseRole(s.role) === 'arp')) take(rhythmName, rd, role => role === 'comp');
  if (accentName) {
    const accent = styles[accentName].seats.find(seat => ['counter', 'texture', 'arp'].includes(baseRole(dna[accentName].roles[seat.id] ?? '')) && !seats.some(s => s.role === dna[accentName].roles[seat.id]));
    if (accent) seats.push({id: 'color', role: 'counter', inst: accent.inst, chance: 1, from: accentName});
  }
  // Density decides how many optional seats join.
  const band = [];
  const used = new Set();
  for (const seat of seats) {
    // The tune is never left to chance; other optional seats join by density.
    const keep = seat.chance >= 1 || baseRole(seat.role) === 'lead' || r() < clamp(seat.chance + .35 * m.density, 0, 1);
    if (!keep) continue;
    let id = seat.id;
    while (used.has(id)) id += '2';
    used.add(id);
    band.push({id, role: seat.role, inst: r.pick(seat.inst), from: seat.from, ...(seat.comp && {comp: seat.comp}), ...(seat.idioms && {idioms: seat.idioms})});
  }
  // Instruments the listener named take over the seat of their role, or join.
  for (const name of intent.include) {
    // Preserve the timing and placement of an instrument already in the band.
    const match = band.find(s => (pairedArps(s.from) || ensembles[s.from] || rd.ensemble) && s.inst.split('.')[0] === name);
    if (match) { match.named = true; continue; }
    const entry = instrument(name), role = roleForInstrument(entry);
    if (!role) continue;
    const seat = band.find(s => baseRole(s.role) === role && !s.named) ?? (role === 'lead' ? band.find(s => s.role === 'counter' && !s.named) : null);
    const words = seat ? seat.inst.split('.').slice(1).filter(word => /^(vol|rev|dly|duck|cho|lp|wow|grain)/.test(word)) : [];
    const text = [name, ...words].join('.');
    if (seat) { seat.inst = text; seat.named = true; }
    else {
      const id = {drums: 'drums', bass: 'bass', pad: 'pad', arp: 'arp', comp: 'keys', lead: 'lead', texture: 'air'}[role];
      let unique = id; while (band.some(s => s.id === unique)) unique += '2';
      band.push({id: unique, role, inst: text, named: true});
    }
  }
  // And what they asked to leave out goes.
  const excluded = new Set(intent.exclude);
  const omitPatch = patch => {
    const id = patch.split('.')[0];
    return excluded.has('inst:' + id) || (excluded.has('vox') && (instrument(id)?.family === 'voice' || id === 'choirpad'));
  };
  let kept = band.filter(s => {
    const role = baseRole(s.role);
    if (excluded.has(role) || (role === 'perc' && excluded.has('drums')) || omitPatch(s.inst)) return false;
    if (role === 'comp' && excluded.has('keys')) return false;
    return true;
  });
  if (excluded.has('others') || intent.only) {
    const named = kept.filter(s => s.named);
    if (named.length) kept = named.length === 1 && baseRole(named[0].role) === 'lead' ? [...named, ...kept.filter(s => baseRole(s.role) === 'pad').slice(0, 1)] : named;
  }
  // A plan names its own band.
  if (options.planned?.band?.length) kept = options.planned.band.map(seat => ({...seat}));
  if (!kept.length) kept = band.filter(s => !omitPatch(s.inst) && (baseRole(s.role) === 'pad' || baseRole(s.role) === 'comp')).slice(0, 1);
  if (!kept.length) kept = [{id: 'keys', role: 'comp', inst: 'piano'}];
  // A melody instrument with no lead seat to fill becomes the lead.
  // A plan's band is taken as written: no seat is promoted or added.
  if (!options.planned?.band?.length && !kept.some(s => baseRole(s.role) === 'lead') && !excluded.has('lead')) {
    const counter = kept.find(s => s.role === 'counter');
    if (counter && cd.lead.kind !== 'riff') counter.role = 'lead';
    else if (!intent.only) {
      const choices = (cd.leadInst ?? rd.leadInst ?? []).filter(inst => !omitPatch(inst));
      if (choices.length) kept.push({id: 'lead', role: 'lead', inst: r.pick(choices)});
    }
  }

  // Preserve the roles and timing in instrumental versions, including
  // plans whose only tune or chord part would otherwise disappear.
  if (options.instrumental || pairedArps(rhythmName) || pairedArps(colourName)) for (const seat of kept) {
    const [id, ...settings] = seat.inst.split('.');
    if (instrument(id)?.family !== 'voice' && id !== 'choirpad') continue;
    const replacement = id === 'chop' ? 'pluck' : id === 'choirpad' ? 'warm'
      : seat.role === 'bass' ? 'cello' : seat.role === 'lead' ? 'filament' : 'strings';
    seat.inst = [replacement, ...settings.filter(x => !/^(words|vowel|formant|flip)/.test(x))].join('.');
  }

  // Sound: the colour style's room and echo, bigger for a spacious mood.
  let space = colour.space;
  if (m.space > .55 && !['cathedral', 'shimmer', 'bloom'].includes(space)) space = m.valence > 0 ? 'shimmer' : 'cathedral';
  else if (m.space < -.4) space = ['room', 'studio'].includes(space) ? space : 'studio';
  const swing = intent.swing === false ? null : rhythm.swing ? r.range(rhythm.swing) : intent.swing ? r.range([58, 64]) : null;
  const shuffle = !swing && rhythm.shuffle ? r.range(rhythm.shuffle) : null;
  const warm = m.warmth > .45;
  const titleWord = intent.title.length ? r.pick(intent.title) : null;
  // A concert style chooses its form first, since the form brings its meter (a minuet is in three).
  const period = choosePeriodForm(rd, seed, asked, intent.form);
  // A supplied arrangement keeps its entrances and its original dynamic
  // range unless the writer asks the composer to change them.
  const opening = options.opening ?? intent.opening;
  const contrast = options.contrast ?? intent.contrast;
  const contour = options.contour ?? options.planned?.motif?.contour ?? intent.contour;
  const title = options.title ?? (titleWord ? (r() < .5 ? r.pick(titleWords.first) + ' ' + titleWord : titleWord + ' ' + r.pick(titleWords.second)) : r.pick(titleWords.first) + ' ' + r.pick(titleWords.second));
  return {
    intent, seed, r, blend, rhythmName, colourName, accentName, rhythm, colour, rd, cd, feel: feel?.name ?? null, tempo, keyText, key, band: kept,
    space, echo: colour.echo ?? rhythm.echo ?? null, swing, shuffle, human: colour.human ?? rhythm.human, master: pairedArps(rhythmName) ? rhythm.master : colour.master ?? (warm ? 'glue35.tape25' : null), title,
    fixedTempo: requestedTempo != null,
    opening: openings.includes(opening) ? opening : options.planned ? 'together' : 'layered',
    contrast: Number.isFinite(contrast) ? clamp(contrast, 0, 1) : options.planned ? .45 : defaultContrast,
    contour: contours.includes(contour) ? contour : null,
    half: intent.half, length: clamp((options.length ?? 1) * intent.length, .35, 2.4), formHint: intent.form, mood: m,
    planned: options.planned ?? null, meter: asked ?? period?.meter ?? (blend.length === 1 ? rhythm.meter : null) ?? null, periodForm: period?.form ?? null
  };
}

// ---- forms: sections with their role in the piece, their length, energy, and who plays.
const S = (name, type, bars, energy, roles, extra = {}) => ({name, type, bars, energy, roles: new Set(roles.split(' ')), ...extra});

function formFor(p) {
  // A plan's sections are the form, as written.
  if (p.planned?.sections?.length) {
    // A section whose roles no seat fills falls back to the band's harmony and tune, so something always plays.
    const have = new Set(p.band.map(s => baseRole(s.role)));
    return p.planned.sections.map(section => {
      const roles = new Set([...section.roles].filter(role => have.has(role.replace(/\d$/, ''))));
      if (!roles.size) for (const role of have) if (role !== 'drums' && role !== 'perc') roles.add(role);
      return {...section, roles: roles.size ? roles : new Set(have)};
    });
  }
  const sections = baseForm(p);
  // A solo or a blend can leave an entire scene without a player. Keep a player in those gaps.
  if (pairedArps(p.rhythmName) || pairedArps(p.colourName)) {
    const roles = new Set(p.band.map(s => s.role));
    const fallback = ['pad', 'arp', 'reply', 'lead', 'comp', 'bass', 'drums'].find(role => roles.has(role)) ?? p.band[0].role;
    for (const section of sections) {
      if (roles.has('reply') && (p.formHint === 'loop' || section.roles.has('arp') && !pairedArps(p.rhythmName))) {
        section.roles.add('reply');
        section.reply = section.name === 'A' ? 'hocket' : 'upcut';
      }
      if ([...section.roles].some(role => roles.has(role))) continue;
      section.roles.add(fallback);
      if (fallback === 'lead') section.lead = 'fragment';
      if (fallback === 'reply') section.reply = 'sigh';
    }
  }
  // Drums the listener asked for play in the louder sections even when the form has none written in.
  if (p.band.some(s => baseRole(s.role) === 'drums' && s.named) && !sections.some(s => s.roles.has('drums')))
    for (const s of sections) if (s.energy >= .45) s.roles.add('drums');
  // Stretch toward a target duration: about two and three-quarter minutes, longer for slow, spacious forms.
  const beats = p.meter ? p.meter[0] * 4 / p.meter[1] : 4;
  const pulses = sections.reduce((n, s) => n + s.bars * beats, 0);
  // Keep the entire form, including the return in a slow 12/8 piece.
  // Choose the next whole tempo inside the edit window. Tempo and
  // length supplied by a writer take precedence over fitting a draft.
  if (!p.fixedTempo && p.length === 1 && !p.formHint) {
    const minimum = Math.floor(pulses * 60 / editLimits.seconds) + 1;
    if (minimum <= p.rhythm.tempo[1]) p.tempo = Math.max(p.tempo, minimum);
  }
  const seconds = pulses * 60 / p.tempo;
  const target = 165 * p.length * (p.rd.form === 'ambient' ? 1.2 : 1);
  if (seconds < target * .85) {
    // Grow the sections that carry the piece, choruses and solos first, eight bars at a time.
    const order = {solo: 0, chorus: 1, verse: 2, bridge: 3};
    const grow = sections.filter(s => s.type in order && s.bars >= 8 && !s.fixed).sort((a, b) => order[a.type] - order[b.type]);
    let total = seconds;
    for (let pass = 0; pass < 3 && grow.length; pass++) for (const s of grow) {
      if (total >= target * .9 || s.bars >= 32) continue;
      s.bars += 8; total += 8 * beats * 60 / p.tempo;
    }
  }
  return sections;
}

function baseForm(p) {
  const long = p.length > 1.3, short = p.length < .7;
  const x = bars => Math.max(4, Math.round(bars * (long ? 1.5 : 1) / 4) * 4);
  const kind = p.formHint === 'loop' ? 'loop' : p.rd.form;
  if (p.periodForm && kind !== 'loop') { const form = periodForm(p, S); if (form) return form; }
  switch (kind) {
    case 'hyperpop': return [
      S('Call', 'intro', 4, .35, 'pad comp reply texture', {reply: 'sigh', into: 'cut', fx: {pad: ['lp', '900~7200']}}),
      S('Verse', 'verse', x(12), .66, 'drums bass arp reply comp', {groove: 'digicore', reply: 'hocket', fx: {bass: ['lp', '1200~6200'], reply: ['disp', '61_310~1080']}}),
      S('Climb', 'build', 4, .74, 'drums pad lead arp', {lead: 'fragment', into: 'chop6', fx: {lead: ['lp', '650~12000']}}),
      S('Hook', 'chorus', x(16), .96, 'drums bass pad comp lead arp reply', {lead: 'state', bass: 'sprint', reply: 'upcut', into: 'brake', fx: {arp: ['lift', '14~44']}}),
      ...(short ? [] : [
        S('Air', 'break', 8, .38, 'pad comp reply texture', {reply: 'sigh', fx: {reply: ['reg', '57'], pad: ['lp', '9000~1400']}}),
        S('Answer', 'verse', x(8), .72, 'drums bass lead arp perc', {lead: 'verse', drums: 'half', into: 'none'})]),
      S('Burst', 'break', 2, .96, 'drums reply', {groove: 'overrun', reply: 'upcut', into: 'cut', harmony: 'home', fx: {reply: ['disp', '89_175~1250']}}),
      S('Return', 'chorus', x(12), 1, 'drums bass lead arp pad reply counter comp perc', {groove: 'hyperpop', lead: 'climax', reply: 'hocket', into: 'chop8', fx: {reply: ['fold', '47~8']}}),
      S('After', 'outro', 4, .35, 'pad comp reply', {reply: 'sigh', into: 'fade'})
    ];
    case 'industrial': return [
      S('Pulse', 'intro', 8, .52, 'drums arp pad texture', {drums: 'sparse', fx: {arp: ['lp', '450~5600']}}),
      S('Press', 'verse', x(16), .76, 'drums bass arp reply comp', {bass: 'piston', reply: 'order', into: 'cut', fx: {arp: ['disp', '70_810~260']}}),
      S('Drive', 'chorus', x(16), .95, 'drums bass lead comp arp reply perc', {lead: 'state', into: 'brake'}),
      S('Space', 'break', short ? 4 : 8, .37, 'reply pad comp texture', {reply: 'sigh', fx: {reply: ['dly', '14~55'], pad: ['lp', '450~6400']}}),
      ...(short ? [] : [
        S('Offset', 'verse', x(8), .77, 'drums bass lead reply', {groove: 'digicore', lead: 'fragment', reply: 'order', into: 'chop4'}),
        S('Wind', 'build', 4, .85, 'drums arp lead pad', {lead: 'invert', into: 'chop8', fx: {arp: ['hp', '90~1800']}})]),
      S('Break', 'break', 2, .95, 'drums reply', {groove: 'overrun', reply: 'upcut', into: 'cut', harmony: 'home', fx: {reply: ['disp', '89_175~1250']}}),
      S('Impact', 'chorus', x(16), 1, 'drums bass lead arp pad reply comp counter perc', {groove: 'hardtechno', bass: 'piston', lead: 'climax', reply: 'order', into: 'cut', fx: {reply: ['fold', '20~61'], arp: ['ring', '4~32_418']}}),
      S('Coast', 'outro', 4, .5, 'drums pad arp texture', {drums: 'sparse', fx: {arp: ['lp', '4500~400']}, into: 'fade'})
    ];
    case 'edm': return [
      S('Intro', 'intro', x(8), .3, 'pad arp texture drums', {drums: 'sparse', fx: {arp: ['lp', '500~3200']}}),
      S('Groove', 'verse', x(8), .55, 'pad arp drums bass comp texture perc', {into: 'fill'}),
      S('Build', 'build', 8, .62, 'pad arp drums comp lead', {drums: 'sparse', lead: 'fragment', into: 'build2', fx: {arp: ['lp', '700~12000'], pad: ['vol', '-10~0']}}),
      S('Drop', 'chorus', x(16), .95, 'drums bass comp arp pad lead vox perc', {lead: 'state', into: short ? 'fade' : 'fill'}),
      ...(short ? [] : [
        S('Break', 'break', x(8), .4, 'pad lead arp texture', {lead: 'stretch', harmony: 'away', into: 'build2', fx: {pad: ['lp', '600~9000'], arp: ['lp', '400~2400']}}),
        S('Drop2', 'chorus', x(16), 1, 'drums bass comp arp pad lead counter vox perc', {lead: 'climax', counter: 'harmony', into: 'crash'}),
        S('Outro', 'outro', 8, .3, 'pad arp drums texture', {drums: 'sparse', into: 'fade', fx: {arp: ['lp', '6000~600']}})])
    ];
    case 'loop': return [
      S('A', 'chorus', 8, .8, 'drums bass comp arp pad lead counter texture perc', {lead: 'state', counter: 'answer'}),
      S('B', 'chorus', 8, .85, 'drums bass comp arp pad lead counter texture perc', {lead: 'state', counter: 'harmony', into: 'fade'})
    ];
    case 'beat': return [
      S('Intro', 'intro', 4, .3, 'comp arp pad texture', {}),
      S('A', 'verse', x(8), .7, 'drums bass comp arp pad texture', {counter: 'answer'}),
      S('B', 'chorus', x(8), .8, 'drums bass comp arp pad lead texture vox', {lead: 'state', into: 'fill'}),
      ...(short ? [] : [
        S('A2', 'verse', x(8), .72, 'drums bass comp arp pad counter texture perc', {counter: 'answer', variation: 1}),
        S('Break', 'break', 4, .4, 'comp pad lead texture', {lead: 'stretch', harmony: 'away', into: 'none'}),
        S('B2', 'chorus', x(8), .9, 'drums bass comp arp pad lead counter texture vox perc', {lead: 'climax', counter: 'harmony'})]),
      S('Outro', 'outro', 4, .35, 'comp pad drums texture', {drums: 'sparse', into: 'fade'})
    ];
    case 'jazz': return [
      S('Intro', 'intro', 4, .35, 'comp bass', {harmony: 'turnaround'}),
      S('Head', 'chorus', 8, .7, 'drums bass comp lead', {lead: 'state'}),
      S('Bridge', 'bridge', 8, .72, 'drums bass comp lead counter', {lead: 'invert', harmony: 'away'}),
      ...(short ? [] : [S('Solo', 'solo', x(8), .85, 'drums bass comp lead', {lead: 'solo'}), S('Solo2', 'solo', 8, .9, 'drums bass comp lead counter', {lead: 'solo', counter: 'answer'})]),
      S('Out', 'outro', 8, .6, 'drums bass comp lead', {lead: 'state', into: 'fade'})
    ];
    case 'ambient': return [
      S('Dawn', 'intro', 8, .2, 'pad texture', {fx: {pad: ['lp', '500~4000']}}),
      S('Drift', 'verse', 8, .35, 'pad pad2 arp texture bass'),
      S('Swell', 'chorus', 8, .5, 'pad pad2 arp counter bass texture lead', {harmony: 'away', lead: 'fragment'}),
      S('Light', 'chorus', x(8), .6, 'pad pad2 arp counter lead bass texture', {lead: 'state'}),
      ...(short ? [] : [S('Bloom', 'bridge', 8, .55, 'pad pad2 lead counter texture bass', {lead: 'stretch', harmony: 'away'})]),
      S('Dusk', 'outro', 8, .25, 'pad texture arp lead', {lead: 'state', into: 'fade', fx: {pad: ['lp', '5000~500']}})
    ];
    case 'classical': return [
      S('Prelude', 'intro', 4, .35, 'pad arp', {}),
      S('Theme', 'chorus', 8, .6, 'arp bass lead pad', {lead: 'state'}),
      S('Theme2', 'chorus', 8, .7, 'arp bass lead counter pad comp', {lead: 'state', counter: 'answer'}),
      ...(short ? [] : [
        S('Contrast', 'bridge', 8, .6, 'arp bass lead pad pad2', {lead: 'invert', harmony: 'away'}),
        S('Develop', 'build', 8, .8, 'arp bass lead counter pad drums comp', {lead: 'fragment', harmony: 'away', into: 'rise'})]),
      S('Climax', 'chorus', 8, 1, 'arp bass lead counter pad pad2 drums comp', {lead: 'climax', counter: 'harmony'}),
      S('Coda', 'outro', 4, .3, 'pad lead', {lead: 'stretch', into: 'fade'})
    ];
    case 'process': return [
      S('One', 'intro', 8, .35, 'arp'),
      S('Two', 'verse', 8, .45, 'arp arp2 texture'),
      S('Three', 'verse', 8, .6, 'arp arp2 comp bass texture drums perc'),
      S('Four', 'chorus', x(8), .75, 'arp arp2 comp bass pad lead texture drums perc', {lead: 'state', harmony: 'away'}),
      ...(short ? [] : [S('Five', 'chorus', 8, .8, 'arp arp2 comp bass pad lead counter texture drums perc', {lead: 'state'})]),
      S('Six', 'outro', 8, .35, 'arp pad texture', {into: 'fade'})
    ];
    case 'tune': return [
      // A traditional tune: a strain and its answer, each played through, then the whole again with more of the band.
      S('Intro', 'intro', 4, .4, 'comp bass', {}),
      S('A', 'chorus', 8, .7, 'drums comp bass arp lead', {lead: 'state'}),
      S('B', 'bridge', 8, .75, 'drums comp bass arp lead', {lead: 'climax', harmony: 'away'}),
      ...(short ? [] : [
        S('A2', 'chorus', 8, .85, 'drums comp bass arp lead counter perc', {lead: 'state', counter: 'harmony'}),
        S('B2', 'bridge', 8, .9, 'drums comp bass arp lead counter', {lead: 'climax', harmony: 'away', counter: 'answer'})]),
      S('A3', 'chorus', 8, 1, 'drums comp bass arp lead counter pad perc', {lead: 'state', counter: 'harmony', into: 'none'}),
      S('Outro', 'outro', 4, .4, 'comp bass lead', {lead: 'stretch', into: 'fade'})
    ];
    case 'band': {
      // A song for a band with more than one comping part: the second (a rhythm guitar, an organ) plays wherever
      // the first does past the intro, and a third (horn hits) joins in the choruses.
      const song = baseForm({...p, formHint: null, rd: {...p.rd, form: 'song'}});
      for (const s of song) {
        if (s.roles.has('comp') && s.type !== 'intro' && s.type !== 'outro') s.roles.add('comp2');
        if (s.type === 'chorus') s.roles.add('comp3');
        if (!p.rd.lift) delete s.lift;   // a vamp stays in its key; a style that lifts says so
      }
      return song;
    }
    case 'song':
    default: return [
      S('Intro', 'intro', 4, .4, 'comp pad arp texture', {drums: 'sparse'}),
      S('Verse', 'verse', 8, .6, 'drums bass comp texture lead', {lead: 'verse'}),
      S('Pre', 'pre', 4, .7, 'drums bass comp arp pad', {lead: 'fragment', into: 'fill', harmony: 'pre'}),
      S('Chorus', 'chorus', 8, .9, 'drums bass comp arp pad lead counter perc', {lead: 'state', counter: 'answer'}),
      ...(short ? [] : [
        S('Verse2', 'verse', 8, .65, 'drums bass comp arp texture lead counter', {lead: 'verse', counter: 'answer', variation: 1}),
        S('Chorus2', 'chorus', 8, .95, 'drums bass comp arp pad lead counter perc', {lead: 'state', counter: 'harmony', into: 'fill'}),
        S('Bridge', 'bridge', 8, .6, 'bass comp pad lead drums', {lead: 'invert', harmony: 'away', drums: 'half', into: 'build'})]),
      S('Last', 'chorus', 8, 1, 'drums bass comp arp pad lead counter perc vox', {lead: 'climax', counter: 'harmony', lift: !short}),
      S('Outro', 'outro', 4, .4, 'comp pad drums', {drums: 'sparse', into: 'fade'})
    ];
  }
}

/**
 * Write a new piece.
 *   prompt   words describing it ("rainy tokyo night, rhodes, slow")
 *   intent   an intent from interpret() (or a model), instead of a prompt
 *   style, with   a style and an optional second style to cross it with
 *   seed     any integer; the same options and seed always write the same piece
 *   key, tempo, title, length   fixed choices
 *   opening   layered or together for a generated intro
 *   contrast  how far quieter sections fall below full strength (0 to 1)
 *   contour   direction of the lead melody
 *   drafts   write this many and keep the one the critic likes best (1 to 8)
 * Returns {text, plan}.
 */
/** Realise a model's plan (see plan-schema.mjs). The plan is checked and clamped first. */
export function composeFromPlan(plan, options = {}) {
  return compose(planOptions(plan, options));
}

export function compose(options = {}) {
  const drafts = Number.isFinite(Number(options.drafts)) ? Math.max(1, Math.min(8, Math.floor(Number(options.drafts)))) : 1;
  if (drafts === 1) return draft(options);
  // Several drafts from neighbouring seeds; the critic keeps the one with the fewest faults.
  let best = null;
  for (let i = 0; i < drafts; i++) {
    const piece = draft({...options, seed: (options.seed ?? 1) + i * 7919});
    const review = critique(perform(parseTrack(piece.text)), {melodies: piece.plan.band.filter(s => s.role === 'lead' || s.role === 'counter').map(s => s.id)});
    if (!best || review.score < best.review.score) best = {...piece, review};
  }
  best.plan.review = best.review;
  return best;
}

function draft(options) {
  const p = plan(options);
  const performance = performEnsemble(p, p.rd.ensemble ?? ensembles[p.rhythmName]);
  if (performance) return {text: performance.text, plan: describe(p, performance.sections)};
  const {r, band, key} = p;
  const kitParts = band.filter(s => instrument(s.inst.split('.')[0])?.kind === 'kit');
  const sections = formFor(p);
  // The named drummer supplies the turnaround in these groups. Leave
  // the space alone when the arrangement has no drummer.
  const playerEndings = p.blend.length === 1 &&
    ['folk','celtic','bossa','chamber','jazz','dub','reggae'].includes(p.rhythmName);
  if (playerEndings) for (const section of sections)
    if (section.into && !['stop','fade','none'].includes(section.into)) section.into = 'none';
  const lines = ['v' + version + '.' + p.title.replace(/[^A-Za-z0-9]+/g, '-'), 'tempo=' + p.tempo, 'key=' + p.keyText];
  const meter = meterOf(p.meter ?? [4, 4]);
  if (!meter.common) lines.push('meter=' + meter.beats + '.' + meter.unit);
  if (p.swing) lines.push('swing=' + p.swing);
  if (p.shuffle) lines.push('shuffle=' + p.shuffle);
  if (p.human !== undefined) lines.push('human=' + p.human);
  lines.push('seed=' + p.seed, 'space=' + p.space);
  if (p.echo) lines.push('echo=' + p.echo);
  if (p.master) lines.push('master=' + p.master);
  // Spread a rich chord across the band the way an arranger would: arpeggios on the triad, a second pad
  // doubling it an octave up, so colours come from one place and parts do not grind a minor ninth apart.
  const chordReaders = band.filter(s => ['comp', 'pad', 'arp'].includes(baseRole(s.role)) && instrument(s.inst.split('.')[0])?.kind !== 'field');
  for (const seat of band) {
    let inst = seat.inst;
    const words = inst.split('.');
    const has = word => words.some(w => w === word || w.startsWith(word + '=') || new RegExp('^' + word + '-?\\d').test(w));
    const kind = baseRole(seat.role), entry = instrument(words[0]);
    // The pulse and the band can come from different scores. A guitar
    // still needs a fretboard, and a single bow carries one chord tone.
    if (chordReaders.includes(seat) && !has('vo')) {
      const foundation = chordReaders.find(s => s.role === 'pad') ?? chordReaders[0];
      if (['nylon','steel','jazzgtr','clean','muted','crunch'].includes(words[0]))
        inst += '.vo=guitar' + (has('n') ? '' : seat === foundation ? '.n5' : '.n3');
      else if (kind === 'comp' && ['violin','viola','cello','erhu'].includes(words[0]))
        inst += '.vo=close' + (has('n') ? '' : '.n1');
      else if (seat !== foundation) inst += seat.role === 'pad2' ? '.vo=rootless.n3.oct1' : '.vo=rootless.n3';
    }
    // Width: pads and beds spread wide; in spacious pieces an arpeggio drifts slowly across the field.
    if ((kind === 'pad' || kind === 'texture') && !has('wide') && !has('pan')) inst += kind === 'pad' ? '.wide140' : '.wide160';
    if (kind === 'arp' && p.mood.space > .2 && !has('apan') && !has('pan') && entry?.kind !== 'field') inst += '.apan35_4';
    seat.inst = inst;
  }

  // Harmony: one progression per kind of section, written once and reused so the piece has places to return to.
  const harmonyLang = {...p.cd.harmony, loops: p.colour.chords, away: p.colour.bridge};
  const progressions = new Map();
  const harmonyFor = (section) => {
    const kind = section.harmony ?? roleHarmony[section.planRole] ?? (section.type === 'chorus' || section.type === 'drop' || section.type === 'solo' ? 'home' : section.type === 'pre' ? 'pre' : section.type === 'bridge' || section.type === 'break' ? 'away' : section.type === 'verse' ? 'verse' : 'home');
    // A section in another key (the relative, the dominant) is written in that key's own mode.
    const at = section.keyText ? parseKey(section.keyText) : key, id = at.scale === key.scale ? kind : kind + '@' + at.scale;
    if (!progressions.has(id)) {
      const bars = Math.min(8, section.bars);
      let chords;
      const rr = r.fork(kind.length * 977 + 3);
      if (kind === 'verse' && id === kind && progressions.has('home') && rr() < .45) chords = progressions.get('home');
      else if (kind === 'pre') chords = writeHarmony({scale: at.scale, steps: at.steps, lang: {...harmonyLang, kind: harmonyLang.kind === 'modal' ? 'modal' : 'functional'}, role: 'bridge', bars: 4, r: rr, mood: p.mood});
      else if (kind === 'turnaround') chords = writeHarmony({scale: at.scale, steps: at.steps, lang: harmonyLang, role: 'intro', bars: 4, r: rr, mood: p.mood});
      else chords = writeHarmony({scale: at.scale, steps: at.steps, lang: harmonyLang, role: kind === 'away' ? 'bridge' : kind === 'home' ? 'chorus' : kind === 'sequence' || kind === 'coda' ? kind : 'verse', bars: bars >= 8 ? 8 : 4, r: rr, mood: p.mood});
      progressions.set(id, chords);
    }
    const chords = progressions.get(id);
    return chords.length > section.bars ? chords.slice(0, section.bars) : chords;
  };

  // Motifs: one idea for the lead, one for the counter line, so the whole piece is about something.
  const leadSeat = band.find(s => baseRole(s.role) === 'lead');
  const leadKind = p.cd.lead.kind;
  const density = clamp(1 + .5 * p.mood.density + .2 * p.mood.energy, .5, 1.6);
  // A plan may describe the tune: its rhythm picks the kind of motif, its range how far it leaps.
  const hint = p.planned?.motif ?? {};
  const hintKind = {long: 'long', running: 'line', syncopated: 'riff'}[hint.rhythm];
  const leap = .2 + .15 * Math.max(0, p.mood.complexity) + .1 * Math.max(0, p.mood.energy);
  const motif = makeMotif({kind: hintKind ?? leadKind, r: r.fork(11), density, leapiness: hint.range === 'narrow' ? .1 : hint.range === 'wide' ? leap + .2 : leap, meter});
  const soloMotif = makeMotif({kind: 'line', r: r.fork(13), density: density * .9, leapiness: .3, meter});
  const counterMotif = makeMotif({kind: 'sparse', r: r.fork(17), density: 1.2, leapiness: .2, meter});
  const ranges = seat => {
    const entry = instrument(seat.inst.split('.')[0]);
    const L = key.steps.length;
    if (!entry) return [-2, 9];
    if (entry.family === 'bass' || entry.id === 'cello' || entry.id === 'bassoon' || entry.id === 'barisax' || entry.id === 'trombone') return [-L, L];
    if (['glock', 'celesta', 'musicbox', 'bell', 'bells', 'xylo', 'whistle', 'toypiano'].includes(entry.id)) return [0, L + 5];
    return [-2, L + 3];
  };

  const scenes = [];
  const written = new Map();
  const variations = new Map();
  let lastLead = null;
  for (const [index, section] of sections.entries()) {
    const fields = new Map();
    let chords = fitChords(harmonyFor(section), meter);
    const rs = r.fork(index * 131 + 7);
    // With no keys to comp, the arpeggio carries the harmony wherever comping was asked for.
    const noComp = !band.some(s => baseRole(s.role) === 'comp');
    const active = seat => section.roles.has(seat.role) || section.roles.has(baseRole(seat.role)) && !/\d$/.test(seat.role)
      || noComp && seat.role === 'arp' && section.roles.has('comp') && !section.roles.has('reply');
    // Devices that write voices together (a fugue, a canon, a chorale) plan first: they may need harmony of their own.
    const sectionKey = section.keyText ? parseKey(section.keyText) : key;
    const devices = planSection({section, p, band, key: sectionKey, chords, meter, active, r: rs.fork(211), period: p.cd.period ?? null});
    if (devices?.chords) chords = devices.chords;
    const owned = id => devices?.owns.has(id);
    fields.set('chords', chords.join(','));
    if (section.bars > chords.length) fields.set('bars', String(section.bars));
    const energy = clamp(section.energy + .15 * p.mood.energy, .15, 1);
    const variation = section.variation ?? (variations.get(section.type) ?? 0);
    variations.set(section.type, variation + 1);
    let leadNotes = null;
    for (const seat of band) {
      const role = baseRole(seat.role);
      if (!active(seat)) { fields.set(seat.id, '.'); continue; }
      if (owned(seat.id) && role !== 'lead') continue;
      const rr = rs.fork(seat.id.length * 31 + seat.id.charCodeAt(0));
      const entry = instrument(seat.inst.split('.')[0]);
      if (role === 'drums' || role === 'perc') {
        if (entry?.kind !== 'kit') { fields.set(seat.id, 'x'); continue; }
        const d = p.rd.drums ?? dna.club.drums;
        const idiomPool = seat.idioms ?? (role === 'perc' ? ['afro', 'son', 'samba', 'ticks'] : section.groove ? [section.groove] : d.idioms);
        const idiom = idiomPool[(Math.floor(r.fork(5)() * idiomPool.length) + (section.type === 'chorus' && variation ? 1 : 0)) % idiomPool.length];
        if (section.drums === 'none') { fields.set(seat.id, '.'); continue; }
        if (!meter.common) {
          const groove = meterGroove({meter, bars: section.bars, energy, sparse: section.drums === 'sparse'});
          fields.set(seat.id, groove.base);
          for (const [lane, text] of Object.entries(groove.lanes)) fields.set(seat.id + '.' + lane, text);
          continue;
        }
        const groove = writeGroove({idiom, dna: role === 'perc' ? {...d, layers: [], fill: 'none'} : d, bars: section.bars, energy, fillEnd: !section.into || section.into === 'none', r: rr,
          sparse: section.drums === 'sparse', halfTime: section.drums === 'half' || p.half});
        fields.set(seat.id, groove.base);
        for (const [lane, text] of Object.entries(groove.lanes)) fields.set(seat.id + '.' + lane, text);
        seat.idiom = idiom;
        continue;
      }
      if (entry?.kind === 'field') { fields.set(seat.id, 'x'); continue; }
      if (role === 'bass') {
        const kicks = kitParts[0]?.idiom ? kickSteps(kitParts[0].idiom) : [0, 8];
        const kind = section.bass ?? (p.rd.bass ?? ['roots'])[(Math.floor(r.fork(19)() * (p.rd.bass?.length ?? 1)) + variation) % (p.rd.bass?.length ?? 1)];
        const bassKind = section.pedal ? 'pedal' : section.devices?.includes('walking-bass') ? 'walk' : energy < .4 && kind !== 'walk' ? 'pedal' : kind;
        // Bass lines are written above chord roots; an instrument that reads another frame is told so.
        const line = writeBass({kind: bassKind, chords, kicks, r: rr, energy, variation, meter});
        fields.set(seat.id, entry?.frame === 'R' || line === '.' ? line : 'R' + line);
        continue;
      }
      if (role === 'comp') {
        const kinds = seat.comp ?? p.cd.comp;
        const kind = section.type === 'intro' || section.type === 'outro' || section.type === 'break' ? (energy < .45 ? 'sustain' : kinds[0]) : kinds[(Math.floor(r.fork(23)() * kinds.length) + variation) % kinds.length];
        const strumOk = entry?.family === 'plucked';
        const k = !strumOk && ['strum', 'folk', 'ballad', 'skank', 'ring'].includes(kind) ? (kind === 'skank' ? 'offbeat' : 'push') : kind;
        fields.set(seat.id, k === 'sustain' && entry?.family !== 'pad' && entry?.family !== 'bowed' ? writeComp({kind: 'push', chords, r: rr, energy: .3, variation, meter}) : writeComp({kind: k, chords, r: rr, energy, variation, meter}));
        continue;
      }
      if (role === 'arp') {
        if (p.rhythmName === 'folk' && seat.id === 'pick' && meter.common) {
          // Pick two short answers over the downbeats. Leave the voice
          // and the strum space between rolls, especially on the verse.
          fields.set(seat.id, energy > .87 ? 'V1.3.231.,....2.31,1.3.213.,....32g1.' : 'V.,....2.31,.,..1.3g21.');
          continue;
        }
        const kinds = p.cd.arp ?? ['up'];
        const kind = kinds[(Math.floor(r.fork(29)() * kinds.length) + variation + (seat.role === 'arp2' ? 1 : 0)) % kinds.length];
        const rate = p.cd.arpRate ?? (section.type === 'intro' || energy < .4 || (entry?.family === 'plucked' && p.tempo > 110) ? 8 : 16);
        fields.set(seat.id, writeArp({kind, chords, r: rr, energy, rate: seat.role === 'arp2' ? (rate === 16 ? 8 : 16) : rate, variation, octaveLift: section.type === 'chorus' && energy > .9, twoMallets: seat.from === 'minimal' || entry?.family === 'mallets' || entry?.id === 'celesta', meter}));
        continue;
      }
      if (role === 'pad') {
        fields.set(seat.id, writePad({kind: seat.role === 'pad2' ? 'hold' : p.cd.pad, chords, meter}));
        continue;
      }
      if (role === 'texture') { fields.set(seat.id, 'x'); continue; }
      if (role === 'reply' && meter.common) {
        fields.set(seat.id, '~' + (section.reply ?? 'sigh'));
        continue;
      }
      if (role === 'vox' || role === 'reply') {
        const chop = makeMotif({kind: 'chop', r: r.fork(37), density: 1, meter});
        const [low, high] = ranges(seat);
        fields.set(seat.id, writeMelody({motif: chop, key, chords, r: rr, form: 'free', low: Math.max(low, 2), high: Math.min(high, 9), colourful: .5}).text);
        continue;
      }
    }
    // The lead and counter are written after the band so the counter can answer the lead.
    if (leadSeat && active(leadSeat) && section.lead) {
      const [low, high] = ranges(leadSeat);
      const develop = section.lead;
      const useMotif = develop === 'solo' ? soloMotif : develop === 'verse' ? makeMotif({kind: leadKind === 'line' ? 'line' : 'sparse', r: r.fork(41), density: density * .8, meter}) : motif;
      const id = develop + '|' + chords.join(',');
      const passes = Math.min(2, Math.floor(section.bars / chords.length));
      let line = written.get(id + '|' + passes);
      if (!line) {
        const write = (how, seed) => writeMelody({
          motif: useMotif, key, chords, r: rs.fork(seed), contour: p.contour, form: develop === 'verse' ? 'sentence' : p.cd.lead.form ?? 'period',
          develop: how === 'verse' || how === 'solo' || how === 'state' ? 'state' : how, low, high: how === 'verse' ? high - 2 : high,
          colourful: p.cd.lead.colourful + .2 * Math.max(0, p.mood.complexity), glide: p.cd.lead.glide, center: how === 'climax' ? Math.round((low + high) / 2) + 2 : null
        });
        line = write(develop, 43);
        // When the tune would loop inside the section, the second time round answers the first:
        // a solo keeps going, a stated tune climbs or turns over, a developed one comes home.
        if (passes === 2) {
          const again = develop === 'solo' || develop === 'verse' ? develop : 'state';
          const second = write(again, 45);
          line = {text: line.text + ',' + second.text.slice(1), notes: [...line.notes, ...second.notes.map(n => ({...n, bar: (n.bar ?? 0) + chords.length}))]};
        }
        written.set(id + '|' + passes, line);
      }
      fields.set(leadSeat.id, line.text);
      leadNotes = line.notes;
      lastLead = line;
    }
    for (const seat of band.filter(s => s.role === 'counter')) {
      if (!active(seat) || owned(seat.id)) continue;
      const [low, high] = ranges(seat);
      const mode = section.counter ?? 'answer';
      const leadBusy = leadNotes && leadNotes.length > chords.length * 5;
      if (p.colourName === 'sizhu' && leadNotes?.length) {
        fields.set(seat.id, shadowTune(leadNotes, {key, bars:chords.length, meter}));
      } else if (mode === 'harmony' && leadNotes && !leadBusy) fields.set(seat.id, harmonise(leadNotes, {key, chords, interval: r() < .7 ? -2 : -5, bars: chords.length, meter}));
      else {
        const reply = leadBusy ? null : writeMelody({motif: counterMotif, key, chords, r: rs.fork(47), form: 'free',
          low, high, colourful: .6, against: leadNotes ?? lastLead?.notes ?? null});
        // A few long notes can occupy every space in the answer. Sustain
        // guide tones when no entry fits, as we do against a running tune.
        fields.set(seat.id, reply?.notes.length ? reply.text :
          guideTones({key, chords, low, high: Math.min(high, low + 9), meter}));
      }
    }
    // The voices a device owns are written now, against the tune.
    if (devices) for (const [id, text] of devices.write({leadNotes})) fields.set(id, text);
    arrange({section, fields, band, meter, active, key: sectionKey, previous: scenes.at(-1)?.fields ?? null, r: rs.fork(223)});
    // Write both halves together. The verse leaves holes in the sixteenths.
    // In the chorus the same two players fill them and trade the downbeat.
    const arp = band.find(s => s.role === 'arp' && active(s));
    const reply = band.find(s => s.role === 'reply' && active(s));
    const paired = meter.common && arp && reply && !owned(arp.id) && !owned(reply.id);
    if (paired) {
      const dense = section.type === 'chorus' && section.name !== 'A';
      const pair = dense ? ['~coil', '~spring'] : ['~relay', '~reply'];
      const swap = (Number(r.fork(269)() < .5) + variation + Number(dense)) % 2;
      fields.set(arp.id, pair[swap]);
      fields.set(reply.id, pair[1 - swap]);
    }
    // Where keys comp, the pad holds the lower structure (root, third, seventh) and leaves the colours to them.
    const comping = band.some(s => baseRole(s.role) === 'comp' && active(s) && fields.get(s.id) !== '.');
    if (comping) for (const seat of band.filter(s => s.role === 'pad' && active(s))) { fields.set(seat.id + '.vo', 'shell'); fields.set(seat.id + '.n', '3'); }
    // Effect sweeps written for this section.
    for (const [role, [word, value]] of Object.entries(section.fx ?? {})) {
      const seat = band.find(s => baseRole(s.role) === role && active(s));
      if (seat) fields.set(seat.id + '.' + word, value);
    }
    if (section.keyText) fields.set('key', section.keyText);
    else if (section.lift) {
      // The last chorus a step higher.
      const tonic = mod(key.tonic + (key.scale === 'maj' ? 2 : 1), 12);
      fields.set('key', pitchClassName(tonic) + (p.keyText.match(/(m|\.\w+)$/)?.[0] ?? ''));
    }
    // Keep density and playing choices tied to the original energy.
    // Change only the written strength, with the same ceiling at any contrast.
    if (section.energy !== undefined) fields.set('energy', String(sectionStrength(energy, p.contrast)));
    fields.set('into', section.into ?? 'none');
    // Before the drums first come in, the way in is chosen: a pickup that quotes one lane of the groove,
    // a riser, a crash, a stop, or nothing at all.
    const next = sections[index + 1], kit = kitParts[0];
    if (!section.into && kit && meter.common && next && !section.roles.has('drums') && next.roles.has('drums') && next.drums !== 'none') {
      const d = p.rd.drums ?? dna.club.drums;
      const idiom = next.groove ?? d.idioms[Math.floor(r.fork(5)() * d.idioms.length) % d.idioms.length];
      writeEnding(fields, rs.fork(71), {kit: kit.id, groove: '~' + idiom, entering: true, lift: energy > .5, canStop: true});
      if (playerEndings && fields.get('into') !== 'stop') fields.set('into','none');
    }
    const before = scenes.at(-1)?.fields;
    if (!before && p.opening === 'layered' && section.type === 'intro' && !devices && !section.devices?.length
      && !paired && !pairedArps(p.rhythmName) && !pairedArps(p.colourName))
      layerOpening(fields, band, section.bars);
    // In a long section a part that was resting can wait until halfway.
    if (section.bars >= 16 && before && section.type !== 'outro') {
      const rs2 = rs.fork(97);
      for (const seat of band) {
        const value = fields.get(seat.id);
        const silent = v => !v || /^[KRV]?[.,]*$/.test(v);
        if (silent(value) || !silent(before.get(seat.id)) || (paired && seat === arp)) continue;
        if (!['arp', 'pad', 'counter', 'texture', 'perc'].includes(baseRole(seat.role)) && seat.role !== 'pad2' && seat.role !== 'arp2') continue;
        if (instrument(seat.inst.split('.')[0])?.kind === 'kit' || rs2() > .55) continue;
        const wait = Math.floor(section.bars >= 32 && rs2() < .4 ? section.bars / 4 : section.bars / 2);
        delayEntry(fields, seat.id, section.bars, wait);
      }
    }
    scenes.push({name: section.name, fields});
  }
  // A part that never plays is dropped from the band. For a plan that
  // can grow, keep the sounding players in order of first entrance.
  // The next arrival then takes a new seat without moving earlier ones.
  const entrances = new Map();
  for (const [i, {fields}] of scenes.entries()) for (const [k, v] of fields) {
    const id = k.split('.')[0];
    if (v !== '.' && !entrances.has(id)) entrances.set(id, i);
  }
  const extendable = !!p.planned?.sections;
  const players = band.filter(seat => entrances.has(seat.id));
  if (extendable) players.sort((a, b) => entrances.get(a.id) - entrances.get(b.id));
  for (const seat of players) lines.push(seat.id + ':' + seat.inst);
  for (const scene of scenes) for (const key of [...scene.fields.keys()]) if (!entrances.has(key.split('.')[0]) && key !== 'chords' && key !== 'bars' && key !== 'energy' && key !== 'into' && key !== 'key') scene.fields.delete(key);
  lines.push(...writeScenes(scenes, [], kitParts.map(s => s.id)));
  lines.push('form=' + scenes.map(s => s.name).join('.'));
  const track = parseTrack(lines.join('/'));
  fitPlayers(track, p.colourName, {extendable});
  const text = formatTrack(track);
  return {text, plan: describe(p, sections)};
}

/** What was decided, in words, for a listener and for the roll. */
function describe(p, sections) {
  const styleLabel = p.blend.slice(0, 3).map(b => (styles[b.style]?.name ?? b.style) + (p.blend.length > 1 ? ' ' + Math.round(b.weight * 100) + '%' : '')).join(' · ');
  return {
    title: p.title, styles: p.blend.map(b => b.style), label: styleLabel, rhythm: p.rhythmName, colour: p.colourName, feel: p.feel, tempo: p.tempo, key: p.keyText,
    band: p.band.map(s => ({id: s.id, role: baseRole(s.role), inst: s.inst.split('.')[0]})), form: sections.map(s => s.name), heard: p.intent.heard, mood: p.mood
  };
}

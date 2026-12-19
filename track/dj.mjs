// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The DJ handoff is a normal, complete score. Browser ownership and audio
// scheduling live with the player; the same musical plan runs in Node or a tab.
import {entryTime, mixNames} from './entry.mjs';
import {audiblePart, drumPickup} from './pickup.mjs';
import {maxTransitionSeconds} from './dj-contract.mjs';
import {addressScore, documentPath, scorePath, scoreURL} from './source.mjs';
import {formatKey, mod, parseChord, parseKey} from './theory.mjs';
import {parseTrack} from './parse.mjs';
import {generate, randomSource, surprise} from '../compose/generate.mjs';
import {styleNames, styles} from '../compose/styles.mjs';
import {interpret} from '../compose/prompt.mjs';

export const scoreLimit = 32768;
const inputLimit = 65536;
const idPattern = /^[A-Za-z0-9._-]{1,128}$/;
const barSeconds = section => section.beatsPerBar * 60 / section.tempo;
const eps = 1e-6;

function sectionAt(performance, at) {
  const section = performance.sections.find(s => at < s.end - eps) ?? performance.sections.at(-1);
  if (!section) throw new RangeError('The score has no performed sections');
  return section;
}
function chordIndex(chords, at) {
  let left = 0, right = chords.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (chords[mid].end <= at + eps) left = mid + 1;
    else right = mid;
  }
  return Math.min(left, chords.length - 1);
}

function position(performance, at) {
  if (!Number.isFinite(at) || at < 0 || at > performance.seconds + eps)
    throw new RangeError('Playback position must lie within the score');
  const section = sectionAt(performance, at);
  const bar = Math.max(0, Math.min(section.bars - 1, Math.floor((at - section.start + eps) / barSeconds(section))));
  return {section, bar};
}

// Perceived activity from performed attacks in the bar, including their
// dynamics. A sustained pad has room for a longer blend than two busy bands.
function energy(performance, section, at) {
  const from = section.start + Math.max(0, Math.floor((at - section.start + eps) / barSeconds(section))) * barSeconds(section);
  const end = Math.min(section.end, from + barSeconds(section)), events = performance.events;
  let left = 0, right = events.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (events[mid].t < from - .03) left = mid + 1;
    else right = mid;
  }
  let strength = 0;
  for (let i = left; i < events.length && events[i].t < end - .03; i++) strength += events[i].vel;
  return Math.min(100, Math.round(25 * strength / section.beatsPerBar));
}

/** A portable snapshot of the musical clock. The owning player adds sessionId. */
export function djContext(score, performance, at) {
  const {section, bar} = position(performance, at);
  const chord = section.chords[chordIndex(section.chords, at)];
  return {version: 1, score, title: performance.track.title, at, seconds: performance.seconds, scene: section.name,
    bar: section.startBar + bar + 1, tempo: section.tempo, key: formatKey(section.key), meter: [...(section.meter ?? performance.track.meter)],
    energy: energy(performance, section, section.start + bar * barSeconds(section)),
    chord: chord?.name ?? null, parts: [...section.playing]};
}

function cues(performance, after, before) {
  const list = [];
  for (const section of performance.sections) {
    if (section.end <= after + eps) continue;
    if (section.start > before + eps) break;
    const length = barSeconds(section);
    const first = Math.max(0, Math.ceil((after - section.start - eps) / length));
    for (let bar = first; bar < section.bars; bar++) {
      const at = section.start + bar * length;
      if (at > before + eps) break;
      list.push({at, section, phrase: bar % 4 === 0, energy: energy(performance, section, at)});
    }
  }
  return list;
}

// Collapse overlapping note intervals before checking a handful of cues. A
// written clip can contain only rests, while a held note can cross many bars.
function soundingIntervals(events) {
  const starts = [], ends = [];
  let lastEnd = -Infinity, len = 0;
  for (let i = 0; i < events.length; i++) {
    const event = events[i], t = event.t, d = event.d;
    const end = t + (d > .03 ? d : .03);
    if (len > 0 && t <= lastEnd + eps) {
      if (end > lastEnd) { lastEnd = end; ends[len - 1] = end; }
    } else {
      starts.push(t); ends.push(end); lastEnd = end; len++;
    }
  }
  return {starts, ends, len};
}
function audible(intervals, start, duration) {
  const {starts, ends, len} = intervals;
  let left = 0, right = len;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (ends[mid] <= start) left = mid + 1;
    else right = mid;
  }
  return left < len && starts[left] < start + duration;
}
// A written bass pitch or an inversion can differ from the chord root.
// Merge the two event clocks once per candidate. Keeping the last release
// per pitch also handles chords and tied notes crossing the cue.
const bassHold = .25;
function heldBass(performance, from, to) {
  const notes = [];
  if (!Array.isArray(performance.parts) || !performance.parts.some(p => p?.role === 'bass')) return notes;
  for (const e of performance.events) {
    if (e.t >= to) break;
    if (e.d >= bassHold && e.t + e.d > from && Number.isInteger(e.pitch) &&
        performance.parts[e.part]?.role === 'bass' && audiblePart(performance, e)) notes.push(e);
  }
  return notes;
}

function bassClash(left, right, at, incomingAt, duration) {
  if (!left.length || !right.length) return false;
  const out = [], into = [];
  let i = 0, j = 0;
  while (i < left.length || j < right.length) {
    const x = i < left.length ? left[i].t - at : Infinity;
    const y = j < right.length ? right[j].t - incomingAt : Infinity;
    const event = x <= y ? left[i++] : right[j++];
    const t = Math.min(x, y);
    // Ignore passing tones and the quiet ends of the crossfade.
    const until = Math.max(t, duration * .2) + bassHold;
    if (until > duration * .8) break;
    if (t + event.d < until) continue;
    const own = x <= y ? out : into, other = x <= y ? into : out;
    const p = event.pitch;
    if (other[p - 1] >= until || other[p + 1] >= until) return true;
    own[p] = Math.max(own[p] ?? 0, t + event.d);
  }
  return false;
}

const compatibleRootMask = (1 << 0) | (1 << 3) | (1 << 4) | (1 << 5) | (1 << 7) | (1 << 8) | (1 << 9);
function scaleMask({tonic, steps}) {
  let mask = 0;
  for (let i = 0; i < steps.length; i++) mask |= 1 << ((steps[i] + tonic) % 12);
  return mask;
}
function popcount12(m) {
  let c = 0;
  while (m) { m &= m - 1; c++; }
  return c;
}
function harmonyMatches(a, b, duration) {
  const leftMask = scaleMask(a.section.key), rightMask = scaleMask(b.section.key);
  const leftSize = popcount12(leftMask), rightSize = popcount12(rightMask);
  const common = popcount12(leftMask & rightMask);
  // Check the harmony wherever either score changes chord during the overlap.
  // Compatible keys alone can still place two bass lines a semitone apart.
  if (common < (leftSize < rightSize ? leftSize : rightSize) - 1) return false;
  const aChords = a.section.chords, bChords = b.section.chords;
  let i = chordIndex(aChords, a.at), j = chordIndex(bChords, b.at);
  for (;;) {
    const x = aChords[i], y = bChords[j];
    if (!x || !y) return false;
    const distance = (x.root - y.root + 12) % 12;
    if ((compatibleRootMask & (1 << distance)) === 0) return false;
    if (distance === 0) {
      const leftThird = parseChord(x.symbol, a.section.key).tones[3], rightThird = parseChord(y.symbol, b.section.key).tones[3];
      if (leftThird !== undefined && rightThird !== undefined && leftThird !== rightThird) return false;
    }
    const xEnd = x.end - a.at, yEnd = y.end - b.at;
    const next = xEnd < yEnd ? xEnd : yEnd;
    if (next >= duration - eps) return true;
    if (xEnd <= next + eps) i++;
    if (yEnd <= next + eps) j++;
  }
}

/**
 * Seconds on each deck's natural clock; the outgoing plan starts at a downbeat when available.
 * `mode: 'soon'` mixes at the next musical cue after `at + leadSeconds`.
 * `entryBar` fixes a one-based bar of the performed form.
 * `mix` requests auto, drums, echo, or cut. A stop or runout takes priority.
 * `drums: true` permits two bars of the next drummer before the next score starts.
 * `mode: 'outro'` schedules ahead of time at the natural ending phrase of `outgoing`.
 */
export function planTransition(outgoing, incoming, {at, leadSeconds = 1.25, mode = 'soon', drums = false, entryBar, mix = 'auto'}) {
  if (typeof mix !== 'string' || !Object.hasOwn(mixNames,mix)) throw new RangeError('Choose a mix from auto, drums, echo, or cut.');
  const current = position(outgoing, at).section;
  if (!outgoing.events.length || !incoming.events.length) throw new RangeError('A DJ transition needs two audible scores');
  if (!Number.isFinite(leadSeconds) || leadSeconds < 0) throw new RangeError('Preparation time must be nonnegative');
  if (mode !== 'soon' && mode !== 'outro') throw new RangeError('Transition mode must be soon or outro');
  if (outgoing.seconds <= at + eps) throw new RangeError('The outgoing score has ended');
  const soundingOut = soundingIntervals(outgoing.events), soundingIn = soundingIntervals(incoming.events);
  const earliest = Math.min(at + leadSeconds, outgoing.seconds);
  const outro = mode === 'outro';
  const lastSection = outgoing.sections.at(-1), lastBar = barSeconds(lastSection);
  const fadesOut = outgoing.sections.length > 1 && (lastSection.into ?? '').split('.').includes('fade');
  const windowStart = outro
    ? Math.max(earliest, fadesOut
        ? Math.min(lastSection.start, outgoing.seconds - Math.min(12, 2 * lastBar))
        : outgoing.seconds - Math.min(16, 4 * lastBar))
    : earliest;
  const windowEnd = outro
    ? Math.max(windowStart, outgoing.seconds - Math.min(.5, lastBar * .25))
    : earliest + Math.min(8, 3 * barSeconds(current));
  const outgoingCues = cues(outgoing, windowStart, windowEnd);
  // Jump directly to the first sounding bar, including after a long composed rest.
  const fixed = entryBar !== undefined;
  const firstSound = fixed ? entryTime(incoming,entryBar) : incoming.events[0].t;
  const {section: opening, bar: firstBar} = position(incoming, Math.min(incoming.seconds, firstSound));
  const firstAt = opening.start + firstBar * barSeconds(opening);
  const incomingCues = cues(incoming, firstAt, fixed ? firstAt : firstAt + Math.min(8, 4 * barSeconds(opening)))
    .filter(c => audible(soundingIn, c.at, barSeconds(c.section)));
  const first = incomingCues[0] ?? {at: firstAt, section: opening, energy: 0, phrase: firstBar % 4 === 0};
  // The mixer starts an into:fade halfway through the scene. In an
  // eight-bar fade its last downbeat is already 24 dB down. Start
  // the handoff while the outgoing pulse can carry the new drums.
  const inFade = outro && fadesOut && mix === 'auto';
  const fadeCue = inFade && lastSection.bars > 4
    ? outgoingCues.find(c => c.at + eps >= (lastSection.start + lastSection.end) / 2 &&
        audible(soundingOut, c.at - lastBar, lastBar))
    : undefined;
  let best, rank = -Infinity, leftBass, rightBass;
  const layer = mix === 'auto' || mix === 'drums';
  for (const a of layer ? outgoingCues : []) for (const b of incomingCues) {
    // A harmonic match after the beat has faded is worse than a
    // pickup or echo at the start of that fade.
    if (fadeCue && a.at > fadeCue.at) continue;
    const left = a.section.meter ?? outgoing.track.meter;
    const right = b.section.meter ?? incoming.track.meter;
    if (left[0] !== right[0] || left[1] !== right[1]) continue;
    const length = barSeconds(a.section), incomingLength = barSeconds(b.section);
    // A natural-speed mix may drift at most an eighth of a beat throughout.
    // Outro transitions can breathe up to 4 bars when energy allows; dense arrangements stay concise.
    const maxBars = outro
      ? (Math.max(a.energy, b.energy) > 72 || Math.abs(a.energy - b.energy) > 34 ? 2 : 4)
      : (Math.max(a.energy, b.energy) > 68 || Math.abs(a.energy - b.energy) > 32 ? 1 : 2);
    const available = Math.min(outro ? Math.min(12, maxTransitionSeconds) : maxTransitionSeconds, a.section.end - a.at, b.section.end - b.at);
    const fitBars = Math.min(maxBars, Math.floor((available + eps) / length));
    for (const bars of fitBars >= 4 ? [4, 2, 1] : fitBars >= 2 ? [2, 1] : fitBars === 1 ? [1] : []) {
      const duration = bars * length;
      if (!duration || a.section.beatsPerBar !== b.section.beatsPerBar ||
          duration * Math.abs(a.section.tempo - b.section.tempo) / 60 > .125 ||
          duration > b.section.end - b.at + eps || !harmonyMatches(a, b, duration)) continue;
      if (!audible(soundingOut, a.at, Math.min(duration, length * 2)) || !audible(soundingIn, b.at, duration)) continue;
      const timingPenalty = outro
        ? Math.max(0, outgoing.seconds - (a.at + duration)) / (2 * length)
        : (a.at - earliest) / length;
      // Prefer an overlap with the beat still present at its midpoint.
      const span = lastSection.end - lastSection.start;
      const remaining = inFade ? Math.min(1, 2 * (lastSection.end - a.at - duration / 2) / span) : 1;
      const quality = (a.phrase ? 3 : 0) + (b.phrase ? 2 : 0) + Math.min(2.5, duration / length)
        - Math.abs(a.energy - b.energy) / 35 - timingPenalty - (b.at - firstAt) / incomingLength
        - 2 * (1 - remaining * remaining);
      if (quality > rank) {
        leftBass ??= heldBass(outgoing, windowStart, windowEnd + maxTransitionSeconds);
        rightBass ??= heldBass(incoming, firstAt, incomingCues.at(-1).at + maxTransitionSeconds);
        if (bassClash(leftBass, rightBass, a.at, b.at, duration)) continue;
        rank = quality;
        best = {version: 1, strategy: 'blend', at: a.at, duration, incomingAt: b.at, barSeconds: length,
          outgoingSeconds: outgoing.seconds,
          outgoingBpm: a.section.tempo, incomingBpm: b.section.tempo,
          reason: 'Aligned downbeats and compatible harmony over ' + Math.round(duration / length) + (duration > length + eps ? ' bars' : ' bar')};
      }
      break;
    }
  }
  // Distant harmonies and different clocks can trade a rhythmic tail instead
  // of layering bass lines. A written drop/stop keeps its sharp arrival.
  // In a very long measure the next bar can be minutes away. Use a meter beat
  // for the tail instead of keeping the submitted track waiting for that bar.
  const targetAt = outro ? Math.max(earliest, outgoing.seconds - Math.min(8, Math.max(lastBar, 1.5))) : earliest;
  const atLead = sectionAt(outgoing, Math.min(targetAt, outgoing.seconds));
  const meterBeat = 60 / atLead.tempo * 4 / (atLead.meter ?? outgoing.track.meter)[1];
  const nextBeat = Math.min(atLead.end, atLead.start + Math.ceil((targetAt - atLead.start - eps) / meterBeat) * meterBeat);
  const fallbackCue = outro ? (fadeCue ?? outgoingCues.at(-1))?.at : outgoingCues[0]?.at;
  const quantized = fallbackCue ?? (nextBeat < outgoing.seconds - .12 ? nextBeat : null);
  const start = quantized ?? Math.max(at, Math.min(targetAt, outgoing.seconds - .12));
  const section = sectionAt(outgoing, start), bpm = section.tempo, beat = 60 / bpm;
  const room = Math.min(outgoing.seconds - start, incoming.seconds - first.at);
  if (!(room > eps)) throw new RangeError('No remaining audio for a transition');
  const previous = outgoing.sections[section.index - 1];
  const ending = Math.abs(start - section.start) < eps ? previous?.into : undefined;
  const drop = /(?:^|\.)(?:drop|stop)\d*(?:\.|$)/.test(ending ?? '');
  if (best && !drop && mix === 'auto') return best;
  if (!drop && ((drums && mix === 'auto') || mix === 'drums')) {
    const pickup = (fadeCue && drumPickup(outgoing, incoming, [fadeCue], first, false)) ||
      drumPickup(outgoing, incoming, outgoingCues, first, outro);
    if (pickup) return pickup;
  }
  if (best && !drop) return best;
  const echo = !drop && mix !== 'cut' && quantized !== null && room >= Math.max(.3, Math.min(1.5 * beat, 2)) &&
    audible(soundingOut, Math.max(0, start - beat), beat * 2);
  // An echo samples the previous half-beat and releases the score in 90 ms.
  // Let a drumless dominant resolve before sampling the final chord.
  const closing = lastSection.chords?.at(-1), prior = lastSection.chords?.at(-2);
  const drumless = p => Array.isArray(p.parts) && !p.parts.some(part => part?.kind === 'kit');
  const cadence = echo && outro && mix === 'auto' && !fixed && !lastSection.into &&
    section === lastSection && section.meter?.[0] === 4 && section.meter[1] === 4 &&
    Math.abs(outgoing.seconds - start - lastBar) < eps && Math.abs(closing?.start - start) < eps &&
    closing.root === section.key.tonic && prior?.root === mod(closing.root + 7, 12) &&
    drumless(outgoing) && drumless(incoming) &&
    // Keep a short final attack on its downbeat. Only move a sustained cadence.
    soundingOut.ends.some((end, i) => end >= start + 2.5 * beat && soundingOut.starts[i] <= start + 1.5 * beat);
  // A thinning ostinato can leave only a pair of isolated attacks
  // before a full band enters. Take the echo while the line has a pulse.
  // Leave chord changes, written endings, rests, and quiet arrivals alone.
  let echoAt = start;
  if (echo && outro && mix === 'auto' && !fixed && !lastSection.into && lastSection.bars >= 8 &&
      drumless(outgoing) && closing?.name && lastSection.chords.every(chord => chord.name === closing.name)) {
    const [body, thinner, a, b] = outgoingCues.slice(-4);
    if (body?.section===lastSection && b && a.energy && b.energy && first.energy>=body.energy &&
        body.energy>thinner.energy && thinner.energy>Math.max(a.energy,b.energy) &&
        3*Math.max(a.energy,b.energy)<=body.energy && audible(soundingOut,thinner.at-beat,beat))
      echoAt=thinner.at;
  }
  return {version: 1, strategy: echo ? 'echo' : 'cut', at: cadence ? start + 2 * beat : echoAt,
    duration: echo ? Math.min(2 * beat, 2, room) : Math.min(.12, beat / 4, room),
    incomingAt: first.at, outgoingSeconds: outgoing.seconds, barSeconds: barSeconds(section), outgoingBpm: bpm, incomingBpm: first.section.tempo,
    reason: echo ? 'Let the outgoing pulse echo over the new downbeat'
      : drop ? 'The written drop gives the new downbeat room'
      : mix === 'cut' ? 'Switch tracks on the beat' : 'Short handoff with limited room to overlap'};
}

function camelotNeighborKey(keyText, r) {
  const key = parseKey(keyText);
  if (key.scale === 'min') {
    const candidates = [
      key, key,
      {tonic: mod(key.tonic + 3, 12), scale: 'maj'},
      {tonic: mod(key.tonic + 5, 12), scale: 'min'},
      {tonic: mod(key.tonic + 7, 12), scale: 'min'},
    ];
    return formatKey(r.pick(candidates));
  }
  if (key.scale === 'maj') {
    const candidates = [
      key, key,
      {tonic: mod(key.tonic + 9, 12), scale: 'min'},
      {tonic: mod(key.tonic + 5, 12), scale: 'maj'},
      {tonic: mod(key.tonic + 7, 12), scale: 'maj'},
    ];
    return formatKey(r.pick(candidates));
  }
  const candidates = [
    key, key,
    {tonic: mod(key.tonic + 5, 12), scale: key.scale},
    {tonic: mod(key.tonic + 7, 12), scale: key.scale},
  ];
  return formatKey(r.pick(candidates));
}

function validContext(context) {
  if (context?.version !== 1 || !Number.isFinite(context.tempo) || context.tempo < 20 || context.tempo > 300 ||
      !Array.isArray(context.meter) || context.meter.length !== 2 || !Number.isInteger(context.meter[0]) ||
      context.meter[0] < 1 || context.meter[0] > 24 || ![2,4,8,16].includes(context.meter[1]))
    throw new RangeError('Expected a version 1 DJ context with tempo, key and meter');
  parseKey(context.key);
}

/**
 * Write an independent score matched to the current scene.
 * Default keeps exact key, tempo and meter; `follow: 'camelot'` steps across
 * compatible Camelot keys and tempo-compatible styles for continuous DJ sets.
 */
export function generateForContext(context, {style, with: cross, seed = 1, title, follow, prompt = '', intent = null,
  drafts = 1, instrumental = false, opening, contrast, contour} = {}) {
  validContext(context);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a 32-bit unsigned integer');
  if (follow !== undefined && follow !== 'exact' && follow !== 'camelot')
    throw new RangeError('Follow mode must be exact or camelot');
  for (const name of [style, cross]) if (name && !styleNames.includes(name)) throw new RangeError('Unknown style: ' + name);
  if (cross && !style) throw new RangeError('Choose a rhythm style before crossing another style');
  const camelot = follow === 'camelot';
  const r = randomSource((seed ^ 0x9e3779b9) >>> 0);
  let recipe;
  if (prompt || intent) {
    // A described piece keeps its own styles; the context only lends key and, when it suits, tempo.
    const wanted = intent ?? interpret(prompt);
    const first = wanted.blend?.find(item => styleNames.includes(item?.style))?.style;
    recipe = {style: style ?? first ?? surprise(seed).style, prompt, intent, drafts};
  } else if (style) {
    recipe = {style, with: cross};
  } else if (camelot) {
    const close = styleNames.filter(name => {
      const [lo, hi] = styles[name].tempo;
      return context.tempo >= lo - 18 && context.tempo <= hi + 18;
    });
    const pool = close.length && r() < .82 ? close : styleNames;
    const pickedStyle = r.pick(pool);
    const pickedCross = r() < .35 ? r.pick(styleNames.filter(name => name !== pickedStyle)) : undefined;
    recipe = {style: pickedStyle, with: pickedCross};
  } else {
    recipe = surprise(seed);
  }
  const key = camelot ? camelotNeighborKey(context.key, r) : context.key;
  const [lo, hi] = styles[recipe.style].tempo;
  const tempoFits = !camelot || (context.tempo >= lo - 16 && context.tempo <= hi + 16);
  const tempo = tempoFits ? context.tempo : undefined;
  const ingredients = prompt || intent ? {style: style ?? null, prompt, intent, drafts} : recipe;
  let score = generate({...ingredients, seed, title, key, instrumental, opening, contrast, contour, ...(tempo !== undefined ? {tempo} : {})});
  const [beats, unit] = context.meter;
  if (tempoFits) {
    const meterLine = 'meter=' + beats + '.' + unit;
    if (/\/meter=[^/]+/.test(score)) score = score.replace(/\/meter=[^/]+/, beats === 4 && unit === 4 ? '' : '/' + meterLine);
    else if (beats !== 4 || unit !== 4) score = score.replace('/', '/' + meterLine + '/');
  }
  return score;
}

function checkedId(id, name) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw new RangeError(name + ' must be 1–128 letters, digits, dots, underscores or dashes');
  return id;
}
function checkedMix(mix) {
  if (!mix) return undefined;
  const names = mix.split('.');
  if (names.length > 2 || !names.every(name => styleNames.includes(name))) throw new RangeError('Unknown style mix');
  return mix;
}
function checkedScore(input) {
  if (typeof input !== 'string' || input.length > inputLimit) throw new RangeError('Score input is too long');
  const {score} = documentPath(input);
  if (score.length > scoreLimit || !scorePath(score))
    throw new RangeError('Submit a compact v19 or later score of at most ' + scoreLimit + ' characters');
  parseTrack(score);
  return score;
}

/** Opening the link addresses one listening session. A plain listening URL has no submit command. */
export function submissionURL(source, {sessionId, requestId = globalThis.crypto.randomUUID(), mix} = {}) {
  const url = new URL(scoreURL(checkedScore(source)));
  url.searchParams.set('submit', '1');
  url.searchParams.set('session', checkedId(sessionId, 'Session ID'));
  url.searchParams.set('id', checkedId(requestId, 'Request ID'));
  if (checkedMix(mix)) url.searchParams.set('mix', mix);
  if (!readSubmission(url)) throw new RangeError('Score cannot be represented by a submission URL');
  return url.href;
}

/** Return a bounded versioned request, or null for an ordinary or malformed link. */
export function readSubmission(input) {
  try {
    if (String(input).length > inputLimit) return null;
    const url = new URL(input, 'https://vapor.town'), q = url.searchParams;
    if (!['https:', 'http:'].includes(url.protocol) || !url.pathname.startsWith('/music/') || q.get('submit') !== '1' ||
        ['submit','session','id','mix'].some(key => q.getAll(key).length > 1)) return null;
    const sessionId = checkedId(q.get('session'), 'Session ID'), requestId = checkedId(q.get('id'), 'Request ID');
    const raw = addressScore(url.pathname, url.hash);
    if (!raw || !scorePath(raw)) return null;
    const score = checkedScore(raw);
    const mix = checkedMix(q.get('mix'));
    return {version: 1, sessionId, requestId, score, ...(mix ? {mix} : {})};
  } catch { return null; }
}

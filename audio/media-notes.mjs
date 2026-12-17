// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {recordingHarmony, withRecordingHarmony} from './media-harmony.mjs';
import {articulation} from '../track/clips.mjs';
import {instrument, lanes} from '../track/catalog.mjs';
import {encodeMidi} from '../track/midi.mjs';
import {noteName, clamp} from '../track/theory.mjs';
import {version} from '../track/parse.mjs';
import {check, compactScore, editablePerformance} from '../check.mjs';

export const patches = new Map([
  ['melody', 'flute'], ['bass', 'fingerbass'], ['guitar', 'clean'], ['piano', 'piano'],
  ['vocals', 'voice'], ['other', 'epiano'], ['drums', 'kit'],
]);

const round = n => Math.round(n * 1e6) / 1e6;

function pulse(notes) {
  // Collapse a strum and keep its strongest attack.
  const attacks = [];
  for (const note of notes) {
    const tick = Math.round(note.start * 100), last = attacks.at(-1);
    if (last && tick - last.tick <= 4) last.weight = Math.max(last.weight, note.velocity);
    else attacks.push({tick, weight: note.velocity});
  }
  const fallback = {bpm: 120, source: 'fallback'};
  if (attacks.length < 4) return fallback;

  // A syncopated part can mark a subdivision without striking each
  // beat. Taper pairs over 16 seconds so a slow drift in tempo doesn't
  // cancel all the evidence from the first bars of a longer recording.
  const span = 1600;
  // At 60 bpm a beat spans 100 ticks. Include a margin for played timing.
  const pairs = new Float64Array(span), accents = new Float64Array(108);
  let energy = 0, accentEnergy = 0;
  for (let i = 0; i < attacks.length; i++) {
    const {tick, weight} = attacks[i], strength = weight / 127;
    energy += strength ** 2;
    accentEnergy += strength ** 6;
    for (let j = i - 1; j >= 0; j--) {
      const d = tick - attacks[j].tick;
      if (d >= span) break;
      const w = strength * attacks[j].weight / 127;
      pairs[d] += w * (1 - d / span);
      if (d < accents.length) accents[d] += w ** 3;
    }
  }
  let best = 0, bpm = 0;
  for (let candidate = 60; candidate <= 200; candidate++) {
    const period = 6000 / candidate;
    // The cosine transform of the interval distribution measures
    // periodicity without assuming a downbeat. Include subdivisions
    // up to sixteenths and give the triplet partial half weight.
    let sum = 0;
    for (let d = 1; d < span; d++) {
      if (!pairs[d]) continue;
      const beat = Math.cos(2 * Math.PI * d / period);
      const eighth = 2 * beat * beat - 1;
      const triplet = beat * (2 * eighth - 1), sixteenth = 2 * eighth * eighth - 1;
      sum += pairs[d] * (beat + eighth + .5 * triplet + sixteenth);
    }
    // Let recurring accents decide between a beat and its subdivision.
    let repeat = 0;
    for (let d = Math.floor(period) - 6; d <= Math.ceil(period) + 6; d++)
      repeat += accents[d] * Math.exp(-.5 * ((d - period) / 2.3) ** 2);
    const weight = Math.exp(-.25 * Math.log2(candidate / 120) ** 2);
    const score = weight * Math.sqrt(Math.max(0, sum) / (4 * energy)) * (.4 + (repeat / accentEnergy) ** 2);
    if (score > best) { best = score; bpm = candidate; }
  }
  return best < .35 ? fallback : {bpm, source: 'estimated'};
}

export function recordingGrid({beats, meter, grid = 4}) {
  if (![2,3,4,6,8].includes(grid)) throw new RangeError('Choose 2, 3, 4, 6, or 8 steps per quarter note');
  if (meter === undefined) {
    const count = beats === undefined ? 4 : beats;
    if (!Number.isInteger(count) || count < 1 || count > 24)
      throw new RangeError('Use 1 to 24 quarter notes per bar');
    return {beats:count, grid};
  }
  if (beats !== undefined) throw new RangeError('Choose either beats or meter');
  if (!Array.isArray(meter) || meter.length !== 2 || !Number.isInteger(meter[0])
      || meter[0] < 1 || meter[0] > 24 || ![2,4,8,16].includes(meter[1]))
    throw new RangeError('Use a meter with 1 to 24 beats and a unit of 2, 4, 8, or 16');
  const count = meter[0] * 4 / meter[1];
  if (!Number.isInteger(count * grid))
    throw new RangeError('Choose a grid that fills a whole bar. Try 4 or 8 steps per beat.');
  return {beats:count, meter:[...meter], grid};
}

function scoreFor(tracks, {bpm, beats, grid, meter = [beats,4]}, warnings, played, harmony, duration) {
  const width = beats * grid;
  const slots = [], declarations = [], assignments = [], sections = [];
  function unavailable(reason) {
    warnings.push('Skipped the score. ' + reason + ' Use --from and --to for a shorter phrase.');
    return null;
  }
  // A reply can start in a bar where the source player waited. Count
  // whole bars of silence too. Allow a frame at the lowest sample rate
  // for rounding the selection edges, including offsets between tracks.
  const fullBars = Math.floor((duration + 1 / 8000) * bpm / (60 * beats));
  let end = fullBars * width, timed = end, merged = 0, clipped = false;
  for (const {id,notes,kind,patch,measured = true} of tracks) {
    const kit = kind === 'drums', voices = [];
    if (kit) declarations.push('drums:' + patch);
    for (const note of notes) {
      const {step, steps, pitch, lane, velocity} = note;
      const shift = played ? Math.round(1000 * (note.start - step * 60 / (bpm * grid))) : 0;
      const offset = clamp(shift, -99, 99);
      if (offset !== shift) clipped = true;
      const stop = step + (kit ? 1 : steps);
      // Each independent release gets its own voice. Chords share a clip only
      // if all the fingers land and lift on the same two grid positions.
      let slot = voices.find(s => kit ? s.lane === lane : s.last === step && s.end === stop);
      if (!slot && !kit) slot = voices.find(s => s.end <= step);
      if (!slot) {
        if (slots.length >= 32) return unavailable('More than 32 voices overlap.');
        const name = kit ? 'drums' : !id ? 'line' + (voices.length + 1) : voices.length ? id + 'v' + (voices.length + 1) : id;
        slot = {id:name, lane, row: []};
        if (!kit) declarations.push(name + ':' + patch + '.gate100.strum0');
        slots.push(slot);
        voices.push(slot);
      }
      assignments.push({note,id:slot.id});
      const row = slot.row;
      if (kit) {
        if (row[step]) merged++;
        // Repeated hits in a cell use the strongest strike. Equal
        // velocities keep the earlier attack because notes are sorted.
        if (slot.last !== step || velocity > slot.velocity) {
          row[step] = played ? articulation({velocity, offset}) + 'x'
            : String(clamp(Math.round(1 + (velocity / 127 - .16) / .105), 1, 9));
          slot.velocity = velocity;
        }
      } else {
        // A short mark lets a finger lift inside a step without adding a voice.
        const short = played && steps === 1 && note.lengthBeats * grid <= .7;
        const token = articulation({velocity, offset, short}) + noteName(pitch);
        row[step] = row[step] ? row[step] + '+' + token : token;
        for (let i = step + 1; i < stop; i++) row[i] = '-';
      }
      slot.last = step;
      slot.end = stop;
      end = Math.max(end, stop);
      if (measured) timed = Math.max(timed, stop);
    }
  }
  if (merged) warnings.push('Several drum hits share a score step. MIDI preserves each hit.');
  if (clipped) warnings.push('The score limits timing shifts to 99 ms. Use a finer --grid or import the MIDI.');
  // A part without a duration can run past the others. Its notes set the
  // length, so only a part with a known length can blame rounding.
  if (fullBars && timed > fullBars * width && Math.abs(duration - fullBars * beats * 60 / bpm) <= 1 / 8000)
    warnings.push('Rounding adds a bar to the score. Use the MIDI to loop the selection.');
  const lines = ['v' + version + '.Take', 'tempo=' + bpm, 'meter=' + meter.join('.'), 'human=0', 'auto=off', ...declarations];
  // Choose a cut between phrases. Cutting through a held note would
  // rearticulate it in the next scene or lose its tail.
  for (let start = 0, scene = 1; start < end; scene++) {
    let count = Math.min(256, Math.ceil((end - start) / width));
    while (count && slots.some(s => s.row[start + count * width] === '-')) count--;
    if (!count) return unavailable('A sustained part crosses every scene cut.');
    for (let bar = 0; bar < count; bar++) sections.push(scene);
    const fields = ['chords:C', 'bars:' + count];
    for (const {id, lane, row} of slots) {
      const bars = [];
      for (let bar = 0; bar < count; bar++) {
        const offset = start + bar * width;
        const values = Array.from({length: width}, (_, j) => row[offset + j] ?? '.');
        bars.push(values.every(v => v === '.') ? '.' : values.join(''));
      }
      if (bars.some(bar => bar !== '.')) fields.push(id + (lane ? '.' + lane : '') + ':' + bars.join(','));
    }
    lines.push('Take' + scene + '=' + fields.join(';'));
    start += count * width;
  }
  const score = withRecordingHarmony(lines.join('/'), harmony);
  const checked = check(score);
  if (checked.warnings.length) return unavailable(checked.warnings[0]);
  if (checked.performance.events.length !== assignments.length - merged)
    return unavailable('The passage exceeds the score limits.');
  if (!compactScore(score) || !editablePerformance(checked.performance))
    warnings.push('Render this score with the CLI. For Studio, select a shorter phrase with --from and --to.');
  for (const {note,id} of assignments) {
    note.part = id;
    note.bar = 1 + Math.floor(note.step / width);
    note.section = sections[note.bar - 1];
  }
  return score;
}

function validate(events,kind,duration) {
  if (!Array.isArray(events) || events.length > 50000)
    throw new RangeError('Use --from and --to to select at most 50,000 notes');
  for (const e of events) {
    if (!Number.isInteger(e?.pitch) || e.pitch < 0 || e.pitch > 127 ||
        !Number.isInteger(e.velocity) || e.velocity < 1 || e.velocity > 127 ||
        !Number.isFinite(e.confidence) || e.confidence < 0 || e.confidence > 1 ||
        !Number.isFinite(e.start) || !Number.isFinite(e.end) ||
        !(e.start >= 0 && e.start < e.end && e.end <= duration + 1e-6) ||
        (kind === 'drums' ? !['k', 's', 'h', 'o'].includes(e.lane) : e.lane !== undefined))
      throw new RangeError('Unexpected note data. Check the recording and analysis tools');
  }
}

function tempoFor(events,{bpm,beats,grid,meter}) {
  const clock = bpm ? {bpm, source: 'given'} : pulse(events);
  const warnings = [];
  if (clock.source === 'fallback') warnings.push('No regular pulse detected. The score uses 120 bpm. Supply --bpm to change it.');
  if (clock.source === 'estimated') warnings.push('Verify the estimated tempo before editing. Supply --bpm to change it.');
  const tempo = {...clock, beats, grid, ...(meter && {meter})};
  return {tempo,warnings};
}

function notation(chosen,tempo,played,duration) {
  const {bpm,grid}=tempo;
  const notes = chosen.map(({pitch, velocity, start, end, confidence, lane, cents}) => {
    const beat = start * bpm / 60, step = Math.round(beat * grid);
    // A timing mark moves both edges, so round the duration separately.
    const steps = played ? Math.round((end - start) * bpm / 60 * grid)
      : Math.round(end * bpm / 60 * grid) - step;
    return {pitch, name: noteName(pitch), velocity, start: round(start), end: round(end),
      beat: round(beat), lengthBeats: round((end - start) * bpm / 60),
      step, steps: Math.max(1, steps), confidence: round(confidence),
      ...(lane && {lane}), ...(Number.isFinite(cents) && {cents})};
  });
  // A late attack can round onto the downbeat beyond a selected loop.
  // A positive timing mark on the last free step keeps the same attack
  // inside the loop. Leave a shared cell or an unrepresentable shift alone.
  const cut = notes.at(-1).step;
  const spacing = 60 / (bpm * grid);
  if (!played || !cut || cut % (tempo.beats * grid) || Math.abs(cut * spacing - duration) > 1 / 8000)
    return notes;
  const group = notes.filter(n => n.step === cut);
  const voices = new Set(group.map(n => n.lane));
  if (notes.some(n => n.step < cut && voices.has(n.lane) && n.step + (n.lane ? 1 : n.steps) >= cut))
    return notes;
  for (const note of group) {
    const shift = Math.round(1000 * (note.start - (cut - 1) * 60 / (bpm * grid)));
    if (note.end > duration + 1e-6 || shift > 99 || shift >= 1000 * spacing) return notes;
  }
  for (const note of group) note.step--;
  return notes;
}

export function transcribe(events, {kind, patch = patches.get(kind), bpm, grid, beats, meter, minimum, duration, timing = 'grid', harmony}) {
  validate(events,kind,duration);
  const chosen = events.filter(e => e.confidence >= minimum).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  if (!chosen.length) throw new RangeError('No notes detected. Check the selection, choose a matching --kind, or lower --min-confidence');
  if (timing !== 'grid' && timing !== 'played') throw new RangeError('Choose --timing grid or played');
  const played = timing === 'played';
  const {tempo,warnings} = tempoFor(chosen,{bpm,beats,grid,meter});
  const notes = notation(chosen,tempo,played,duration);
  const midi = encodeMidi({
    parts: [{id: 'take', name: kind, index: 0, inst: patch, kind: kind === 'drums' ? 'kit' : 'pitched'}],
    events: chosen.map(n => ({part: 0, pitch: n.pitch, vel: n.velocity / 127, t: n.start, d: n.end - n.start})),
  }, tempo.bpm, ...(meter ?? [beats,4]), duration);
  const score = scoreFor([{notes,kind,patch}],tempo,warnings,played,harmony,duration);
  return {tempo, duration, notes, warnings, midi, score, ...(harmony && {harmony})};
}

/** Reconstruct the ensemble from measured attacks, never from a part's
 * rounded score grid. Each stem gets its own MIDI track. Extra voices
 * for overlapping releases only affect how the score is written. */
export function arrangeTranscriptions(inputs, options={}) {
  if (!Array.isArray(inputs) || inputs.length<2 || inputs.length>8)
    throw new RangeError('Choose two to eight transcriptions');
  const {bpm, timing='played'} = options;
  if (bpm !== undefined && (!Number.isFinite(bpm) || bpm<20 || bpm>300))
    throw new RangeError('Use 20 to 300 bpm');
  if (timing !== 'grid' && timing !== 'played') throw new RangeError('Choose grid or played timing');
  const grid=recordingGrid(options);
  const harmony=recordingHarmony(options);
  const parts=[], events=[], counts=new Map();
  let duration = 0;
  const tracks=Array.from(inputs,(input,index)=>{
    if (!input || !patches.has(input.kind) || !Array.isArray(input.notes) || !input.notes.length)
      throw new RangeError('Use a transcription with an instrument and at least one note');
    const {kind, offset=0, notes, patch=patches.get(kind)} = input;
    const inst=typeof patch==='string' && instrument(patch);
    const kit=kind==='drums';
    if (inst?.kind !== (kit ? 'kit' : 'pitched')) throw new RangeError('Choose a matching instrument or kit');
    if (!Number.isFinite(offset) || offset<0 || offset>=600)
      throw new RangeError('Keep all parts within ten minutes of the start');
    if (events.length+notes.length>50000) throw new RangeError('Select at most 50,000 notes in total');
    if (input.duration !== undefined) {
      if (!Number.isFinite(input.duration) || input.duration <= 0 || input.duration + offset > 600 + 1e-6)
        throw new RangeError('Keep each selection within ten minutes of the start');
      duration = Math.max(duration, offset + input.duration);
    }
    validate(notes,kind,Math.min(600-offset, input.duration ?? 600));
    const ordinal=(counts.get(kind) ?? 0)+1;
    counts.set(kind,ordinal);
    if (kit && ordinal>1) throw new RangeError('Use one drum transcription on MIDI channel 10');
    const id=ordinal===1 ? kind : kind+ordinal;
    parts.push({id,name:inst.name,index,inst:inst.id,kind:inst.kind});
    const timed=notes.map(({start,end,pitch,velocity,confidence,lane,cents})=>{
      if (kit && lanes[lane].gm!==pitch) throw new RangeError('Match the MIDI pitch to its drum lane');
      return {part:index,start:start+offset,end:end+offset,pitch,velocity,confidence,lane,cents};
    }).sort((a,b)=>a.start-b.start || a.pitch-b.pitch);
    for (const note of timed) events.push(note);
    return {id,kind,patch:inst.id,offset,notes:timed,measured:input.duration !== undefined};
  });
  events.sort((a,b)=>a.start-b.start || a.pitch-b.pitch);
  const {tempo,warnings}=tempoFor(events,{...grid,bpm});
  const midi=encodeMidi({parts,events:events.map(n=>({
    part:n.part, pitch:n.pitch, vel:n.velocity/127, t:n.start, d:n.end-n.start
  }))},tempo.bpm,...(tempo.meter ?? [tempo.beats,4]),duration);
  const played=timing==='played';
  for (const track of tracks) track.notes=notation(track.notes,tempo,played,duration);
  const score=scoreFor(tracks,tempo,warnings,played,harmony,duration);
  for (const track of tracks) delete track.measured;
  return {tempo,tracks,warnings,midi,score,...(harmony && {harmony})};
}

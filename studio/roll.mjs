// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {readProject} from './project-file.mjs';
import {instrument, lanes} from '../track/catalog.mjs';
import {formatTrack, numberArg} from '../track/parse.mjs';
import {voiceChord} from '../track/theory.mjs';
import {beatAtBar, sceneTime} from '../track/pulse.mjs';
import {articulation, readClip} from '../track/clips.mjs';
import {noteChanges} from './arrangement.mjs';
import {performanceFor, replaceClip, selectedClip} from './core.mjs';

const order = new WeakMap();
const voicings = new WeakMap();
const strokeSources = new WeakMap();
function recordAttack(e, i, end, voicing) {
  order.set(e, i);
  if (voicing) voicings.set(e, voicing);
}
export const editorPerformance = (score) => performanceFor(score, recordAttack);
export const readEditorProject = (raw) => readProject(raw, recordAttack);

export const laneName = (id) => (id === 'h' ? 'Hat' : lanes[id].name);
const names = ['C', 'Cs', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B'];
export const pitchName = (n) => names[n % 12] + (Math.floor(n / 12) - 1);
function pitch(n) {
  if (!Number.isInteger(n) || n < 12 || n > 119) throw new RangeError('Choose a pitch from C0 to B8');
  return pitchName(n);
}

// The parser supplies the original spelling. Replace steps in reverse so
// multi-character pitches never move another step's character offsets.
export function stepsFor(clip) {
  const {frame, bars} = readClip(clip, 'pitched', undefined, true);
  let at = frame?.length ?? 0;
  const steps = [];
  for (const [bar, group] of bars.entries())
    for (const step of group) {
      while (clip[at] === '_' || clip[at] === ',') at++;
      const word = step.hold ? '-' : step.rest ? '.' : step.notes.map((n) => n.written).join('+');
      if (!clip.startsWith(word, at)) throw new RangeError('Write out empty steps as dots before editing');
      steps.push({...step, bar, word, offset: at});
      at += word.length;
    }
  return steps;
}
function replace(clip, steps, changes) {
  let next = clip;
  for (const [i, value] of [...changes].sort(([a], [b]) => b - a)) {
    const step = steps[i];
    next = next.slice(0, step.offset) + value + next.slice(step.offset + step.word.length);
  }
  return next;
}

const playedSize = (step, hand) => hand.length - (step.upstroke?.skip ?? 0);
const finger = (step, i) => step.upstroke?.reverse
  ? step.voicing.hand.length - i : (step.upstroke?.skip ?? 0) + i + 1;

export function roll(p, scope) {
  const s = p.sections[scope.section],
    id = p.parts.find((v) => v.id === scope.part && !v.hidden);
  const clip = selectedClip(p, scope);
  const steps = stepsFor(clip);
  const key = (at) => Math.round(at * 1e6);
  const byBeat = new Map();
  let harmony = 0;
  for (const [i, step] of steps.entries()) {
    const beat = beatAtBar(s, scope.start + step.bar + step.at);
    while (harmony + 1 < s.chords.length && beat >= s.chords[harmony].endBeat - 1e-9) harmony++;
    step.harmony = harmony;
    byBeat.set(key(beat), i);
  }
  const groups = new Map();
  for (const e of p.events) {
    if (e.part !== id.index || e.section !== s.index) continue;
    const index = byBeat.get(key(e.beat));
    if (index === undefined) continue;
    if (!groups.has(index)) groups.set(index, []);
    groups.get(index).push(e);
  }
  const param = name => (s.params[id.id]?.[name] ?? id.params.get(name))?.[0];
  const frame = /^[KRV]/.test(clip) ? clip[0] : (param('frame') ?? instrument(id.inst).frame)?.toUpperCase();
  const strum = !!numberArg(param('strum'), id.family === 'plucked');
  const human = numberArg(param('human'), p.track.human) > 0;
  const notes = [];
  for (const [index, events] of groups) {
    const step = steps[index];
    events.sort((a, b) => order.get(a) - order.get(b));
    const hand = step.notes?.length === 1 && step.notes[0].all;
    if (hand || (frame === 'V' && !step.notes?.some(n => n.all))) {
      const source = events.find(e => voicings.has(e));
      if (source) step.voicing = {...voicings.get(source), events};
    }
    const up = hand && step.notes[0].strum < 0;
    if (up && step.voicing?.hand) {
      // U catches the upper four strings. Its descending delays shorten
      // the gates, and it softens the attack unless the writer set a velocity.
      const size = step.voicing.hand.length;
      const split = step.notes[0].velocity != null && (size === 1 || !strum || !human);
      step.upstroke = {skip: Math.max(0, size - 4), split, reverse: split && strum, wholeOnly: !split && size > 1};
      if (!strokeSources.has(steps)) strokeSources.set(steps, {p, scope, human});
    }
    const intact = step.voicing
      ? !step.voicing.tied && playedSize(step, step.voicing.hand) === events.length
      : !up;
    const mapped =
      step.notes &&
      (!hand || (intact && !step.notes[0].next)) &&
      (hand || (!step.notes.some((n) => n.all) && step.notes.length === events.length)) &&
      (events.length === 1 || events.every((e, i) => order.get(e) === i));
    // Writing the highest pitch first gives every string its original
    // gate. Keep these voice indices through the edit so focus follows it.
    if (step.upstroke?.reverse) events.reverse();
    for (const [voice, event] of events.entries()) {
      // An earlier deletion would shift the remaining attacks or reassign their human timing.
      const shiftsOthers = step.upstroke && (step.upstroke.reverse || human) && voice < events.length - 1;
      const canRemove = !!mapped && !step.upstroke?.wholeOnly && !shiftsOthers;
      notes.push({event, index, step: mapped ? step : null, steps, events, voice, hand, frame, canRemove});
    }
  }
  return notes;
}

function chord(note) {
  const {step, events, frame} = note;
  if (!note.hand) return step.notes.map((n) => n.written);
  const n = step.notes[0];
  if (step.upstroke?.wholeOnly) throw new RangeError('Move or resize the upstroke. Use Clip to change individual strings');
  if (step.upstroke && events.length === 1) return [n.written];
  const prefix = articulation(n);
  // Refer to the remaining fingers by degree so the next chord inherits
  // the same hand. The preview always goes through the outside-note check.
  const shift = n.written.replace(/[^udbs]/g, '');
  return events.map((e, i) => prefix + (frame === 'V' ? shift + finger(step, i) : pitch(e.pitch)));
}

const usesHand = (step, frame) => step.notes?.some(n => n.all || (frame === 'V' && n.degree));
const anticipates = step => step.notes?.some(n => n.next && !n.name);

function position(step, frame) {
  if (frame === 'V' && anticipates(step)) throw new RangeError('Use Clip to change an anticipated chord');
  if (!step.voicing) throw new RangeError('Use Clip to edit the notes before a mixed chord');
  if (step.voicing.tied) throw new RangeError('Use Clip to change a tie across chords');
  return step.voicing;
}

function spellHand(step, {hand, events}) {
  const full = step.notes.length === 1 && step.notes[0].all;
  if (step.notes[0].strum < 0 && (!step.upstroke?.split || step.notes[0].next))
    throw new RangeError('This edit moves a later upstroke. Use Clip to edit both chords');
  if (events.length !== (full ? playedSize(step, hand) : step.notes.length))
    throw new RangeError('Use Clip to edit across a cut chord');
  return events.map((e, i) => articulation(step.notes[full ? 0 : i]) + pitch(e.pitch)).join('+');
}

// One prefix can keep U and its touch if every string moves by the
// same interval. A different inversion needs individual pitches.
function shiftedUpstroke(step, next) {
  if (!step.upstroke || step.notes[0].next) return;
  const {hand, events} = step.voicing;
  if (hand.length !== next.length || events.length !== playedSize(step, hand)) return;
  const delta = hand.at(-1) - next.at(-1);
  if (!Number.isInteger(delta) || hand.some((p, j) => j >= step.upstroke.skip && p - next[j] !== delta)) return;
  const n = step.notes[0];
  return delta ? articulation(n) + transpose(n, delta) + 'U' : step.word;
}

// In K and R only a full chord advances the automatic hand. In V every
// degree in the span shares one position. When the last reference goes,
// spell out each later hand that would move until the positions agree.
function retainVoicings({index, step, steps, hand, frame, voice, events}, changes, action) {
  if (step.upstroke && events.length === 1 && action !== 'delete' && action !== 'move') return;
  if (frame === 'V') {
    if (action === 'delete') {
      if (hand ? events.length > 1 : !step.notes[voice].degree) return;
    } else if (action !== 'move') return;
  } else if (!hand || (frame !== 'K' && frame !== 'R')) return;
  const before = position(step, frame);
  const removed = action === 'delete' || hand ? 1 : step.notes.filter(n => n.degree).length;
  if (frame === 'V' && before.uses > removed) {
    // A pickup between two fingers would choose the next hand first.
    for (let i = index + 1; i < steps.length && steps[i].harmony === step.harmony; i++) {
      if (anticipates(steps[i])) throw new RangeError('Use Clip to change an anticipated chord');
      if (steps[i].voicing?.hand === before.hand) break;
    }
    return;
  }
  let written, next, previous = before.previous;
  for (let i = index + 1; i < steps.length; i++) {
    const later = steps[i];
    if (!usesHand(later, frame)) continue;
    const placement = position(later, frame);
    const {chord, style, count, center, hand: original, held, prior} = placement;
    if (written !== original) {
      next = voiceChord(chord, {style, count, center, previous, avoid: held?.slice(0, prior)});
      if (original.length === next.length && next.every((p, j) => p === original[j])) return;
      written = original;
    }
    const shifted = shiftedUpstroke(later, next);
    if (shifted) {
      if (shifted !== later.word) changes.set(i, shifted);
      previous = next; // U advances the automatic hand even when its pitches match.
    } else changes.set(i, spellHand(later, placement));
  }
}

function transpose(n, delta) {
  const shift = delta + n.alter + 12 * n.octave;
  const octaves = Math.round(shift / 12), alter = shift - octaves * 12;
  return (octaves < 0 ? 'd' : 'u').repeat(Math.abs(octaves)) + (alter < 0 ? 'b' : 's').repeat(Math.abs(alter));
}

// Keep a V degree in the score even when it is the last finger referring
// to this hand. An absolute pitch would drop it from the next voicing.
function retune(note, n, value) {
  const name = pitch(value);
  const single = note.step.upstroke && note.events.length === 1;
  if (!single && (note.frame !== 'V' || n.name)) return name;
  if (note.event.pitch === 0 || note.event.pitch === 127)
    throw new RangeError('Use Clip to tune a note at the MIDI limit');
  return (n.next ? 'n' : '') + transpose(n, value - note.event.pitch) +
    (single ? 'U' : n.degree ?? finger(note.step, note.voice));
}

function checkTouch(action, value) {
  if (action === 'velocity' && value !== null && (!Number.isInteger(value) || value < 1 || value > 127))
    throw new RangeError('Choose a velocity from 1 to 127');
  if (action === 'offset' && (!Number.isInteger(value) || Math.abs(value) > 99))
    throw new RangeError('Move an attack up to 99 ms early or late');
}

// D followed by 1, b1, s1, or -1 reads as a literal pitch. A zero
// timing prefix separates the degree without adding a beat or changing touch.
function separateDownstrokes(steps, changes) {
  const word = i => changes.get(i) ?? steps[i].word;
  const joined = i => i > 0 && steps[i - 1].offset + steps[i - 1].word.length === steps[i].offset;
  for (const start of changes.keys()) {
    for (let i = start; i <= start + 2 && i < steps.length; i++) {
      if (!joined(i) || !/^[bs]?[1-9]/.test(word(i))) continue;
      const prior = word(i - 1);
      const held = prior === '-' && /^[1-9]/.test(word(i)) && joined(i - 1) && word(i - 2).endsWith('D');
      if (prior.endsWith('D') || held) changes.set(i, 'e00' + word(i));
    }
  }
}

// Crossing another attack can reassign human timing or a slide. Play
// those edits through the same selection checks as the staged take.
function preserveUpstroke(note, clip, action, value, crossed, changes) {
  const {step, steps, events, index, voice} = note;
  const {p, scope, human} = strokeSources.get(steps);
  const scene = p.sections[scope.section];
  const reorders = action === 'delete' &&
    (human || note.event.word !== undefined || (!step.upstroke && events.length > 1));
  if (!crossed && !reorders && !/drop|stop/.test(scene.into)
      && !steps.some(s => s.notes?.some(n => n.glide))) return clip;
  const source = formatTrack(p.track);
  const preview = candidate => {
    const next = editorPerformance(replaceClip(source, {...scope, clip: candidate}));
    return {next, notes: roll(next, scope)};
  };
  const target = action === 'move' ? index + value : index;
  let take = preview(clip);
  if (action === 'move' && step.upstroke) {
    const moved = take.notes.find(n => n.index === target);
    const shifted = moved?.step?.upstroke && shiftedUpstroke(step, moved.step.voicing.hand);
    if (shifted && shifted !== step.word) {
      clip = replace(clip, moved.steps, new Map([[target, shifted]]));
      take = preview(clip);
    }
  }
  const {next, notes} = take;
  const changed = (a, b) => a.length !== b.length || noteChanges(a, b, true).removed.length;
  if (!step.upstroke && ![...changes.keys()].some(i => steps[i].upstroke)) {
    const before = steps.flatMap(s => s.upstroke ? s.voicing.events : []);
    const after = notes.filter(n => steps[n.index]?.upstroke).map(n => n.event);
    if (changed(before, after))
      throw new RangeError('This edit changes another upstroke. Use Clip to edit the phrase');
    return clip;
  }
  const group = notes.filter(n => n.index === target);
  const whole = action === 'move' || action === 'length';
  // A timing mark can change the sweep itself. Measure each attack
  // against the swung beat, except where playback clipped it at zero.
  const delay = e => e.t - sceneTime(e.beat - scene.startBeat, scene, p.track);
  const movedVoice = ({event}, i) => {
    const old = events[i];
    return event.pitch !== old.pitch || event.glideFrom !== old.glideFrom || event.word !== old.word ||
      event.short !== old.short ||
      (event.t > 0 && old.t > 0 && Math.abs(delay(event) - delay(old)) > 1e-9);
  };
  if (group.length !== events.length - Number(action === 'delete') || group.some(n => !n.step)
      || (whole && group.some(movedVoice)))
    throw new RangeError('This changes the upstroke. Use Clip to edit the chord');
  const others = (take, skip) => take.events.filter(e =>
    e.part === note.event.part && e.section === note.event.section && !skip.includes(e));
  const before = others(p, whole ? events : [note.event]);
  const after = others(next, whole ? group.map(n => n.event) : action === 'delete' ? [] : [group[voice].event]);
  if (changed(before, after))
    throw new RangeError('This upstroke edit changes another note. Use Clip to edit the phrase');
  return clip;
}

export function stepEdit(clip, note, action, value) {
  const {index, step, steps, voice, events} = note;
  if (!step) throw new RangeError('Use Clip to change a tie across chords');
  if (action === 'delete' && step.upstroke && !note.canRemove)
    throw new RangeError('Removing this string changes the upstroke. Use Clip to edit the chord');
  if (action === 'velocity' && value === null && step.upstroke?.split && events.length > 1)
    throw new RangeError('Choose a velocity from 1 to 127. Use Clip to reset the upstroke');
  const changes = new Map();
  let crossed = false;
  let end = index;
  while (steps[end + 1]?.hold) end++;
  if (action === 'delete' && events.length === 1) {
    for (let i = index; i <= end; i++) changes.set(i, '.');
  } else if (['pitch', 'delete', 'velocity', 'offset'].includes(action)) {
    const words = chord(note);
    if (action === 'delete') words.splice(voice, 1);
    else {
      const n = step.notes[note.hand ? 0 : voice];
      if (action === 'pitch') words[voice] = articulation(n) + retune(note, n, value);
      else {
        checkTouch(action, value);
        const next = action === 'velocity'
          ? {...n, velocity: value, accent: false, ghost: false} : {...n, offset: value};
        const word = words[voice].replace(/^(?:v\d{3}|[el]\d\d|[udbsagpnq])*/, s => s.replace(/v\d{3}|[el]\d\d|[agpq]/g, ''));
        words[voice] = articulation(next) + word;
      }
    }
    changes.set(index, words.join('+'));
  } else if (action === 'length') {
    if (value === 1 && steps[end + 1]?.rest) changes.set(end + 1, '-');
    else if (value === -1 && end > index) changes.set(end, '.');
    else throw new RangeError('There is no room to resize this step');
  } else if (action === 'move') {
    if (!Number.isInteger(value) || index + value < 0 || end + value >= steps.length)
      throw new RangeError('Keep this note inside the selection');
    for (let i = index; i <= end; i++) changes.set(i, '.');
    for (let i = index; i <= end; i++) {
      const dest = i + value;
      if ((dest < index || dest > end) && !steps[dest].rest) throw new RangeError('Move to an empty step');
      changes.set(dest, steps[i].word);
    }
    // Crossing another hand or chord can retune both the dragged chord
    // and the ones it used to lead into. A local nudge keeps its shorthand.
    const voiced = step.voicing || (note.frame === 'V' && usesHand(step, note.frame));
    if (voiced || strokeSources.has(steps)) {
      const target = index + value;
      const passed = steps.slice(Math.min(index, target) + 1, Math.max(index, target));
      crossed = steps[target].bar !== step.bar || steps[target].harmony !== step.harmony || passed.some(s => s.notes);
      if (voiced && (!step.upstroke || step.upstroke.split) &&
          (steps[target].harmony !== step.harmony || passed.some(s => usesHand(s, note.frame)))) {
        changes.set(target, spellHand(step, position(step, note.frame)));
        retainVoicings(note, changes, action);
      }
    }
  } else throw new RangeError('Choose a note action');
  if (step.upstroke && (action === 'move' || action === 'length')) {
    const target = action === 'move' ? index + value : index;
    if (note.frame === 'V' && steps[target].harmony !== steps[end + value].harmony)
      throw new RangeError('Use Clip to tie an upstroke across chords');
    if (steps[end + value + 1]?.hold && !changes.has(end + value + 1))
      throw new RangeError('Use Clip to join the upstroke to a hold');
  }
  if (action !== 'length' && action !== 'move') retainVoicings(note, changes, action);
  separateDownstrokes(steps, changes);
  const next = replace(clip, steps, changes);
  return strokeSources.has(steps) ? preserveUpstroke(note, next, action, value, crossed, changes) : next;
}

export function insertAt(clip, position, n) {
  const bar = Math.floor(position);
  const frame = /^[KRV]/.test(clip) ? clip[0] : '';
  const bars = clip.slice(frame.length).split(',');
  if (bars[bar] === '.') bars[bar] = '.'.repeat(16);
  const text = frame + bars.join(',');
  const steps = stepsFor(text);
  const i = steps.findIndex((s) => s.bar === bar && s.at <= position - bar && position - bar < s.at + s.span);
  if (!steps[i]?.rest) throw new RangeError('Choose an empty step to add a note');
  return replace(text, steps, new Map([[i, pitch(n)]]));
}

export function drumSteps(clip) {
  return clip.split(',').map((bar) => {
    const text = bar === '.' ? '.'.repeat(16) : bar;
    let at = 0;
    return readClip(text, 'drum', undefined, true).bars[0].map((step) => {
      while (text[at] === '_') at++;
      const word = step.written;
      if (!word || !text.startsWith(word, at)) throw new RangeError('Write out empty drum steps as dots before editing');
      const offset = at;
      at += word.length;
      return {word, offset, at: step.at, rest: !!step.rest, span: step.span, touch: step};
    });
  });
}

export function hitEdit(clip, bar, at, action, delta) {
  const bars = clip.split(',');
  const steps = drumSteps(clip)[bar];
  if (!steps?.[at]) throw new RangeError('Choose a step in the drum lane');
  const {word, rest, touch} = steps[at];
  const hit = word.at(-1);
  const changes = new Map();
  if (action === 'toggle') changes.set(at, rest ? 'x' : '.');
  else if (action === 'accent' && (touch.roll || touch.flam)) {
    // X and o replace a roll with one stroke. Their velocities preserve its rhythm.
    const velocity = touch.velocity === 127 ? 46 : touch.velocity === 46 ? null : 127;
    changes.set(at, articulation({offset: touch.offset, velocity}) + hit);
  } else if (action === 'accent') {
    const symbol = hit === 'x' ? 'X' : hit === 'X' ? 'o' : 'x';
    changes.set(at, articulation({offset: touch.offset}) + symbol);
  } else if (action === 'move') {
    if (rest || !steps[at + delta]?.rest) throw new RangeError('Move a hit to an empty step in this bar');
    changes.set(at, '.');
    changes.set(at + delta, word);
  } else if (action === 'velocity' || action === 'offset') {
    if (rest) throw new RangeError('Choose a hit to adjust');
    checkTouch(action, delta);
    const symbol = action === 'velocity' && delta != null && !'rtf'.includes(hit) ? 'x' : hit;
    changes.set(at, articulation({...touch, [action]: delta}) + symbol);
  } else throw new RangeError('Choose a drum action');
  bars[bar] = replace(bars[bar] === '.' ? '.'.repeat(16) : bars[bar], steps, changes);
  return bars.join(',');
}

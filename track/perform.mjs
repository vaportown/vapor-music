// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseChord, parseKey, degreeSemitones, chordDegreeSemitones, voiceChord, pitchClass, mod, clamp,
  displayChord, keyLabel, prefersFlats} from './theory.mjs';
import {resolveScene, numberArg, sceneMeter, sceneWords, sceneParameter} from './parse.mjs';
import {instrument as lookup, lane as laneId, lanes} from './catalog.mjs';
import {readClip, readChords, splitBars} from './clips.mjs';
import {expandIdiom, idiomFrame} from './idioms.mjs';
import {table} from './table.mjs';
import {performPedals} from './pedal.mjs';
import {sceneTime, readRubato} from './pulse.mjs';

// Performing turns the written score into sounding notes: it follows the form,
// reads each clip against the key and the chord of the moment, voice-leads
// the chord parts, swings and loosens the timing, and shapes the dynamics.
// The same track and seed always perform the same notes.

function hash(...keys) {
  let state = 0x811c9dc5;
  for (const key of keys) {
    for (const c of String(key)) state = Math.imul(state ^ c.charCodeAt(0), 16777619) >>> 0;
    state = Math.imul(state ^ 255, 16777619) >>> 0;
  }
  return state;
}
function random(...keys) {
  const seed = hash(...keys);
  let state = seed;
  return after => {
    // Each attack consumes two draws, one for timing and one for touch.
    // Seek directly so a large count never causes a loop.
    if (after !== undefined) state = (seed + Math.imul(2 * after, 0x6d2b79f5)) >>> 0;
    let t = (state = (state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const nearest = (pc, target) => target + mod(pc - target + 6, 12) - 6;

// How each family voices a chord when the part does not say.
const voicingDefaults = {
  keys: ['close', 4], plucked: ['full', 5], pad: ['open', 4], pluck: ['close', 4], voice: ['open', 4],
  bowed: ['open', 4], brass: ['close', 3], lead: ['open', 4], mallets: ['close', 3], winds: ['close', 3], bass: ['power', 2]
};

/**
 * How much one link may ask for. A score past a limit is cut there with a warning, so that no
 * address, however it was written, can hold a browser for minutes or exhaust its memory.
 */
export const limits = Object.freeze({seconds: 1800, notes: 120000, held: 96, scenes: 1000});

// A live edit keeps the outgoing and incoming performances in memory together.
export const editLimits = Object.freeze({seconds: 240, notes: 20000, scenes: 128});

// A timing mark names a one-based bar in an occurrence and the number of
// preceding attacks in the original clip. Drum lanes have independent streams.
export function readTiming(values, kit) {
  const marks = new Map();
  for (const value of values) {
    const parsed = /^(?:([a-z]+)\.)?([1-9]\d{0,2})\.(0|[1-9]\d{0,5})$/.exec(value);
    if (!parsed) return null;
    const lane = parsed[1], bar = Number(parsed[2]), after = Number(parsed[3]);
    if ((kit ? !lane || laneId(lane) !== lane : lane) || bar < 2 || bar > 256 || after > limits.notes) return null;
    if (!marks.has(lane)) marks.set(lane, []);
    const list = marks.get(lane);
    if (list.at(-1)?.bar >= bar) return null;
    list.push({bar, after});
  }
  return marks;
}

function paramMap(params) {
  const map = new Map();
  for (const p of params) map.set(p.name, p.args);
  return map;
}

/** Words on a part (or in a scene, as `part.word:value`) that change how it is played rather than how it sounds. */
export const performWords = table({
  words: 'lyric labels for local takes, one per attack. The browser plays guide notes',
  pedal: 'piano or upright damper pedal. Divide a bar with digits from 0 (up) to 9 (down), as in pedal=9990,9900',
  human: 'variation in timing and touch, 0–100 (0 follows the grid, default follows the track)',
  vel: 'how hard it plays, percent (100)',
  oct: 'shift by octaves: oct1, oct-1',
  reg: 'the MIDI pitch its register centres on (60 is middle C)',
  gate: 'how much of each written note is held, percent; gate0 lets notes ring',
  vo: 'voice chords with close, open, shell, rootless, quartal, power, triad, full, cluster, or guitar (one to six adjacent strings)',
  n: 'how many notes a chord voicing has, 1–8',
  strum: 'milliseconds between the notes of a strummed chord',
  lag: 'play this many milliseconds late (negative: early)',
  frame: 'what digits mean: k = degrees of the key, r = degrees above the chord root, v = notes of the voiced chord'
});

/** The parts of a track with their catalog entries. Unknown instruments fall back to a piano and warn. */
export function seatParts(track, warn = () => {}) {
  return track.parts.map((part, index) => {
    let entry = lookup(part.inst);
    if (!entry) { warn('Unknown instrument “' + part.inst + '” for ' + part.id + '; a piano plays instead', {instrumentOf: part.id}); entry = lookup('piano'); }
    return {index, id: part.id, inst: entry.id, entry, params: paramMap(part.params)};
  });
}

function layout(track, parts, warn) {
  const sections = [];
  let seconds = 0, beats = 0, barNumber = 0;
  let cut = false;
  track.form.slice(0, limits.scenes).forEach((name, index) => {
    if (cut) return;
    const fields = resolveScene(track, name);
    // `.` on a scene word hands it back to the track: its key, its tempo, full energy, no transition.
    const word = w => { const value = fields.get(w)?.value; return value === '.' ? undefined : value; };
    let key = track.key, tempo = track.tempo;
    try { if (word('key')) key = parseKey(word('key')); } catch (error) { warn(error.message, {field: fields.get('key')}); }
    if (word('tempo')) {
      const value = Number(word('tempo'));
      if (value >= 20 && value <= 300) tempo = value; else warn('Scene ' + name + ' has an unusable tempo', {field: fields.get('tempo')});
    }
    let meter = track.meter;
    try { meter = sceneMeter(track, fields); }
    catch (error) { warn('Scene ' + name + ': ' + error.message, {field: fields.get('bars.meter')}); }
    const bq = meter[0] * 4 / meter[1];
    const timing = word('tempo.rubato');
    const rubato = timing === undefined ? null : readRubato(timing, meter, tempo);
    if (timing !== undefined && !rubato)
      warn('Scene ' + name + ': tempo.rubato needs a millisecond offset for every beat after the downbeat, up to 120 ms or one sixth of a beat', {field: fields.get('tempo.rubato')});
    // Sort this scene's fields by part. A whole-part clip resets lanes written before it.
    const clips = new Map(parts.map(p => [p.id, {clip: null, lanes: new Map(), params: new Map()}]));
    for (const field of fields.values()) {
      if (field.sub === null && sceneWords.includes(field.target)) continue;
      if (field.target === 'tempo' && field.sub === 'rubato') continue;
      if (field.target === 'bars' && field.sub === 'meter') continue;
      const seat = clips.get(field.target);
      if (!seat) { warn('Scene ' + name + ' writes for a part that has no seat: ' + field.target, {field}); continue; }
      const part = parts.find(p => p.id === field.target);
      if (field.sub === null) seat.clip = field.value;
      else if (part.entry.kind === 'kit' && laneId(field.sub)) seat.lanes.set(laneId(field.sub), field.value);
      else {
        const key = sceneParameter(field.sub,part.entry.kind === 'kit');
        if (field.value === '.') seat.params.delete(key);
        else seat.params.set(key,field.value.split('_'));
      }
    }
    const chordBars = word('chords') ? readChords(word('chords')) : null;
    let bars = Number(word('bars'));
    if (word('bars') !== undefined && !(Number.isInteger(bars) && bars >= 1 && bars <= 256)) warn('Scene ' + name + ': bars is a whole number from 1 to 256', {field: fields.get('bars')});
    if (!(Number.isInteger(bars) && bars >= 1 && bars <= 256)) {
      bars = chordBars?.length ?? 0;
      if (!bars) for (const seat of clips.values()) {
        for (const text of [seat.clip, ...seat.lanes.values()]) if (text && !text.startsWith('~'))
          bars = Math.max(bars, splitBars(text).length);
      }
      bars ||= 4;
    }
    // Chord spans in beats from the scene start. `-` and an absent line keep sounding what came before.
    const spans = [];
    const home = parseChord(key.steps.includes(3) && !key.steps.includes(4) ? 'i' : 'I', key);
    for (let bar = 0; bar < bars; bar++) {
      const slots = chordBars ? chordBars[bar % chordBars.length] : [{symbol: '-', at: 0, span: 1}];
      for (const slot of slots) {
        const start = (bar + slot.at) * bq, end = start + slot.span * bq;
        if (slot.symbol === '-') {
          if (spans.length) spans.at(-1).end = end;
          else spans.push({start, end, chord: home});
          continue;
        }
        let chord;
        try { chord = parseChord(slot.symbol, key); }
        catch (error) { warn(error.message, {field: fields.get('chords')}); chord = spans.at(-1)?.chord ?? home; }
        spans.push({start, end, chord});
      }
    }
    // The piece ends at the limit: the scene that crosses it keeps the bars that fit.
    const barSeconds = bq * 60 / tempo;
    if (seconds + bars * barSeconds > limits.seconds) {
      bars = Math.floor((limits.seconds - seconds) / barSeconds + 1e-9);
      cut = true;
      warn('The piece is cut at ' + limits.seconds / 60 + ' minutes');
      if (bars < 1) return;
      for (let i = spans.length - 1; i >= 0; i--) { if (spans[i].start >= bars * bq) spans.splice(i, 1); else spans[i].end = Math.min(spans[i].end, bars * bq); }
    }
    const length = bars * bq * 60 / tempo;
    sections.push({index, name, key, tempo, meter, rubato, bars, bq, start: seconds, end: seconds + length, startBeat: beats,
      startBar: barNumber, spans, clips, into: word('into') ?? null, energy: numberArg(word('energy'), null)});
    seconds += length; beats += bars * bq; barNumber += bars;
  });
  if (track.form.length > limits.scenes) warn('The form is cut at ' + limits.scenes + ' scenes');
  return sections;
}

/** The words a scene's `into:` understands, joined with dots: `into:build.drop`. */
export const transitionWords = table({
  chop: 'repeat the start of the final beat across the mix. chop4 gives four cuts, chop6 gives six',
  brake: 'slow the whole mix to a stop across the last beat',
  cut: 'mute the last half beat, including tails',
  crash: 'a crash cymbal on the next downbeat',
  fill: 'a drum fill across the last two beats, landing on a crash',
  build: 'a snare roll that doubles in speed under a riser; build2 or build4 for more bars',
  rise: 'a noise riser and reverse cymbal across the last bar',
  drop: 'end the written notes one beat early and add an impact on the downbeat',
  stop: 'end the written notes one beat early and let the effects ring',
  fall: 'a downward sweep out of the next downbeat',
  fade: 'the scene fades to silence; an ending'
});

// Transitions are added after the notes are written. Cymbals, risers and impacts play on a
// hidden kit so they exist even in a score with no drums; fills use the scene's own kit.
function transitions(track, sections, parts, events, warn) {
  if (!sections.some(sec => sec.into)) return;
  let fx = null;
  const effects = () => {
    if (!fx) {
      const entry = lookup('k909');
      fx = {index: parts.length, id: 'fx', inst: entry.id, entry: {...entry, name: 'Transitions'}, params: new Map([['rev', ['35']], ['vol', ['-3']]]), hidden: true};
      parts.push(fx);
    }
    return fx.index;
  };
  sections.forEach((sec, s) => {
    if (!sec.into) return;
    const beat = 60 / sec.tempo, bar = sec.bq * beat, r = random(track.seed, s, 'into');
    const kit = parts.find(p => p.entry.kind === 'kit' && !p.hidden && (sec.clips.get(p.id)?.clip || sec.clips.get(p.id)?.lanes.size));
    const hit = (part, lane, t, vel, d = .2) => {
      if (events.length >= limits.notes) { warn('The piece is cut at ' + limits.notes + ' notes'); return; }
      events.push({t: Math.max(0, t), d: Math.min(limits.held, d), beat: sec.startBeat + (t - sec.start) / beat, lane, pitch: lanes[lane].gm, vel, part, section: s});
    };
    // Silence a window: drop the notes that start inside it and cut the ones still sounding.
    const clear = (from, keep = () => false) => {
      for (let i = events.length - 1; i >= 0; i--) {
        const e = events[i];
        if (e.section !== s || keep(e)) continue;
        if (e.t >= from - 1e-6) events.splice(i, 1);
        else if (e.ring || e.t + e.d > from) { e.d = Math.max(.02, from - e.t); e.ring = false; }   // a ringing note rings until here, then is damped
      }
    };
    for (const word of sec.into.split('.')) {
      const match = /^([a-z]+)(\d*)$/.exec(word), name = match ? match[1] : word, count = match?.[2] ? Number(match[2]) : 1;
      if (name === 'crash') hit(kit?.index ?? effects(), 'cr', sec.end, .8, 2);
      else if (name === 'fill') {
        if (!kit) { hit(effects(), 'rev', sec.end - 2 * beat, .7, 2 * beat); continue; }
        const from = sec.end - 2 * beat;
        clear(from, e => e.part !== kit.index || e.lane === 'k');
        const shapes = [['s', 's', 's', 's', 'ht', 'ht', 'mt', 'lt'], ['s', '', 's', 's', '', 's', 'ht', 'lt'], ['ht', 'ht', 'mt', 'mt', 'lt', 'lt', 's', 's'],
          ['s', '', '', 's', '', 's', 's', 's']];
        const shape = shapes[Math.floor(r() * shapes.length)];
        shape.forEach((lane, i) => { if (lane) hit(kit.index, lane, from + i * beat / 4 + (r() - .5) * .006, .5 + .45 * i / 7 + (i % 2 ? -.06 : 0), beat / 4); });
        hit(kit.index, 'cr', sec.end, .82, 2);
      } else if (name === 'build') {
        const bars = clamp(count, 1, Math.min(8, sec.bars)), from = sec.end - bars * bar, part = kit?.index ?? effects();
        if (kit) clear(from, e => e.part !== kit.index || e.lane === 'k' || e.lane === 'h');
        // Eighths, then sixteenths, then thirty-seconds in the last beat, getting louder throughout.
        for (let t = from; t < sec.end - 1e-6;) {
          const x = (t - from) / (sec.end - from), step = x < .5 ? beat / 2 : sec.end - t > beat + 1e-6 ? beat / 4 : beat / 8;
          hit(part, 's', t, .3 + .65 * x * x, step);
          t += step;
        }
        hit(effects(), 'rise', from, .7, sec.end - from);
        hit(part, 'cr', sec.end, .85, 2);
      } else if (name === 'rise') {
        const length = Math.min(sec.end - sec.start, clamp(count, 1, 8) * bar);
        hit(effects(), 'rise', sec.end - length, .7, length);
        hit(effects(), 'rev', sec.end - Math.min(length, 2 * beat), .7, Math.min(length, 2 * beat));
      } else if (name === 'drop' || name === 'stop') {
        clear(sec.end - beat);
        if (name === 'drop') { hit(effects(), 'imp', sec.end, .9, 2); hit(kit?.index ?? effects(), 'cr', sec.end, .8, 2); }
      } else if (name === 'fall') hit(effects(), 'fall', sec.end, .7, Math.min(bar, 2.5));
    }
  });
}

export function perform(track, options) {
  const warnings = [...track.warnings];
  const warn = (message, where) => {
    if (!warnings.includes(message)) { warnings.push(message); options?.onWarning?.(message, where); }
  };
  const parts = seatParts(track, warn);
  const sections = layout(track, parts, warn);
  const events = [];
  const state = parts.map(() => ({hand: null}));
  let full = false;

  sections.forEach((section, s) => {
    if (full) return;
    const {bq, tempo, meter, spans} = section, beat = 60 / tempo;
    const seconds = at => sceneTime(at, section, track);
    const spanAt = at => spans.find(span => at >= span.start - 1e-9 && at < span.end - 1e-9) ?? spans.at(-1);
    const nextChord = span => spans[spans.indexOf(span) + 1]?.chord ?? sections[s + 1]?.spans[0]?.chord ?? span.chord;
    const energy = section.energy === null ? 1 : clamp(.55 + .45 * section.energy / 100, .3, 1.1);

    const bassPlays = parts.some(p => p.entry.role === 'bass' && section.clips.get(p.id).clip);
    const heldIn = new Map();   // chord span → pitches voiced by chord parts so far
    for (const part of parts) {
      const seat = section.clips.get(part.id);
      const params = new Map([...part.params, ...seat.params]);
      const number = (name, fallback) => numberArg(params.get(name)?.[0], fallback);
      const level = clamp(number('vel', 100) / 100, .1, 1.5) * energy;
      const lag = number('lag', 0) / 1000;
      const loose = clamp(number('human', track.human), 0, 100) / 100;
      const marks = seat.params.has('timing') && readTiming(seat.params.get('timing'), part.entry.kind === 'kit');
      if (marks === null) warn('Invalid timing marks (' + section.name + ', ' + part.id + ')');
      if (marks) for (const list of marks.values()) list.reverse();
      const push = (event, r, tight = 1) => {
        let after;
        if (marks) {
          const list = marks.get(event.lane);
          const bar = 1 + (event.beat - section.startBeat) / bq;
          while (list?.length && list.at(-1).bar <= bar + 1e-9) after = list.pop().after;
        }
        const jitter = (r(after) - .5) * .022 * loose * tight;
        event.t = Math.max(0, event.t + lag + jitter + (options?.writtenTiming ? 0 : (event.offset ?? 0) / 1000));
        event.vel = clamp(event.vel * level * (1 + (r() - .5) * .16 * loose), event.velocity == null ? .02 : 1 / 127, 1);
        event.part = part.index; event.section = s;
        if (event.d > limits.held) { event.d = limits.held; event.ring = false; warn('A note held longer than ' + limits.held + ' seconds is cut there (' + section.name + ', ' + part.id + ')'); }
        if (events.length >= limits.notes) full = true; else events.push(event);
      };

      if (part.entry.kind === 'kit') {
        let laneClips = seat.lanes;
        if (seat.clip) {
          const say = message => warn(message + ' (' + section.name + ', ' + part.id + ')', {scene: section.name, clip: part.id});
          const base = seat.clip.startsWith('~') ? expandIdiom(seat.clip.slice(1), 'kit', say) : {k: seat.clip};
          laneClips = new Map([...Object.entries(base ?? {}), ...seat.lanes]);
        }
        for (const [id, text] of laneClips) {
          if (!text) continue;
          const clip = readClip(text, 'drum', message => warn(message + ' (' + section.name + ', ' + part.id + '.' + id + ')')), r = random(track.seed, s, part.id, id);
          // The kick keeps the grid; hats and ghosts carry the looseness.
          const tight = id === 'k' ? .25 : id === 's' || id === 'c' ? .6 : 1;
          for (let bar = 0; bar < section.bars && !full; bar++) for (const step of clip.bars[bar % clip.bars.length]) {
            if (step.rest) continue;
            const at = (bar + step.at) * bq, t = seconds(at), span = seconds(at + step.span * bq) - t;
            const accent = step.at === 0 ? .04 : 0;
            const hits = step.roll ?? 1;
            const strike = step.velocity == null ? step.level + accent : step.velocity / 127;
            for (let i = 0; i < hits; i++) {
              const event = {t: t + i * span / hits, d: span / hits, beat: section.startBeat + at,
                lane: id, pitch: lanes[id].gm, vel: strike * (hits > 1 ? .62 + .38 * (i + 1) / hits : 1)};
              if (step.velocity != null) event.velocity = step.velocity;
              if (step.offset) event.offset = step.offset;
              push(event, r, tight);
            }
            if (step.flam) {
              const event = {t: t - .028, d: .028, beat: section.startBeat + at, lane: id, pitch: lanes[id].gm,
                vel: (step.velocity == null ? step.level : strike) * .5};
              if (step.velocity != null) event.velocity = step.velocity;
              if (step.offset) event.offset = step.offset;
              push(event, r, tight);
            }
          }
        }
        continue;
      }

      let text = seat.clip;
      if (!text) continue;
      const say = message => warn(message + ' (' + section.name + ', ' + part.id + ')', {scene: section.name, clip: part.id});
      if (text.startsWith('~')) text = expandIdiom(text.slice(1), idiomFrame(part.entry), say);
      if (!text) continue;
      const clip = readClip(text, 'pitched', say), r = random(track.seed, s, part.id);
      const frame = part.entry.kind === 'field' ? 'F' : clip.frame ?? params.get('frame')?.[0]?.toUpperCase() ?? part.entry.frame;
      const center = clamp(number('reg', part.entry.center ?? 60), 12, 108) + 12 * clamp(Math.round(number('oct', 0)), -4, 4);
      const [defaultStyle, defaultCount] = voicingDefaults[part.entry.family] ?? ['close', 4];
      // With a bass underneath, a keyboard leaves the root to it and plays thirds, sevenths and colours.
      const rootless = part.entry.family === 'keys' && bassPlays && part.entry.frame === 'V';
      const style = params.get('vo')?.[0] ?? (rootless ? 'rootless' : defaultStyle), count = clamp(number('n', defaultCount), 1, 8);
      // gate0 lets notes ring unless the player marks a short stroke.
      const gate = !params.has('gate') ? part.entry.gate : number('gate', 100) <= 0 ? 0 : clamp(number('gate', 100) / 100, .05, 1);
      const strumTime = number('strum', part.entry.family === 'plucked' ? 22 : 0) / 1000;
      const memory = state[part.index];
      const hands = new Map();
      const positions = frame === 'V' && options?.onAttack ? new Map() : null;
      const handFor = span => {
        if (!hands.has(span)) {
          // Voice around what the band's other chord parts already hold in this chord.
          const held = heldIn.get(span), previous = memory.hand;
          memory.hand = voiceChord(span.chord, {style, count, center, previous, avoid: held?.length ? held : null});
          hands.set(span, memory.hand);
          // Record the prefix held by earlier parts without copying it on each strike.
          positions?.set(span, {chord: span.chord, style, count, center, previous, hand: memory.hand,
            held, prior: held?.length, uses: 0});
          if (held) held.push(...memory.hand); else heldIn.set(span, [...memory.hand]);
        }
        if (positions) positions.get(span).uses++;
        return hands.get(span);
      };
      // An early finger and an early full chord use the same hand.
      // Within this scene, save that voicing for the following span.
      const voicedHand = (span, early) => {
        if (!early) return handFor(span);
        const next = spans[spans.indexOf(span) + 1];
        memory.hand = next ? handFor(next)
          : voiceChord(nextChord(span), {style, count, center, previous: memory.hand});
        return memory.hand;
      };
      const pitchOf = (note, span) => {
        if (note.name) return 12 * (note.register + 1) + pitchClass(note.name) + note.alter + 12 * note.octave;
        if (frame === 'F') return 60;
        const shift = note.alter + 12 * note.octave;
        if (frame === 'K') return nearest(section.key.tonic, center - 4) + degreeSemitones(section.key.steps, note.degree) + shift;
        if (frame === 'R') {
          const chord = note.next ? nextChord(span) : span.chord;
          if (part.entry.role === 'bass' && note.degree === 1) return nearest(chord.bass, center - 3) + shift;
          return nearest(chord.root, center - 3) + chordDegreeSemitones(chord, note.degree) + shift;
        }
        const hand = voicedHand(span, note.next), finger = note.degree - 1;
        return hand[mod(finger, hand.length)] + 12 * Math.floor(finger / hand.length) + shift;
      };
      const words = part.inst === 'emma' ? (params.get('words')?.[0] || 'oh').split(',') : null;
      let syllable = 0, currentWord;
      let open = [], last = null;
      const strike = (pitch, at, step, note, order, size, span) => {
        const t = seconds(at), strum = note.strum ?? (strumTime && size > 1 ? 1 : 0);
        const delay = strum ? strumTime * (strum > 0 ? order : size - 1 - order) : 0;
        const onBeat = Math.abs(at / (bq / meter[0]) - Math.round(at / (bq / meter[0]))) < 1e-6;
        let vel = note.accent ? .93 : note.ghost ? .4 : .7;
        vel += at % bq < 1e-6 ? .04 : onBeat ? .015 : -.01;
        if (size > 1) vel *= order === size - 1 ? 1.03 : .94;
        if (note.strum < 0) vel *= .88;
        // A written velocity replaces the implicit beat accent and
        // chord weighting. Part and scene dynamics still scale it.
        if (note.velocity != null) vel = note.velocity / 127;
        const event = {t: t + delay, d: 0, beat: section.startBeat + at, pitch: clamp(Math.round(pitch), 0, 127), vel,
          end: at + step.span * bq, span, note, ring: gate === 0 && !note.short, short: note.short};
        if (options?.onAttack) event.order = order;
        if (positions && !note.name && !note.next) event.voicing = positions.get(span);
        if (words) event.word = currentWord;
        if (note.glide && last) {
          event.glideFrom = last.pitch;
          // A rest keeps the pitch memory. Only adjacent fingers connect.
          if (last.sounding && !last.short && !last.ring && Math.abs(last.end - at) < 1e-7) {
            event.connect = last.sounding;
            last.sounding = null;
          }
        }
        return event;
      };
      const close = (list, at) => {
        for (const event of list) {
          const written = seconds(Math.min(at, event.end)) - event.t;
          event.d = Math.max(.03, written * (event.short ? .45 : event.ring ? 1 : gate));
          // What sounds, without the writing state (built by hand: a rest pattern is slow here, on every note).
          const sounding = {t: event.t, d: event.d, beat: event.beat, pitch: event.pitch, vel: event.vel, ring: event.ring};
          // A written q chooses the tabla stroke. A gate or a later stop changes only its release.
          if (event.short && part.inst === 'tabla') sounding.short = true;
          if (event.note.velocity != null) sounding.velocity = event.note.velocity;
          if (event.note.offset) sounding.offset = event.note.offset;
          if (event.word !== undefined) sounding.word = event.word;
          if (event.glideFrom !== undefined) sounding.glideFrom = event.glideFrom;
          push(sounding, r, part.entry.role === 'bass' ? .4 : 1);
          // Both attacks now have their performed timing, including strum and offsets.
          if (event.connect) event.connect.d = clamp(sounding.t - event.connect.t, .03, limits.held);
          if (event === last) event.sounding = sounding;
          // Preserve strike order and the written end for the editor. Timing,
          // strum, and gate can move both edges of the audible note.
          options?.onAttack?.(sounding, event.order, section.startBeat + Math.min(at, event.end), event.voicing);
        }
      };
      for (let bar = 0; bar < section.bars && !full; bar++) for (const step of clip.bars[bar % clip.bars.length]) {
        const at = (bar + step.at) * bq, span = spanAt(at);
        if (step.rest) { close(open, at); open = []; continue; }
        if (step.hold) {
          if (!open.length) continue;
          // A held chord follows the harmony: fingers that stay in the new chord tie over, the others move.
          if (frame === 'V' && open[0].span !== span) {
            const kept = [], moved = [];
            const hand = handFor(span);
            for (const event of open) {
              // A split hand would follow finger numbers instead of tying common tones.
              if (event.voicing) event.voicing = {tied: true};
              if (event.note.all ? hand.includes(event.pitch) : pitchOf(event.note, span) === event.pitch) {
                event.span = span; kept.push(event);
              } else moved.push(event);
            }
            close(moved, at);
            const targets = moved[0]?.note.all ? hand.filter(p => !kept.some(e => e.pitch === p))
              : moved.map(e => pitchOf(e.note, span));
            targets.forEach((pitch, i) => {
              const event = strike(pitch, at, step, {...(moved[0]?.note ?? open[0].note), accent: false, ghost: true, strum: 0}, i, 1, span);
              event.vel = (moved[i]?.vel ?? .6) * .86;
              kept.push(event);
            });
            open = kept;
          }
          for (const event of open) event.end = at + step.span * bq;
          continue;
        }
        close(open, at);
        open = [];
        if (words) currentWord = words[syllable++ % words.length];
        for (const note of step.notes) {
          if (note.all && frame !== 'F') {
            const previous = memory.hand;
            const chord = note.next && frame !== 'V' ? nextChord(span) : span.chord;
            let hand = frame === 'V' ? voicedHand(span, note.next)
              : voiceChord(chord, {style, count, center, previous});
            if (frame !== 'V') memory.hand = hand;
            // An upstroke catches only the upper strings.
            if (note.strum < 0 && hand.length > 3) hand = hand.slice(-4);
            const shift = note.alter + 12 * note.octave;
            hand.forEach((pitch, i) => open.push(strike(pitch + shift, at, step, note, i, hand.length, span)));
            // The roll can replay the position after an earlier hand is written out.
            if (options?.onAttack && frame !== 'V')
              open.at(-hand.length).voicing = {chord, style, count, center, previous, hand: memory.hand};
          } else open.push(strike(pitchOf(note, span), at, step, note, open.length, step.notes.length, span));
        }
        last = open.at(-1) ?? last;
      }
      close(open, section.bars * bq);
    }
  });

  if (full) {
    // The piece ends with the scene in which the limit was reached.
    const last = events.at(-1)?.section ?? 0;
    sections.length = Math.min(sections.length, last + 1);
    warn('The piece is cut at ' + limits.notes + ' notes');
  }
  transitions(track, sections, parts, events, warn);
  performPedals(parts, sections, track, limits.notes, warn);
  // In time, then part, then pitch. The keys are read once into typed arrays: comparing events directly is slow,
  // because notes and drum hits are objects of different shapes. The sort is stable, so the order is the same.
  {
    const n = events.length, T = new Float64Array(n), P = new Float64Array(n), Q = new Float64Array(n), order = new Array(n);
    for (let i = 0; i < n; i++) { const e = events[i]; T[i] = e.t; P[i] = e.part; Q[i] = e.pitch; order[i] = i; }
    order.sort((a, b) => T[a] - T[b] || P[a] - P[b] || Q[a] - Q[b]);
    const sorted = order.map(i => events[i]);
    for (let i = 0; i < n; i++) events[i] = sorted[i];
  }
  const end = sections.at(-1)?.end ?? 0;
  // Chords carry the same two clocks as notes. Editors need written beats
  // to describe a selection. Decks and follow views need performed seconds.
  function chordTime(sec, at) {
    return Math.min(sec.end, sceneTime(at, sec, track));
  }
  return {
    track, warnings, seconds: end, beats: sections.reduce((n, sec) => n + sec.bars * sec.bq, 0),
    parts: parts.map(({index, id, inst, entry, params, hidden, pedal}) => ({index, id, inst, ...(pedal && {pedal}), name: entry.name, family: entry.family,
      kind: entry.kind, role: entry.role, center: entry.center, params, hidden: !!hidden})),
    sections: sections.map(sec => ({index: sec.index, name: sec.name, start: sec.start, end: sec.end, bars: sec.bars,
      startBar: sec.startBar, startBeat: sec.startBeat, beatsPerBar: sec.bq, meter: sec.meter, tempo: sec.tempo, key: sec.key,
      keyLabel: keyLabel(sec.key), into: sec.into, ...(sec.rubato && {rubato: sec.rubato}),
      chords: sec.spans.map(span => ({start: chordTime(sec, span.start), end: chordTime(sec, span.end),
        startBeat: sec.startBeat + span.start, endBeat: sec.startBeat + span.end,
        symbol: span.chord.symbol, name: displayChord(span.chord, prefersFlats(sec.key)), root: span.chord.root})),
      params: Object.fromEntries(parts.filter(p => !p.hidden).map(p => [p.id, Object.fromEntries(sec.clips.get(p.id).params)])),
      playing: parts.filter(p => { const seat = sec.clips.get(p.id); return seat && (seat.clip || seat.lanes.size); }).map(p => p.id)})),
    events
  };
}

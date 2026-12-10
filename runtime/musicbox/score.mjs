// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {writingDesign, writingAt, writingTempo, writeMovementEnsemble} from './movement-writing.mjs';
import {easePopEntrance, isPopWriting} from './pop-writing.mjs';
import {thematicDesign, beginThematicBar, rememberThematicBar, hearThematicPair} from './thematic-phrases.mjs';
import {producePhrase} from './phrase-production.mjs';
import {cadenceDirections, developmentWords, motifTechniques} from './writing-words.mjs';
import {writeExpressiveGestures} from './expressive-gestures.mjs';
import {arrangeSonicScenes} from './sonic-scenes.mjs';
import {
  clubMovement, clubPalette, clubPhase, finishClubParts, movementStyle, writeClubBar
} from './machine-groove.mjs';
import {machineReading, pickingForm, playPulse, pulseRoot, pulseStep} from './pulse-weave.mjs';
import {rhythmForBar, danceKit, windAndSub, settleMix} from './dance-floor.mjs';
import {studioFor, pocketAt, pocketKit, finishStudio} from './groove.mjs';
import {titleCards} from './titles.mjs';
import {playBass, bassRegister} from './bassline.mjs';
import {addBows} from './bow-section.mjs';
import {designGround, formAt, performance} from './ground.mjs';
import {movementTuning, pickWindow, tunings} from './tuning.mjs';
import {dress, finishBassTone} from './production.mjs';
import {rememberVoicing, voiceKeyboards} from './voicing.mjs';
import {harmonicAt, harmonicBassAt, harmonicDesign, inRange} from './harmonic-writing.mjs';
import {closeHand} from './harmonic-guide.mjs';
import {arrangeStudioBar} from './studio-arrangement.mjs';
import {arrangeTexture} from './arrangement-texture.mjs';
import {arrangePlucks} from './pluck-writing.mjs';
import {phraseTreble} from './treble-phrasing.mjs';
import {heardHands, interplayWords, passageCharacter, phraseTempo, phrasingDesign} from './phrase-direction.mjs';
import {writeInterlockingArps} from './interlocking-arps.mjs';
import {orchestrateBallad} from './ballad-orchestration.mjs';
import {arrangeAtmosphere} from './ambient-writing.mjs';
import {openingGuides, openingHarmony} from './guide-preferences.mjs';
import {markPianoKeys, pedalMarks} from './pedaling.mjs';
import {arrange} from './ensemble.mjs';
import {sopranoIntervals, cadences, rootChanges} from './corpus.mjs';
import {
  bassDirections,
  bowDirections,
  bassColors,
  vowelDirections,
  timingWords,
  rhythmWords,
  answers,
  barQuarters,
  clamp,
  colors,
  dances,
  figures,
  keyName,
  mod,
  moods,
  palettes,
  pick,
  pulseQuarters,
  randomFor,
  rhythms,
  sameKey,
  steps,
  spaces,
  touchesFor,
  pickups,
  timbres,
  stringFamilies,
  weighted
} from './forms.mjs';

const major = [0, 2, 4, 5, 7, 9, 11],
  minor = [0, 2, 3, 5, 7, 8, 10];
const movements = dances.map((_, i) => i),
  ensembles = palettes.map((_, i) => i);
const joins = {
  rise: {from: 6, to: 0, motion: 1},
  sigh: {from: 1, to: 0, motion: -2},
  pedal: {from: 4, to: 4, motion: 0}
};
const degreeSteps = {rise: 1, fall: -1, stay: 0, skip: 2, turn: -2};
const titles = [
  [
    'Willow',
    'Apricot',
    'Silver',
    'Little',
    'Velvet',
    'Amber',
    'Hidden',
    'Midnight',
    'Paper',
    'Copper',
    'Sleepy',
    'Starlit'
  ],
  [
    'Lantern',
    'Footbridge',
    'Orchard',
    'Clock',
    'Fountain',
    'Window',
    'Observatory',
    'Garden',
    'Lighthouse',
    'Kite',
    'Courtyard',
    'Carousel'
  ]
];
const letters = 'CDEFGAB',
  naturals = [0, 2, 4, 5, 7, 9, 11];
export function fallbackPlan(seed, edition = 1) {
  const r = randomFor(seed, 'rule');
  const plan = {
    a: pick(steps, r),
    b: pick(steps, r),
    figure: pick(figures, r),
    answer: pick(answers, r),
    color: pick(colors, r),
    touch: pick(touchesFor(edition), r),
    space: pick(spaces, r),
    pickup: pick(pickups, r),
    bass: pick(bassDirections, r),
    bow: pick(bowDirections, r),
    bassColor: pick(bassColors, r)
  };
  if (edition < 9) plan.vowel = pick(vowelDirections, r);
  else r(); // Keep the independent timing and rhythm draws at their established positions.
  if (edition >= 3) {
    plan.timing = pick(timingWords, r);
    plan.rhythm = pick(rhythmWords, r);
  }
  if (edition >= 15) plan.interplay = pick(interplayWords, r);
  if (edition >= 16) { plan.development = pick(developmentWords, r); plan.writing = 'auto'; }
  if (edition >= 17) {
    plan.technique = pick(motifTechniques, r);
    plan.cadential = pick(cadenceDirections, r);
  }
  return plan;
}
function harmonyRoot(m, form, pos, bridge, next, plan) {
  if (bridge === 1) return pivot(m.key, next.key, plan.color);
  if (bridge === 2) return 4;
  const closing = form.local >= m.design.sectionBars - 4;
  if (!closing) return form.root;
  if (form.letter === 'B' && ['Air', 'Minuet'].includes(m.dance.name)) return [3, 0, 1, 0][pos];
  if (pos === 3) return {HC: 4, PAC: 0, IAC: 0, DC: 5}[m.cadence] ?? form.root;
  return pos === 2 && m.cadence !== 'HC' ? 4 : form.root;
}
function preferred(options, recent, field, r, taste = () => 1) {
  return weighted(
    options,
    (option) => {
      let penalty = 0;
      recent.forEach((entry, i) => {
        if (entry[field] === option) penalty += (2 * (i + 1)) / recent.length;
      });
      return taste(option) / (1 + penalty) ** 2;
    },
    r
  );
}
function neighbor(key, history, r) {
  const options = [
    {pc: mod(key.pc + 7, 12), minor: key.minor},
    {pc: mod(key.pc + 5, 12), minor: key.minor},
    {pc: mod(key.pc + (key.minor ? 3 : -3), 12), minor: !key.minor}
  ];
  return weighted(options, (k) => 1 / (1 + history.filter((e) => sameKey(e.key, k)).length) ** 2, r);
}
function scalePitch(key, degree, leading = false) {
  const index = mod(degree, 7),
    tonic = 60 + (key.pc > 6 ? key.pc - 12 : key.pc);
  return (
    tonic +
    12 * Math.floor(degree / 7) +
    (key.minor ? minor : major)[index] +
    (leading && key.minor && index === 6 ? 1 : 0)
  );
}
function notesOf(key, degrees, lo, hi, leading = false) {
  const notes = [];
  for (let octave = -3; octave <= 3; octave++)
    for (const degree of degrees) {
      const n = scalePitch(key, degree + 7 * octave, leading);
      if (n >= lo && n <= hi && !notes.includes(n)) notes.push(n);
    }
  return notes;
}
function nearest(notes, target) {
  return notes.reduce((best, n) => (Math.abs(n - target) < Math.abs(best - target) ? n : best), notes[0]);
}
function triad(degree) {
  return [degree, degree + 2, degree + 4];
}
function nameChord(key, degree) {
  const pitches = triad(degree).map((d) => scalePitch(key, d, degree === 4 || degree === 6));
  const letter = mod(letters.indexOf(keyName(key)[0]) + degree, 7);
  const alteration = mod(pitches[0] - naturals[letter] + 6, 12) - 6;
  const accidental = alteration >= 0 ? '♯'.repeat(alteration) : '♭'.repeat(-alteration);
  return (
    letters[letter] +
    accidental +
    (pitches[2] - pitches[0] === 6 ? '°' : pitches[1] - pitches[0] === 3 ? 'm' : '')
  );
}
function pivot(oldKey, nextKey, color) {
  const target = new Set(Array.from({length: 7}, (_, i) => mod(scalePitch(nextKey, i), 12)));
  const order = color === 'home' ? [0, 5, 3, 1, 4, 2] : [1, 3, 5, 0, 2, 4];
  return order.find((d) => triad(d).every((n) => target.has(mod(scalePitch(oldKey, n, d === 4), 12)))) ?? 0;
}
function motif(r, a, b) {
  const contour = [0, degreeSteps[a], degreeSteps[a] + (degreeSteps[b] || -1)];
  if (contour[0] === contour[1] && Math.abs(contour[2]) <= 1) contour[2] = pick([-2, 2, 3], r);
  while (contour.length < 8) {
    const last = contour.at(-1);
    const d = pick(last > 3 ? [-1, -2, 0] : last < -2 ? [1, 2, 0] : [-2, -1, 1, 1, 2], r);
    contour.push(clamp(last + d, -4, 5));
  }
  return contour;
}
function movementTitle(seed, index) {
  const r = randomFor(seed, 'title', index);
  return pick(titles[0], r) + ' ' + pick(titles[1], r);
}
// Borrow an interior turn that actually sounded rather than feeding an
// inherited opening interval back into every following movement.
function rememberTurns(m, melody) {
  for (let i = 1; i < melody.length; i++) {
    const interval = melody[i].pitch - melody[i - 1].pitch;
    if (interval && Math.abs(interval) <= 7) m.interiorTurns.push(interval);
  }
  m.interiorTurns = m.interiorTurns.slice(-12);
}
function movementPalette(paletteId, edition) {
  const palette = [...palettes[paletteId]];
  // Keep the original part/channel numbers for the pan flute and sub bass.
  if (edition >= 9) palette[11] = null;
  return palette;
}
function makeMovement(seed, index, history, old, mood, plan, edition) {
  const club = edition >= 5 ? clubMovement(seed, index) : undefined;
  const r = randomFor(seed, 'movement', index, plan.color, mood);
  const key = old ? neighbor(old.key, history, r) : {pc: pick([0, 2, 4, 5, 7, 9, 10], r), minor: r() < 0.34};
  const taste = (id) => {
    const pace = dances[id].bpm;
    return mood === 'Still' ? (pace < 78 ? 2.4 : 0.75) : mood === 'Bright' ? (pace > 78 ? 2 : 0.8) : 1;
  };
  const danceId = preferred(
    movements.filter((id) =>
      id !== old?.danceId && (!club || (dances[id].meter[0] === 4 && dances[id].meter[1] === 4))
    ),
    history,
    'danceId',
    r,
    taste
  );
  const paletteId = preferred(
    ensembles.filter((id) => id !== old?.paletteId),
    history,
    'paletteId',
    r
  );
  const dance = dances[danceId],
    palette = movementPalette(paletteId, edition);

  // Prefer a new tail even if the language model keeps suggesting one opening.
  const alternatives = Array.from({length: 5}, () => motif(r, plan.a, plan.b));
  const distance = (theme) =>
    history.length
      ? Math.min(
          ...history.map((m) => theme.reduce((n, d, i) => n + Math.min(3, Math.abs(d - m.theme[i])), 0))
        )
      : 0;
  const theme = alternatives.reduce((best, v) => (distance(v) > distance(best) ? v : best));
  const memory = index % 4 === 0 ? history.at(-3) : null;
  const title = movementTitle(seed, index);
  const arrival = old
    ? preferred(Object.keys(joins), history, 'arrival', r, (n) =>
        n === 'pedal' && mood === 'Still' ? 1.8 : 1
      )
    : 'rise';
  const movement = {
    index,
    title,
    arrival,
    danceId,
    paletteId,
    dance,
    palette,
    weave: Math.floor(randomFor(seed, 'interlock', index)() * 35),
    key,
    theme,
    form: pick(dance.forms, r),
    base: pick(
      [0, 2, 4].filter((d) => scalePitch(key, d + 7) <= 79),
      r
    ),
    rhythm: pick(dance.rhythms, r),
    pace: Math.round(dance.bpm * (0.94 + r() * 0.12)),
    inherited: old?.palette[0],
    quotation: old?.interiorTurns.length ? pick(old.interiorTurns, r) : undefined,
    interiorTurns: [],
    recollection: memory?.theme,
    memoryTitle: memory?.title
  };
  if (club) movement.club = club;
  if (edition >= 6) {
    movement.pulseStyle = movementStyle(seed, index);
    movement.machine = club ?? clubPalette(seed, index);
  }
  if (edition >= 15) movement.phrasing = phrasingDesign(seed, index, movement.pulseStyle);
  if (edition >= 16) movement.writing = writingDesign(seed, index, edition);
  if (edition >= 17) movement.thematic = thematicDesign(seed,movement);
  movement.design = designGround(seed, movement);
  if (edition >= 7) movement.harmony = harmonicDesign(seed, index, edition);
  const g = movement.design.ground;
  movement.design.ground = [
    ...g.slice(0, 2),
    weighted(
      [g[2], 1, 3, 5],
      (degree) => (rootChanges[g[1]][degree] + 12) ** 0.4 * (degree === g[2] ? 3 : 1),
      r
    ),
    g[3]
  ];
  return movement;
}
function cadenceFor(section, form, position, r) {
  if (position !== 3) return '';
  if (section === 0) return 'HC';
  if (form[section] === 'A') return 'PAC';
  return weighted(['PAC', 'HC', 'IAC', 'DC'], (type) => cadences[type] * (type === 'DC' ? 2 : 1), r);
}
function rhythmFor(m, letter, pos, plan, mood) {
  if (letter === 'A' && pos === 0) return rhythms[m.rhythm];
  const vocab = m.dance.rhythms;
  const idx = mod(figures.indexOf(plan.figure) + pos + (letter === 'C' ? 1 : 0), vocab.length);
  if (mood === 'Still' && pos === 2 && plan.figure !== 'run') return rhythms.line;
  return rhythms[vocab[idx]];
}
function leadPitch(key, degree, strong, target, last, home, landing, turn, harmony) {
  if (landing !== null)
    return nearest(
      notesOf(key, [landing], landing === 1 ? 63 : 61, landing === 6 ? 84 : 85, landing === 6),
      target
    );
  const level = harmony?.level;
  if (level !== undefined) target = last + clamp(target - last, -4 - level * .5, 4 + level * .5);
  const allowed = harmony ? inRange(strong ? harmony.tones : harmony.scale, 61, level === undefined ? 85 : 78 + level) : notesOf(
    key,
    strong ? triad(degree) : [0, 1, 2, 3, 4, 5, 6],
    61,
    85,
    degree === 4 || degree === 6
  );
  let best = allowed[0],
    bestCost = Infinity;
  for (const n of allowed) {
    const leap = Math.abs(n - last),
      likelihood = sopranoIntervals[Math.min(leap, 12)] + 20;
    const cost =
      Math.abs(n - target) * 1.05 -
      Math.log(likelihood) * 0.54 +
      Math.max(leap - 5, 0) * 0.75 +
      (turn && (n - last) * turn > 0 ? 1.8 : 0) +
      Math.abs(n - home) * 0.045;
    if (cost < bestCost) {
      best = n;
      bestCost = cost;
    }
  }
  return best;
}

export class Score {
  constructor(seed, mood = 'Wandering', edition = 1) {
    this.edition = edition;
    if (edition >= 10) {
      const {blend, density} = openingGuides;
      Object.assign(this, {blend, harmony: openingHarmony(edition), density});
      if (edition >= 12) this.atmosphere = openingGuides.atmosphere;
    }
    else {
      if (edition >= 6) this.blend = edition >= 7 ? 2 : 'auto';
      if (edition >= 8) { this.harmony = 2; this.density = 2; }
    }
    this.titleSlot = 0;
    this.variation = 0;
    this.seed = seed >>> 0;
    this.mood = moods.includes(mood) ? mood : 'Wandering';
    this.history = [];
    this.serial = 0;
    this.tuning = 'auto';
    this.lastPlan = fallbackPlan(seed, edition);
    this.voice = [72, 62, 60, 46];
    this.lastLeadMotion = 0;
  }
  // Capture only information that crosses a movement boundary. The oldest
  // movement falls out of the composer's memory after twelve movements.
  opening() {
    if (!this.current) return null;
    const m = this.current;
    return [
      this.nextMovement.index,
      this.serial,
      this.qpm,
      this.lastLeadMotion,
      [...this.voice],
      this.history.map((h) => [
        h.danceId,
        h.paletteId,
        h.key.pc,
        Number(h.key.minor),
        Object.keys(joins).indexOf(h.arrival),
        h.theme
      ]),
      [...m.interiorTurns],
      (m.courseTail ?? []).map((n) => [n.at, n.course]),
      (m.keyboardTail ?? []).map((n) => [n.voice, n.pitch, n.velocity, n.tailSeconds, Number(!!n.pedal)]),
      [...(m.keyboardLast ?? [55, 65])],
      this.birthMood,
      ...(this.edition >= 6 ? [this.pulseStep] : [])
    ];
  }
  static fromAddress(take) {
    const score = new Score(take.seed, take.mood, take.legacy ? 1 : (take.edition ?? 1));
    score.titleSlot = take.titleSlot ?? 0;
    score.variation = take.variation ?? 0;
    score.setTuning(take.tuning);
    score.setBlend(take.blend);
    score.setHarmony(take.harmony);
    score.setDensity(take.density);
    score.setAtmosphere(take.atmosphere);
    if (!take.origin) return score;
    const [index, serial, qpm, motion, voice, history, turns, courses, keys, hand, birthMood, step] =
      take.origin;
    if (score.edition >= 6) score.pulseStep = step;
    Object.assign(score, {
      serial,
      qpm,
      lastLeadMotion: motion,
      voice: [...voice],
      birthMood,
      lastPlan: take.birthPlan
    });
    score.history = history.map(([danceId, paletteId, pc, minor, arrival, theme], i) => ({
      danceId,
      paletteId,
      palette: movementPalette(paletteId, score.edition),
      key: {pc, minor: !!minor},
      arrival: Object.keys(joins)[arrival],
      title: movementTitle(take.seed, index - history.length + i),
      theme
    }));
    score.current = score.history.at(-1);
    Object.assign(score.current, {
      interiorTurns: turns,
      courseTail: courses.map(([at, course]) => ({at, course})),
      keyboardLast: hand,
      keyboardTail: keys.map(([voice, pitch, velocity, tailSeconds, pedal]) => ({
        voice,
        pitch,
        velocity,
        tailSeconds,
        pedal: !!pedal,
        at: 0,
        tone: voice === 7 ? 18 : 19
      }))
    });
    score.nextMovement = makeMovement(
      take.seed,
      index,
      score.history,
      score.current,
      birthMood,
      take.birthPlan,
      score.edition
    );
    return score;
  }
  playEntry(entry) {
    this.setMood(entry.mood);
    this.setTuning(entry.tuning);
    this.setBlend(entry.blend);
    this.setHarmony(entry.harmony);
    this.setDensity(entry.density);
    this.setAtmosphere(entry.atmosphere);
    if (entry.skip) this.requestMovement();
    return this.pair(entry.plan ?? undefined);
  }
  setTuning(choice) {
    this.tuning = Object.hasOwn(tunings, choice) ? choice : 'auto';
  }
  setBlend(value) {
    if (this.edition >= 6 && (value === 'auto' || (Number.isInteger(value) && value >= 0 && value <= 4)))
      this.blend = value;
  }
  setHarmony(value) {
    if (this.edition >= 8 && Number.isInteger(value) && value >= 0 && value <= 4) this.harmony = value;
  }
  setDensity(value) {
    if (this.edition >= 8 && Number.isInteger(value) && value >= 0 && value <= 4) this.density = value;
  }
  setAtmosphere(value) {
    if (this.edition >= 12 && Number.isInteger(value) && value >= 0 && value <= 4) this.atmosphere = value;
  }
  setMood(mood) {
    if (moods.includes(mood)) this.mood = mood;
  }
  requestMovement() {
    if (!this.nextMovement && this.current) this.requested = true;
  }
  cue() {
    const m = this.nextMovement ?? this.current;
    const bar = m?.bar ?? 0;
    const automatic = this.blend === undefined || this.blend === 'auto';
    const pulse = automatic ? (this.pulseStep ?? 0) >= 16 : this.blend >= 2;
    const club = (automatic || pulse) && m && !this.requested && clubPhase(m);
    const ambient = this.atmosphere >= 3;
    const section = m ? formAt(m, bar).letter : 'A';
    const direction = this.edition >= 15 &&
      (m?.phrasing ?? phrasingDesign(this.seed, 1, movementStyle(this.seed, 1)));
    const writing = this.edition >= 16 && writingAt(m?.writing ?? writingDesign(this.seed, 1, this.edition),
      section, this, this.lastPlan, m?.harmony?.language);
    return {
      ...(this.edition >= 3 ? {edition: this.edition} : {}),
      ...(direction ? {character: writing || passageCharacter(direction, m?.form ?? '', section,
        this.blend, this.mood, this.atmosphere), hands: m?.heardHands} : {}),
      seed: Math.floor(randomFor(this.seed, 'cue', this.serial)() * 4294967296),
      mood: this.mood,
      scene: ambient ? 'garden' : club || pulse ? 'music hall' : m?.dance.color || 'garden',
      previous: this.lastPlan,
      ...(this.edition >= 17 && m?.motifFeedback ? {motif:m.motifFeedback} : {}),
      feedback: m?.feedback,
      section,
      process: ambient ? 'Afterglow' : club?.name ?? (m ? formAt(m, bar).process : 'Ground'),
      phrase: Math.floor(bar / 2),
      bridge: Boolean(this.requested || (m && bar >= m.design.total - 2))
    };
  }
  pair(plan = fallbackPlan(this.cue().seed, this.edition)) {
    if (!this.current || this.nextMovement) {
      const previous = this.current;
      this.current = this.nextMovement ?? makeMovement(this.seed, 1, [], null, this.mood, plan, this.edition);
      this.nextMovement = null;
      this.current.bar = 0;
      if (this.edition >= 2) {
        if (this.edition >= 3) this.current.edition = this.edition;
        this.current.studio = studioFor(this.seed, this.current);
        this.current.cards = titleCards(this.seed, this.current, this.variation);
      }
      this.current.courseTail = previous?.courseTail;
      this.current.keyboardTail = previous?.keyboardTail;
      this.current.keyboardLast = previous?.keyboardLast ?? (this.edition >= 8 ? [55, 65] : undefined);
      this.history.push(this.current);
      if (this.history.length > 12) this.history.shift();
    }
    const m = this.current;
    const bridge = this.requested || m.bar >= m.design.total - 2;
    this.requested = false;
    if (bridge) {
      this.birthMood = this.mood;
      this.nextMovement = makeMovement(this.seed, m.index + 1, this.history, m, this.mood, plan, this.edition);
    }
    const bars = [this.bar(m, plan, bridge ? 1 : 0), this.bar(m, plan, bridge ? 2 : 0)];
    if (this.edition >= 17) hearThematicPair(m,bars);
    this.lastPlan = plan;
    return bars;
  }
  bar(m, plan, bridge) {
    const form = formAt(m),
      {section, letter, local} = form,
      pos = m.bar % 4;
    const writing = m.writing && writingAt(m.writing, letter, this, plan, m.harmony.language);
    const thematic = m.thematic && beginThematicBar(m,form,plan,this.atmosphere,writing);
    const character = writing || m.phrasing &&
      passageCharacter(m.phrasing, m.form, letter, this.blend, this.mood, this.atmosphere);
    const newInterplay = character && m.bar % 8 === 0 && (plan.interplay ?? 'hold') !== m.interplay;
    if (newInterplay) m.interplay = plan.interplay ?? 'hold';
    const club = !bridge && clubPhase(m);
    if (club && this.edition === 5) {
      const root = club.age % 32 >= 24 && club.age % 32 < 28 ? 3 : 0;
      const key = m.key;
      const target = m.club.tempo;
      this.qpm = Math.round((this.qpm ?? target) + clamp(target - (this.qpm ?? target), -4, 4));
      const articulation = performance(m, form, plan, 0);
      const bar = {
        number: this.serial++,
        movement: m.index,
        title: m.cards?.[this.titleSlot]?.title ?? m.title,
        dance: m.dance.name,
        section: letter,
        position: m.bar++,
        form: m.form,
        totalBars: m.design.total,
        sectionBars: m.design.sectionBars,
        arrangement: m.club.name,
        process: club.name,
        layer: club.name,
        stage: club.name,
        club: {style: m.club.name, phase: club.name, age: club.age, bars: club.bars},
        articulation,
        period: 16,
        meter: m.dance.meter,
        beats: 4,
        key,
        keyLabel: keyName(key),
        qpm: this.qpm,
        pulse: this.qpm,
        chord: nameChord(key, root),
        root,
        bridge: 0,
        joinStyle: m.arrival,
        color: 'Pedal',
        tuning: movementTuning(m, this.tuning),
        palette: [...m.palette, 31, 32]
      };
      bar.palette[11] = 33;
      const chord = [root, root + 2, root + 4].map((degree) => scalePitch(key, degree));
      writeClubBar(bar, m.club, club, chord, plan);
      // These short electronic chords and muted notes finish within the bar.
      // The chamber handoff must not inherit an unplayed keyboard or pluck.
      m.courseTail = [];
      m.keyboardTail = [];
      m.feedback = club.stripped ? 'ring' : undefined;
      this.voice[3] = bar.notes.findLast((n) => n.voice === 3)?.pitch ?? this.voice[3];
      return bar;
    }
    const r = randomFor(this.seed, m.index, m.bar),
      beats = barQuarters(m.dance.meter);
    const previousLead = this.voice[0], previousBass = this.voice[3];
    const previousReply = this.voice[1], previousMotion = this.lastLeadMotion;
    const previousHand = m.keyboardLast;
    let depth = 0;
    if (m.machine) {
      this.pulseStep = pulseStep(m, form, club, this.blend, this.pulseStep, bridge);
      depth = this.pulseStep / 32;
    }
    const pedal = depth >= 0.375 && !bridge;
    const harmony = m.harmony && !bridge ? harmonicAt(m, form, this.harmony, writing) : undefined;
    const closing = local >= m.design.sectionBars - 4;
    if (local === m.design.sectionBars - 4) m.cadence = cadenceFor(section, m.form, 3, r);
    // A Prinner inherits its bass from the first of its four bars. A listener
    // turning toward chamber halfway through the cadence can enter on the next one.
    if (m.machine && !pos) m.allowPrinner = !pedal;
    const prinner =
      !harmony && !bridge && !pedal && m.allowPrinner !== false && closing &&
      letter === 'B' && ['Minuet', 'Air'].includes(m.dance.name);
    const cadence = !harmony && !bridge && !pedal && closing && pos === 3 ? (prinner ? 'IAC' : m.cadence) : '';
    const layer = bridge ? 'Bridge' : form.process;
    const articulation = performance(m, form, plan, bridge);
    const key = bridge === 2 ? this.nextMovement.key : m.key;
    const chamberRoot = harmonyRoot(m, form, pos, bridge, this.nextMovement, plan);
    const root = harmony?.degree ?? (pedal ? pulseRoot(m, m.bar, chamberRoot, depth) : chamberRoot);
    if (m.machine) m.pulseRoot = root;
    const groove = pocketAt(m.studio, m.bar, bridge);
    const rhythm = this.edition >= 3 ? rhythmForBar(this.seed, m, form, plan, bridge, groove) : null;
    const palette = [...m.palette];
    if (rhythm) {
      if (this.edition < 9) palette[11] = 33;
      palette.push(31, 32);
      if (groove) groove.swing = rhythm.swing;
    }
    const chord = harmony?.chord ?? [
      scalePitch(key, root, root === 6),
      scalePitch(key, root + 2, root === 4),
      scalePitch(key, root + 4, root === 6),
      scalePitch(key, root + 5)
    ];
    const machineChord = harmony ? [harmony.bass, chord[1], chord[2]] : chord;
    const reading = m.machine && machineReading(m, beats, form, club, machineChord, plan, palette, depth);
    const chamberRhythm = reading ? {...rhythm} : rhythm;
    if (reading) {
      const swing = m.machine.swing + ({straight: 0, gentle: 0.006, loose: 0.013}[plan.timing] ?? 0);
      rhythm.swing += (swing - rhythm.swing) * depth;
      if (groove) groove.swing = rhythm.swing;
    }
    if (reading && depth >= 0.375 && reading.accents.length) {
      rhythm.accents = reading.accents;
      rhythm.style = m.machine.broken ? 'broken' : 'motor';
      rhythm.name = m.machine.name;
      rhythm.restraint = false;
    }
    if (m.studio) palette[5] = m.studio.material;
    if (
      !m.bassTone ||
      local % 12 === 0 ||
      (m.bassLayer !== layer && ['Afterglow', 'Re-entry'].includes(layer))
    ) {
      const colors = {ring: 26, pick: 27, damp: 28};
      const base = [17, 27, 28, 26][(m.paletteId + Math.floor(m.bar / 12)) % 4];
      m.bassTone =
        layer === 'Afterglow'
          ? form.breakStage === 'Gather'
            ? 28
            : 26
          : layer === 'Re-entry'
            ? 27
            : m.bar === 0 || Math.floor(m.bar / 12) % 2 === 0
              ? base
              : (colors[plan.bassColor] ?? base);
    }
    m.bassLayer = layer;
    palette[3] =
      rhythm && (rhythm.layered || (m.paletteId + Math.floor(m.bar / 8)) % 4 < 2) ? 28 : m.bassTone;
    if (m.index > 1 && m.bar === 0) palette[0] = m.inherited;
    if (bridge === 2) palette[2] = this.nextMovement.palette[2];
    let targetPace =
      m.pace *
      pulseQuarters(m.dance.meter) *
      (this.mood === 'Still' ? 0.88 : this.mood === 'Bright' ? 1.1 : 1);
    if (groove) targetPace += (m.studio.pulse * pulseQuarters(m.dance.meter) - targetPace) * groove.depth;
    if (m.machine) {
      const machinePace = m.machine.tempo * pulseQuarters(m.dance.meter);
      targetPace += (machinePace - targetPace) * depth;
    } else if (m.club && !bridge && m.bar < m.club.start && m.club.start - m.bar <= 8) {
      const arrival = (9 - (m.club.start - m.bar)) / 8;
      targetPace += (m.club.tempo - targetPace) * arrival;
    }
    if (writing) targetPace = writingTempo(m.writing, writing, pulseQuarters(m.dance.meter),
      this.mood, this.atmosphere, targetPace);
    else if (character) targetPace = phraseTempo(m.phrasing, character, pulseQuarters(m.dance.meter), this.mood, targetPace);
    this.qpm = Math.round((this.qpm ?? targetPace) + clamp(targetPace - (this.qpm ?? targetPace), -4, 4));
    const notes = [];
    const dynamics =
      (letter === 'B' ? 3 : 0) +
      (pos === 2 ? 3 : 0) -
      (bridge || cadence ? 4 : 0) -
      (this.mood === 'Still' ? 4 : 0);
    const emit = (voice, pitch, start, span, velocity, string) => {
      const at = Math.round(start * 960) / 960,
        length = Math.min(beats - at, Math.max(0.045, span));
      if (length > 0)
        notes.push({
          voice,
          pitch,
          at,
          length,
          velocity: clamp(Math.round(velocity + dynamics), 24, 105),
          tone: palette[voice],
          technique: !stringFamilies.has(timbres[palette[voice]].family)
            ? undefined
            : voice === 3
              ? articulation.touch === 'mute' || pos === 3
                ? 'mute'
                : 'pluck'
              : voice === 1 || (voice === 0 && start > 0 && pos % 2 === 1)
                ? articulation.touch
                : 'pluck',
          ...string
        });
      this.voice[voice] = pitch;
    };
    const bassCenter =
      rhythm && !rhythm.layered && (m.design.rotation + Math.floor(m.bar / 16)) % 3 === 0
        ? 32
        : 37 + (m.design.rotation % 4);
    let bass = bassRegister(harmony?.bass ?? chord[0], bassCenter);
    let schemaMelody;
    if (prinner) {
      if (!pos) m.prinnerBass = nearest(notesOf(key, [3], 50, 61), this.voice[3]);
      bass = m.prinnerBass + scalePitch(key, 3 - pos) - scalePitch(key, 3);
      schemaMelody = m.prinnerBass + 12 + scalePitch(key, 5 - pos) - scalePitch(key, 3);
    }
    const joinStyle = bridge ? this.nextMovement.arrival : m.arrival;
    const join = joins[joinStyle];
    const fixed = letter === 'A' && pos === 0 && !bridge;
    const shape = fixed
      ? rhythms[m.rhythm]
      : bridge === 2
        ? {rise: [4, 2, 6], sigh: [-2, 4, 6], pedal: [6, 6]}[joinStyle]
        : cadence
          ? [4, 2, 6]
          : prinner
            ? rhythms.three
            : (layer === 'Phase' || layer === 'Cross rhythm') && pos % 2 === 1
              ? [4, -4, 4]
              : layer === 'Afterglow'
                ? [6, -2, 4]
                : rhythmFor(m, letter, pos, plan, this.mood);
    let t = 0,
      i = 0;
    const home = scalePitch(key, m.base + 7);
    for (const span of shape) {
      const start = (t * beats) / 12,
        duration = (Math.abs(span) * beats) / 12;
      if (span > 0) {
        const index = mod(i + (pos % 2) * 2 + (letter === 'C' ? 3 : 0), m.theme.length);
        const direction = letter === 'B' ? -1 : 1;
        const material = letter === 'B' && m.recollection ? m.recollection : m.theme;
        const offset =
          direction * material[index] +
          (letter === 'B' ? 2 : letter === 'C' ? -2 : 0) +
          (fixed || i === 0 ? 0 : degreeSteps[i % 2 ? plan.a : plan.b]);
        const target =
          m.index > 1 && m.bar === 0 && i === 0
            ? this.voice[0] + join.motion
            : scalePitch(key, m.base + 7 + offset);
        const strong = t === 0 || t === 6 || (m.dance.meter[0] === 3 && t === 8);
        const last = this.voice[0],
          ending = t + span === 12;
        let landing = ending && cadence ? {HC: 4, PAC: 0, IAC: 2, DC: 0}[cadence] : null;
        if (ending && bridge === 2) landing = join.from;
        if (m.bar === 0 && i === 0 && m.index > 1) landing = join.to;
        let pitch = leadPitch(
          key,
          root,
          strong,
          target,
          last,
          home,
          landing,
          Math.abs(this.lastLeadMotion) >= 5 ? Math.sign(this.lastLeadMotion) : 0,
          harmony
        );
        if (prinner && i === 0) pitch = schemaMelody;
        if (m.index > 1 && m.bar === 0 && i === 1 && m.quotation !== undefined) {
          const scale = harmony ? inRange(harmony.scale, 61, 85) : notesOf(key, [0, 1, 2, 3, 4, 5, 6], 61, 85);
          const candidates = scale.filter(
            (n) => Math.sign(n - last) === Math.sign(m.quotation)
          );
          if (candidates.length) pitch = nearest(candidates, last + m.quotation);
        }
        // The first bar's rhythm and theme recur even as the ensemble changes underneath.
        emit(
          0,
          pitch,
          start,
          duration * (ending && cadence ? 0.96 : 0.78 + r() * 0.15),
          70 + (strong ? 9 : 0) + (letter === 'B' ? 3 : 0) + r() * 7
        );
        this.lastLeadMotion = pitch - last;
        i++;
      }
      t += Math.abs(span);
    }
    // The first two bars are a subject a listener can learn. Quote their actual
    // attacks on the home pedal and in a reprise, before adding any other voice.
    const subject = (m.subject ??= []);
    const quote = subject[m.bar % 2];
    if (!bridge && !cadence && !prinner && root === 0 && quote && letter === 'A' && local < 8 &&
        (!harmony || m.subjectChords[m.bar % 2] === harmony.name)) {
      const previous = this.voice[0];
      notes.length = 0;
      for (const n of quote) emit(0, n.pitch, n.at, n.length, n.velocity - dynamics);
      this.lastLeadMotion = notes.at(-1).pitch - (notes.at(-2)?.pitch ?? previous);
    } else if (m.bar < 2 && !bridge) {
      subject[m.bar] = notes.map((n) => ({...n}));
      if (harmony) (m.subjectChords ??= [])[m.bar] = harmony.name;
    }
    const melody = [...notes];

    if (this.edition < 8 && m.bar > 0 && !bridge && !reading) rememberTurns(m, melody);
    const nextForm = formAt(m, m.bar + 1),
      nextPos = (pos + 1) % 4;
    let nextBass;
    if (bridge)
      nextBass = bassRegister(
        scalePitch(this.nextMovement.key, bridge === 1 ? 4 : 0),
        37 + ((bridge === 1 ? m : this.nextMovement).design.rotation % 4)
      );
    else if (harmony && m.bar + 1 < m.design.total - 2)
      nextBass = bassRegister(harmonicBassAt(m, nextForm, this.harmony,
        writing && writingAt(m.writing, nextForm.letter, this, plan, m.harmony.language)), bassCenter);
    else if (m.bar + 1 < m.design.total - 2) {
      const nextPrinner =
        !pedal && (!nextPos || m.allowPrinner !== false) && nextForm.local >= m.design.sectionBars - 4 &&
        nextForm.letter === 'B' &&
        ['Air', 'Minuet'].includes(m.dance.name);
      if (!nextPrinner) {
        const writtenRoot = harmonyRoot(m, nextForm, nextPos, 0, null, plan);
        const nextRoot = pedal ? pulseRoot(m, m.bar + 1, writtenRoot, depth) : writtenRoot;
        nextBass = bassRegister(scalePitch(key, nextRoot, nextRoot === 6), bassCenter);
      }
    }
    const bassStyle = playBass({
      rhythm,
      groove,
      m,
      form,
      layer,
      plan,
      structural: bass,
      beats,
      third: chord[1],
      fifth: chord[2],
      scale: harmony ? inRange(harmony.scale, 28, 55) : notesOf(key, [0, 1, 2, 3, 4, 5, 6], 28, 55, root === 4),
      nextBass,
      cadence,
      prinner,
      emit
    });
    this.accompany(m, key, root, beats, melody, plan, bridge, cadence, emit, harmony);
    const tuning = movementTuning(m, this.tuning);
    const color = arrange({
      m,
      rhythm,
      form,
      handForm: pedal ? pickingForm(m, form) : form,
      articulation,
      root,
      tonic: chord[0],
      third: chord[1],
      fifth: chord[2],
      sixth: chord[3],
      writtenExtension: harmony?.chord[3],
      beats,
      layer,
      cadence,
      mood: this.mood,
      melody,
      tuning,
      emit
    });
    const bar = {
      number: this.serial++,
      movement: m.index,
      title: m.cards?.[this.titleSlot]?.title ?? m.title,
      ...(this.edition >= 8 ? {harmonyLevel: this.harmony, density: this.density} : {}),
      ...(character ? {ballad: character === 'ballad' || writing === 'nocturne', interplay: m.interplay, newInterplay} : {}),
      ...(writing ? {writing, development: plan.development ?? 'return'} : {}),
      ...(thematic ? {motif:{form:thematic.form,stage:bridge ? 'space' : thematic.stage,
        technique:thematic.technique,cadential:thematic.cadential}} : {}),
      ...(m.harmony ? {
        edition: this.edition,
        harmony: harmony?.info ?? {
          language: m.harmony.language, function: bridge === 1 ? 'Pivot' : 'Dominant',
          color: 'Modulation', bass: mod(bass, 12)
        }
      } : {}),
      ...(m.machine ? {pulseBlend: depth} : {}),
      ...(groove ? {groove} : {}),
      ...(rhythm ? {rhythm} : {}),
      dance: m.dance.name,
      section: letter,
      position: m.bar++,
      form: m.form,
      totalBars: m.design.total,
      sectionBars: m.design.sectionBars,
      arrangement: m.design.arrangement,
      breakStage: bridge ? undefined : form.breakStage,
      build: bridge ? undefined : form.build,
      process: form.process,
      articulation,
      bassStyle,
      period: m.design.period,
      meter: m.dance.meter,
      key,
      keyLabel: keyName(key),
      qpm: this.qpm,
      pulse: Math.round(this.qpm / pulseQuarters(m.dance.meter)),
      beats,
      chord: harmony?.name ?? nameChord(key, root),
      root,
      stage:
        bridge === 1
          ? 'Pivot'
          : bridge === 2
            ? 'Dominant'
            : cadence ||
              (prinner
                ? 'Prinner'
                : letter === 'B' && m.memoryTitle
                  ? this.edition >= 2
                    ? 'Recall'
                    : 'Recall · ' + m.memoryTitle
                  : section && letter === 'A'
                    ? 'Return'
                    : 'Theme'),
      bridge,
      joinStyle,
      layer,
      color: harmony?.info.color ?? color,
      tuning,
      palette,
      notes: notes.sort((a, b) => a.at - b.at || a.voice - b.voice)
    };
    if (rhythm) {
      danceKit(bar, chamberRhythm, form);
      if (groove) {
        // The global performance clock places the swung subdivisions once.
        pocketKit(bar, {...groove, swing: 0.5});
        for (const n of bar.notes) if (n.voice === 6) n.kitShell = rhythm.shell;
      }
      windAndSub(bar, m, chord, bass);
      for (const n of bar.notes) {
        if (![2, 4, 5].includes(n.voice)) continue;
        const slot = Math.round((n.at * rhythm.slots) / beats);
        if (rhythm.accents.includes(slot)) n.velocity = Math.min(102, n.velocity + 7);
        else if (!rhythm.quiet) n.velocity = Math.max(32, n.velocity - 5);
      }
    } else pocketKit(bar, groove);
    const machineParts = reading ? playPulse(bar, m, reading, depth) : null;
    if (reading) {
      const lead = bar.notes.filter((n) => n.voice === 0);
      if (lead.length) {
        this.voice[0] = lead.at(-1).pitch;
        this.lastLeadMotion = this.voice[0] - (lead.at(-2)?.pitch ?? previousLead);
      }
      this.voice[3] = bar.notes.findLast((n) => n.voice === 3)?.pitch ?? previousBass;
      if (this.edition < 8 && bar.position && !bridge) rememberTurns(m, lead);
    }
    const keyboard = this.edition >= 8 && bridge
      ? {hand: closeHand(chord.slice(0, 3), previousHand), info: bar.harmony}
      : harmony;
    const ringingKeys = voiceKeyboards(bar, m, chord, keyboard);
    addBows(bar, m, chord, plan, ringingKeys);
    this.voice[1] = bar.notes.findLast((n) => n.voice === 1)?.pitch ?? this.voice[1];
    dress(bar, bar.position, m.design.rotation);
    if (m.studio) finishStudio(bar, m.studio, plan);
    if (rhythm) settleMix(bar);
    if (machineParts) finishClubParts(machineParts, plan);
    if (this.edition >= 4) {
      const keys = bar.notes.filter((n) => n.voice === 7);
      bar.pedals = pedalMarks(bar, keys);
      markPianoKeys(keys, bar.pedals);
    }
    if (m.harmony) arrangeStudioBar(bar, m, this.seed);
    if (this.edition >= 8) {
      arrangeTexture(bar, m, this.seed, {harmony: this.harmony, density: this.density, sonority: harmony});
      if (this.edition >= 11) arrangePlucks(bar, m, this.seed, harmony);
      if (this.edition >= 13) finishBassTone(bar);
      if (this.edition >= 12) {
        bar.atmosphere = this.atmosphere;
        arrangeAtmosphere(bar, m, this.seed, harmony, chord, this.nextMovement, plan);
      }
      if (writing) writeMovementEnsemble(bar, m, this.seed, harmony, plan, thematic);
      else if (this.edition >= 15) {
        writeInterlockingArps(bar, m, this.seed, harmony);
        orchestrateBallad(bar, m, this.seed, harmony);
        if (bar.atmosphere < 3 && !bar.bridge)
          bar.arrangement = bar.ballad ? 'Harp ballad' : 'Phasing arpeggios';
      }
      const cadentialBreath = thematic?.cadencePlace === 7 && harmony?.cadenceFinger !== undefined;
      const pop = isPopWriting(writing);
      if (this.edition >= 14 && writing !== 'counterpoint' && !cadentialBreath && !pop) phraseTreble(bar, m, this.seed, harmony);
      if (writing) {
        if (!cadentialBreath && !pop) writeExpressiveGestures(bar, m, this.seed, harmony, plan);
        arrangeSonicScenes(bar, m, this.seed);
      }
      if (thematic) {
        producePhrase(bar,m);
        if (this.edition >= 18) easePopEntrance(bar, m);
        rememberThematicBar(m,bar);
      }
      if (this.edition >= 15) m.heardHands = bar.atmosphere < 3 ? heardHands(bar) : undefined;
      // A silent seat keeps its last actual pitch. Bookmarks, the incoming
      // melodic quotation and the next chord all refer to performed notes.
      const heard = bar.notes.filter(n => n.voice === 0);
      this.voice[0] = heard.at(-1)?.pitch ?? previousLead;
      this.lastLeadMotion = heard.length ? this.voice[0] - (heard.at(-2)?.pitch ?? previousLead) : previousMotion;
      this.voice[1] = bar.notes.findLast(n => n.voice === 1)?.pitch ?? previousReply;
      this.voice[3] = bar.notes.findLast(n => n.voice === 3)?.pitch ?? previousBass;
      if (bar.position && !bridge) rememberTurns(m, heard);
      rememberVoicing(bar, m, previousHand, harmony, ringingKeys);
      if (bar.atmosphere > 0 && bar.notes.some(n => n.voice === 14)) {
        // A sustained pedal fills the entire measure, including the space
        // where the pianist and bass player have deliberately fallen silent.
        bar.lint.empty = 0;
        if (bar.atmosphere >= 3 || m.feedback === 'anchor') m.feedback = bar.lint.after > .4 ? 'space' : 'ring';
      }
      m.courseTail = bar.notes.filter(n => [2, 4].includes(n.voice) && n.course !== undefined &&
        beats - n.at < pickWindow).map(n => ({at: n.at - beats, course: n.course}));
    }
    return bar;
  }
  accompany(m, key, root, beats, melody, plan, bridge, cadence, emit, harmony) {
    const tri = triad(root),
      harmonic = root === 4 || root === 6,
      quiet = this.mood === 'Still';
    const line = harmony ? inRange(harmony.tones, 49, 74) : notesOf(key, tri, 49, 74, harmonic);
    if (m.bar === 0 || bridge === 2 || (plan.answer === 'rest' && m.dance.name !== 'Invention')) return;
    if (root === 0 && ['PAC', 'IAC'].includes(cadence)) {
      // A prepared fourth can hang over the arrival and resolve down into a third.
      const previous = this.voice[1],
        third = nearest(notesOf(key, [2], 52, 72), previous - 1);
      if (
        mod(previous - scalePitch(key, 0), 12) === 5 &&
        previous - third <= 2 &&
        previous > third &&
        previous < melody[0].pitch
      ) {
        emit(1, previous, 0, beats * 0.41, 49);
        emit(1, third, beats * 0.42, beats * 0.5, 46);
        return;
      }
    }
    if (plan.answer === 'weave') {
      // Glass replies take the lead's actual rests, including the space before a pickup.
      let end = 0;
      for (const note of [...melody, {at: beats}]) {
        const gap = note.at - end;
        if (gap >= beats * 0.075) {
          const pitch = nearest(line, (note.pitch ?? melody.at(-1).pitch) - 5);
          emit(1, pitch, end + 0.01, gap * 0.78, 60);
        }
        end = note.at + (note.length ?? 0);
      }
      return;
    }
    if (
      m.bar >= 4 &&
      !cadence &&
      (m.dance.name === 'Invention' || plan.answer === 'echo') &&
      m.subject?.length === 2
    ) {
      // The lower player enters a bar behind the stored subject. Strong
      // attacks choose from the harmony, weak notes retain passing motion.
      const source = m.subject[(m.bar + 1) % 2];
      for (const n of source) {
        const top = melody.findLast((x) => x.at <= n.at)?.pitch ?? melody[0].pitch;
        const tones = n.at === 0 ? line : harmony
          ? inRange(harmony.scale, 49, 74) : notesOf(key, [0, 1, 2, 3, 4, 5, 6], 49, 74, harmonic);
        const options = tones.filter((p) => p <= top - 3 && ![1, 6, 11].includes(mod(top - p, 12)));
        if (options.length) emit(1, nearest(options, n.pitch - 7), n.at, n.length * 0.77, 53);
      }
      return;
    }
    const sing = m.dance.name === 'Invention' || plan.answer === 'echo';
    const spans = sing
      ? melody.slice(0, quiet ? 2 : 4)
      : plan.answer === 'hold'
        ? [{at: 0, length: beats * 0.78, pitch: melody[0].pitch}]
        : [
            {at: beats * 0.25, length: beats * 0.23, pitch: melody[0].pitch},
            {at: beats * 0.66, length: beats * 0.28, pitch: melody.at(-1).pitch}
          ];
    for (const item of spans) {
      const start = item.at + (sing ? beats * 0.25 : 0);
      if (start >= beats - 0.1) continue;
      const top = melody.findLast((n) => n.at <= start)?.pitch ?? melody[0].pitch;
      const allowed = line.filter((n) => n <= top - 3 && ![1, 6, 11].includes(mod(top - n, 12)));
      if (!allowed.length) continue;
      const target = sing ? item.pitch - 9 : this.voice[1] + (top > melody[0].pitch ? -2 : 2);
      emit(
        1,
        nearest(allowed, target),
        start,
        Math.min(item.length, beats - start) * 0.93,
        cadence ? 47 : 51
      );
    }
  }
}

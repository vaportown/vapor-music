// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseTrack, formatTrack} from '../track/parse.mjs';
import {perform, limits} from '../track/perform.mjs';
import {parseKey, parseChord, pitchClassName, mod} from '../track/theory.mjs';
import {readChords, splitBars} from '../track/clips.mjs';
import {instrument, lane as laneId} from '../track/catalog.mjs';
import {sceneFields, sceneChanges} from '../track/changes.mjs';
import {writeScenes, randomSource} from './generate.mjs';
import {writeLine} from './melody.mjs';
import {makeMotif, writeMelody} from './motif.mjs';
import {rng} from './write.mjs';
import {writeEnding} from './transitions.mjs';

// Evolving a score: given a track, write one more scene and append it to the
// form. Each call is one small, explainable move (a lift, a turn of harmony,
// a break, a peak, a return), and the moves follow an arc so the music goes
// somewhere instead of wandering. The new scene is ordinary score text that
// inherits from an earlier scene, so the URL stays short and readable.

export const moves = Object.freeze(['Lift', 'Turn', 'Break', 'Peak', 'Groove']);
const evolved = /^(Lift|Turn|Break|Peak|Groove)(\d+)$/;

const pitchedFeels = [
  ['~phase3', '~phase5', '~phase7', '~ostinato', '~updown', '~broken', '~alberti', '~up'],
  ['~pump', '~synth', '~octaves', '~eighths', '~roots', '~fifths', '~two'],
  ['~sprint', '~piston'], ['~sigh', '~hocket', '~upcut', '~order']
];
const kitFeels = [['~house', '~deep', '~techno', '~disco', '~trance', '~synthpop', '~four', '~steppers'], ['~rock', '~pop', '~citypop', '~funk', '~boombap', '~lofi', '~motorik'],
  ['~half', '~trap', '~drill'], ['~dnb', '~jungle', '~breaks', '~garage'], ['~swing', '~brush', '~shuffle'], ['~bossa', '~samba', '~son', '~afro', '~dembow'],
  ['~hyperpop', '~digicore'], ['~industrial', '~hardtechno']];

// A part plays in a scene when it has a clip that is not a rest, or (for a kit) any lane that is not one.
const playing = (fields, id) => {
  const clip = fields.get(id);
  if (clip && clip !== '.') return true;
  for (const [key, value] of fields) if (key.startsWith(id + '.') && laneId(key.slice(id.length + 1)) && value !== '.') return true;
  return false;
};

/**
 * Append one scene.
 *   seed     varies the choices (defaults to the track's seed and how far it has evolved)
 *   choose   optional (options, context) → index, to let a listener or a model pick among candidate moves;
 *            each option is {move, about}. May return a promise; then evolve returns one too.
 * Returns {text, track, scene, move, about, changes, at}: the new score text, its parsed form, what changed in words,
 * and the index in the form where the new scene first plays (everything before it is untouched).
 */
export function evolve(input, {seed = null, choose = null} = {}) {
  const track = typeof input === 'string' ? parseTrack(input) : parseTrack(formatTrack(input));
  if (!track.form.length) throw new RangeError('A score grows from its last scene; this one has no scene that plays');
  const count = track.scenes.filter(scene => evolved.test(scene.name)).length;
  const r = randomSource((seed ?? track.seed) * 7907 + count * 104729 + 13);
  const pick = list => list[Math.floor(r() * list.length)];
  const parts = track.parts.map(part => ({...part, entry: instrument(part.inst)})).filter(part => part.entry);
  // A piece that already has an ending keeps it: new scenes go in before the fade, which is pushed later.
  const fades = name => (sceneFields(track, name).get('into') ?? '').split('.').includes('fade');
  const ending = track.form.length > 1 && fades(track.form.at(-1)) ? track.form.at(-1) : null;
  const last = ending ? track.form.at(-2) : track.form.at(-1), lastFields = sceneFields(track, last);
  // The fullest scene is home: lifts and peaks build on it, grooves return to it.
  let full = last, most = -1;
  for (const name of new Set(track.form)) {
    if (evolved.test(name) && !/^Groove/.test(name)) continue;
    const fields = sceneFields(track, name), n = parts.filter(part => playing(fields, part.id)).length;
    if (n > most) { most = n; full = name; }
  }
  const home = sceneFields(track, full);
  const keyOf = fields => { const k = fields.get('key'); if (!k || k === '.') return track.key; try { return parseKey(k); } catch { return track.key; } };
  const homeKit = parts.find(part => part.entry.kind === 'kit' && playing(home, part.id));
  const clean = fields => { for (const key of [...fields.keys()]) if (/\.(lp|hp|oct|dly|rev|grain|vol)$/.test(key)) fields.delete(key); fields.delete('energy'); fields.delete('into'); return fields; };
  const rewriteLines = (fields, variant) => {
    // Any composed line (written in the key frame) is rewritten to fit the scene's chords.
    const sceneKey = keyOf(fields), chordText = fields.get('chords');
    if (!chordText || chordText === '.') return;
    const bars = readChords(chordText), chords = Array.from({length: Math.max(4, bars.length)}, (_, i) => { try { return parseChord(bars[i % bars.length][0].symbol, sceneKey); } catch { return null; } });
    if (chords.some(c => !c)) return;
    let other = null;
    for (const part of parts) {
      const clip = fields.get(part.id);
      if (!clip || !clip.startsWith('K') || part.entry.role !== 'melody' || splitBars(clip).length < 2) continue;
      const digits = splitBars(clip.slice(1)).join(',').replace(/[^1-9]/g, '').length;
      const kind = /q\d/.test(clip) ? 'chop' : digits > chords.length * 5 ? 'line' : digits < chords.length * 1.5 ? 'sparse' : 'hook';
      const lineSeed = (seed ?? track.seed) * 31 + count * 17 + variant + part.id.length * 7;
      if (kind === 'chop') {
        const line = writeLine({kind, key: sceneKey, chords, seed: lineSeed, against: null});
        fields.set(part.id, line.text);
        continue;
      }
      // The same motif writer the composer uses: a phrase that states an idea and answers it over these chords.
      const r = rng(lineSeed);
      const symbols = Array.from({length: chords.length}, (_, i) => bars[i % bars.length].map(slot => slot.symbol).join('.'));
      const motif = makeMotif({kind, r: r.fork(1), density: 1});
      const line = writeMelody({motif, key: sceneKey, chords: symbols, r: r.fork(2), form: other ? 'free' : 'period', develop: 'state', colourful: .45, against: other});
      fields.set(part.id, line.text); other = line.notes;
    }
  };

  const options = {
    Lift() {
      const fields = clean(new Map(home)), said = [];
      const arps = parts.filter(part => ['pluck', 'mallets', 'plucked'].includes(part.entry.family) && playing(fields, part.id));
      const beds = parts.filter(part => ['pad', 'keys', 'bowed', 'voice'].includes(part.entry.family) && part.entry.role === 'chords' && playing(fields, part.id));
      const kit = parts.find(part => part.entry.kind === 'kit' && playing(fields, part.id));
      const choices = [];
      if (arps.length) choices.push(() => { const part = pick(arps); fields.set(part.id + '.oct', '1'); said.push(part.id + ' climbs an octave'); });
      if (beds.length) choices.push(() => { const part = pick(beds); fields.set(part.id + '.lp', '900~14000'); said.push(part.id + ' opens up'); });
      if (kit && !fields.has(kit.id + '.sh')) choices.push(() => { fields.set(kit.id + '.sh', '4264426442644264'); said.push('a shaker joins'); });
      if (kit && !fields.has(kit.id + '.tb')) choices.push(() => { fields.set(kit.id + '.tb', '--6---6---6---6-'); said.push('tambourine on the offbeats'); });
      if (arps.length) choices.push(() => { const part = pick(arps); fields.set(part.id + '.dly', '42'); said.push(part.id + ' trails more echo'); });
      for (let i = 0; i < 2 && choices.length; i++) choices.splice(Math.floor(r() * choices.length), 1)[0]();
      return {fields, about: said.join('; ') || 'the groove holds', repeat: 2};
    },
    Turn() {
      const fields = clean(new Map(lastFields)), key = keyOf(fields), minor = key.steps.includes(3) && !key.steps.includes(4);
      const bars = splitBars(fields.get('chords') ?? (minor ? 'i' : 'I'));
      const ways = [];
      if (new Set(bars).size > 1) ways.push(() => { fields.set('chords', bars[0]); return 'the harmony settles on one chord'; });
      if (bars.length >= 4) ways.push(() => { fields.set('chords', [...bars.slice(bars.length / 2), ...bars.slice(0, bars.length / 2)].join(',')); return 'the progression starts from its middle'; });
      ways.push(() => { fields.set('chords', minor ? pick(['ivm9,bVII13,bIIImaj9,bVImaj7', 'bVImaj9,bVII6,vm7,i9', 'ivm9,ivm9,bVImaj7,V7b9']) : pick(['IVmaj9,iii7,ii9,V13sus', 'vi9,IVmaj9,ii9,Vsus', 'bVImaj7,bVII6,Imaj9,Imaj9'])); return 'the harmony moves away'; });
      if (bars.length >= 2) ways.push(() => { const next = bars.slice(); next[next.length - 1] = minor ? pick(['V7b9', 'bII7', 'bVII13']) : pick(['ivm6', 'bVII13', 'V7b9']); fields.set('chords', next.join(',')); return 'a borrowed chord turns the last bar'; });
      if (!fields.get('key') || fields.get('key') === '.') ways.push(() => { const tonic = pitchClassName(mod(key.tonic + (minor ? 3 : 2), 12)); fields.set('key', tonic + (key.scale === 'maj' ? '' : key.scale === 'min' ? 'm' : '.' + key.scale)); return 'the key lifts'; });
      const about = pick(ways)();
      rewriteLines(fields, 3);
      return {fields, about, repeat: 1};
    },
    Break() {
      const fields = clean(new Map(lastFields)), out = [];
      // The rhythm section steps back, but a break is never silence: whatever would be the last voice standing stays.
      const sounding = () => parts.filter(part => part.entry.kind !== 'field' && playing(fields, part.id));
      const leaves = part => part.entry.kind === 'kit' || part.entry.role === 'bass' || (part.entry.family === 'keys' && part.entry.role === 'chords');
      for (const part of parts) {
        if (!playing(fields, part.id) || !leaves(part) || sounding().filter(other => other.entry.kind !== 'kit').every(other => other === part)) continue;
        for (const key of [...fields.keys()]) if (key.startsWith(part.id + '.')) fields.delete(key);
        fields.set(part.id, '.'); out.push(part.id);
      }
      const bed = parts.find(part => part.entry.family === 'pad' && playing(fields, part.id))
        ?? parts.find(part => part.entry.role === 'chords' && part.entry.kind === 'pitched' && playing(fields, part.id));
      if (bed) fields.set(bed.id + '.lp', '700~9000');
      fields.set('energy', '55');
      return {fields, about: (out.length ? out.join(' and ') + (out.length > 1 ? ' drop out' : ' drops out') : 'everything thins') + (bed ? '; ' + bed.id + ' slowly opens' : ''), repeat: 1};
    },
    Peak() {
      const fields = clean(new Map(home)), said = [];
      // Bring back every line that has been written anywhere and is resting here.
      for (const part of parts) {
        if (playing(fields, part.id) || part.entry.kind === 'field') continue;
        const earlier = track.scenes.map(scene => sceneFields(track, scene.name).get(part.id)).find(clip => clip && clip !== '.');
        if (earlier) { fields.set(part.id, earlier); said.push(part.id + ' returns'); }
      }
      rewriteLines(fields, 5);
      const arp = parts.find(part => part.entry.family === 'pluck' && playing(fields, part.id));
      if (arp) fields.set(arp.id + '.oct', '1');
      fields.set('energy', '100');
      return {fields, about: 'everyone plays' + (said.length ? '; ' + said.join(', ') : ''), repeat: 2};
    },
    Groove() {
      const fields = clean(new Map(home)), swaps = [];
      for (const part of parts) {
        const clip = fields.get(part.id);
        if (!clip) continue;
        const pool = (part.entry.kind === 'kit' ? kitFeels : pitchedFeels).find(feel => feel.includes(clip));
        if (pool) swaps.push(() => { const next = pick(pool.filter(name => name !== clip)); for (const key of [...fields.keys()]) if (part.entry.kind === 'kit' && key.startsWith(part.id + '.')) fields.delete(key); fields.set(part.id, next); return part.id + ' switches to ' + next.slice(1); });
      }
      const about = swaps.length ? pick(swaps)() : 'back to the groove';
      return {fields, about: 'back home; ' + about, repeat: 2};
    }
  };
  // The arc: where the last scene was decides what can follow.
  const lastMove = evolved.exec(last)?.[1] ?? null, ended = fades(last);
  // After a fade with nothing behind it the music comes back in through a break; otherwise the last move decides what may follow.
  const next = ended ? ['Break'] : {Lift: ['Turn', 'Break'], Turn: ['Break', 'Peak', 'Groove'], Break: ['Peak'], Peak: ['Groove', 'Turn'], Groove: ['Lift', 'Turn']}[lastMove] ?? ['Lift', 'Turn'];
  const candidates = next.map(move => ({move, ...options[move]()}));
  const finish = index => {
    const chosen = candidates[Math.max(0, Math.min(candidates.length - 1, index | 0))];
    const kitPlaying = homeKit && playing(chosen.fields, homeKit.id);
    const entering = !!homeKit && !kitPlaying && chosen.move === 'Break'; // a Break is followed by a Peak
    writeEnding(chosen.fields, r, {
      kit: kitPlaying || entering ? homeKit.id : null, groove: homeKit && home.get(homeKit.id),
      entering, lift: chosen.move === 'Break', repeat: chosen.repeat > 1,
      canStop: false // an arbitrary handwritten bar may have only one sounding beat
    });
    // The number counts evolved scenes; it steps past any name the score already uses.
    let number = count + 1;
    while (track.scenes.some(scene => scene.name === chosen.move + number)) number++;
    const name = chosen.move + number;
    const known = track.scenes.map(scene => ({name: scene.name, fields: sceneFields(track, scene.name)}));
    const [line] = writeScenes([{name, fields: chosen.fields}], known, parts.filter(part => part.entry.kind === 'kit').map(part => part.id));
    track.scenes.push(parseTrack('v' + track.version + '/' + line).scenes[0]);
    if (ending) track.form.pop();
    for (let i = 0; i < chosen.repeat; i++) track.form.push(name);
    if (ending) track.form.push(ending);
    const text = formatTrack(track), parsed = parseTrack(text);
    // A scene past the length limit would never be heard: say so instead of writing it.
    const heard = perform(parsed);
    if (heard.seconds >= limits.seconds || heard.warnings.some(w => /is cut at/.test(String(w?.message ?? w)))) throw new RangeError('This score is already as long as a score can be (' + limits.seconds / 60 + ' minutes); start a new one');
    return {text, track: parsed, scene: name, move: chosen.move, about: chosen.about, changes: sceneChanges(parsed, last, name), at: track.form.indexOf(name)};
  };
  if (!choose) return finish(Math.floor(r() * candidates.length));
  const answer = choose(candidates.map(({move, about}) => ({move, about})), {title: track.title, form: track.form.slice(), last});
  return typeof answer?.then === 'function' ? answer.then(finish, () => finish(0)) : finish(answer);
}

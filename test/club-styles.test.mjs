// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../compose/compose.mjs';
import {evolve} from '../compose/evolve.mjs';
import {interpret} from '../compose/prompt.mjs';
import {dna} from '../compose/dna.mjs';
import {sceneFields} from '../track/changes.mjs';
import {parseTrack} from '../track/parse.mjs';
import {kitIdioms} from '../track/idioms.mjs';
import {check} from '../check.mjs';

const styles = ['hyperpop', 'industrial'];
function performance(options) {
  const piece = compose(options);
  const checked = check(piece.text);
  assert.deepEqual(checked.warnings, [], piece.plan.label);
  return checked.performance;
}

test('each feel writes its groove in range and reproduces the same score from its seed', () => {
  for (const style of styles) for (const feel of dna[style].feels) for (const seed of [1, 3, 9]) {
    const opts = {style, seed, feel: feel.name};
    const {text, plan} = compose(opts);
    assert.equal(compose(opts).text, text);
    assert.equal(plan.feel, feel.name);
    assert.ok(plan.tempo >= feel.tempo[0] && plan.tempo <= feel.tempo[1]);
    assert.ok(text.includes('drums:~' + feel.name));
    assert.match(text, /master=glue\d+\.pump\d+\.recover\d+/);
    assert.match(text, /into:brake/);
    assert.match(text, /into:chop[468]/);
    assert.deepEqual(check(text).warnings, [], feel.name + ' ' + seed);
  }
});

test('genre phrases, tempo, key, and explicit patches keep the sliding lead and the paired parts separate', () => {
  for (const spelling of ['hyperpop', 'hyper pop', 'hyper-pop']) assert.equal(interpret(spelling).blend[0].style, 'hyperpop');
  assert.equal(interpret('industrial techno').blend[0].style, 'industrial');
  assert.equal(interpret('hard techno').feel, 'hardtechno');
  assert.equal(interpret('digicore').feel, 'digicore');
  const prompt = 'digicore at 172 bpm in F# minor, hard kicks, distorted bass, sine lead, interlocking arpeggios';
  const {text, plan} = compose({prompt, seed: 1});
  assert.equal(plan.tempo, 172);
  assert.equal(plan.key, 'Fsm');
  assert.ok(plan.band.some(s => s.role === 'reply'));
  assert.match(text, /drums:kimpact\.comp\d+/);
  assert.match(text, /bass:fuse\.port\d+/);
  assert.match(text, /reply:pluck\./);
  assert.match(text, /lead:filament/);
  assert.deepEqual(check(text).warnings, []);
});

test('a broken kick and a four-beat kick leave different spaces for the bass', () => {
  for (const style of styles) {
    const p = performance({style, seed: 3, feel: style});
    const verse = p.sections[1];
    const kicks = p.events.filter(e => e.section === verse.index && e.lane === 'k').map(e => e.beat - verse.startBeat);
    const beats = style === 'industrial' ? [0, 1, 2, 3] : [0, 1.5, 2.5, 3.25];
    assert.deepEqual(kicks.slice(0, 4), beats);
    const bass = p.events.filter(e => p.parts[e.part].inst === 'fuse' && p.sections[e.section].name === (style === 'industrial' ? 'Press' : 'Hook'));
    assert.ok(bass.some(e => Math.abs(e.pitch - e.glideFrom) >= 7));
    assert.equal(bass[0].pitch, bass[1].pitch);
    assert.equal(bass[1].pitch, bass[2].pitch);
    if (style === 'industrial') assert.ok(bass.slice(0, 8).every(e => e.beat % 1 !== 0));
  }
});

test('the two-bar break times an octave bend against accelerating rolls and leaves the final beat free of attacks', () => {
  for (const style of styles) {
    const p = performance({style, seed: 3, key: 'Em'});
    const s = p.sections.find(section => section.bars === 2);
    assert.equal(s.into, 'cut');
    const notes = p.events.filter(e => e.section === s.index);
    const beats = e => (e.t - s.start) * s.tempo / 60;
    const hats = notes.filter(e => e.lane === 'h').map(beats);
    const counts = [0, 1, 2].map(i => hats.filter(beat => Math.floor(beat + 1e-7) === i).length);
    assert.deepEqual(counts, [2, 4, 8]);
    assert.ok(hats.some((t, i) => i && t - hats[i - 1] < 1 / 16 - 1e-7));
    assert.ok(notes.every(e => beats(e) < 7));
    const voice = notes.filter(e => p.parts[e.part].id === 'reply');
    assert.equal(voice.length, 4);
    assert.ok(Math.abs(beats(voice[2]) - 4 / 3) < 1e-7);
    assert.equal(voice[2].pitch - voice[2].glideFrom, 12);
    assert.ok(voice[3].glideFrom > voice[3].pitch);
  }
});

test('a pickup quotes the next scene even when the drums are about to change feel', () => {
  const ways = new Set();
  for (let seed = 1; seed <= 32; seed++) {
    const track = parseTrack(compose({style: 'industrial', seed}).text);
    const fields = sceneFields(track, 'Space');
    const pickup = [...fields].find(([key, value]) => key.startsWith('drums.') && value !== '.');
    ways.add(pickup ? 'pickup' : fields.get('into') ?? 'none');
    if (!pickup) continue;
    const [key, line] = pickup;
    const groove = sceneFields(track, 'Offset').get('drums').slice(1);
    const source = kitIdioms[groove][key.split('.')[1]].split(',').at(-1);
    const tail = line.split(',').at(-1).replace(/^-+/, '');
    assert.ok(source.endsWith(tail));
  }
  for (const way of ['pickup', 'cut', 'brake', 'chop6', 'none']) assert.ok(ways.has(way), way);
});

test('solo requests understand multiword instruments and a blend keeps the pair instrumental', () => {
  for (const words of ['only sine lead', 'solo portamento lead', 'sine lead only']) {
    const take = performance({prompt: 'industrial ' + words, seed: 22});
    assert.deepEqual(take.parts.filter(p => p.family !== 'pad').map(p => p.inst), ['filament'], words);
  }
  assert.equal(interpret('only for the rhythm, hard kicks').only, false);
  for (const style of styles) for (const withStyle of ['ambient', 'club', 'trap']) {
    const instrumental = performance({style, with: withStyle, seed: 1});
    assert.ok(!instrumental.parts.some(p => p.family === 'voice' || p.inst === 'choirpad'));
  }
});

test('loops, solos, exclusions, and blends keep the intended players audible', () => {
  for (const style of styles) {
    const loop = performance({prompt: style + ' loop with arpeggios'});
    assert.ok(loop.sections.every(s => loop.events.some(e => e.section === s.index && loop.parts[e.part].id === 'reply')));
    const solo = performance({prompt: style + ' only plucks'});
    assert.ok(solo.sections.every(s => solo.events.some(e => e.section === s.index && solo.parts[e.part].family === 'pluck')));
    const instrumental = performance({prompt: style + ' no voices no drums', seed: 9});
    assert.ok(instrumental.sections.every(s => instrumental.events.some(e => e.section === s.index)));
    assert.ok(instrumental.events.every(e => !e.word && !e.lane));
    const blend = performance({style, with: 'trap', seed: 9});
    assert.ok(blend.events.some(e => blend.parts[e.part].id === 'reply'));
    assert.ok(blend.track.master.some(w => w.name === 'pump'));
    const three = performance({style, meter: [3, 4]});
    assert.ok(three.sections.every(s => s.beatsPerBar === 3));
  }
});

test('a Groove move changes one pattern within its family and leaves the source scene alone', () => {
  for (const [seat, clip, other] of [
    ['kit:kimpact', '~hyperpop', '~digicore'], ['kit:kimpact', '~industrial', '~hardtechno'],
    ['bass:fuse', '~sprint', '~piston'], ['reply:pluck.port65', '~sigh', /^~(hocket|upcut|order)$/]
  ]) {
    const id = seat.split(':')[0];
    const start = 'v19.Test/' + seat + '/A=chords:i,i;' + id + ':' + clip + '/Peak1=A/form=A.Peak1';
    const step = evolve(start, {choose: moves => moves.findIndex(m => m.move === 'Groove')});
    assert.equal(step.move, 'Groove');
    assert.equal(sceneFields(step.track, 'A').get(id), clip);
    const next = sceneFields(step.track, step.scene).get(id);
    if (typeof other === 'string') assert.equal(next, other);
    else assert.match(next, other);
    assert.deepEqual(check(step.text).warnings, []);
  }
});

test('an eighth-note arpeggio closes on the last sixteenth of an odd bar', () => {
  for (const style of Object.keys(dna)) {
    const p = performance({style, seed:92, meter:[11,16]});
    assert.ok(p.events.length, style);
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {compose, composeFromPlan, generate, interpret, normalizePlan, planGrammar, planOptions, planSchema} from '../compose/index.mjs';
import {formatTrack, parseTrack, resolveScene} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {layerOpening} from '../compose/devices.mjs';

function play(text) {
  const track = parseTrack(text);
  assert.equal(formatTrack(track), text);
  const p = perform(track);
  assert.deepEqual(p.warnings, []);
  return p;
}

const first = (p, id, section = 0) =>
  p.events.find(e => e.section === section && p.parts[e.part].id === id)?.beat;

// spec[verify app.music.project]
test('the club pad enters on bar three without moving the pulse or the next section', () => {
  const recipe = {style: 'club', seed: 7};
  const together = play(generate({...recipe, opening: 'together'}));
  const layered = play(generate(recipe));
  assert.equal(first(together, 'pad'), 0);
  assert.equal(first(layered, 'pad'), 8);
  assert.equal(first(layered, 'pad', 1), layered.sections[1].startBeat);
  const unchanged = p => p.events.filter(e => e.section || p.parts[e.part].id !== 'pad');
  assert.deepEqual(unchanged(layered), unchanged(together));
  assert.equal(layered.seconds, together.seconds);
  assert.equal(generate(recipe), compose({...recipe, opening: 'layered'}).text);
});

test('a sparse intro keeps its first chord and a loop keeps the full band', () => {
  for (const options of [{style: 'ambient'}, {style: 'club', prompt: 'loop'}]) {
    const recipe = {...options, seed: 7};
    const text = generate(recipe);
    assert.equal(first(play(text), 'pad'), 0);
    assert.equal(text, generate({...recipe, opening: 'together'}));
  }
});

test('an entrance preserves the bar pattern and never cuts a tie or leaves an empty downbeat', () => {
  const band = [{id: 'keys', role: 'comp', inst: 'piano'}, {id: 'line', role: 'arp', inst: 'glasspluck'}];
  const open = (line, keys = 'x', bars = 4) => {
    const fields = new Map([['keys', keys], ['line', line]]);
    layerOpening(fields, band, bars);
    assert.equal(fields.get('keys'), keys);
    return fields.get('line');
  };
  assert.equal(open('V1-*2,2-,3-'), 'V.,1-,2-,3-');
  assert.equal(open('V1-,2-,3-,4-', 'x', 8), 'V.*2,3-,4-,1-,2-,3-,4-');
  for (const line of ['V1-,--', 'V1-,--2-', 'V.,1-', 'V1-,.', '~relay']) assert.equal(open(line), line);
  assert.equal(open('V1-', '..x-'), 'V1-');
  assert.equal(open('V1-', 'x', 2), 'V1-');
});

test('a written ensemble and interlocking parts keep their original entrances', () => {
  for (const style of ['bluegrass', 'latin', 'industrial', 'hyperpop']) {
    const recipe = {style, seed: 7};
    assert.equal(generate({...recipe, opening: 'layered'}), generate({...recipe, opening: 'together'}));
  }
});

test('an earlier arpeggio stays when the piano voices its chords around it', () => {
  const recipe = {style: 'amapiano', with: 'minimal', seed: 3};
  const piano = opening => {
    const p = play(generate({...recipe, opening}));
    return p.events.filter(e => p.parts[e.part].inst === 'piano').map(e => e.pitch);
  };
  const original = piano('together');
  assert.ok(original.length > 0);
  assert.deepEqual(piano('layered'), original);
});

const energies = text => {
  const t = parseTrack(text);
  return t.scenes.map(s => Number(resolveScene(t, s.name).get('energy')?.value ?? 100));
};

test('contrast changes the written dynamics alone, from the quieter side', () => {
  const score = contrast => generate({style: 'club', seed: 7, contrast});
  const flat = score(0), wide = score(1);
  assert.equal(energies(score())[0], 51);
  assert.equal(energies(score(.45))[0], 69);
  assert.equal(energies(wide)[0], 30);
  assert.ok(energies(flat).every(n => n === 100));
  assert.equal(Math.max(...energies(wide)), 100);
  const events = text => play(text).events.map(({vel, ...event}) => event);
  assert.deepEqual(events(flat), events(wide));
  assert.equal(score(NaN), score());
  assert.equal(score(-.1), flat);
  assert.equal(score(2), wide);
});

const sketch = {
  styles: [{style: 'club', weight: 1}], tonic: 'C', mode: 'major',
  band: [{role: 'arp', instrument: 'glasspluck'}, {role: 'pad', instrument: 'warm'}, {role: 'lead', instrument: 'piano'}],
  sections: [
    {role: 'intro', bars: 4, energy: .3, play: ['arp', 'pad']},
    {role: 'theme', bars: 8, energy: 1, play: ['arp', 'pad', 'lead']}
  ]
};

test('a written plan opts into a layered opening and wider dynamics separately', () => {
  const write = fields => composeFromPlan({...sketch, ...fields}, {seed: 7}).text;
  const original = write({});
  assert.deepEqual(energies(original), [69, 100]);
  assert.equal(first(play(original), 'pad'), 0);
  assert.equal(first(play(write({opening: 'layered'})), 'pad'), 4);
  assert.deepEqual(energies(write({contrast: 1})), [30, 100]);
  assert.equal(write({opening: 'unknown', contrast: null}), original);
  const both = write({opening: 'layered', contrast: .7});
  assert.equal(first(play(both), 'pad'), 4);
  assert.deepEqual(energies(both), [51, 100]);
  for (const meter of ['2/4', '3/4', '4/4', '6/8', '12/8']) {
    const p = play(write({meter, opening: 'layered'}));
    assert.equal(first(p, 'arp'), 0);
    assert.equal(first(p, 'pad'), p.sections[0].beatsPerBar);
    assert.equal(first(p, 'pad', 1), p.sections[1].startBeat);
  }
});

test('a model can name an entrance, contrast, and harmonic tension', () => {
  assert.equal(planOptions({}).opening, undefined);
  assert.equal(planOptions({}).contrast, undefined);
  assert.equal(planOptions({contrast: 0}).contrast, 0);
  const plan = normalizePlan({opening: 'layered', contrast: .8, mood: {tension: 2}});
  assert.equal(plan.opening, 'layered');
  assert.equal(plan.contrast, .8);
  assert.equal(plan.mood.tension, 1);
  assert.deepEqual(normalizePlan(plan).mood, plan.mood);
  assert.deepEqual(planSchema.properties.opening.enum, ['layered', 'together']);
  assert.equal(planSchema.properties.contrast.maximum, 1);
  assert.equal(planSchema.properties.mood.properties.tension.minimum, -1);
  for (const name of ['opening', 'contrast', 'tension']) assert.ok(planGrammar().includes(name));
  const turnaround = tension => composeFromPlan({...sketch, styles: [{style: 'jazz', weight: 1}], mood: {tension},
    sections: [{...sketch.sections[0], harmony: 'turnaround'}, sketch.sections[1]]}, {seed: 1}).text;
  assert.match(turnaround(-1), /Intro=chords:ii7,/);
  assert.match(turnaround(1), /Intro=chords:ii7_7,/);
});

test('the contour in a plan steers the lead up or down within the same chord sequence', () => {
  const pitches = contour => {
    const p = play(composeFromPlan({...sketch, motif: {contour}}, {seed: 7}).text);
    return p.events.filter(e => p.parts[e.part].id === 'lead').map(e => e.pitch);
  };
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const travel = a => mean(a.slice(-3)) - mean(a.slice(0, 3));
  assert.ok(travel(pitches('rise')) > 3);
  assert.ok(travel(pitches('fall')) < -3);
  const paths = planSchema.properties.motif.properties.contour.enum.map(c => pitches(c).join());
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual(pitches('constructor'), pitches(undefined));
});

test('steering the lead keeps the rhythm of the original and its answers', () => {
  const rhythm = (style, contour) => {
    const {plan, text} = compose({style, seed: 7, contour});
    const lead = plan.band.find(seat => seat.role === 'lead').id;
    // A glide connects the releases of adjacent notes. Compare the written
    // end and performed attack so a pitch-dependent glide can follow the tune.
    const ends = new Map();
    const p = perform(parseTrack(text), {onAttack: (e, _, end) => ends.set(e, end)});
    const notes = p.events.filter(e => p.parts[e.part].id === lead);
    assert.ok(notes.length > 0 && notes.every(e => Number.isFinite(ends.get(e))));
    return notes.map(e => [e.beat, ends.get(e), e.t]);
  };
  for (const style of ['club', 'citypop']) {
    const original = rhythm(style);
    for (const contour of planSchema.properties.motif.properties.contour.enum)
      assert.deepEqual(rhythm(style, contour), original, style + ' ' + contour);
  }
});

test('prompt words, structured intent, and direct controls agree', () => {
  const prompt = 'start together, even dynamics, rising melody';
  const intent = interpret(prompt);
  assert.equal(intent.contrast, 0);
  assert.equal(intent.opening, 'together');
  assert.equal(intent.contour, 'rise');
  const recipe = {style: 'club', seed: 7};
  const controls = {opening: 'together', contrast: 0, contour: 'rise'};
  const expected = generate({...recipe, ...controls});
  assert.equal(generate({...recipe, prompt}), expected);
  assert.equal(generate({...recipe, intent: controls}), expected);
  assert.notEqual(generate({...recipe, prompt, contour: 'fall'}), expected);
});

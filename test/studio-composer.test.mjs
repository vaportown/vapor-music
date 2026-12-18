// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readClip} from '../track/clips.mjs';
import {resolveScene} from '../track/parse.mjs';
import {generate, styleNames, surprise} from '../compose/index.mjs';
import {composeScore, starter, styles} from '../studio/composer.mjs';
import {clipFor, excerpt, performanceFor, replaceClip} from '../studio/core.mjs';
import {demos} from '../studio/demos.mjs';
import {playerDemos} from '../studio/player-demos.mjs';

test('Surprise keeps the original recipes and the player keeps the exact published scores', () => {
  // Re-composing Violet Avenue places the bass and mallets in range and
  // gives the guitar an answer. Gold Window picks from a fretboard grip.
  const revisions = new Map([
    [4, score => score],
    [59, score => score
      .replace('bass:fingerbass.lp800/', 'bass:fingerbass.lp800.reg43/')
      .replace('loop:vibes.vol-2.lp5000.vo=rootless.n3/', 'loop:vibes.vol-2.lp5000.vo=rootless.n3.reg67/')
      .replace(';gtr:K.,.,.,.,.,.,.,.', ';gtr:K5-------b4-------,b4---------------*2,5-------s5-------,5-------b4-------,b4---------------*2,5---------------')],
    [121, score => score.replace('gtr:steel.rev35.vo=rootless.n3/', 'gtr:steel.rev35.vo=guitar.n3/')],
  ]);
  assert.deepEqual(playerDemos.map(d => d.seed), [...revisions.keys()]);
  for (const {a, seed, published} of playerDemos) {
    assert.equal(createHash('sha256').update(a).digest('hex'), published);
    const recipe = {...surprise(seed), instrumental: true};
    const original = revisions.get(seed)(a);
    assert.equal(generate({...recipe, opening: 'together', contrast: .45}), original);
    const current = composeScore({seed});
    assert.equal(current, generate(recipe));
    // Different dynamics can change which earlier scene saves the most
    // space. Compare every field after resolving those references.
    const before = performanceFor(original).track, after = performanceFor(current).track;
    const levels = seed === 59 ? [51, 79, 86, 80, 58, 93, 55] : [58, 72, 79, 93, 76, 97, 72, 100, 58];
    const fields = (track, name) => {
      const values = new Map([['into', 'none'], ['energy', '100']]);
      for (const [key, field] of resolveScene(track, name)) if (field.value !== '.') values.set(key, field.value);
      return values;
    };
    assert.deepEqual(after.form, before.form);
    assert.deepEqual(after.parts, before.parts);
    for (const [i, {name}] of before.scenes.entries()) {
      const expected = fields(before, name), actual = fields(after, name);
      if (seed === 121 && i === 0) expected.set('pad', '.,x*3');
      expected.set('energy', String(levels[i]));
      assert.deepEqual(actual, expected);
    }
  }
});

test('every composer style has one numbered arrangement and a production guide', () => {
  assert.deepEqual(demos.map(d => d.source.style).sort(), [...styleNames].sort());
  for (const d of demos) assert.ok(d.family && d.production);
  for (const key of ['title', 'style', 'published', 'cue', 'production']) assert.equal(new Set(demos.map(d => d[key])).size, demos.length);
  assert.equal(new Set(demos.map(d => d.source.style)).size, demos.length);
});

for (const {title, source, a, b, part, section} of demos) {
  test(title + ' separates production edits from the single phrase in B', () => {
    const sketch = generate({...source, instrumental: true});
    assert.notEqual(a, sketch);
    assert.equal(performanceFor(sketch).track.seed, performanceFor(a).track.seed);
    const scope = {part, section};
    const clip = clipFor(b, scope);
    assert.notEqual(clip, clipFor(a, scope));
    assert.equal(replaceClip(a, {...scope, clip}), b);
    for (const score of [a, b]) {
      const p = performanceFor(score);
      assert.ok(p.seconds > 90);
      assert.ok(p.sections.length > 4);
      assert.ok(!p.parts.some(v => v.inst === 'glasspluck' || v.inst === 'emma'));
      const {startBar: start, bars} = p.sections[section];
      const range = {start, end: start + bars};
      const mix = performanceFor(excerpt(score, range));
      assert.equal(mix.sections[0].bars, bars);
      const solo = performanceFor(excerpt(score, {...range, part}));
      assert.deepEqual(solo.parts.map(v => v.id), [part]);
      assert.equal(solo.sections[0].bars, bars);
    }
  });
}

test('New exposes the player styles, keeps the chosen seed, and offers a four-bar sketch', () => {
  assert.deepEqual(styles.map(s => s.id), styleNames);
  for (const style of ['lofi', 'chamber', 'club']) {
    const opts = {style, seed: 4};
    assert.equal(composeScore(opts), generate({...opts, instrumental: true}));
  }
  const p = performanceFor(starter);
  assert.deepEqual(p.sections.map(s => s.bars), [4]);
  assert.equal(p.parts.find(v => v.id === 'lead').inst, 'jazzgtr');
});

test('New rejects unusable inputs without substituting another seed or style', () => {
  for (const seed of [-1, 1.5, '4', NaN, Infinity, 2 ** 32]) assert.throws(() => composeScore({seed}), /seed/);
  assert.throws(() => composeScore({style: 'unknown'}), /style/);
});

test('each library mix makes a new instrumental without changing the seed or form', () => {
  for (const style of styleNames) {
    const opts = {style, seed: 4};
    const plain = composeScore(opts);
    const mixed = composeScore({...opts, mix: true});
    const p = performanceFor(mixed);
    const source = performanceFor(plain);
    assert.notEqual(mixed, plain, style);
    assert.notEqual(mixed, demos.find(d => d.source.style === style).a);
    assert.equal(p.track.seed, opts.seed);
    assert.equal(p.track.title, source.track.title);
    assert.deepEqual(p.track.form, source.track.form);
    assert.deepEqual(p.sections.map(s => s.bars), source.sections.map(s => s.bars));
    assert.ok(!p.parts.some(v => ['glasspluck', 'emma'].includes(v.inst)), style);
  }
});

test('the club mix keeps the first pad when the arpeggio gives way to offbeat keys', () => {
  const p = performanceFor(composeScore({style: 'club', seed: 7, mix: true}));
  assert.ok(!p.parts.some(part => part.id === 'arp'));
  assert.equal(p.events.find(e => p.parts[e.part].id === 'pad').beat, 0);
  assert.equal(resolveScene(p.track, 'Intro').get('energy').value, '51');
});

test('the library mix keeps its peak instruments as the section dynamics widen', () => {
  const field = (style, name, part) => {
    const p = performanceFor(composeScore({style, seed: 7, mix: true}));
    return resolveScene(p.track, name).get(part)?.value;
  };
  assert.equal(field('trap', 'B', 'pick'), 'V..1...3.....1...,..2...1...3.....');
  assert.equal(field('cinematic', 'Develop', 'violins'), 'V3-----2-,1---2-3-,2-----1-,3-------');
  assert.equal(field('industrial', 'Wind', 'vent.lp'), '5400');
  assert.equal(field('industrial', 'Offset', 'vent.lp'), '780~3700');
});

test('the trap answer puts a single attack at a time across the three plucks', () => {
  const input = {style: 'trap', seed: 0, mix: true};
  const first = composeScore(input);
  assert.equal(first, composeScore(input));
  assert.notEqual(first, composeScore({...input, seed: 2}));
  const {parts, events} = performanceFor(first);
  const plucks = events.filter(e => ['pick', 'zip', 'pin'].includes(parts[e.part].id));
  assert.equal(new Set(plucks.map(e => e.part)).size, 3);
  assert.equal(new Set(plucks.map(e => e.beat)).size, plucks.length);
});

test('industrial drafts and both Shear Pin takes leave the upper percussion to noise', () => {
  const {a, b} = demos.find(d => d.source.style === 'industrial');
  for (const score of [a, b, ...[0, 4, 7].map(seed => composeScore({style: 'industrial', mix: true, seed}))]) {
    const {events} = performanceFor(score);
    assert.ok(!events.some(e => e.lane === 'cb' || e.lane === 'r'));
    assert.ok(events.some(e => e.lane === 'lt'));
    assert.ok(events.some(e => e.lane === 'o'));
  }
});

test('the upright frames the two mallet cycles in Second Hand', () => {
  const {a, b} = demos.find(d => d.source.style === 'minimal');
  for (const score of [a, b]) {
    const {events, parts} = performanceFor(score);
    const piano = events.filter(e => parts[e.part].inst === 'upright');
    const pickup = events.find(e => parts[e.part].inst === 'vibes');
    assert.ok(pickup.beat > 4 && pickup.beat < 8);
    assert.deepEqual(piano.filter(e => e.beat < pickup.beat).map(e => e.pitch), [52, 59, 66, 67, 64]);
    assert.deepEqual(events.slice(-3).map(e => e.pitch), [67, 64, 52]);
    assert.ok(events.slice(-3).every(e => parts[e.part].inst === 'upright'));
  }
});

test('Shear Pin leaves the last bar to an octave over the kick', () => {
  const {a, b} = demos.find(d => d.source.style === 'industrial');
  for (const score of [a, b]) {
    const {events, sections} = performanceFor(score);
    const start = sections.at(-1).chords.at(-1).start;
    const last = events.filter(e => e.t >= start);
    assert.deepEqual(last.filter(e => !e.lane).map(e => e.pitch).sort((a, b) => a - b), [30, 42]);
    assert.deepEqual(last.filter(e => e.lane).map(e => e.lane), ['k']);
    assert.ok(last.every(e => Math.abs(e.t - start) < .01));
  }
});

test('the library gives deep house and disco different rhythms over four kicks', () => {
  for (const style of ['club', 'disco']) {
    const {a} = demos.find(d => d.source.style === style);
    for (const score of [a, ...[0, 4].map(seed => composeScore({style, mix: true, seed}))]) {
      const {track, parts, events} = performanceFor(score);
      const section = events.find(e => e.lane === 'k' &&
        events.some(b => b.section === e.section && parts[b.part].id === 'bass'))?.section;
      const kicks = events.filter(e => e.section === section && e.lane === 'k').slice(0, 4);
      assert.deepEqual(kicks.map(e => e.beat - kicks[0].beat), [0, 1, 2, 3]);
      const plays = inst => events.some(e => e.section === section && parts[e.part].inst === inst);
      if (style === 'club') {
        assert.ok(track.swing.grid === 16 && track.swing.amount > 50);
        assert.ok(plays('wurli') && plays('contour'));
      } else {
        assert.ok(plays('clean') && plays('fingerbass'));
        assert.ok(!parts.some(p => ['strings', 'stringpad'].includes(p.inst)));
      }
    }
  }
});

test('city pop sustains a pad and roots reggae separates the guitar and organ', () => {
  for (const [style, voices] of [['citypop', ['pulse', 'stringpad', 'epiano', 'fretless']],
    ['reggae', ['sax', 'strings', 'clean', 'organ']]]) {
    const {a} = demos.find(d => d.source.style === style);
    for (const score of [a, ...[0, 4].map(seed => composeScore({style, mix: true, seed}))]) {
      const {parts, events} = performanceFor(score);
      const notes = inst => events.filter(e => parts[e.part].inst === inst);
      for (const inst of voices) assert.ok(notes(inst).length, inst);
      if (style === 'citypop') {
        assert.ok(notes('stringpad').some(e => e.d > 1));
      } else {
        const pan = inst => Number(parts.find(p => p.inst === inst).params.get('pan')[0]);
        assert.ok(pan('clean') * pan('organ') < 0);
      }
    }
  }
});

// Check the written attacks. Performance adds timing offsets after the
// composer has chosen which sixteenths to leave open.
test('answers fit the rests in the lead and preserve its written notes', () => {
  for (const [style, lead, part, seed] of [['rock', 'lead', 'answer', 4], ['latin', 'horn', 'guitar', 4],
    ['latin', 'horn', 'guitar', 252644793], ['latin', 'horn', 'guitar', 2105375601],
    ['folk', 'tune', 'bow', 4], ['amapiano', 'reed', 'pluck', 5]]) {
    const plain = performanceFor(composeScore({style, seed})).track;
    const {track, parts, events} = performanceFor(composeScore({style, seed, mix: true}));
    assert.ok(events.some(e => parts[e.part].id === part), style + ' needs a reply on ' + part);
    for (const s of track.scenes) {
      const clip = (t, id) => resolveScene(t, s.name).get(id)?.value;
      assert.equal(clip(track, lead), clip(plain, lead));
      const reply = clip(track, part);
      // The Amapiano guitar has its own chorus when the sax rests.
      if (style === 'amapiano' && clip(plain, part) && clip(plain, part) !== '.') {
        assert.equal(clip(plain, part), reply);
        continue;
      }
      if (!reply || reply === '.') continue;
      const line = clip(track, lead);
      const notes = readClip(style === 'latin' && !line ? clip(track, 'piano') : line).bars;
      const answer = readClip(reply).bars;
      assert.equal(answer.length, notes.length);
      for (const [i, bar] of answer.entries()) for (const step of bar) {
        if (step.rest) continue;
        const under = notes[i].filter(n => n.at < step.at + step.span && n.at + n.span > step.at);
        assert.ok(under.length && under.every(n => n.rest), style + ' overlaps ' + s.name);
      }
    }
  }
});

test('the Amapiano palette keeps the piano, sax, and sliding log drum in their registers', () => {
  const {track, parts, events} = performanceFor(composeScore({style: 'amapiano', seed: 5, mix: true}));
  assert.equal(track.swing.amount, 50);
  const played = inst => events.filter(e => parts[e.part].inst === inst);
  assert.ok(played('logdrum').some(e => e.glideFrom && e.pitch < 55));
  assert.ok(played('epiano').length && played('sax').length && played('strings').length);
  for (const seed of [0, 4]) {
    const band = performanceFor(composeScore({style: 'afro', seed, mix: true}));
    assert.ok(band.parts.some(p => ['pickbass', 'fingerbass'].includes(p.inst)));
    assert.equal(band.track.swing.amount, 50);
  }
});

test('a reel trades a single tune between fiddle and flute without changing the hornpipe swing', () => {
  for (const seed of [0, 4]) {
    const input = {style: 'celtic', seed};
    const {track, parts, events} = performanceFor(composeScore({...input, mix: true}));
    const original = performanceFor(composeScore(input));
    assert.deepEqual(track.swing, original.track.swing);
    const players = ['violin', 'flute', 'cello'];
    for (const voice of players) assert.ok(events.some(e => parts[e.part].inst === voice), voice);
    const index = original.sections.findIndex(s => s.name === 'A2');
    const strain = events.filter(e => e.section === index && players.slice(0, 2).includes(parts[e.part].inst));
    assert.equal(new Set(strain.map(e => e.part)).size, 2);
    const tune = original.events.filter(e => e.section === index && original.parts[e.part].id === 'fiddle');
    assert.equal(strain.length, tune.length);
  }
});

test('the second guitar wall and the high strings enter after the opening', () => {
  for (const seed of [0, 4, 7]) {
    for (const [style, layer] of [['shoegaze', 'halo'], ['cinematic', 'violins'], ['folk', 'viola'],
      ['rock', 'pick'], ['bossa', 'thumb']]) {
      const score = composeScore({style, seed, mix: true});
      const {parts, events, sections} = performanceFor(score);
      const notes = events.filter(e => parts[e.part].id === layer);
      assert.ok(notes.length, style + ' needs ' + layer);
      assert.ok(notes.every(e => e.section !== 0 && e.section < sections.length - 1), layer);
      if (style === 'shoegaze') {
        const second = parts.find(p => p.id === 'haze');
        assert.ok(Number(second.params.get('swell')[0]) > 50);
        assert.ok(Number(second.params.get('pan')[0]) * Number(parts.find(p => p.id === 'wall').params.get('pan')[0]) < 0);
      }
    }
  }
});

test('the library lends fingerings to new chord changes without borrowing absolute pitches', () => {
  for (const [style, parts] of [
    ['bossa', ['thumb', 'gtr']], ['disco', ['clav', 'bass']], ['folk', ['gtr']],
    ['rock', ['pick']], ['shoegaze', ['wall','haze','halo']],
  ]) for (const seed of [2,13]) {
    const {track} = performanceFor(composeScore({style, seed, mix: true}));
    for (const scene of track.scenes) for (const field of scene.fields) {
      if (!parts.includes(field.target) || field.sub || field.value.startsWith('~')) continue;
      const notes = readClip(field.value).bars.flat(1).flatMap(step => step.notes ?? []);
      assert.ok(notes.every(n => !n.name), [style, seed, scene.name, field.target].join(' '));
    }
  }
});

test('a slow 12/8 ternary draft keeps both statements and a playable coda', () => {
  for (const seed of [6,10]) {
    const explicit = performanceFor(generate({style:'impressionist',seed,tempo:72}));
    assert.equal(explicit.track.tempo,72);
    for (const mix of [false,true]) {
      const p = performanceFor(composeScore({style:'impressionist',seed,mix}));
      assert.equal(p.track.seed,seed);
      assert.deepEqual(p.track.meter,[12,8]);
      assert.deepEqual(p.track.form,explicit.track.form);
      assert.ok(p.seconds <= 240 && p.seconds > 230);
    }
  }
  const slow = generate({style:'impressionist',seed:6,tempo:52});
  assert.match(slow,/\/tempo=52\//);
});

test('acoustic groups keep their own entrances and phrase endings', () => {
  for (const style of ['bossa','celtic','folk','chamber','jazz','dub','reggae']) {
    for (const seed of [2,4,9,22]) for (const mix of [false,true]) {
      const p = performanceFor(composeScore({style,seed,mix}));
      const hint = [style,seed,mix].join(' ');
      assert.ok(!p.parts.some(part => part.hidden),hint);
      assert.ok(!p.sections.some(s => /fill|crash|rise|build|drop/.test(s.into)),hint);
      if (style !== 'folk' || !mix) continue;
      const events = id => p.events.filter(e=>p.parts[e.part].id === id);
      const pick = p.parts.find(p=>p.id === 'pick');
      if (pick) {
        assert.equal(pick.inst,'steel');
        assert.ok(events('pick').length>0);
        assert.ok(events('pick').length < p.beats);
      }
      assert.ok(events('bass').length <= .75 * p.beats);
      assert.ok(events('gtr').every(e=>e.pitch >= 40 && e.pitch <= 79));
    }
  }
});

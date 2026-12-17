// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack, formatTrack, isOpenScore, perform, instruments, instrument, families, lanes, kitIdioms, clipIdioms, expandIdiom, readClip,
  transitionWords, sceneChanges, sceneFields, formChanges, trackMidi, theory} from '../track/index.mjs';
import {patches, insertOrder, spaces, shapers} from '../audio/index.mjs';
import {generate, surprise, evolve, styles, styleNames, moves, writeScenes} from '../compose/index.mjs';
import {limits} from '../track/perform.mjs';
import {mixEdits} from '../audio/edits.mjs';
import {check} from '../check.mjs';

const hello = 'v19.Hello-World/tempo=120/key=Am/drums:k909/bass:sub/keys:epiano.cho30/A=chords:i9,ivm9,bVII13,i9;drums:~house;bass:~pump;keys:~stabs;into:fill/B=A;chords:bVImaj7,bVII6,vm7,i9;keys.lp:600~8000/form=A.B';

test('a score reads the same from a full URL, a path, or bare text', () => {
  const bare = parseTrack(hello);
  for (const form of ['https://vapor.town/music/' + hello, '/music/' + hello, hello + '/'])
    assert.deepEqual(parseTrack(form), bare);
  assert.equal(bare.title, 'Hello World');
  assert.equal(isOpenScore(hello), true);
  assert.equal(isOpenScore('v18.cGxheQ'), false);
});

test('formatting a parsed score and reading it back changes nothing', () => {
  for (const style of styleNames) for (const seed of [1, 2, 3]) {
    const text = generate({style, seed}), track = parseTrack(text), again = parseTrack(formatTrack(track));
    assert.deepEqual(again, track, style + ' ' + seed);
    assert.equal(formatTrack(again), formatTrack(track));
  }
});

test('scores stay inside URL-safe characters', () => {
  for (const style of styleNames) {
    const text = generate({style, seed: 9});
    assert.match(text, /^[A-Za-z0-9\-._~!$&'()*+,;=:@/]+$/, style);
    assert.ok(text.length < 5000, style + ' is ' + text.length + ' characters');
  }
});

test('a performance is ordered, finite and inside the instrument ranges', () => {
  const performance = perform(parseTrack(hello));
  assert.deepEqual(performance.warnings, []);
  assert.equal(performance.sections.length, 2);
  assert.equal(performance.sections[0].bars, 4);
  assert.equal(performance.seconds, 16);
  let last = -1;
  for (const e of performance.events) {
    assert.ok(Number.isFinite(e.t) && Number.isFinite(e.d) && e.d > 0, 'event timing');
    assert.ok(e.t >= last - 1e-9, 'events are sorted');
    assert.ok(e.vel > 0 && e.vel <= 1, 'velocity');
    assert.ok(e.pitch >= 0 && e.pitch <= 127, 'pitch');
    last = e.t;
  }
  const kick = performance.events.filter(e => performance.parts[e.part].id === 'drums' && e.lane === 'k' && e.t < 8);
  assert.equal(kick.length, 16, 'four on the floor for four bars');
});

test('the same text always performs to the same notes', () => {
  const text = generate({style: 'jazz', seed: 4});
  assert.deepEqual(perform(parseTrack(text)).events, perform(parseTrack(text)).events);
});

test('scene inheritance: a child changes only what it names', () => {
  const performance = perform(parseTrack(hello)), b = performance.sections[1];
  assert.deepEqual(b.chords.map(c => c.name ?? c.symbol).length, 4);
  const bass = performance.events.filter(e => performance.parts[e.part].id === 'bass');
  assert.ok(bass.some(e => e.t >= 8), 'the bass clip is inherited by B');
  assert.deepEqual(sceneChanges(parseTrack(hello), 'A', 'B').map(c => c.kind).sort(), ['harmony', 'sound']);
  assert.equal(formChanges(parseTrack(hello)).length, 2);
});

test('every instrument has a patch, and every patch an instrument', () => {
  const ids = instruments.map(i => i.id);
  assert.equal(new Set(ids).size, ids.length, 'instrument ids are unique');
  assert.deepEqual(Object.keys(patches).filter(id => !instrument(id)), []);
  assert.deepEqual(ids.filter(id => !patches[id]), []);
  for (const entry of instruments) assert.ok(families.includes(entry.family), entry.id + ' has a known family');
});

test('names never collide across the language', () => {
  const effects = insertOrder.map(e => e.name);
  assert.equal(new Set(effects).size, effects.length);
  for (const name of effects) assert.ok(!(name in shapers), name + ' is both an effect and a synth setting');
  assert.ok(Object.keys(spaces).length >= 8);
});

test('every idiom is well formed for every frame', () => {
  for (const [name, idiom] of Object.entries(kitIdioms)) {
    const lanesOf = expandIdiom(name, 'kit');
    assert.ok(lanesOf && Object.keys(lanesOf).length, name);
    for (const [id, steps] of Object.entries(lanesOf)) {
      assert.ok(lanes[id], name + ' uses lane ' + id);
      for (const bar of steps.split(',')) assert.ok([6, 8, 12, 16, 24, 32].includes(bar.replace(/_/g, '').length), `${name}.${id} has ${bar.length} steps`);
    }
    assert.ok(idiom);
  }
  for (const name of Object.keys(clipIdioms)) for (const frame of ['V', 'R', 'K']) {
    const warnings = [], text = expandIdiom(name, frame, w => warnings.push(w));
    assert.equal(typeof text, 'string', name);
    readClip(text, 'pitched', w => warnings.push(w));
    assert.deepEqual(warnings, [], name + ' in frame ' + frame);
  }
});

test('mistakes are reported as warnings with the place they happened, not thrown away', () => {
  const performance = perform(parseTrack('v19.Oops/keys:piano/lead:nosuchthing/A=chords:C,F;keys:x-x-;lead:K1234;ghost:x'));
  assert.ok(performance.warnings.length >= 2);
  assert.ok(performance.warnings.some(w => /nosuchthing/.test(w)));
  assert.ok(performance.warnings.some(w => /ghost/.test(w)));
  assert.ok(performance.events.length > 0, 'the rest of the score still plays');
});

test('chords: absolute, Roman, slash bass and display', () => {
  const key = theory.parseKey('Am');
  assert.equal(theory.displayChord(theory.parseChord('i9', key)), 'Am9');
  assert.equal(theory.displayChord(theory.parseChord('bVII13', key)), 'G13');
  assert.equal(theory.displayChord(theory.parseChord('Dsus2', key)), 'Dsus2');
  assert.equal(theory.displayChord(theory.parseChord('F#m7b5', theory.parseKey('E')), false), 'F♯ø7');
  assert.equal(theory.parseChord('C_E', key).bass, 4);
  assert.equal(theory.displayChord(theory.parseChord('V7_3', key)), 'E7/G♯');
  assert.equal(theory.parseChord('IV_2', key).bass, 4, 'any scale step can be the bass');
  assert.equal(theory.parseChord('Dssus4', key).root, 3, 'a sharp root before sus');
  for (const symbol of ['Cmaj7', 'Dm11', 'G7alt', 'Bb13', 'Ebmaj9#11', 'F6', 'Asus', 'A7sus', 'Cdim7', 'Eaug', 'C+7', 'IVmaj7', 'ii9', 'bII7', 'C69', 'Cadd9', 'G7b9s9', 'viio7', 'iim7b5', 'CM7', 'Csus2_G'])
    assert.doesNotThrow(() => theory.parseChord(symbol, key), symbol);
  for (const symbol of ['H7', 'Cfoo', 'VIII', 'C_x']) assert.throws(() => theory.parseChord(symbol, key), RangeError, symbol);
  const sharp = parseTrack('https://vapor.town/music/v19.Sharp/key=F#m/keys:piano/A=chords:F#m7,C#7#9;keys:x-x-?from=share');
  assert.deepEqual(perform(sharp).sections[0].chords.map(c => c.name), ['F♯m7', 'C♯7♯9'], 'a typed # is a sharp, and a query string is ignored');
  const voiced = theory.voiceChord(theory.parseChord('G13', key), {count: 4});
  assert.ok(voiced.some(p => p % 12 === 4), 'a four-note G13 keeps its 13th');
});

test('transitions add their sounds on a hidden part', () => {
  const performance = perform(parseTrack(hello.replace('into:fill', 'into:build'))), fx = performance.parts.find(p => p.hidden);
  assert.ok(fx, 'a hidden effects part exists');
  assert.ok(performance.events.some(e => e.part === fx.index && e.lane === 'rise'), 'a build has a riser');
  assert.ok(!perform(parseTrack(hello)).parts.some(p => p.hidden), 'a fill needs nothing but the kit');
  for (const word of Object.keys(transitionWords)) assert.match(word, /^[a-z]+\d?$/);
});

test('the generator writes clean scores in every style and hybrid', () => {
  for (const style of styleNames) for (let seed = 1; seed <= 6; seed++) {
    const text = generate({style, seed}), performance = perform(parseTrack(text));
    assert.deepEqual(performance.warnings, [], style + ' ' + seed);
    assert.ok(performance.events.length > 40, style);
    assert.equal(generate({style, seed}), text, 'same seed, same score');
  }
  for (let seed = 1; seed <= 20; seed++) {
    const a = styleNames[seed % styleNames.length], b = styleNames[(seed * 7 + 3) % styleNames.length];
    assert.deepEqual(perform(parseTrack(generate({style: a, with: b, seed}))).warnings, [], a + '+' + b);
    assert.deepEqual(perform(parseTrack(generate(surprise(seed)))).warnings, []);
  }
  assert.ok(Object.values(styles).every(s => s.about && s.seats.length));
});

test('drum entrances quote their groove, keep its downbeat and leave room for a bare entrance', () => {
  const endings = new Set(), pickupLanes = new Set();
  for (let seed = 1; seed <= 64; seed++) {
    const track = parseTrack(generate({style: ['lofi', 'citypop', 'folk', 'trap'][seed % 4], seed})), intro = sceneFields(track, track.form[0]), groove = sceneFields(track, track.form[1]);
    const pickup = [...intro].find(([key, value]) => key.startsWith('drums.') && value !== '.');
    endings.add(pickup ? 'pickup' : intro.get('into') ?? 'none');
    if (!pickup) continue;
    const lane = pickup[0].split('.')[1];
    pickupLanes.add(lane);
    assert.notEqual(groove.get(pickup[0]), pickup[1], 'the pickup clears before the full groove');
    const p = perform(track), end = p.sections[0].end, halfBar = 120 / track.tempo;
    const notes = p.events.filter(e => p.parts[e.part].id === 'drums');
    const anticipations = notes.filter(e => e.section === 0);
    assert.ok(anticipations.length && anticipations.every(e => e.lane === lane && e.t >= end - halfBar - .02 && e.t < end));
    const lag = Number(p.parts.find(part => part.id === 'drums').params.get('lag')?.[0] ?? 0) / 1000;
    assert.ok(notes.some(e => e.section === 1 && e.lane === 'k' && e.beat === p.sections[1].startBeat &&
      Math.abs(e.t - end - lag) < .002), 'first kick is intact, including the drummer’s time feel');
  }
  for (const ending of ['none', 'stop', 'pickup', 'crash']) assert.ok(endings.has(ending), ending);
  assert.ok(pickupLanes.size >= 3, 'several voices can foreshadow the groove');
});

test('scene compression preserves explicit drum mutes and restores a full groove after a pickup', () => {
  const fields = (...extra) => new Map([['chords', 'C,F,G,C'], ['kit', '~house'], ['kit.sh', 'xx-x'], ...extra]);
  const scenes = [
    {name: 'A', fields: fields()},
    {name: 'B', fields: fields(['kit.k', '.'])},
    {name: 'C', fields: fields(['kit.s', 'r---'], ['kit.h', '.'])},
    {name: 'D', fields: fields(['kit.s', 'r---'])}
  ];
  const track = parseTrack(['v19.Test', 'kit:k909', ...writeScenes(scenes, [], ['kit'])].join('/'));
  for (const scene of scenes) assert.deepEqual(sceneFields(track, scene.name), scene.fields);
  const muted = {name: 'Solo', fields: new Map([['kit', 'x---'], ['kit.k', '.'], ['keys', 'x']])};
  const literal = parseTrack(['v19.Mute', 'kit:k909', 'keys:piano', ...writeScenes([muted], [], ['kit'])].join('/'));
  assert.deepEqual(sceneFields(literal, 'Solo'), muted.fields);
  assert.ok(perform(literal).events.every(e => e.part !== 0), 'an explicit mute also silences a literal kick pattern');
});

test('autoplay writes multiple ways back from a break using the piece’s own rhythmic palette', () => {
  const endings = new Set(), start = 'v19.T/kit:k909/keys:piano/A=chords:C,F,G,C;kit:~deep;keys:x/Lift1=A/form=A.Lift1';
  for (let seed = 1; seed <= 48; seed++) {
    const step = evolve(start, {seed, choose: options => options.findIndex(o => o.move === 'Break')});
    assert.equal(step.move, 'Break');
    const fields = sceneFields(step.track, step.scene);
    endings.add([...fields].some(([key, value]) => key.startsWith('kit.') && value !== '.') ? 'pickup' : fields.get('into') ?? 'none');
    assert.deepEqual(perform(step.track).warnings, []);
    const quiet = parseTrack(generate({style: 'jazz', seed}));
    assert.ok(!quiet.scenes.some(scene => sceneFields(quiet, scene.name).get('into')?.startsWith('build')), 'brush and swing grooves keep their acoustic palette');
  }
  for (const ending of ['none', 'pickup', 'build2']) assert.ok(endings.has(ending), ending);
});

test('evolving appends one scene, keeps everything already written, and follows the arc', () => {
  for (const style of ['club', 'ambient', 'jazz', 'chamber', 'dnb']) {
    let text = generate({style, seed: 2});
    const start = text.length;
    for (let i = 0; i < 10; i++) {
      const before = parseTrack(text), step = evolve(text);
      assert.ok(moves.includes(step.move));
      assert.equal(step.track.scenes.length, before.scenes.length + 1);
      assert.deepEqual(step.track.form.slice(0, step.at), before.form.slice(0, step.at), 'the past is never rewritten');
      assert.equal(step.track.form.at(-1), before.form.at(-1), 'a written ending stays the ending');
      assert.ok(step.at >= before.form.length - 1);
      assert.deepEqual(step.track.scenes.slice(0, before.scenes.length), before.scenes);
      assert.deepEqual(perform(step.track).warnings, [], style + ' step ' + i);
      assert.ok(step.about.length > 0);
      text = step.text;
    }
    assert.ok(text.length - start < 2400, style + ' grew by ' + (text.length - start));
  }
});

test('no scene that evolve writes is silent, however small the band', () => {
  const small = ['v19.Solo/keys:piano/A=chords:C,F;keys:x---', 'v19.Duo/tempo=120/keys:epiano/bass:sub/A=chords:C,Am,F,G;keys:x---;bass:1---',
    'v19.Beat/drums:k909/bass:sub/A=chords:Am;drums:~house;bass:~pump', 'v19.Kit/drums:k808/A=chords:C;drums:~trap'];
  for (const start of [...small, ...['club', 'ambient', 'lofi', 'chamber'].map(style => generate({style, seed: 9}))]) {
    let text = start;
    for (let i = 0; i < 12; i++) text = evolve(text, {seed: i * 31 + 5}).text;
    const performance = perform(parseTrack(text)), notes = performance.sections.map(() => 0);
    for (const e of performance.events) if (!performance.parts[e.part].hidden) notes[e.section]++;
    performance.sections.forEach((section, i) => assert.ok(notes[i] > 0, `${start.split('/')[0]}: ${section.name} is silent`));
  }
});

test('evolve lets a listener or a model choose, and survives a bad answer', async () => {
  const text = generate({style: 'club', seed: 3});
  let seen = null;
  const step = evolve(text, {choose: (options, context) => { seen = {options, context}; return options.length - 1; }});
  assert.equal(step.move, seen.options.at(-1).move);
  assert.ok(seen.context.form.length);
  const later = await evolve(text, {choose: async () => { throw new Error('model unavailable'); }});
  assert.ok(moves.includes(later.move));
  assert.ok(moves.includes(evolve(text, {choose: () => 99}).move));
});

test('a text score exports as a MIDI file', () => {
  const bytes = trackMidi(perform(parseTrack(hello)));
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'MThd');
  assert.equal(new DataView(bytes.buffer).getUint16(10), 4, 'tempo track and three parts');
});

test('the performer limits the form, score length, note count, and written holds', () => {
  const started = Date.now();
  const cases = [
    'v19.T/keys:piano.reg1e17/A=chords:C,F;keys:x-x-,1234',
    'v19.T/keys:piano.oct1e308/A=chords:C,F;keys:x-x-,1234',
    'v19.T/keys:piano/A=chords:C,F;keys:x-x-,1234;keys.reg:1e17;keys.oct:-1e9',
    'v19.T/keys:piano.n8/A=chords:C13;bars:256;keys:' + 'x'.repeat(64) + '/form=' + 'A.'.repeat(40),
    'v19.T/lead:saw/A=chords:C;bars:256;lead:' + '1'.repeat(200) + '/form=' + 'A.'.repeat(500),
    'v19.T/tempo=20/meter=24.2/pad:warm/A=chords:C;bars:16;pad:x,-,-,-,-,-,-,-,-,-,-,-,-,-,-,-',
    'v19.T/tempo=20/meter=24.2/pad:warm/A=chords:C;bars:256;pad:x/form=' + 'A.'.repeat(1000),
    'v19.T/keys:piano/S0=chords:C;keys:x---/' + Array.from({length: 1500}, (_, i) => `S${i + 1}=S${i}`).join('/')
  ];
  for (const text of cases) {
    const {performance, warnings} = check(text);
    assert.ok(performance.seconds <= limits.seconds + 1e-6, 'length ' + performance.seconds);
    assert.ok(performance.events.length <= limits.notes, 'notes ' + performance.events.length);
    assert.ok(performance.sections.length <= limits.scenes);
    for (const e of performance.events) {
      assert.ok(e.d <= limits.held + 1e-9 && e.pitch >= 0 && e.pitch <= 127 && Number.isFinite(e.t), 'a bounded note');
      assert.ok(e.section < performance.sections.length, 'every note belongs to a scene that is played');
    }
    assert.ok(performance.seconds < limits.seconds || warnings.some(w => /is cut at/.test(w)), 'a cut is reported');
  }
  assert.ok(Date.now() - started < 8000, 'reading them took ' + (Date.now() - started) + ' ms');
  // Scenes that inherit in a ring are read, not followed forever.
  assert.equal(check('v19.T/keys:piano/A=B;chords:C;keys:x---/B=A;keys:x-x-').performance.events.length > 0, true);
});

test('scene words hand back to the track with a dot, and bars are whole', () => {
  const p = perform(parseTrack('v19.T/key=D/tempo=120/keys:piano/A=chords:I;keys:x---;key:Fm;tempo:60/B=A;key:.;tempo:.'));
  assert.deepEqual(p.warnings, []);
  assert.deepEqual(p.sections.map(sec => [sec.keyLabel, sec.tempo]), [['F minor', 60], ['D major', 120]]);
  const half = check('v19.T/lead:saw/A=chords:C;lead:K1234;bars:2.5/B=chords:C;lead:1');
  assert.ok(half.warnings.some(w => /bars is a whole number/.test(w)));
  assert.ok(half.performance.events.every(e => e.t < half.performance.sections[e.section].end + .05), 'no note spills into the next scene');
});

test('a drum lane joins an idiom written in the same scene, in either order, and a new groove starts afresh', () => {
  const heard = text => { const p = perform(parseTrack(text)); return p.sections.map((_, s) => [...new Set(p.events.filter(e => e.section === s).map(e => e.lane))].sort().join('')); };
  assert.deepEqual(heard('v19.T/d:k909/A=chords:C;d.h:xxxxxxxx;d:~four/B=chords:C;d:~four;d.h:xxxxxxxx/C=A;d:~four/D=A;d.h:x-x-x-x-'), ['hk', 'hk', 'k', 'hk']);
  // What the change list says is what plays.
  const track = parseTrack('v19.T/d:k909/A=chords:C;d:~four;d.h:xxxxxxxx/B=A;d:~four');
  assert.deepEqual(sceneChanges(track, 'A', 'B').map(c => c.text), ['− closed hat']);
});

test('titles, forms and odd words survive being rewritten', () => {
  assert.equal(formatTrack(parseTrack('v19.Caf%C3%A9-Noir/keys:piano/A=keys:x')), 'v19.Cafe-Noir/keys:piano/A=keys:x');
  assert.equal(formatTrack(parseTrack('v19.%E5%A4%9C/by=%E5%A4%9C/keys:piano/A=keys:x')), 'v19/keys:piano/A=keys:x');
  // A form that names no scene plays nothing, before and after.
  const silent = 'v19.X/keys:piano/A=chords:C;keys:x/form=Z';
  assert.equal(formatTrack(parseTrack(silent)), silent);
  assert.equal(perform(parseTrack(formatTrack(parseTrack(silent)))).events.length, 0);
  // Words that happen to be properties of every object are just unknown words.
  for (const word of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const text = `v19.X/space=${word}/drums:k909/constructor:${word}.${word}4/A=chords:C;drums.${word}:x---;constructor.${word}:3;constructor:x;drums:~${word}`;
    assert.equal(formatTrack(parseTrack(text)), text);
    const {warnings, performance} = check(text);
    assert.ok(warnings.some(w => w.includes('drums.' + word + ' is not a drum lane')), word);
    assert.ok(warnings.some(w => w.includes('Unknown instrument')) && warnings.some(w => w.includes('space= does not know')), warnings.join(' | '));
    assert.equal(instrument(word), undefined);
    assert.ok(performance.events.length > 0 && performance.events.every(e => Number.isFinite(e.t) && Number.isFinite(e.pitch)));
  }
});

test('a stop or drop can damp a ringing note after the written hold limit', () => {
  const held = check('v19.T/tempo=20/meter=24.2/pad:warm/A=chords:C;bars:12;pad:x,-,-,-,-,-,-,-,-,-,-,-');
  assert.equal(held.performance.events[0].d, limits.held);
  assert.ok(held.warnings.some(w => w.includes(limits.held + ' seconds')));

  const score = 'v19.T/tempo=20/meter=24.2/keys:piano.gate0/A=chords:C;bars:2;keys:x...,....';
  const note = check(score).performance.events[0];
  assert.deepEqual([note.d, note.ring], [36, true]);
  for (const ending of ['stop', 'drop']) {
    const {performance, warnings} = check(score + ';into:' + ending);
    const first = performance.events[0];
    assert.equal(first.t + first.d, performance.seconds - 60 / 20);
    assert.ok(first.d > limits.held);
    assert.equal(first.ring, false);
    assert.equal(performance.events.some(e => e.lane === 'imp' && e.t === performance.seconds), ending === 'drop');
    assert.equal(mixEdits(performance.sections, 44100), null);
    assert.deepEqual(warnings, []);
  }
});

test('gate0 rings, a stop damps what is ringing, and swing and shuffle are one setting', () => {
  const rung = perform(parseTrack('v19.T/human=0/keys:piano.gate0/A=chords:C;keys:1...')).events[0];
  assert.equal(rung.ring, true);
  const stopped = perform(parseTrack('v19.T/tempo=100/human=0/lead:vibes/A=chords:C;lead:K1.3.5.1.;into:stop/B=chords:C;lead:.')).events;
  assert.deepEqual(stopped.map(e => [+e.t.toFixed(2), +(e.t + e.d).toFixed(2), !!e.ring]), [[0, 1.8, false], [.6, 1.8, false], [1.2, 1.8, false]]);
  assert.ok(parseTrack('v19.T/swing=62/shuffle=58').warnings.some(w => /one setting/.test(w)));
});

test('a bare maj is the plain triad and carries alterations; maj before a number names the seventh', () => {
  const tones = symbol => Object.values(theory.parseChord(symbol).tones).sort((a, b) => a - b).join(' ');
  assert.equal(tones('Cmaj'), '0 4 7');
  assert.equal(tones('CM'), '0 4 7');
  assert.equal(tones('Cmaj7'), '0 4 7 11');
  assert.equal(tones('CΔ'), '0 4 7 11');
  assert.equal(tones('Cmajs11'), '0 4 7 18');
  assert.equal(tones('Cmaj9'), '0 4 7 11 14');
  assert.equal(theory.parseChord('Cb5').root, 11, 'straight after the letter, b is the root\'s flat');
});

test('evolving never reuses a scene name, never writes a warning, and says so when there is nothing to grow', () => {
  const step = evolve('v19.X/keys:piano/bass:sub/A=chords:C,F;keys:x---;bass:1---/Turn2=A;chords:F,G/Lift2=A/C=A', {seed: 3});
  assert.ok(!['Turn2', 'Lift2'].includes(step.scene), step.scene);
  assert.deepEqual(step.track.warnings, []);
  assert.throws(() => evolve('v19.X/keys:piano'), /no scene that plays/);
  for (const [style, seed] of [['techno', 7], ['ambient', 1], ['jazz', 3]]) {
    let text = generate({style, seed});
    for (let i = 0; i < 40; i++) {
      let step;
      try { step = evolve(text); } catch (error) { assert.match(error.message, /as long as a score can be/); break; }
      text = step.text;
      assert.deepEqual(check(text).warnings, [], style + ' step ' + (i + 1));
    }
  }
});

test('a part name may carry capitals after its first letter', () => {
  const text = 'v19.T/hornA:trumpet/hornB:sax/A=chords:C;hornA:K1-3-;hornB:K5-3-;hornA.vib:20';
  const {warnings, performance} = check(text);
  assert.deepEqual(warnings, []);
  assert.deepEqual(performance.parts.map(part => part.id), ['hornA', 'hornB']);
  assert.equal(formatTrack(parseTrack(text)), text);
  assert.ok(check('v19.T/Horn:trumpet/A=chords:C').warnings.some(w => /starts with a lowercase letter/.test(w)));
});

test('editing a parsed track in place, cutting a long form, and resetting scene words stay consistent', () => {
  const track = parseTrack('v19.T/tempo=120/key=F.lyd/drums:k909/pad:warm/A=chords:C;drums:~four;drums.h:xxxx;pad:x;pad.lp:600;key:G.lyd;tempo:90;energy:50/B=A;drums:.;pad:.;key:.;tempo:.;energy:.');
  assert.deepEqual(sceneChanges(track, 'A', 'B').map(c => c.text), ['− drums', '− pad', 'key F Lydian', 'tempo 120', 'louder']);
  track.scenes[0].fields.push({target: 'pad', sub: 'rev', value: '40'});
  assert.equal(perform(track).sections[0].params.pad.rev[0], '40', 'in-place edits invalidate cached scene resolution');
  const longForm = check('v19.T/tempo=300/keys:piano/A=chords:C;keys:x---/form=' + Array(1200).fill('A').join('.'));
  assert.ok(longForm.warnings.includes('The form is cut at 1000 scenes'));
});

test('the prompt vocabulary names each word once', async () => {
  const {readFile} = await import('node:fs/promises');
  const source = await readFile(new URL('../compose/prompt.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('export const lexicon'), body = source.slice(start, source.indexOf('});', start));
  const keys = [...body.matchAll(/(?:^|[\s{,])'?([a-z0-9 &-]+)'?: w\(/g)].map(m => m[1].trim());
  const repeated = keys.filter((key, i) => keys.indexOf(key) !== i);
  assert.deepEqual(repeated, [], 'a later entry would silently replace an earlier one');
  assert.ok(keys.length > 300);
});

test('a held chord slot keeps the melody fitted to the chord before it', async () => {
  const {chordGrid} = await import('../compose/motif.mjs');
  const {parseKey} = await import('../track/theory.mjs');
  const grid = chordGrid(['i.-', 'bVII.-.V7.-'], parseKey('Am'));
  assert.equal(grid[0][1].chord, grid[0][0].chord);
  assert.equal(grid[1][1].chord, grid[1][0].chord);
  assert.equal(grid[1][3].chord, grid[1][2].chord);
});

test('the plan grammar names every rule it uses and starts at a plan', async () => {
  const {planGrammar, continueGrammar} = await import('../compose/plan-grammar.mjs');
  for (const text of [planGrammar(), continueGrammar()]) {
    const defined = new Set([...text.matchAll(/^(\w+) ::=/gm)].map(m => m[1]));
    const used = new Set([...text.replace(/"(?:[^"\\]|\\.)*"/g, '').replace(/\[[^\]]*\]/g, '').matchAll(/\b([a-z][A-Za-z]*)\b/g)].map(m => m[1]));
    for (const name of used) assert.ok(defined.has(name), `undefined rule ${name}`);
    assert.match(text, /^root ::= (plan|continuation)$/m);
  }
});

test('anticipate individual fingers of the next voiced chord within and across scenes', () => {
  for (const ending of ['C,F;a:V1.3.n1.n3.,x---', 'C;a:V1.3.n1.n3./B=chords:F;a:Vx---']) {
    const p = perform(parseTrack('v19.Pickup/a:piano.vo=triad.n3/A=chords:'+ending));
    const pitches = beat => p.events.filter(e=>e.beat===beat).map(e=>e.pitch).sort((a,b)=>a-b);
    const next = pitches(4);
    assert.deepEqual(next,[57,60,65]);
    assert.deepEqual(pitches(0),[55]);
    assert.deepEqual(pitches(2),[next[0]]);
    assert.deepEqual(pitches(3),[next[2]]);
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {sha256} from '../bin/media-io.mjs';
import {transcribe} from '../audio/media-notes.mjs';
import {check} from '../check.mjs';
import {encodeMidi, trackMidi} from '../track/midi.mjs';

// Read the SMF bytes independently of the grid positions in the score.
function readMidi(input, tracks=2) {
  const bytes = Buffer.from(input);
  assert.equal(bytes.toString('ascii', 0, 4), 'MThd');
  assert.equal(bytes.readUInt32BE(4), 6);
  assert.equal(bytes.readUInt16BE(8), 1);
  assert.equal(bytes.readUInt16BE(10), tracks);
  const ppqn = bytes.readUInt16BE(12);
  let position = 14;
  function number() {
    let value = 0, byte;
    do {
      byte = bytes.readUInt8(position++);
      value = value * 128 + (byte & 127);
    } while (byte & 128);
    return value;
  }
  const messages = [];
  for (let track = 0; track < tracks; track++) {
    assert.equal(bytes.toString('ascii', position, position + 4), 'MTrk');
    const end = position + 8 + bytes.readUInt32BE(position + 4);
    position += 8;
    let tick = 0;
    while (position < end) {
      tick += number();
      const status = bytes[position++];
      const meta = status === 255 ? bytes[position++] : undefined;
      const size = meta !== undefined ? number() : (status & 240) === 192 ? 1 : 2;
      const data = bytes.subarray(position, position + size);
      messages.push({tick, status, meta, data});
      position += size;
    }
    assert.equal(position, end);
    assert.equal(messages.at(-1).meta, 0x2f);
  }
  assert.equal(position, input.length);
  return {ppqn, messages};
}

const event = (pitch, start, end, velocity = 84) => ({pitch, start, end, velocity, confidence: .9});
const settings = {kind: 'piano', bpm: 112.75, beats: 3, grid: 4, minimum: .4, duration: 4};

test('MIDI keeps performed timing and velocity while the editable score separates releases', () => {
  const events = [event(60, .036, .611, 123), event(65, .036, .611, 42), event(72, .036, .311),
    event(74, .321, .935, 120), event(71, .656, 2.5, 31)];
  const {midi, score, notes} = transcribe(events, settings);
  const {ppqn, messages} = readMidi(midi);
  assert.equal(ppqn, 480);
  const tempo = messages.find(m => m.meta === 0x51).data.readUIntBE(0, 3);
  assert.equal(tempo, Math.round(60e6 / settings.bpm));
  assert.deepEqual([...messages.find(m => m.meta === 0x58).data], [3, 2, 24, 8]);
  for (const {pitch, velocity, start, end} of events) {
    const [on, off] = messages.filter(m => m.meta === undefined && m.data[0] === pitch);
    assert.deepEqual([on.status, on.data[1], off.status], [0x90, velocity, 0x80]);
    const secondsPerTick = tempo / (ppqn * 1e6);
    assert.ok(Math.abs(on.tick * secondsPerTick - start) <= secondsPerTick / 2);
    assert.ok(Math.abs(off.tick * secondsPerTick - end) <= secondsPerTick / 2);
  }
  const {performance, warnings} = check(score);
  assert.deepEqual(warnings, []);
  assert.deepEqual(performance.parts.map(p => p.id), ['line1', 'line2']);
  for (const n of notes) {
    const played = performance.events.find(e => e.pitch === n.pitch);
    assert.equal(performance.parts[played.part].id, n.part);
    assert.equal(played.section + 1, n.section);
    assert.equal(Math.round(played.vel * 127), n.velocity);
    assert.ok(Math.abs(played.t * settings.bpm / 60 * settings.grid - n.step) < 1e-6);
    assert.ok(Math.abs(played.d * settings.bpm / 60 * settings.grid - n.steps) < 1e-6);
  }
});

test('a scene cut moves past held tones, and the score maps every note back to a global bar', () => {
  const events = [event(64, 0, .15), event(61, 127.5, 128.25), event(67, 128.625, 129.875)];
  const {score, notes} = transcribe(events, {...settings, beats: 1, bpm: 120, duration: 130});
  assert.deepEqual(notes.map(n => [n.bar, n.section]), [[1, 1], [256, 2], [258, 2]]);
  assert.deepEqual(check(score).performance.events.map(e => [e.pitch, e.t]), events.map(n => [n.pitch, n.start]));
});

test('keep MIDI when a note exceeds the score hold limit', () => {
  const {score, midi, warnings} = transcribe([event(62, 0, 100)], {...settings, duration: 100});
  assert.equal(score, null);
  assert.match(warnings[0], /96 seconds/);
  assert.equal(readMidi(midi).messages.filter(m => m.status === 0x90).length, 1);
});

test('drum MIDI keeps both strikes when the score merges hits in one lane and grid cell', () => {
  const hits = [0, .053].map(t => ({...event(42, t, t + .05), lane: 'h'}));
  const {score, notes, midi, warnings} = transcribe(hits, {...settings, kind: 'drums', patch: 'k909'});
  assert.equal(notes.length, 2);
  assert.equal(notes[0].part, 'drums');
  assert.match(warnings[0], /share a score step/);
  assert.equal(check(score).performance.events.length, 1);
  const {messages} = readMidi(midi);
  assert.deepEqual(messages.filter(m => m.status === 0x99).map(m => m.data[0]), [42, 42]);
});

test('weighted pulse detection distinguishes accents from quiet subdivisions', () => {
  for (const bpm of [72, 96, 123, 150]) {
    const period = 60 / (bpm * 2);
    const events = Array.from({length: 28}, (_, i) => event(60, i * period, (i + .7) * period, i % 2 ? 70 : 110));
    const {tempo} = transcribe(events, {...settings, duration: 20, bpm: undefined});
    assert.equal(tempo.source, 'estimated');
    assert.ok(Math.abs(tempo.bpm - bpm) <= 1);
  }
  const {tempo, warnings} = transcribe([event(60, 0, .32)], {...settings, bpm: undefined});
  assert.equal(tempo.source, 'fallback');
  assert.match(warnings[0], /120 bpm/);
});

test('a syncopated guitar pulse survives delayed strums and missing beats', () => {
  for (const bpm of [112, 134, 155]) {
    const events = [];
    for (let bar = 0; bar < 10; bar++) {
      for (const [i, step] of [0, 4, 6, 10, 13, 15].entries()) {
        const t = .1 + (16 * bar + step) * 15 / bpm + .019 * Math.sin(2 * (bar + i));
        events.push(event(52, t, t + .08, [115, 57, 73, 86, 61, 79][i]));
        events.push(event(59, t + .026, t + .09, 50));
      }
    }
    const {tempo} = transcribe(events, {...settings, beats: 4, duration: 24, bpm: undefined});
    assert.equal(tempo.source, 'estimated');
    assert.ok(Math.abs(tempo.bpm - bpm) <= 1, JSON.stringify(tempo));
  }
});

test('reject invalid notes, empty selections, and clocks before encoding', () => {
  const n = event(60, 0, 1);
  for (const change of [{pitch: 128}, {start: -.1}, {end: 0}, {end: 5}, {velocity: 0},
    {confidence: Infinity}, {lane: 'k'}])
    assert.throws(() => transcribe([{...n, ...change}], settings), /note data/);
  assert.throws(() => transcribe([n], {...settings, minimum: 1}), /No notes/);
  assert.throws(() => transcribe(Array(50001).fill(n), settings), /50,000/);
  for (const args of [[NaN, 4], [19, 4], [301, 4], [120, 0], [120, 3.1], [120, 25]])
    assert.throws(() => encodeMidi({}, ...args), /20 to 300/);
});

test('MIDI export rejects invalid delta times before writing a variable-length event', () => {
  const parts = [{id:'p', index:0, inst:'piano'}];
  for (const t of [-1, 1e8, NaN, Infinity])
    assert.throws(() => trackMidi({parts, events:[{t, d:1, part:0, pitch:60, vel:1}]}), /MIDI time/);
});

test('public score-to-MIDI bytes remain identical at 120 bpm without a meter override', () => {
  const midi = trackMidi({parts: [
    {id: 'keys', name: 'Piano', index: 0, inst: 'piano', kind: 'pitched'},
    {id: 'kit', name: 'Drums', index: 1, inst: 'kit', kind: 'kit'},
  ], events: [
    {part: 0, pitch: 60, vel: .75, t: .013, d: .475},
    {part: 0, pitch: 64, vel: .32, t: .013, d: .961},
    {part: 1, pitch: 36, vel: .95, t: .015, d: .25},
  ]});
  assert.equal(sha256(midi), 'e7ad3ecd5480e616e47ae4a151979f3adee440c187424a3acbd86296fbaa4e19');
});

test('a DAW sees the scene signatures, exact downbeats, and early notes of a mixed-meter performance', () => {
  const {performance: p, warnings} = check('v19.Turn/tempo=120/meter=10.8/human=0/p:piano.gate100'
    + '/A=chords:Dm;p:D4----A4----'
    + '/B=bars.meter:6.8;tempo:90;tempo.rubato:-12_0_0_0_0;chords:Am;p:A4B4C5D5E5F5'
    + '/C=B;tempo.rubato:.;p:A4-----/form=A.B.C.A');
  assert.deepEqual(warnings, []);
  const {messages, ppqn} = readMidi(trackMidi(p));
  const map = id => messages.filter(m => m.meta === id);
  assert.deepEqual(map(0x58).map(m => [m.tick, ...m.data]), [
    [0, 10, 3, 12, 8], [5 * ppqn, 6, 3, 36, 8], [11 * ppqn, 10, 3, 12, 8]
  ]);
  assert.deepEqual(map(0x06).map(m => [m.tick, m.data.toString()]),
    [[0, 'A'], [5 * ppqn, 'B'], [8 * ppqn, 'C'], [11 * ppqn, 'A']]);
  const tempi = map(0x51).map(m => [m.tick, m.data.readUIntBE(0, 3)]);
  assert.deepEqual(tempi, [[0, 500000], [5 * ppqn, 666667], [11 * ppqn, 500000]]);
  // Read clock positions back through the bytes, including a release at a tempo change.
  function time(tick) {
    let micros = 0;
    for (const [i, [start, duration]] of tempi.entries())
      micros += Math.max(0, Math.min(tick, tempi[i+1]?.[0] ?? tick) - start) * duration;
    return micros / ppqn / 1e6;
  }
  for (const m of messages.filter(m => m.status === 0x90 || m.status === 0x80))
    assert.ok(p.events.some(e => e.pitch === m.data[0] &&
      Math.abs(time(m.tick) - e.t - (m.status === 0x80 ? e.d : 0)) < .00071));
  const pitched = messages.filter(m => m.status === 0x90);
  assert.equal(pitched.length, p.events.length);
  assert.ok(pitched[3].tick < 5.5 * ppqn);
});

test('piano pedal CC64 and key releases use separate clocks through a tempo change', () => {
  const {performance} = check('v19.Pedal/tempo=120/human=0/meter=3.4/p:piano.gate50.pedal=960'
    + '/A=chords:C;p:C4../B=A;tempo:90;p.pedal:09;tempo.rubato:0_-20');
  const {messages} = readMidi(trackMidi(performance));
  assert.deepEqual(messages.filter(m => m.status === 0xb0).map(m => [m.tick,...m.data]),
    [[0,64,127],[480,64,85],[960,64,0],[2153,64,127],[2880,64,0]]);
  assert.deepEqual(messages.filter(m => m.status === 0x80).map(m => m.tick), [240,1680]);
});

test('played timing follows a rolled chord to the millisecond without changing MIDI', () => {
  const source = [event(60, .033, .407, 93), event(63, .048, .43, 41), event(67, .451, .699, 84)];
  const grid = transcribe(source, {...settings, bpm: 120});
  const {score, midi, notes, warnings} = transcribe(source, {...settings, bpm: 120, timing: 'played'});
  assert.deepEqual(midi, grid.midi);
  assert.deepEqual(warnings, []);
  assert.deepEqual(notes.map(e => [e.step, e.steps]), [[0, 3], [0, 3], [4, 2]]);
  const {performance} = check(score);
  assert.equal(performance.parts.length, 1);
  for (const e of source) {
    const v = performance.events.find(a => a.pitch === e.pitch);
    assert.ok(Math.abs(v.t - e.start) < .00051);
    assert.ok(Math.abs(v.d - (e.end - e.start)) <= .0625);
    assert.equal(Math.round(v.vel * 127), e.velocity);
  }
});

test('played drum hits keep their accents and use the strongest strike in a shared cell', () => {
  const hits = [
    {...event(42, .013, .059, 19), lane: 'h'}, {...event(42, .06, .11, 119), lane: 'h'},
    {...event(36, .222, .297, 127), lane: 'k'}, {...event(38, .491, .566, 1), lane: 's'},
  ];
  const {score, warnings, notes} = transcribe(hits, {...settings, kind: 'drums', bpm: 120, timing: 'played'});
  assert.equal(notes.length, 4);
  assert.match(warnings.join(' '), /share a score step/);
  const {performance} = check(score);
  assert.deepEqual(performance.events.map(e => [e.pitch, Math.round(e.t * 1000), Math.round(e.vel * 127)]),
    [[42, 60, 119], [36, 222, 127], [38, 491, 1]]);
});

test('played timing reports offsets outside a two-digit timing word', () => {
  const notes = [event(55, .27, .55), event(60, 1.31, 1.79)];
  const output = transcribe(notes, {...settings, bpm: 60, grid: 2, timing: 'played'});
  assert.match(output.warnings.join(' '), /99 ms/);
  assert.deepEqual(check(output.score).performance.events.map(e => Math.round(e.t * 1000)), [401, 1401]);
  assert.deepEqual(output.midi, transcribe(notes, {...settings, bpm: 60, grid: 2}).midi);
});

test('played timing can shorten one finger of a chord within a step', () => {
  const events = [event(60, .01, .067), event(67, .013, .128)];
  const opts = {...settings, bpm: 120, grid: 4};
  const grid = transcribe(events, opts), played = transcribe(events, {...opts, timing: 'played'});
  assert.deepEqual(played.midi, grid.midi);
  const {performance} = check(played.score);
  assert.equal(performance.parts.length, 1);
  const [short, full] = performance.events;
  assert.ok(Math.abs(short.t + short.d - events[0].end) < .002);
  assert.equal(full.d, .125);
  assert.equal(check(grid.score).performance.events[0].d, .125);
});

test('an arrangement keeps separate MIDI tracks and regrids note reports across a common start', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const bass={kind:'bass',patch:'ubass',notes:[{...event(40,.007,.51),part:'stale',step:99}]};
  const drums={kind:'drums',patch:'kit',offset:.25,notes:[{...event(36,.01,.09,118),lane:'k'}]};
  const keys={kind:'piano',patch:'piano',offset:1,notes:[event(60,.022,.38),event(67,.022,.8)]};
  const takes=[bass,drums,keys], before=structuredClone(takes);
  const {tempo,midi,tracks,score,warnings}=arrangeTranscriptions(takes,{bpm:120,meter:[7,8],grid:8});
  assert.deepEqual(takes,before);
  assert.deepEqual(warnings,[]);
  assert.deepEqual(tempo.meter,[7,8]);
  const {messages}=readMidi(midi,4);
  assert.deepEqual(messages.filter(e=>e.status>=0x90 && e.status<0xa0)
    .map(e=>[e.tick,e.status,e.data[0]]),[[7,0x90,40],[250,0x99,36],[981,0x91,60],[981,0x91,67]]);
  assert.deepEqual(tracks.map(t=>t.id),['bass','drums','piano']);
  const notes=tracks.flatMap(t=>t.notes);
  assert.deepEqual(notes.map(n=>n.part),['bass','drums','piano','pianov2']);
  assert.deepEqual(notes.map(n=>n.step),[0,4,16,16]);
  assert.deepEqual(notes.map(n=>n.start),[.007,.26,1.022,1.022]);
  const checked=check(score);
  assert.deepEqual(checked.warnings,[]);
  assert.deepEqual(checked.performance.track.meter,[7,8]);
  assert.deepEqual(checked.performance.events.map(e=>Math.round(1000*e.t)),[7,260,1022,1022]);
  const snapped=arrangeTranscriptions(takes,{bpm:120,meter:[7,8],grid:8,timing:'grid'});
  assert.deepEqual(snapped.midi,midi);
  assert.notEqual(snapped.score,score);
});

test('a shared score cut respects all held voices, or keeps just the MIDI and notes', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const keys={kind:'piano',notes:[event(58,254,258)]};
  const later={kind:'piano',notes:[event(72,255,260)]};
  const output=arrangeTranscriptions([keys,later],{bpm:240});
  assert.deepEqual(output.tracks.map(t=>t.id),['piano','piano2']);
  assert.equal(check(output.score).performance.sections[0].bars,254);
  assert.ok(output.warnings.some(w => w.includes('Studio')), 'Keep the renderable score and explain the editor limit');
  assert.deepEqual(output.tracks.map(t=>t.notes[0].section),[2,2]);
  const overflow=arrangeTranscriptions([keys,{kind:'guitar',notes:[event(65,1,114)]}],{bpm:120});
  assert.equal(overflow.score,null);
  assert.match(overflow.warnings[0],/96 seconds/);
  readMidi(overflow.midi,3);
  assert.equal(overflow.tracks[0].notes[0].part,undefined);
});

test('only a part with a known length blames rounding for an added bar', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const bass={kind:'bass',notes:[event(40,0,.2),event(40,1.95,2)],duration:2};
  const rounding=/Rounding adds a bar/;
  // The late attack rounds into a second bar of the two-second loop.
  const measured=arrangeTranscriptions([bass,{kind:'guitar',notes:[event(64,0,.2)],duration:2}],{bpm:120,grid:4,timing:'grid'});
  assert.ok(measured.warnings.some(w => rounding.test(w)), measured.warnings.join(' '));
  // A longer part without a duration sets the length with its own notes.
  const guitar={kind:'guitar',notes:[event(64,0,.2),event(64,3,3.4)]};
  const early={kind:'bass',notes:[event(40,0,.2)],duration:2};
  const mixed=arrangeTranscriptions([early,guitar],{bpm:120,grid:4,timing:'grid'});
  assert.equal(check(mixed.score).performance.sections[0].bars,2);
  assert.ok(!mixed.warnings.some(w => rounding.test(w)), mixed.warnings.join(' '));
  // A short part without a duration leaves the measured part's rounding in view.
  const short=arrangeTranscriptions([bass,{kind:'guitar',notes:[event(64,0,.2)]}],{bpm:120,grid:4,timing:'grid'});
  assert.ok(short.warnings.some(w => rounding.test(w)), short.warnings.join(' '));
  assert.ok(!('measured' in short.tracks[0]));
});

test('arrangement rejects bad roles, lane pitches, note clocks, lengths, and counts', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const a={kind:'guitar',notes:[event(64,0,1)]};
  const kit={kind:'drums',notes:[{...event(42,1,1.1),lane:'h'}]};
  for (const inputs of [[],[a],[a,null],[a,{...a,notes:[]}],[a,{...a,kind:'ribbon'}],
      [a,{...a,notes:[event(58,.4,601)]}],[a,{...a,offset:Infinity}],[a,{...a,offset:600}],
      [a,{...a,patch:'kit'}],[a,{...a,offset:-1}],[a,{...a,notes:[event(240,0,1)]}],
      [a,{...kit,notes:[{...event(40,1,1.1),lane:'h'}]}],[kit,kit],Array(9).fill(a),
      [a,{...a,notes:Array(50000).fill(event(60,0,1))}]])
    assert.throws(()=>arrangeTranscriptions(inputs),RangeError);
});

test('a held change crosses a take boundary without rephasing the chart or the notes', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const band = [{kind:'bass',notes:[event(40,0,.12), event(37,127.5,128.25), event(36,132.2,132.49)]},
    {kind:'guitar',notes:[event(67,128.625,129.875)]}];
  const settings = {bpm:120, beats:1};
  const plain = arrangeTranscriptions(band,settings);
  const take = arrangeTranscriptions(band,{...settings,key:'F',chords:'F, Gm7 . C7, - , -.F6'});
  assert.deepEqual(take.harmony,{key:'F',chords:'F,Gm7.C7,-,-.F6'});
  assert.deepEqual(take.tracks,plain.tracks);
  assert.deepEqual(take.midi,plain.midi);
  const {performance,warnings} = check(take.score);
  assert.deepEqual(warnings,[]);
  assert.deepEqual(performance.events,check(plain.score).performance.events);
  const [a,b] = performance.sections;
  assert.equal(a.bars,255);
  assert.equal(b.keyLabel,'F major');
  assert.deepEqual(b.chords.map(c => [c.startBeat,c.symbol]), [
    [255,'C7'],[255.5,'F6'],[256,'F'],[257,'Gm7'],[257.5,'C7'],[259.5,'F6'],
    [260,'F'],[261,'Gm7'],[261.5,'C7'],[263.5,'F6'],[264,'F']
  ]);
});

test('recording charts validate every slot before copying it into the score', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const band = [{kind:'bass',notes:[event(40,0,.12)]},{kind:'melody',notes:[event(60,0,.35)]}];
  const arrange = options => arrangeTranscriptions(band,{...options,bpm:120});
  assert.deepEqual(arrange({chords:'C*99,G*99,Am*58'}).harmony,{key:'C',chords:'C*99,G*99,Am*58'});
  for (const chords of [[],null,33,'','C,,G','C..G','-,C','-.F','C*0','C*100','C*99,G*99,F*59',
    'C'.repeat(4097),'C.'.repeat(16)+'C','Dm7,?,F','C;bars:8','C/form=Take1','C,\nF','C\t','C,_',
    'C,,','C,Cbad','C+%2f','C*2*2','G7#9/Db','G7_T','D\u0000']) {
    assert.throws(() => arrange({chords}), RangeError);
  }
  for (const key of [null,{},'','Am;bars:1','F\n','C.constructor','C.foo','A'.repeat(65)]) {
    assert.throws(() => arrange({key}),RangeError);
  }
});

test('open and closed hats keep their separate lanes and MIDI pitches in an arrangement', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const kit = {kind:'drums',notes:[{...event(46,0,.25),lane:'o'}, {...event(42,.25,.32),lane:'h'}]};
  const bass = {kind:'bass',notes:[event(40,0,.12)]};
  const {midi,score,warnings} = arrangeTranscriptions([kit,bass],{bpm:120});
  assert.deepEqual(warnings,[]);
  const {messages} = readMidi(midi,3);
  assert.deepEqual(messages.filter(m => m.status === 0x99).map(m => m.data[0]),[46,42]);
  assert.deepEqual(check(score).performance.events.filter(e => e.lane).map(e => [e.lane,e.pitch]),[['o',46],['h',42]]);
  kit.notes[0].pitch = 42;
  assert.throws(() => arrangeTranscriptions([kit,bass],{bpm:120}),/pitch/);
});

test('a recorded loop keeps the last empty bar on every MIDI track and in the chart', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const meter = [7, 8], bpm = 117.25, beats = 3.5, grid = 6;
  const bar = beats * 60 / bpm;
  const duration = Math.floor(4 * bar * 8000) / 8000;
  const notes = [event(67,.029,.32), event(72,bar-.023,bar+.38)];
  const options = {...settings, bpm, meter, grid, beats, duration, timing:'played'};
  const lead = transcribe(notes, options);
  const band = arrangeTranscriptions([
    {kind:'piano', notes, duration:bar*2},
    {kind:'bass', notes:[event(41,.017,.184)], offset:bar*2, duration:duration - bar*2},
  ], {bpm, meter, grid, chords:'C,Am,F,G7'});
  for (const [take, tracks] of [[lead, 2], [band, 3]]) {
    assert.deepEqual(take.warnings, []);
    const {performance} = check(take.score);
    assert.equal(performance.sections[0].bars, 4);
    assert.equal(performance.events.length, tracks);
    assert.ok(Math.abs(performance.events[1].t - notes[1].start) < .00051);
    const {messages, ppqn} = readMidi(take.midi, tracks);
    const end = Math.round(duration * ppqn * 1e6 / Math.round(60e6 / bpm));
    assert.deepEqual(messages.filter(m => m.meta === 0x2f).map(m => m.tick), Array(tracks).fill(end));
    assert.ok(messages.filter(m => (m.status & 0xf0) === 0x80).every(m => m.tick < end));
  }
  assert.equal(check(band.score).performance.sections[0].chords.at(-1).symbol, 'G7');
});

test('arrangement lengths may add rests but cannot hide notes or extend the ten-minute span', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const bass = {kind:'bass', notes:[event(43,0,.25)]};
  const line = {kind:'guitar', notes:[event(62,0,.5)], offset:.25};
  for (const duration of [null, 0, .49, NaN, Infinity, '1', 600])
    assert.throws(() => arrangeTranscriptions([bass, {...line, duration}]), RangeError);
  const band = arrangeTranscriptions([{...bass, duration:.33},line], {bpm:120});
  const {messages} = readMidi(band.midi,3);
  assert.deepEqual(messages.filter(m => m.meta === 0x2f).map(m => m.tick), [720,720,720]);
});

test('a note within half a tick of the cut gets one tick and keeps the MIDI tracks together', () => {
  const tail = transcribe([event(70,1.9999,2)],{...settings,bpm:120,beats:4,duration:2});
  const {messages} = readMidi(tail.midi);
  assert.deepEqual(messages.filter(m => m.status === 0x90 || m.status === 0x80).map(m => m.tick), [1920,1921]);
  assert.deepEqual(messages.filter(m => m.meta === 0x2f).map(m => m.tick), [1921,1921]);
});

test('a pickup within 99 ms of the last free step fits the original loop in played timing', async () => {
  const {arrangeTranscriptions} = await import('vapor-music/recording');
  const timing = 'played', bpm = 120, meter = [6,8], beats = 3, duration = 6;
  const lead = [event(62,3,3.25), event(69,5.946,5.995)];
  const options = {...settings, bpm, meter, beats, duration, timing};
  const played = transcribe(lead,options);
  const grid = transcribe(lead,{...options,timing:'grid'});
  assert.deepEqual(played.midi,grid.midi);
  assert.equal(grid.notes[1].step,48);
  assert.match(grid.warnings.join(' '),/bar.*MIDI/);
  assert.equal(played.notes[1].step,47);
  assert.equal(played.notes[1].bar,4);
  assert.deepEqual(played.warnings,[]);
  const kit = [{...event(42,.935,.995),lane:'h'}];
  const band = arrangeTranscriptions([
    {kind:'melody',notes:lead,duration},
    {kind:'drums',notes:kit,offset:5, duration:1}
  ],{bpm,meter,timing,grid:4});
  const {performance} = check(band.score);
  assert.deepEqual(band.warnings,[]);
  assert.equal(performance.sections[0].bars,4);
  assert.deepEqual(performance.events.map(e => Math.round(1000 * e.t)), [3000,5935,5946]);
  assert.equal(band.tracks[1].notes[0].step,47);
});

test('a pickup never replaces an earlier hit, moves across a partial cut, or clips the attack', () => {
  const options = {...settings,kind:'drums',bpm:120,beats:4,duration:2,timing:'played'};
  const hit = time => ({...event(42,time,Math.min(2,time+.024)),lane:'h'});
  for (const [times,duration] of [[[1.88,1.95],2], [[1.98],2], [[1.95],1.99], [[1.95],2.006]]) {
    const {score,notes} = transcribe(times.map(hit),{...options,duration});
    assert.equal(notes.at(-1).step,16);
    assert.deepEqual(check(score).performance.events.map(e=>Math.round(e.t*1000)),times.map(t=>Math.round(t*1000)));
  }
});

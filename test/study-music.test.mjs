// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generate} from '../compose/index.mjs';
import {listeningSet} from '../examples/listening.mjs';
import {performanceFor, replaceClip} from '../studio/core.mjs';

const demo = style => listeningSet.find(item => item.source.style === style);
const pitches = (p,part,scene,bar) => {
  const s = p.sections.find(item => item.name === scene);
  const duration = (s.end - s.start) / s.bars;
  const from = s.start + (bar-1)*duration - .045;
  return p.events.filter(e => e.section === s.index && p.parts[e.part].id === part &&
    e.t >= from && e.t < from + duration).map(e => e.pitch);
};

test('the two guitar takes land on the same open fifth after the pedal', () => {
  const song = demo('metal');
  for (const score of [song.a, replaceClip(song.a,song)]) {
    const p = performanceFor(score);
    const open = [43,50,43,50,41,48,41,48];
    for (const part of ['left','right']) {
      assert.deepEqual(pitches(p,part,'Spark',4),open);
      const closing = pitches(p,part,'Lock',2);
      assert.ok(closing.length > 6 && closing.every(n => n === 41 || n === 48));
      const bar = pitches(p,part,p.sections[song.section].name,4);
      assert.ok(bar.length >= 8);
      for (let i=0; i<bar.length; i+=2) assert.equal(bar[i+1] - bar[i],7);
    }
  }
});

test('the gospel vamp rises one semitone across the register boundary in every key', () => {
  for (const key of ['Eb','Bb','F','Ab','A','E','C']) {
    const p = performanceFor(generate({style:'gospel',seed:23,key}));
    for (let i=1; i<=4; i++) {
      const call = pitches(p,'solo','Lift',i);
      assert.ok(call.length);
      assert.deepEqual(pitches(p,'solo','Higher',i),call.map(n=>n+1),key);
    }
  }
});

test('the tanpura opens on lower Pa and the treble drum changes stroke on one head', () => {
  const p = performanceFor(demo('yaman').a);
  const notes = id => p.events.filter(e=>p.parts[e.part].id===id).map(e=>e.pitch);
  const drone = notes('ground');
  assert.deepEqual(drone.slice(0,4).map(n=>n-drone[1]),[-5,0,0,-12]);
  assert.equal(new Set(notes('treble')).size,1);
});

test('high G keeps returning to the five-string roll through the break and its alternative', () => {
  const item=demo('bluegrass');
  for (const score of [item.a,replaceClip(item.a,item)]) {
    const p=performanceFor(score);
    const roll=p.events.filter(e=>p.parts[e.part].id==='roll').map(e=>e.pitch);
    assert.equal(Math.min(...roll),50);
    assert.equal(Math.max(...roll),67);
    assert.ok(roll.filter(n=>n===67).length>60);
  }
});

test('both takes and the transposed kora parts fit the same 21-string layout', () => {
  const item=demo('mande');
  const scale = [0,2,4,5,7,9,11];
  const strings=[0,7,9,11,...scale.map(n=>12+n),...scale.map(n=>24+n),36,38,40];
  const variants = ['F','G','D'].map((key,i) => generate({style:'mande',key,seed:i+2}));
  for (const score of [item.a,replaceClip(item.a,item),...variants]) {
    const p=performanceFor(score);
    const base=36+p.track.key.tonic;
    const fingers=new Set();
    for (const e of p.events) {
      if (p.parts[e.part].inst!=='kora') continue;
      const i=strings.indexOf(e.pitch-base);
      assert.ok(i>=0,'off the strings at '+e.beat);
      const side=i<4?'left':i>17?'right':i%2?'left':'right';
      const finger=e.beat + side + (i<11?'thumb':'index');
      assert.ok(!fingers.has(finger),finger);
      fingers.add(finger);
    }
  }
});

test('both takes of the rondo and waltz fit a hand per staff group', () => {
  for (const [style, left] of [['classical',['alberti','bass']], ['romantic',['left','inner']]]) {
    const item = demo(style);
    for (const score of [item.a,replaceClip(item.a,item)]) {
      const {events,parts,sections} = performanceFor(score);
      const held = [[],[]];
      for (const e of events) {
        const name = parts[e.part].id;
        const hand = left.includes(name) ? 0 : name === 'lead' ? 1 : -1;
        if (hand < 0) continue;
        // Check depressed keys. A ringing bass under pedal frees the hand.
        // Allow 20 ms of legato as one hand moves to the next position.
        held[hand] = held[hand].filter(v => v.t + v.d > e.t + .020);
        held[hand].push(e);
        const notes = held[hand].map(v => v.pitch);
        const why = [style,sections[e.section].name,e.beat,notes].join(' ');
        assert.ok(Math.max(...notes) - Math.min(...notes) <= 12,why);
        assert.ok(notes.length <= 5,why);
        const keys = held.flat().filter(v => v.t + v.d > e.t + .020);
        assert.equal(new Set(keys.map(v => v.pitch)).size,keys.length,why);
      }
    }
  }
});

test('the solea descends from A minor through G and F to E on count ten', () => {
  const p=performanceFor(demo('flamenco').a);
  for (const name of ['Melody','Falseta','Ten']) {
    const s=p.sections.find(s=>s.name===name);
    assert.deepEqual(s.chords.slice(0,4).map(c=>c.root),[9,7,5,4]);
    assert.deepEqual(pitches(p,'thumb',name,1).map(n=>n%12),[9,7,5,4]);
  }
});

test('the charango reaches its octave course without leaving the playable register', () => {
  const p=performanceFor(demo('huayno').a);
  const notes=p.events.filter(e=>p.parts[e.part].inst==='charango').map(e=>e.pitch);
  assert.ok(Math.min(...notes)>=64);
  assert.ok(notes.filter(n=>n<67).length>=16);
});

test('one pedal cannot close the open hi-hat on its own attack', () => {
  const invalid=[];
  for(const item of listeningSet) {
    const {events}=performanceFor(item.a);
    const closed=new Set(events.filter(e=>e.lane==='h').map(e=>e.part+' '+e.beat));
    if (events.some(e=>e.lane==='o' && closed.has(e.part+' '+e.beat))) invalid.push(item.title);
  }
  assert.deepEqual(invalid,[]);
});

test('the chop stays on four courses while the guitar brushes back up the top three strings', () => {
  const p = performanceFor(demo('bluegrass').a);
  const open = [55,62,69,76];
  for (const [bar,frets] of [[1,[7,5,2,3]], [3,[5,2,3,3]], [7,[2,4,3,2]]]) {
    const grip = open.map((pitch,i) => pitch+frets[i]);
    assert.deepEqual(pitches(p,'chop','Head',bar), [...grip,...grip]);
    const hand = pitches(p,'guitar','Head',bar);
    assert.deepEqual(hand.slice(6,9),hand.slice(2,5).reverse());
  }
});

test('the guitar passes the tune to the synth for both takes of the first chorus', () => {
  const song=demo('citypop');
  for (const score of [song.a,replaceClip(song.a,song)]) {
    const p=performanceFor(score);
    const chorus=p.sections[song.section].name;
    for (let i=1;i<=4;i++) {
      const guitar=pitches(p,'gtr',chorus,i);
      const returning=pitches(p,'lead','Overpass',i);
      // The guitar fills two descending thirds with quiet passing Gs.
      assert.deepEqual(i>2 ? guitar.filter(n=>n!==67) : guitar,returning);
      const pickup=pitches(p,'lead',chorus,i);
      assert.ok(i<=2 ? pickup.length===0 : pickup.length<=2);
      assert.ok(pitches(p,'lead',chorus,i+4).length);
    }
  }
});

test('in Chordal the lower pair take up the upper duet an octave down', () => {
  const song = demo('renaissance');
  for (const score of [song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(score);
    for (const [first, reply] of [['sop', 'tenor'], ['alto', 'bassus']]) {
      const line = pitches(p, first, 'Chordal', 5);
      assert.ok(line.length >= 4);
      assert.deepEqual(pitches(p, reply, 'Chordal', 6), line.map(pitch => pitch - 12));
    }
  }
});

test('the soprano sustains D into the fourth over A before resolving', () => {
  const p=performanceFor(demo('renaissance').a);
  const last=p.sections.at(-1);
  const voice=id=>p.events.filter(e=>e.section===last.index && p.parts[e.part].id===id);
  const [held,resolve,final]=voice('sop').slice(-3);
  const bass=voice('bassus').at(-2);
  assert.deepEqual([held.pitch,resolve.pitch,final.pitch],[62,61,62]);
  assert.equal((held.pitch-bass.pitch)%12,5);
  assert.ok(held.t<bass.t && held.t+held.d>bass.t+60/last.tempo);
  assert.ok(resolve.t>bass.t && resolve.t<bass.t+bass.d);
});

test('the two bronze players fill three bars together before the end of Weave', () => {
  const p=performanceFor(demo('gamelan').a);
  const scene=p.sections.find(s=>s.name==='Weave');
  const stroke=p.events.filter(e=>e.section===scene.index &&
    ['left','right'].includes(p.parts[e.part].id));
  const times=stroke.map(e=>Math.round((e.beat-scene.startBar*4)*4));
  assert.deepEqual(times.filter(t=>t>=64 && t<112).sort((a,b)=>a-b),
    Array.from({length:48},(_,i)=>i+64));
  assert.ok(times.filter(t=>t>=112).length<16);
});


test('public examples pair each performance with a writing lesson, a listening test, and sources', async () => {
  const {listeningSet: songs, studies, highlightFor} = await import('vapor-music/examples');
  assert.equal(songs, listeningSet);
  assert.deepEqual(Object.keys(studies).sort(), songs.map(song => song.source.style).sort());
  for (const key of ['writing', 'sound', 'tryIt']) {
    const lessons = songs.map(song => studies[song.source.style][key].trim());
    assert.equal(new Set(lessons).size, songs.length);
    assert.ok(lessons.every(Boolean));
  }
  for (const song of songs) {
    const {sources} = studies[song.source.style];
    assert.ok(sources.length, song.style);
    for (const {title, url} of sources) {
      const location = new URL(url);
      assert.ok(title.trim() && location.protocol === 'https:' && !location.username && !location.password, url);
    }
    const p = performanceFor(song.a);
    const {bar, seconds} = highlightFor(song, p);
    assert.ok(bar > 0 && seconds >= 0 && seconds < p.seconds, song.title);
  }
});

test('the marimbas converge in pitch before the last octave', () => {
  const item = demo('process');
  for (const score of [item.a,replaceClip(item.a,item)]) {
    const p = performanceFor(score);
    const strokes = part => p.events.filter(e => p.parts[e.part].id === part);
    const [one,two] = ['one','two'].map(strokes);
    const {index} = p.sections.find(s => s.name === 'Five');
    const together = notes => notes.filter(e => e.section === index).map(e => [e.beat,e.pitch]);
    const a = together(one), b = together(two);
    assert.equal(a.length,64);
    assert.notDeepEqual(a.slice(0,32),b.slice(0,32));
    assert.deepEqual(a.slice(32),b.slice(32));
    assert.deepEqual([one.at(-1).pitch,two.at(-1).pitch],[47,59]);
    assert.equal(one.at(-1).beat,two.at(-1).beat);
  }
});

test('the thumb and three fingers in Dim Pool share one playable grip', () => {
  const p = performanceFor(demo('bossa').a);
  const open = [40,45,50,55,59,64];
  const seat = e => p.parts[e.part].id;
  const hands = p.events.filter(e => ['thumb','gtr'].includes(seat(e)));
  // Try ordered strings in standard tuning, counting only stopped frets in the span.
  function fits([n, ...rest], from = 0, lo = 16, hi = 0) {
    if (!n) return true;
    const end = seat(n) === 'thumb' ? 3 : 6;
    for (let j = from; j < end; j++) {
      const f = n.pitch - open[j];
      if (f < 0 || f > 15) continue;
      const a = f ? Math.min(lo, f) : lo, b = Math.max(hi, f);
      if (b - a <= 4 && fits(rest, j+1, a, b)) return true;
    }
    return false;
  }
  for (const beat of new Set(hands.map(e => e.beat))) {
    const notes = hands.filter(e => e.beat === beat);
    const onset = Math.min(...notes.map(e => e.t));
    notes.push(...hands.filter(e => e.beat < beat && e.t + e.d > onset + .04));
    assert.ok(notes.length <= 4 && fits(notes.sort((a,b) => a.pitch - b.pitch)), 'beat ' + beat);
  }
  assert.deepEqual(pitches(p,'thumb','Verse',4), [48,42]);
});

test('Cafe Luna holds two-three son clave through the breaks and frees the bongo player for the bell', () => {
  const p = performanceFor(demo('latin').a);
  const clave = p.events.filter(e => e.lane === 'cl');
  assert.equal(clave.length, p.beats / 8 * 5);
  assert.ok(clave.every((e,i) => e.beat % 8 === [1,2,4,5.5,7][i%5]));
  for (const lanes of [['cgl','cgh'],['bgh','bgl','cb']]) {
    const strokes = p.events.filter(e => lanes.includes(e.lane));
    assert.equal(new Set(strokes.map(e => e.beat)).size, strokes.length);
  }
  for (const name of ['Coro','Mambo','Last']) {
    const hits = p.events.filter(e => p.sections[e.section].name === name && e.lane);
    assert.ok(hits.some(e => e.lane === 'cb'));
    assert.ok(!hits.some(e => e.lane === 'bgh' || e.lane === 'bgl'));
  }
  const part = p.sections.find(s => s.name === 'Montuno');
  for (const c of part.chords.slice(1)) {
    const bass = p.events.find(e => p.parts[e.part].id === 'bass' && e.beat === c.startBeat - 1);
    assert.equal(bass.pitch % 12, c.root);
    assert.ok(bass.t + bass.d > c.start);
  }
});

test('Extra Ball hands the opening figure to the triangle and leaves room for the noise kit', () => {
  const song = demo('chiptune');
  for (const score of [song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(score);
    assert.deepEqual(p.parts.map(part => part.inst), ['chipkit', 'tri', 'pulse', 'chip']);
    const head = pitches(p, 'lead', 'Intro', 1).slice(0, 3);
    assert.deepEqual(head, [74, 71, 67]);
    assert.deepEqual(pitches(p, 'bass', 'Bridge', 1).slice(0, 3), head.map(n => n - 24));
    const bridge = p.sections.find(scene => scene.name === 'Bridge');
    const entry = test => 1 + Math.floor((p.events.find(e => e.section === bridge.index && test(e)).t -
      bridge.start + .001) * bridge.bars / (bridge.end - bridge.start));
    assert.equal(entry(e => p.parts[e.part].id !== 'bass'), 3);
    assert.equal(entry(e => e.lane === 'k'), 3);
    assert.equal(entry(e => e.lane === 's'), 5);
    for (const part of p.parts.filter(part => part.kind !== 'kit')) {
      let stop = 0;
      for (const e of p.events.filter(e => e.part === part.index)) {
        assert.ok(e.t >= stop - .00001, part.id + ' overlaps at ' + e.t);
        stop = e.t + e.d;
      }
    }
    assert.equal(pitches(p, 'two', 'Cash', 4).at(-1), 79);
  }
});

test('a new chip score fits the rapid chord changes and their answer on one pulse', () => {
  for (const seed of [1, 3, 4, 12, 101]) {
    const p = performanceFor(generate({style: 'chiptune', seed}));
    assert.deepEqual(p.track.parts.map(part => part.id), ['drums', 'bass', 'arp', 'lead']);
    assert.equal(p.parts[0].inst, 'chipkit');
    const notes = p.events.filter(e => p.parts[e.part].id === 'arp');
    assert.ok(notes.some((e, i) => i && Math.abs(e.beat - notes[i - 1].beat - .125) < .001));
    assert.ok(notes.some(e => e.d > .35 * 60 / p.track.tempo));
  }
});

test('the rim and closed hat trade the same five-sixteenth pulse against the kicks', () => {
  const song = demo('techno');
  const pulse = Array.from({length:16}, (_,i) => 2 + i*5);
  for (const score of [song.a, replaceClip(song.a,song)]) {
    const p = performanceFor(score);
    const drop = p.sections[song.section];
    const steps = (scene, id, lane, bar, count) => {
      const section = p.sections.find(s => s.name === scene);
      return p.events.filter(e => e.section === section.index && p.parts[e.part].id === id && e.lane === lane)
        .map(e => 4*(e.beat-section.startBeat) - 16*(bar-1))
        .filter(i => i >= 0 && i < 16*count);
    };
    for (const scene of ['Groove','Build',drop.name,'Outro'])
      assert.deepEqual(steps(scene,'tin','r',1,5), pulse);
    for (const bar of [1,9]) {
      assert.deepEqual(steps('Drop2','tin','h',bar,5), pulse);
      assert.deepEqual(steps('Drop2','tin','r',bar,5), []);
    }
    assert.deepEqual(steps(drop.name,'drums','k',1,8), Array.from({length:32}, (_,i) => 4*i));
    assert.deepEqual(steps(drop.name,'line',undefined,4,1), [13,15]);
    assert.deepEqual(pitches(p,'lead',drop.name,4), score === song.a ? [65,65,65,60] : [65]);
    const slide = p.events.find(e => e.beat === drop.startBeat+15.75 && p.parts[e.part].id === 'line');
    assert.equal(slide.glideFrom, 46);
    assert.equal(slide.pitch, 48);
  }
});

test('the two kicks take turns playing the synth hook in Flip', () => {
  const song = demo('dnb');
  for (const score of [song.a, replaceClip(song.a,song)]) {
    const p = performanceFor(score);
    const flip = p.sections.find(s => s.name === 'Flip');
    const hits = (bar, id, lane) => {
      const start = flip.startBeat + (bar-1)*4;
      return p.events.filter(e => e.beat >= start && e.beat < start+4 && e.lane === lane && p.parts[e.part].id === id);
    };
    const steps = (bar, id, lane) => hits(bar,id,lane).map(e => 4*(e.beat-flip.startBeat)%16);
    const hook = steps(1,'echoes');
    assert.deepEqual(hook, [0,6,10,13]);
    assert.deepEqual([...hits(5,'echoes'), ...hits(5,'pulse')].map(e => e.pitch), [72,68,75,77]);
    assert.deepEqual([...steps(5,'echoes'), ...steps(5,'pulse')], hook);
    assert.deepEqual(steps(5,'low'), hook);
    assert.deepEqual(steps(5,'breaks','k'), hook);
    assert.deepEqual(steps(5,'drums','k'), []);
    assert.deepEqual(steps(5,'bass'), []);
    assert.deepEqual(steps(6,'drums','k'), hook);
    assert.deepEqual(steps(6,'breaks','k'), []);
  }
});

test('Night Arcade changes the even-bar bass pickup against the same two snare placements', () => {
  const song = demo('hiphop');
  for (const [i, score] of [song.a, replaceClip(song.a, song)].entries()) {
    const p = performanceFor(score), a = p.sections[song.section];
    const notes = p.events.filter(e => e.section === a.index);
    const hits = notes.filter(e => e.lane === 's' && e.beat % 2 === 1);
    assert.deepEqual(hits.map(e => e.offset), Array(8).fill([-14,20]).flat());
    const bass = notes.filter(e => p.parts[e.part].id === 'bass');
    for (let bar = 1; bar < 9; bar++) {
      const from = a.startBeat + (bar - 1) * 4;
      const earlier = i === 1 && bar % 2 === 0;
      const attack = bass.find(e => e.beat === from + (earlier ? 1.75 : 2));
      assert.equal(attack.offset ?? 0, earlier ? 36 : 0);
    }
    assert.equal(bass.at(-1).beat, a.startBeat + 31.5);
    assert.deepEqual([1,2,3,4,5,6,7].map(n => pitches(p,'horn',a.name,n).length), [0,3,0,3,0,6,1]);
  }
});

test('the upright in Tea Stain keeps the same pedal in both hands and gives the flute a two-bar window', () => {
  const d = demo('lofi');
  for (const [take, score] of [d.a,replaceClip(d.a,d)].entries()) {
    const p = performanceFor(score);
    const hands = p.parts.filter(x => x.inst === 'upright');
    assert.equal(hands.length, 2);
    assert.ok(hands[0].pedal.length > 100);
    assert.deepEqual(hands[0].pedal, hands[1].pedal);
    const gap = p.events.filter(e => e.beat >= 56 && e.beat < 64);
    assert.ok(gap.every(e => !e.lane));
    const first = p.events.find(e => p.parts[e.part].id === 'lead');
    assert.equal(first.beat, take ? 56 + 1.5 : 48);
  }
});

test('Low Tide leaves the sea running under the displaced pluck and the change of mode', () => {
  const p = performanceFor(demo('ambient').a);
  const phrase = (part,section) => p.events.filter(e => p.parts[e.part].id === part && p.sections[e.section].name === section);
  assert.deepEqual(phrase('pluck','Drift').filter(e => e.pitch === 65).map(e => 2 * (e.beat-16)), [0,19,36,49]);
  assert.deepEqual(phrase('line','Swell').map(e => e.pitch), [48,51,50,52,55,57]);
  assert.ok(phrase('halo','Bloom').some(e => e.pitch === 72 && e.d > 24));
  for (const s of p.sections) {
    const waves = phrase('air',s.name);
    assert.equal(waves.length,1);
    assert.ok(Math.abs(waves[0].d - (s.end - s.start)) < 1e-6);
  }
});

test('the drop on three leaves both Canal Street bass entries free of a second snare', () => {
  const d = demo('reggae');
  for (const [take, score] of [d.a,replaceClip(d.a,d)].entries()) {
    const p = performanceFor(score);
    const s = p.sections[d.section], events = p.events.filter(e => e.section === s.index);
    const entrances = new Set();
    for (let bar = 0; bar < s.bars; bar++) {
      const from = s.startBeat + 4 * bar;
      const beat = events.filter(e => e.lane && e.beat === from + 2).map(e => e.lane);
      assert.ok(beat.includes('k') && beat.includes('r') && !beat.includes('s'));
      const first = events.find(e => p.parts[e.part].id === 'bass' && e.beat >= from);
      entrances.add(first.beat - from);
    }
    if (take) assert.deepEqual([...entrances], [1]);
    else assert.equal(entrances.size,4);
    assert.deepEqual([1,2,3,4].map(i=>pitches(p,'horn','Corner',i).length>0), [true,false,true,false]);
    assert.deepEqual([1,2,3,4].map(i=>pitches(p,'answer','Corner',i).length>0), [false,true,false,true]);
  }
});

function variations(style) {
  const song = demo(style);
  return [song.a, replaceClip(song.a, song), ...[4, 17].map(seed => generate({style, seed}))].map(score => {
    const p = performanceFor(score);
    function beats(scene, id, lane, bars = 1) {
      const s = p.sections.find(item => item.name === scene);
      return p.events.filter(e => e.section === s.index && p.parts[e.part].id === id && (!lane || e.lane === lane)
        && e.beat < 4 * (s.startBar + bars)).map(e => 4 * (e.beat - 4 * s.startBar));
    }
    return {p, beats};
  });
}

test('the two Afrobeat guitars divide the beat while the drummer changes hands', () => {
  for (const {p, beats} of variations('afro')) {
    const chords = new Set(beats('Motor','chop',null,8));
    const tenor = beats('Motor','tenor',null,8);
    assert.ok(chords.size >= 32 && tenor.length >= 32);
    assert.deepEqual(tenor.filter(i => chords.has(i)), []);
    assert.deepEqual(beats('Motor','drums','k'), [0,8]);
    assert.deepEqual(beats('Motor','drums','p'), [2,6,10,14]);
    assert.deepEqual(beats(p.sections.some(s => s.name === 'Turn') ? 'Turn' : 'Relay','drums','p'), [2,6,10,14]);
    const baritones = p.events.filter(e => p.parts[e.part].inst === 'barisax');
    assert.ok(baritones.some(e => e.pitch <= 43));
    assert.ok(baritones.every(e => e.pitch >= 36));
  }
});

test('the composing exercise changes the guitar entrance and leaves the last reply intact', () => {
  const song = demo('highlife');
  const phrase = score => {
    const p = performanceFor(score);
    const section = p.sections[7];
    assert.equal(section.startBar + 1, 45);
    assert.equal(section.bars, 8);
    const notes = p.events.filter(e => e.section === 7 && p.parts[e.part].id === 'lead');
    return Array.from({length: 8}, (_, bar) =>
      notes.filter(e => Math.floor((e.beat - section.startBeat) / 4) === bar)
        .map(e => [e.beat - section.startBeat - 4 * bar, e.pitch]));
  };
  const a = phrase(song.a), b = phrase(replaceClip(song.a, song));
  for (let i = 0; i < 7; i++) {
    assert.ok(a[i][0][0] > 2);
    assert.deepEqual(b[i][0], [0, 69]);
  }
  // Answer the title's D, B, A, G by landing on F sharp over B minor.
  assert.deepEqual(a[6].map(note => note[1]), [74, 71, 69, 66]);
  assert.deepEqual(a[7], b[7]);
});

test('highlife keeps the thumb on the bell and the upper finger one sixteenth behind', () => {
  for (const {p, beats} of variations('highlife')) {
    assert.deepEqual(beats('Call','bell','cb'), [6,10,14]);
    const thumb = pitches(p,'picking','Call',1);
    const times = beats('Call','picking');
    for (const index of [6,10,14]) {
      assert.ok(times.includes(index));
      assert.ok(thumb[times.indexOf(index)] < thumb[times.indexOf(index+1)]);
    }
    const bass = beats(p.sections.some(s => s.name === 'Hold') ? 'Hold' : 'Bass', 'bass');
    assert.deepEqual(bass.slice(0,5),[0,1,2,3,8]);
  }
});

test('the Amapiano shaker continues through the rest in the sliding bass', () => {
  for (const {p, beats} of variations('amapiano')) {
    // Editing Step creates its own scene as Cross inherits the original.
    const inTime = p.sections[1].name;
    const solo = p.sections[3].name;
    assert.equal(p.track.swing.amount, 50);
    assert.deepEqual(beats(inTime,'drums','k'), [0,4,8,12]);
    assert.deepEqual(beats(inTime,'drums','sh'), Array.from({length:16},(_,i) => i));
    assert.ok(p.events.some(e => p.parts[e.part].inst === 'logdrum' && e.glideFrom));
    assert.equal(beats(solo,'bass',null,8).length, 0);
    assert.ok(beats(solo,'drums','sh',8).length > 64);
  }
});

test('no recurring cymbal wash under the breaks in Blacktop, Gold Window, and Passenger Side', () => {
  for (const style of ['citypop','shoegaze','rock']) {
    const song = demo(style);
    for (const score of [song.a, replaceClip(song.a,song)]) {
      const p = performanceFor(score);
      const taps = p.events.filter(e => e.lane === 'rev' && !p.parts[e.part].hidden);
      assert.equal(taps.length,0,style);
    }
  }
});

test('the second palmero answers off the beat and leaves the ending to the guitar', () => {
  const piece = demo('flamenco');
  for (const score of [piece.a, replaceClip(piece.a,piece), generate({style:'flamenco', seed:8})]) {
    const p = performanceFor(score);
    function counts(scene) {
      const s = p.sections.find(v => v.name === scene);
      return p.events.filter(e => e.section === s.index && p.parts[e.part].id === 'contra')
        .map(e => 1 + (e.beat - s.startBeat) * 2);
    }
    assert.deepEqual(counts('Falseta'), []);
    for (const section of ['Palmas','Feet']) {
      const after = counts(section).filter(n => !Number.isInteger(n));
      assert.ok(after.length >= 6);
      for (const n of [4.5,7.5,9.5]) assert.ok(after.includes(n));
    }
    const close = counts('Ten');
    assert.equal(Math.max(...close), 21.5);
  }
});

test('the lower pair echo the complete upper duet an octave down before the suspension', () => {
  const p = performanceFor(demo('renaissance').a);
  const section = p.sections.find(s => s.name === 'Chordal');
  const pair = (part, bar) => {
    const start = section.startBeat + (bar - 1) * 4;
    return p.events.filter(e => p.parts[e.part].id === part && e.beat >= start && e.beat < start + 4)
      .map(e => [e.beat - start, e.pitch]);
  };
  for (const [high, low] of [['sop','tenor'], ['alto','bassus']]) {
    const call = pair(high,5);
    assert.ok(call.length >= 4);
    assert.deepEqual(pair(low,6), call.map(([beat,pitch]) => [beat,pitch - 12]));
    assert.equal(pair(low,5)[0][0], 2);
    assert.equal(pair(high,6)[0][0], 2);
  }
  assert.deepEqual(pair('sop',8), [[1,73],[2,74]]);
  assert.deepEqual(pair('alto',8), [[0,64],[2,62]]);
});

test('Vellum sets three plucks against two beats before the flute climbs to high A', () => {
  const song = demo('baroque');
  for (const score of [song.a, replaceClip(song.a,song)]) {
    const p = performanceFor(score);
    const start = p.sections.find(s => s.name === 'B2').startBeat + 6;
    const line = part => p.events.filter(e => p.parts[e.part].id === part &&
      e.beat >= start && e.beat < start + 3).map(e => [e.beat - start, e.pitch]);
    assert.deepEqual(line('bass'), [[0,47],[1.5,47],[2.5,51]]);
    assert.deepEqual(line('alto'), [[0,63],[1,59],[2,57]]);
    assert.deepEqual(line('lead'), [[0,71],[1,69],[1.5,66],[2.5,71]]);
    assert.equal(Math.max(...pitches(p,'lead','B2',7)),81);
    assert.deepEqual(pitches(p,'lead','B2',8),[76]);
  }
});

test('the bassoon takes the pickup under a held clarinet note in the longer return', () => {
  const song=demo('chamber');
  for (const score of [song.a,replaceClip(song.a,song)]) {
    const p=performanceFor(score);
    const find=name=>p.sections.find(s=>s.name===name);
    const reprise=find('Return');
    assert.equal(reprise.bars,find('Theme').bars+1);
    const flute=[...pitches(p,'high','Theme',1),pitches(p,'high','Theme',2)[0]];
    const answer=[...pitches(p,'low','Return',7).slice(-2),...pitches(p,'low','Return',8).slice(0,4)];
    assert.deepEqual(answer,flute.map(n=>n-12));
    assert.deepEqual(pitches(p,'cont','Return',8),[]);
    assert.deepEqual(pitches(p,'high','Return',8),[]);
    const lastBar=reprise.end-240/reprise.tempo;
    const held=p.events.find(e=>e.section===reprise.index && p.parts[e.part].id==='mid' &&
      e.t<lastBar && e.t+e.d>lastBar+.5);
    assert.equal(held.pitch,65);
    assert.deepEqual(pitches(p,'mid','Return',9),[64]);
  }
});

test('the piano hands the clarinet its own opening in the shortened reprise', () => {
  const song = demo('impressionist');
  for (const score of [song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(score);
    const reprise = p.sections.find(s => s.name === 'A2');
    assert.equal(reprise.bars, 7);
    assert.deepEqual(pitches(p, 'light', 'A2', 1), pitches(p, 'lead', p.sections[song.section].name, 1));
    const pair = p.events.filter(e => e.section === reprise.index && e.pitch === 68 &&
      ['light', 'lead'].includes(p.parts[e.part].id)).slice(0, 2);
    assert.deepEqual(pair.map(e => p.parts[e.part].id), ['light', 'lead']);
    assert.ok(pair[1].t - pair[0].t < .05);
    assert.ok(pair[0].t + pair[0].d > pair[1].t + .4);
    assert.deepEqual(pitches(p, 'lead', 'A2', 2), [65, 63]);
  }
});

test('mandolin slides into B and the banjo alone brings the band home', () => {
  const song = demo('bluegrass');
  for (const score of [song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(score);
    const twin = p.sections.find(s => s.name === 'Twin');
    const breaks = p.events.filter(e => e.section === twin.index);
    assert.ok(breaks.some(e => p.parts[e.part].id === 'chop' && e.pitch === 71 && e.glideFrom === 70));
    const pickup = breaks.filter(e => e.t > twin.end - .55 * (twin.end - twin.start) / twin.bars);
    assert.deepEqual(pickup.map(e => e.pitch), [50, 58, 59, 62, 67]);
    assert.ok(pickup.every(e => p.parts[e.part].id === 'roll'));
    assert.equal(p.sections[twin.index + 1].name, 'Home');
    assert.equal(pitches(p, 'fiddle', 'Home', 1)[0], 67);
  }
});

test('in Sun the trumpet and flute borrow the tenor call before the band stops on three', () => {
  const song = demo('reggae');
  for (const score of [song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(score);
    const bar = (scene, i) => {
      const s = p.sections.find(item => item.name === scene);
      const start = s.startBeat + 4 * (i - 1);
      return p.events.filter(e => e.beat >= start && e.beat < start + 4);
    };
    const call = (events, part) => events.filter(e => p.parts[e.part].id === part)
      .map(e => [e.beat % 4, e.pitch]);
    const tenor = call(bar(p.sections[song.section].name, 1), 'reed');
    assert.deepEqual(tenor.map(([, n]) => n), [64, 64, 67, 69]);
    assert.deepEqual(call(bar('Sun', 3), 'horn'), tenor);
    assert.deepEqual(call(bar('Sun', 4), 'answer'), tenor.map(([at, n]) => [at, n + 12]));
    const stop = bar('Sun', 8);
    assert.deepEqual(call(stop, 'reed').slice(-2), [[1.5, 67], [2, 68]]);
    assert.deepEqual(call(stop, 'horn').at(-1), [2, 62]);
    assert.deepEqual(call(stop, 'bass').at(-1), [2, 40]);
    assert.ok(stop.every(e => e.beat % 4 <= 2));
  }
});

test('the bass anticipates the chorus and the alto brings its Lake phrase into Overpass', () => {
  const song = demo('citypop');
  for (const score of [song.a, replaceClip(song.a, song)]) {
    const p = performanceFor(score);
    const pickup = pitches(p, 'bass', 'Lights', 4).slice(-3);
    assert.deepEqual(pickup, [50, 47, 45]);
    assert.deepEqual(pitches(p, 'lead', 'Overpass', 1), pickup.map(n => n + 24));
    const alto = [...pitches(p, 'alto', 'Lake', 1), ...pitches(p, 'alto', 'Lake', 2)];
    assert.deepEqual(pitches(p, 'alto', 'Overpass', 3), alto.slice(0, 4));
    for (const bar of [3, 4]) assert.deepEqual(pitches(p, 'haze', 'Overpass', bar), []);
  }
});

test('Blue Atlas introduces the pluck, pulse, and chord on successive bars', () => {
  const p = performanceFor(demo('synthwave').a);
  assert.deepEqual(pitches(p, 'reply', 'Intro', 1), [77, 76, 72, 74]);
  for (const [part, entry] of [['arp', 2], ['pad', 3]]) {
    for (let bar = 1; bar < entry; bar++) assert.deepEqual(pitches(p, part, 'Intro', bar), []);
    assert.ok(pitches(p, part, 'Intro', entry).length);
  }
});

test('Dim Pool leaves the last two low As to the nylon thumb', () => {
  const p = performanceFor(demo('bossa').a);
  assert.ok(pitches(p, 'bass', 'Outro', 2).length);
  for (const bar of [3, 4]) {
    assert.deepEqual(pitches(p, 'bass', 'Outro', bar), []);
    assert.deepEqual(pitches(p, 'thumb', 'Outro', bar), [45]);
  }
  assert.deepEqual(pitches(p, 'keys', 'Outro', 4), []);
  assert.ok(pitches(p, 'gtr', 'Outro', 4).includes(71));
});

test('Tea Stain brings back the falling third an octave higher without the brushes', () => {
  const p = performanceFor(demo('lofi').a);
  const opening = pitches(p, 'right', 'Intro', 1);
  assert.deepEqual(opening, [67, 63]);
  assert.deepEqual(pitches(p, 'right', 'Break', 1), opening.map(n => n + 12));
  assert.deepEqual(pitches(p, 'drums', 'Break', 1), []);
});

test('the winds leave the two marimbas exposed on the first bar of unison', () => {
  const p = performanceFor(demo('process').a);
  for (const part of ['line', 'third']) {
    assert.ok(pitches(p, part, 'Five', 4).length);
    assert.deepEqual(pitches(p, part, 'Five', 5), []);
    assert.ok(pitches(p, part, 'Five', 6).length);
  }
});

test('the oud states the return before the violin and flute join in ten', () => {
  const p = performanceFor(demo('samai').a);
  const s = p.sections.find(s => s.name === 'Return');
  assert.deepEqual(s.meter, [10, 8]);
  for (const [part, entry] of [['oud', 1], ['bow', 2], ['reed', 3]]) {
    const event = p.events.find(e => e.section === s.index && p.parts[e.part].id === part);
    assert.equal(event.beat, s.startBeat + (entry - 1) * s.beatsPerBar);
  }
});

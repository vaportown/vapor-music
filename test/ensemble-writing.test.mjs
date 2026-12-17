// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {generate} from '../compose/index.mjs';
import {produce} from '../compose/production.mjs';
import {performanceFor} from '../studio/core.mjs';

function band(style, seed, key) {
  const text = key ? generate({style, key, seed, instrumental:true}) : produce({style, seed});
  const p = performanceFor(text);
  function read(section, id) {
    const n = p.sections.findIndex(s => s.name === section);
    return p.events.filter(e => e.section === n && p.parts[e.part].id === id)
      .map(e => ({...e, at:e.beat - p.sections[n].startBeat}));
  }
  return {...p, read};
}

test('tango approaches the next root together and leaves the second violin above its open G', () => {
  for (const key of ['A.hm', 'D.hm', 'G.hm', 'Cs.hm', undefined]) {
    const {read, events, parts} = band('tango', 5, key);
    for (const [section, beats] of [['Arrastre',[8]], ['Marcato',[8,24]], ['Variation',[8,24]]]) {
      for (const beat of beats) {
        const target = read(section, 'bass').find(e => e.at === beat).pitch;
        for (const id of ['bass', 'piano']) {
          const pickup = read(section,id).filter(e => e.at >= beat - .5 && e.at < beat);
          assert.deepEqual(pickup.map(e => [e.at, e.pitch % 12]),
            [[beat - .5, (target - 2) % 12], [beat - .25, (target - 1) % 12]], section + ' ' + id);
        }
      }
    }
    assert.ok(events.filter(e => parts[e.part].inst === 'violin').every(e => e.pitch >= 55), key);
  }
});

test('a freylekhs keeps the minor third under the second bar of the C strain', () => {
  for (const key of ['D.phd','G.phd','A.phd',undefined]) {
    const {track, read} = band('klezmer', 7, key);
    for (const name of ['C','C2','Steps','Lift']) {
      const voicing = read(name,'box').filter(e => e.at >= 2 && e.at < 4).map(e => (e.pitch - track.key.tonic) % 12);
      assert.ok(voicing.includes(1) && !voicing.includes(2), name + ' ' + voicing);
    }
  }
});

test('the flute and violin trade a complete strain in the huayno fuga', () => {
  for (const key of ['Em','Am','Dm',undefined]) {
    const {read} = band('huayno', 3, key);
    const bars = id => [0,16].map(at => read('Fuga', id).filter(e => e.at >= at && e.at < at+16)
      .map(e => [e.at-at,e.pitch % 12]));
    const [call, response] = bars('flute');
    assert.ok(call.length > response.length + 8);
    assert.deepEqual(bars('strings'), [response, call]);
  }
});

test('the dizi, erhu, and pipa meet on the tonic when the first phrase closes', () => {
  for (const key of ['D.pent','G.pent','A.pent',undefined]) {
    const {track, read} = band('sizhu', 7, key);
    for (const id of ['silk','bamboo','lute']) {
      assert.equal(read('First',id).at(-1).pitch % 12, track.key.tonic, id);
    }
  }
});

// Try the actual courses, including earlier notes that need another 70 ms
// of sustain. An open string leaves the player's fretting hand free.
function reachable(pitches, strings, span) {
  const notes = [...pitches].sort((a,b) => a-b);
  const fit = (i, start, lo, hi) => {
    if (i === notes.length) return true;
    for (let j = start; j <= strings.length - (notes.length-i); j++) {
      const fret = notes[i]-strings[j];
      if (fret < 0 || fret > 16) continue;
      const min = fret ? Math.min(fret,lo) : lo, max = Math.max(hi,fret);
      if (max-min <= span && fit(i+1,j+1,min,max)) return true;
    }
    return false;
  };
  return fit(0,0,Infinity,0);
}

function fingers(p, ids, strings, span) {
  const notes = p.events.filter(e => ids.includes(p.parts[e.part].id));
  let held = [];
  const attacks = new Map();
  for (const e of notes) {
    if (!attacks.has(e.beat)) attacks.set(e.beat, []);
    attacks.get(e.beat).push(e);
  }
  for (const [beat, strokes] of attacks) {
    const start = Math.min(...strokes.map(e => e.t));
    held = held.filter(e => e.t+e.d > start+.07);
    held.push(...strokes);
    const pitches = held.map(e => e.pitch);
    assert.ok(reachable(pitches, strings, span), [p.track.title,beat,pitches].join(' '));
  }
}

test('thumb, brush, and falseta fit one guitar as the capo moves up the neck', () => {
  for (const key of ['E.phd','Fs.phd','A.phd',undefined]) {
    const p = band('flamenco', 4, key);
    const capo = (p.track.key.tonic+8)%12;
    fingers(p, ['thumb','strings','fingers'], [40,45,50,55,59,64].map(n => n+capo), 3);
    const landings = p.read('Ten','fingers').filter(e => e.at % 6 === 4.5);
    assert.deepEqual(landings.map(e => e.pitch % 12), [p.track.key.tonic,p.track.key.tonic]);
  }
});

test('the five Bulgarian steps and the bluegrass chop fit the mandolin', () => {
  for (const key of ['D.hm','E.hm','A.hm',undefined]) {
    const p = band('kopanitsa', 2, key);
    fingers(p,['strum'],[55,62,69,76],4);
    for (const name of ['Steps','Low','Hill','Heel','Chase']) {
      const shifts = p.read(name,'strum').filter(e => Math.abs(e.at * 2 - Math.round(e.at * 2)) > 1e-8);
      assert.equal(shifts.length, 0, name + ' strums fall on the eleven eighths');
    }
    const box = p.read('Circle','box').filter(e => e.at < 22);
    const strum = p.read('Circle','strum').filter(e => e.at >= 22);
    assert.deepEqual(strum.map(e => [e.at-22,e.pitch%12]), box.map(e => [e.at,e.pitch%12]));
  }
  // The closed G chop spans frets 7, 5, 2, and 3 on G, D, A, and E.
  for (const key of ['G','A','D']) fingers(band('bluegrass',5,key),['chop'],[55,62,69,76],5);
});


test('the pipa finishes its solo in two wheels and holds the tenth stroke', () => {
  const {read} = band('sizhu',13,'G.pent');
  const strokes = read('Wood','lute').filter(e => e.at >= 28);
  assert.deepEqual(strokes.map(e => e.at-28),[0,.25,.5,.75,1,1.25,1.5,1.75,2,2.25]);
  assert.equal(new Set(strokes.map(e => e.pitch)).size,1);
  assert.ok(strokes.at(-1).d > .65);
});

test('Yaman has four plucks per drone cycle and a light third division under the run', () => {
  const {read} = band('yaman',6,'D.lyd');
  const ground = read('Gat','ground');
  assert.deepEqual(ground.map(e=>e.pitch),Array(4).fill([45,50,50,38]).flat());
  const bass = read('Taan','bass');
  assert.ok(bass.length);
  assert.ok(bass.every(e => e.at % 16 < 8 || e.at % 16 >= 12));
  assert.ok(read('Taan','flute').some(e => e.pitch === 78));
  const cadence = read('Three','flute').filter(e => e.at >= 12.5).concat(read('Sam','flute')[0]);
  assert.equal(cadence.length,15);
  assert.deepEqual(cadence.map(e=>e.pitch),Array(3).fill([68,66,64,64,66]).flat());
});

test('the bronze players share a tune, exchange onsets, and arrive together at the gong', () => {
  for (const key of ['A.pent','E.pent',undefined]) {
    const {read} = band('gamelan',3,key);
    for (const name of ['Pairs','Turns','Flame']) {
      const one = read(name,'one'), two = read(name,'two'), melody = read(name,'tune');
      const gong = read(name,'gong');
      assert.deepEqual(gong.map(e=>e.at), [15,31]);
      assert.equal(melody.length,32);
      const strokes = [...one,...two].sort((a,b)=>a.at-b.at);
      const cells = name === 'Pairs' ? [0,.5] : [0,.25,.5,.75];
      for (const [beat, note] of melody.entries()) {
        assert.equal(note.at,beat);
        const here = strokes.filter(e=>Math.floor(e.at) === beat);
        const close = gong.find(e=>e.at === beat);
        assert.equal(here[0].pitch % 12, note.pitch % 12, name);
        if (close) assert.equal(close.pitch % 12, note.pitch % 12);
        if (close && name !== 'Pairs') {
          assert.deepEqual(here.map(e=>[e.at, e.pitch % 12]),Array(2).fill([beat, close.pitch % 12]));
        } else {
          assert.deepEqual(here.map(e=>e.at-beat),cells);
        }
      }
      if (name === 'Pairs') assert.ok(two.every(e=>e.at%1 === .5));
      else assert.notDeepEqual(one.filter(e=>e.at < 16).map(e=>e.at),one.filter(e=>e.at>=16).map(e=>e.at-16));
    }
    const gong = read('Last','gong').at(-1);
    for (const id of ['one','two','tune']) {
      const last = read('Last',id).at(-1);
      assert.deepEqual([last.at,last.pitch % 12],[gong.at,gong.pitch % 12]);
    }
  }
});

test('intonation moves with the tonic and leaves a requested mode alone', () => {
  for (const [style,mode,players,cents] of [
    ['gamelan','pent',['one','two','tune','wind','gong'],[4,93]],
    ['samai','phd',['oud','reed','bow'],[8,46]],
    ['yaman','lyd',['ground','high','flute'],[4,-14]]
  ]) {
    for (const root of ['C','G','Bb']) {
      const {parts} = band(style,5,root+'.'+mode);
      for (const id of players)
        assert.equal(Number(parts.find(p=>p.id === id).params.get('tune')[cents[0]]), cents[1],style+' '+id);
      assert.ok(parts.filter(p=>p.kind==='kit').every(p=>!p.params.has('tune')));
    }
    assert.ok(band(style,5,'Am').parts.every(p=>!p.params.has('tune')));
  }
});

test('the metal bass uses its low B string to stay an octave below the guitar', () => {
  for (const key of ['Em', 'Ebm', 'Dm', 'Fm']) {
    const {read} = band('metal', 1, key);
    const downbeats = name => read('Open', name).filter(e => e.at % 4 === 0);
    const bass = downbeats('bass'), guitar = downbeats('left');
    assert.equal(bass.length, 8);
    assert.ok(bass.every(e => e.pitch >= 23 && e.pitch <= 43));
    for (const note of bass) {
      const root = guitar.find(e => e.at === note.at);
      assert.equal(root.pitch, note.pitch + 12, key + ' beat ' + note.at);
    }
  }
});

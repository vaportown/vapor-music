// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {composeFromPlan, generate} from '../compose/index.mjs';
import {produce} from '../compose/production.mjs';
import {performanceFor} from '../studio/core.mjs';
import {fitPlayers, voiceRange} from '../compose/register.mjs';
import {formatTrack, parseTrack} from '../track/parse.mjs';

const ranges = {
  flute: [60,96], violin: [55,97], oboe: [58,90], clarinet: [50,92], sax: [44,78],
  trombone: [40,74], trumpet: [52,82], mutetrumpet: [52,82], cello: [36,81],
  vibes: [53,89], glock: [65,101], marimba: [36,96], jazzgtr: [40,86],
  ubass: [28,62], fingerbass: [28,67], pickbass: [28,67]
};

for (const [name, recipes] of [
  ['changing the lead instrument', ['lofi 4','bossa 0','bossa 6','jazz 6','dub 2','hiphop 6','disco 7']],
  ['alternating voices', ['reggae 9','baroque 4','renaissance 1','chamber 6','celtic 7','celtic 9']],
  ['low strings and pitched percussion', ['minimal 4','minimal 7','minimal 11','minimal 17','minimal 22','minimal 78','process 9','jazz 0','folk 6','rock 7']]
]) test(name + ' stays in concert range in both versions', () => {
  const misses = [];
  for (const pair of recipes) for (const f of [generate, produce]) {
    const [style,seed] = pair.split(' ');
    const {events,parts,sections} = performanceFor(f({style,seed:Number(seed),instrumental:true}));
    for (const {inst,id} of parts) {
      if (!Object.hasOwn(ranges,inst)) continue;
      const [lo,hi] = ranges[inst];
      const outside = events.find(e => parts[e.part].id === id && (e.pitch < lo || e.pitch > hi));
      if (outside) misses.push([pair,f.name,sections[outside.section].name,id,inst,outside.pitch].join(' '));
    }
  }
  assert.deepEqual(misses,[]);
});


test('a low fifth in a continuation leaves the opening bass line in its register', () => {
  const plan = {
    title:'Turn', styles:[{style:'jazz',weight:1}], tempo:50, tonic:'C', mode:'major', meter:'4/4',
    band:[{role:'bass',instrument:'barisax'},{role:'lead',instrument:'piano'}]
  };
  const sax = {role:'pre',bars:2,energy:0,play:['bass']};
  const solo = {role:'intro',bars:2,energy:0,play:['lead']};
  const write = sections => composeFromPlan({...plan,sections},{seed:622915}).text;
  const start = write([sax, solo]);
  const longer = write([sax, solo, solo, {...solo,play:['bass','lead']}]);
  assert.doesNotMatch(start, /d5/);
  assert.match(longer, /d5/);
  const opening = text => performanceFor(text).events.filter(e=>e.section===0)
    .map(({t,pitch,d,vel})=>[t,pitch,d,vel]);
  // The sax can play the opening in its lower octave. Save the higher
  // register for the later line with the low fifth.
  assert.ok(opening(start).some(([, pitch]) => pitch < 42));
  assert.equal(opening(start).length,8);
  assert.deepEqual(opening(longer),opening(start));
  const {parts,events} = performanceFor(longer);
  for (const e of events) if (parts[e.part].id==='bass') assert.ok(e.pitch>=36 && e.pitch<=70);
});

test('an inherited tune changes octave only in the key that needs it', () => {
  const clip = 'Kv081e121-3p4_5--._v074l172-_.1';
  const input = 'v19.Line/tempo=88/key=C/a:flute.reg64/A=chords:I;a:'+clip+'/B=A;key:F/C=B;key:G/D=C;key:.';
  const before = performanceFor(input), track = parseTrack(input);
  fitPlayers(track);
  const text = formatTrack(track);
  const after = performanceFor(text);
  assert.deepEqual(after.events.map(e=>e.pitch),before.events.map(e=>e.pitch + (e.section === 2 ? 12 : 0)));
  const touch = p => p.events.map(({t,beat,vel,d})=>[t,beat,vel,d]);
  assert.deepEqual(touch(after),touch(before));
  assert.equal(track.scenes[3].fields.find(f=>f.target==='a').value,clip);
  fitPlayers(track);
  assert.equal(formatTrack(track),text);
});

test('one wide phrase can move on a breath without breaking a slur', () => {
  const input = 'v19.Air/a:flute.reg64/A=chords:C;bars:3;a:Kv093e07d7-p1-p2--.,.,uu1-pu7-u5-u3-';
  const track = parseTrack(input);
  fitPlayers(track);
  const {events} = performanceFor(formatTrack(track));
  assert.deepEqual(events.map(e=>e.pitch), [71,72,74,84,83,79,76]);
  assert.match(formatTrack(track), /Kv093e077-pu1-pu2--\.,\.,uu1-pu7-u5-u3-/);
});

test('a high player on a low voice gets a full octave and vice versa', () => {
  for (const [limits,player,min,max] of [[[38,59],'flute',60,96], [[74,96],'bassoon',34,75]]) {
    const [lo,hi] = voiceRange(limits,player);
    assert.ok(lo >= min && hi <= max && hi-lo >= 12);
  }
});

test('a change of ensemble keeps the new players in range and gives every counterline a turn', () => {
  const errors = [];
  for (const [style, colour, seed] of [
    ['club','jazz',9], ['club','folk',12], ['club','bossa',10], ['ambient','cinematic',123],
    ['industrial','gamelan',3325], ['romantic','amapiano',1552], ['gamelan',undefined,92],
    ['club','impressionist',17], ['club','process',19], ['citypop','bluegrass',235], ['bossa','renaissance',918],
    ['shoegaze','renaissance',1018], ['dub','samai',2039], ['chamber','samai',1239], ['industrial','samai',3339], ['mande','samai',3539],
  ]) {
    const score = generate({style, with:colour, seed, meter:colour ? undefined : [7,8]});
    const result = performanceFor(score);
    assert.deepEqual(result.warnings, []);
    const limits = {...ranges, steel:[40,86], nylon:[40,83], celesta:[60,100], clean:[40,86]};
    for (const part of result.parts) {
      if (part.hidden || part.kind === 'field') continue;
      const line = result.events.filter(e => e.part === part.index);
      const range = limits[part.inst];
      if (part.inst === 'violin' && colour === 'samai') {
        const attacks = new Set(line.map(event => event.beat));
        assert.equal(attacks.size, line.length, 'one bow takes a single line');
      }
      if (!line.length) errors.push([style, colour, part.id, 'silent']);
      else if (range && line.some(e => e.pitch < range[0] || e.pitch > range[1]))
        errors.push([style, colour, part.id, Math.min(...line.map(e=>e.pitch)), Math.max(...line.map(e=>e.pitch))]);
    }
  }
  assert.deepEqual(errors, []);
});

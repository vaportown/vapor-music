// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScore, addressOf, readAddress, replay, midiFile} from '../score.mjs';
import {popHarmony} from '../runtime/musicbox/pop-writing.mjs';

const guides = {blend: 3, harmony: 3, density: 3, atmosphere: 1};
const profile = (seed, extras = {}) => createScore({edition: 18, seed, ...guides, ...extras});
const written = (family, seed, extras) => profile(seed, {
  rule: () => ({writing: family, cadential: 'resolve', interplay: 'follow', technique: 'recall', development: 'return'}),
  ...extras
});
const barsOf = (score, pairs) => Array.from({length: pairs}, () => score.nextPair()).flat();
const role = (bar, type) => bar.notes.filter(n => n.popRole === type);
const pcs = notes => [...new Set(notes.map(n => n.pitch % 12))].sort((a,b) => a-b);

test('the city pianist and synth trade the actual subject while the rhythm section voices the harmony', () => {
  const bars = barsOf(written('city-pop', 4), 5);
  assert.deepEqual(bars.slice(0, 8).map(b => b.chord), ['Emaj9','Emaj9','C♯m7','C♯9','F♯m9','F♯m9','B9','E6/9']);
  const head = role(bars[0], 'melody'), reply = role(bars[1], 'answer'), reprise = role(bars[8], 'melody');
  assert.ok(head.length >= 3 && head.every(n => n.tone === 58 && n.voice === 7));
  assert.ok(reply.every(n => n.voice === 1 && n.tone !== 58));
  assert.deepEqual(reply.map(n => n.motifSourcePitch), head.map(n => n.pitch));
  assert.ok(reply.every((n,i) => n.at > head[i].at));
  assert.deepEqual(reprise.map(n => n.pitch), head.map(n => n.pitch));
  assert.ok(reprise.every(n => n.voice === 1));
  assert.ok(role(bars[1], 'comp').some(n => n.tone === 58));
  assert.ok(bars[0].notes.some(n => n.popRole === 'comp' && n.tone === 57));
  assert.deepEqual(pcs(role(bars[1], 'comp')), [3,6,8]); // D♯, F♯, G♯ over E
  assert.deepEqual(pcs(role(bars[3], 'comp')), [3,5,11]); // C♯9 contains E♯/B
  const dominant = role(bars[6], 'comp'), tonic = role(bars[7], 'comp');
  assert.ok(dominant.some(seventh => seventh.pitch % 12 === 9 && tonic.some(third => third.pitch === seventh.pitch - 1)));
  assert.ok(dominant.some(n => tonic.some(p => p.pitch === n.pitch))); // C♯ stays in place
  assert.ok(tonic.some(n => n.motifRole === 'cadence'));
  for (const b of bars) {
    assert.ok(!b.pedals.length);
    assert.ok(role(b, 'comp').every(n => n.at > .15 && n.length > .13));
  }
  assert.ok(bars[7].notes.filter(n => !n.droneRole).every(n => n.at < bars[7].beats * .7));
});

test('minor ii half-diminished and altered V resolve their guide tones, with simpler voicings at lower harmony', () => {
  const rich = barsOf(written('city-pop', 3), 4), plain = barsOf(written('city-pop', 3, {harmony: 0}), 4);
  assert.deepEqual(rich.slice(5).map(b => b.chord), ['Cø7','F7♭9','B♭m6/9']);
  const ii = role(rich[5],'comp'), v = role(rich[6],'comp'), i = role(rich[7],'comp');
  assert.ok(ii.some(n => n.pitch % 12 === 10 && v.some(to => to.pitch === n.pitch - 1)));
  assert.ok(v.some(n => n.pitch % 12 === 6 && i.some(to => to.pitch === n.pitch + 1)));
  assert.ok(v.some(n => n.pitch % 12 === 3));
  assert.ok(plain.every(b => !/[679ø]/.test(b.chord)));
  assert.ok(plain.every(b => pcs(role(b, 'comp')).length <= 2));
  assert.ok(new Set([0,1,2].map(variation => popHarmony('city-pop', {minor: false}, 2, {variation}).role)).size >= 3);
});

test('the electronic clock crosses the barline, a single hocket placement is late, and the kit leaves the clock room to return', () => {
  const bars = barsOf(written('electro-pop', 10), 5);
  const shape = b => role(b, 'clock').map(({pitch,at,length,arpStep}) => [pitch,at,length,arpStep]);
  assert.deepEqual(shape(bars[0]),shape(bars[8]));
  assert.notDeepEqual(shape(bars[0]),shape(bars[1]));
  const clock = bars.flatMap(b => role(b,'clock')), answer = bars.flatMap(b => role(b,'hocket'));
  assert.ok(clock.length > 25 && answer.length > 7);
  assert.ok(clock.every(n => n.at*4 === Math.round(n.at*4) && n.tone === 48));
  const late = new Set(answer.map(n => Math.round(960 * (n.at - Math.round(n.at*4)/4))).filter(Boolean));
  assert.equal(late.size, 1);
  assert.ok([...late][0] > 10 && [...late][0] < 40);
  assert.ok(answer.every(n => n.tone === 49 && n.length < .15));
  for (const b of bars) {
    assert.equal(b.rhythm.swing, .5);
    assert.ok(b.notes.some(n => n.voice === 6 && n.tone === 59 && n.pitch === 36 && n.at === 0));
    assert.ok(!role(b,'clock').some(n => role(b,'hocket').some(h => h.at < n.at+n.length && h.at+h.length > n.at)));
    assert.ok(role(b,'bass').every(n => n.pitch % 12 === 9));
  }
  assert.deepEqual(role(bars[6],'kit answer').map(n => n.pitch), [45,47]);
  assert.ok(bars[6].notes.filter(n => n.arpHand).every(n => n.at+n.length <= bars[6].beats-1+.001));
  assert.ok(bars[7].notes.filter(n => !n.droneRole).every(n => n.at < bars[7].beats*.5));
  assert.ok(bars.some(b => role(b,'pad').some(n => n.tone === 57 && n.length > 1.5)));
});

test('bass pickups meet their real downbeat across short meters, twenty-bar sections, guide and arrangement changes', async () => {
  let pickups=0, changes=0, longSection=false;
  for (const seed of [1,2,3,4,7,11,16]) {
    const s=written('city-pop',seed);
    const bars = barsOf(s,28);
    longSection ||= bars.some(b => b.sectionBars%8 === 4 && b.position>b.sectionBars);
    for (const [index,b] of bars.entries()) {
      const line=b.notes.filter(n => n.voice === 3 && n.tone===56).sort((a,c)=>a.at-c.at);
      for (let n=1;n<line.length;n++) assert.ok(line[n-1].at+line[n-1].length <= line[n].at+.002);
      const pickup=line.find(n=>n.popRole==='bass anticipation'); if(!pickup) continue;
      const landing=bars[index+1]?.notes.find(n=>n.voice===3 && n.at===0);
      assert.ok(landing?.bassTie && landing.pitch===pickup.pitch, JSON.stringify([seed,index,pickup,landing]));
      assert.ok(Math.abs(pickup.at+pickup.length-b.beats)<.002);
      changes+=Number(landing.pitch!==line[0].pitch);
      pickups++;
    }
    s.nextPair({atmosphere:4});
    const back=s.nextPair({atmosphere:1});
    assert.ok(!back[0].notes.find(n=>n.popRole==='bass')?.bassTie);
    const path=await addressOf(s.take());
    assert.deepEqual(midiFile(replay(await readAddress(path)).slice(-2)),midiFile(back));
  }
  assert.ok(pickups>100 && changes>20 && longSection);
});

test('automatic choices keep the established writing central, diversify guides and preserve the exposed atmospheres', () => {
  const families={}, distributions={};
  for (const [name,guide] of [['default',{}],['chamber',{blend:0,density:1}],['club',{blend:4,density:4}]]) {
    let city=0, electronic=0, gravity=0;
    for(let seed=1;seed<=64;seed++) {
      const b=profile(seed,guide).nextPair()[0], f=b.writing;
      if(name==='default') families[f]=(families[f]??0)+1;
      city+=Number(f==='city-pop'); electronic+=Number(f==='electro-pop');
      gravity+=Number(f==='phase'||f==='nocturne');
      assert.ok(b.notes.every(n=>b.palette[n.voice]===n.tone));
    }
    distributions[name]={city,electronic,gravity};
  }
  const d=distributions.default;
  assert.ok(d.city>2 && d.electronic>2 && d.city+d.electronic<24);
  assert.ok(d.gravity>=32,JSON.stringify(distributions));
  assert.equal(Object.keys(families).length,8);
  assert.ok(distributions.club.electronic>distributions.chamber.electronic);
  for (const f of ['city-pop','electro-pop']) {
    const city=written(f,4);
    for (const a of [3,4]) {
      const pair=city.nextPair({atmosphere:a});
      assert.ok(pair.every(b=>!b.notes.some(n=>n.popRole)));
      if(a===4) assert.ok(pair.every(b=>b.notes.every(n=>n.voice===14)));
    }
    const old=profile(4,{edition:17,rule:()=>({writing:f})});
    assert.ok(barsOf(old,4).every(b=>!b.notes.some(n=>n.popRole)));
  }
});

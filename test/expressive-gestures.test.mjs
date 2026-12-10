// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import {createBar, midiFile, Score} from '../score.mjs';
import {timbres} from '../runtime/musicbox/forms.mjs';
import {tunings} from '../runtime/musicbox/tuning.mjs';
import {chordGrip} from '../runtime/musicbox/expressive-gestures.mjs';
import {strumZone} from '../runtime/musicbox/strummed-strings.mjs';
import {resonator, sampleRate} from '../runtime/musicbox/resonators.mjs';
import {studioZone} from '../runtime/musicbox/studio-patches.mjs';
import {blockSeconds, zoneBlock} from '../runtime/musicbox/mix-levels.mjs';
import {chokeGroup, releaseFor} from '../runtime/musicbox/production.mjs';
import {parts} from '../runtime/musicbox/seats.mjs';

const patch = id => timbres.find(t => t.id === id);
const notesFor = (bar,id) => bar.notes.filter(n => timbres[n.tone].id === id);
function phrase(seed, atmosphere, count, edition=16) {
  const score = Score.fromAddress({seed,edition,blend:3,harmony:3,density:3,atmosphere});
  return Array.from({length:Math.ceil(count/2)}, () => score.pair()).flat().slice(0,count);
}

test('guitar grips span adjacent courses and at most four frets in all three tunings', () => {
  for (const [tuning, {strings}] of Object.entries(tunings)) for (let key=0;key<12;key++) {
    for (const third of [3,4]) {
      const triad = [key,(key+third)%12,(key+7)%12], notes = chordGrip(tuning,triad);
      assert.ok(notes.length >= 3 && notes.length <= 4);
      assert.deepEqual(new Set(notes.map(n => n.pitch%12)),new Set(triad));
      const fretted = notes.filter(n => n.fret > 0).map(n => n.fret);
      assert.ok(Math.max(...fretted)-Math.min(...fretted) <= 3);
      for (const [i,n] of notes.entries()) {
        assert.equal(n.pitch,strings[n.course]+n.fret);
        if (i) {
          assert.equal(n.course,notes[i-1].course+1);
          assert.ok(n.pitch >= notes[i-1].pitch+2);
        }
      }
    }
  }
});

test('the performing player can hear an actual downstroke, upstroke, chord and single gliding reply', () => {
  const electric = phrase(4,1,2).at(-1), chord = notesFor(electric,'electric-strum');
  assert.ok(electric.notes.some(n => n.arpHand));
  assert.deepEqual(chord.map(n => n.strumDirection),['down','down','down','down','up','up','up']);
  assert.deepEqual(chord.slice(4).map(n => n.course),chord.slice(1,4).reverse().map(n => n.course));
  for(const [i,n] of chord.entries()){
    assert.equal(n.pitch,tunings[electric.tuning].strings[n.course]+n.fret);
    if(i && n.strumDirection===chord[i-1].strumDirection) {
      const gap=(n.at-chord[i-1].at)*60/electric.qpm;
      assert.ok(gap>=.013 && gap<=.027);
    }
  }
  assert.ok(chord[0].velocity>chord[4].velocity);
  const ambient = phrase(3,3,25).at(-1);
  assert.ok(notesFor(ambient,'acoustic-strum').length>=3);
  assert.ok(ambient.notes.some(n=>n.droneRole));
  assert.deepEqual(ambient.notes.filter(n=>n.writingRole==='ambient arpeggio').map(n=>n.pitch),[58,65,61]);
  const reply=notesFor(ambient,'glide-synth');
  assert.deepEqual(reply.map(n=>n.pitch),[65,61,58,61]);
  assert.ok(reply.every(n=>n.voice===1 && n.monoSynth && n.pitch>=55 && n.pitch<=76));
  for(let i=1;i<reply.length;i++) {
    const n=reply[i], last=reply[i-1];
    assert.ok(n.at>=last.at+last.length);
    assert.equal(n.bend[0][1],100*(last.pitch-n.pitch));
    assert.equal(n.bend.at(-1)[1],0);
    const actual=n.bend.at(-1)[0]*n.length*60/ambient.qpm;
    assert.ok(actual>=.095 && actual<=.150);
  }
  assert.ok(phrase(2,4,12).every(b=>b.notes.every(n=>n.droneRole)));
  const invention=phrase(1,1,4);
  assert.ok(invention.some(b=>b.writing==='counterpoint'));
  assert.ok(invention.filter(b=>b.writing==='counterpoint').every(b=>b.notes.every(n=>!n.strumDirection&&timbres[n.tone].id!=='glide-synth')));
  assert.ok(phrase(4,1,4,15).every(b=>b.notes.every(n=>n.tone<53)));
});

test('the generated bridge, pickup, stroke and palm damper make measurable changes at one pitch', () => {
  function samples(id,direction,touch='strum') {
    const n={tone:timbres.indexOf(patch(id)),voice:4,pitch:52,course:2,fret:2,velocity:64,
      technique:touch,pickup:'neck',strumDirection:direction};
    const z=strumZone(n,patch(id),1);
    assert.equal(chokeGroup(n),'strum/4/2');
    if(touch==='mute') assert.ok(releaseFor(n)<.05);
    return resonator(z.family,z.root,z.firm,z.open,z.touch,z.pickup,'center',z.gate,z.variant);
  }
  function rms(s,lo,hi){
    const chunk=s.subarray(Math.round(sampleRate*lo),Math.round(sampleRate*hi));
    return Math.sqrt(chunk.reduce((sum,x)=>sum+x*x,0)/chunk.length);
  }
  function harmonic(s,which) {
    const frequency=440*2**((52-69)/12)*which;
    let re=0,im=0;
    const length=Math.round(.10*sampleRate), start=Math.round(.045*sampleRate);
    for(let i=0;i<length;i++) {
      const x=s[start+i]*(.5-.5*Math.cos(2*Math.PI*i/(length-1))), phase=2*Math.PI*frequency*i/sampleRate;
      re+=x*Math.cos(phase);im+=x*Math.sin(phase);
    }
    return Math.hypot(re,im);
  }
  const ac=samples('acoustic-strum','down'), el=samples('electric-strum','down');
  assert.deepEqual(ac,samples('acoustic-strum','down'));
  for(const [id,s] of [['acoustic-strum',ac],['electric-strum',el]]) {
    const muted=samples(id,'down','mute'), returning=samples(id,'up');
    assert.ok(rms(s,.3,.48)>rms(muted,.3,.48)*45);
    const fifthPartial = x => 20*Math.log10(harmonic(x,5)/harmonic(x,1));
    assert.ok(fifthPartial(returning)>fifthPartial(s)+5);
  }
  const octaveRelative=s=>20*Math.log10(harmonic(s,2)/harmonic(s,1));
  assert.ok(octaveRelative(el)>octaveRelative(ac)+4);
});

test('very slow legal scores use a decayed guitar tail and a bounded, continuous Ribbon sustain', () => {
  const note={voice:4,instrument:'electric-strum',pitch:55,velocity:63,length:128,at:0,
    course:2,fret:0,technique:'strum',strumDirection:'up',pickup:'neck'};
  const bar=createBar({edition:16,qpm:4,meter:[32,1],notes:[note]});
  const seconds=bar.beats*60/bar.qpm;
  assert.equal(seconds,1920);
  for(const id of ['acoustic-strum','electric-strum']) {
    const z=strumZone(bar.notes[0],patch(id),seconds);
    assert.ok(z.gate<=9.8);
    const s=resonator(z.family,z.root,z.firm,z.open,z.touch,z.pickup,'center',z.gate,z.variant);
    const tail=s.subarray(Math.floor((z.gate-.3)*sampleRate));
    assert.ok(Math.sqrt(tail.reduce((sum,x)=>sum+x*x,0)/tail.length)<.00008);
  }
  const z=studioZone(patch('glide-synth'),{...note,pitch:67,bend:[[0,500],[.6,0]]},seconds);
  const [start,end]=z.loop.map(t=>Math.round(t*sampleRate));
  assert.ok(z.gate<2 && end<z.gate*sampleRate);
  const s=resonator(z.family,z.root,z.firm,false,'legato','body','center',z.gate,z.variant);
  assert.ok(Math.abs(s[end-1]-s[start-1])<1e-6);
  const reading={rate:1.02,loopStart:z.loop[0],loopEnd:z.loop[1]};
  for (const t of [8.1,17,350,1919.85]) {
    const block=zoneBlock(reading,t);
    assert.ok(block>=Math.floor(z.loop[0]/blockSeconds) && block<=Math.floor(z.loop[1]/blockSeconds));
  }
});

function channelEvents(bytes, channel) {
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), events=[];
  let p=14;
  function variable() {
    let value=0,b;
    do {b=bytes[p++];value=value*128+(b&127);} while(b&128);
    return value;
  }
  while (p<bytes.length) {
    const end=p+8+dv.getUint32(p+4);p+=8;
    let tick=0;
    while(p<end) {
      tick+=variable();
      const status=bytes[p++],kind=status>>4;
      if(status===255){p++;const length=variable();p+=length;continue;}
      const a=bytes[p++],b=kind===12||kind===13 ? undefined : bytes[p++];
      if((status&15)===channel) events.push({tick,kind,a,b});
    }
  }
  return events;
}

test('SMF exports the exact individual pluck onsets, velocities, gates and patch', () => {
  const bar=phrase(4,1,2).at(-1), strokes=notesFor(bar,'electric-strum');
  const events=channelEvents(midiFile([bar]),parts[strokes[0].voice].channel);
  assert.deepEqual(events.filter(e=>e.kind===12).map(e=>e.a),[27]);
  assert.deepEqual(events.filter(e=>e.kind===9).map(e=>[e.tick,e.a,e.b]),
    strokes.map(n=>[Math.round(n.at*480),n.pitch,n.velocity]));
  assert.deepEqual(events.filter(e=>e.kind===8).map(e=>[e.tick,e.a]),
    strokes.map(n=>[Math.round((n.at+n.length)*480),n.pitch]).sort((a,b)=>a[0]-b[0]));
  const ac=phrase(1,3,3).at(-1), acoustic=notesFor(ac,'acoustic-strum');
  assert.deepEqual(channelEvents(midiFile([ac]),parts[acoustic[0].voice].channel).filter(e=>e.kind===12).map(e=>e.a),[25]);
});

test('SMF wheel follows a real semitone interval, centres on the target and restores ordinary channel sensitivity', () => {
  const slide={instrument:'glide-synth',voice:1,pitch:67,velocity:62,at:0,length:.8,
    technique:'portamento',bend:[[0,-500],[.4,0]]};
  const first=createBar({edition:16,notes:[slide]});
  const plain=createBar({edition:16,notes:[{...slide,instrument:'sine-pluck',technique:'pluck',bend:undefined}]});
  const events=channelEvents(midiFile([first,plain]),1);
  const ranges=events.filter(e=>e.kind===11 && e.a===6);
  assert.deepEqual(ranges.map(e=>[e.tick,e.b]),[[0,12],[1920,2]]);
  assert.deepEqual(events.filter(e=>e.kind===12).map(e=>e.a),[81,102]);
  const wheel=events.filter(e=>e.kind===14).map(e=>[e.tick, (e.b<<7)+e.a]);
  assert.deepEqual(wheel[0],[0,Math.round(8192-8192*5/12)]);
  assert.deepEqual(wheel.at(-1),[Math.round(.4*.8*480),8192]);
  assert.ok(wheel.every((e,i)=>!i || e[1]>=wheel[i-1][1]));
  const occupied=createBar({edition:16,notes:[slide,{...slide,pitch:71,at:.25,technique:'legato',bend:undefined}]});
  assert.ok(channelEvents(midiFile([occupied]),1).every(e=>e.kind!==14 && !(e.kind===11 && e.a===6)));
});

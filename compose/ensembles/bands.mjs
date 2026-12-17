// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {pitchClassName} from '../../track/theory.mjs';
import {ensemble, kit, line, pair, section} from './parts.mjs';

export const gospel = ensemble({
  name:'Gospel', about:'A piano leads in twelve. The organ answers in the gaps, then the choir repeats a two-bar vamp that climbs a half step.',
  meter:[12,8], tempo:[101,115], tonics:['Eb','Ab','F','Bb'], mode:'maj', space:'scoring', human:23,
  band:{
    keys:['comp','piano.reg62.vo=close.n4.hp108.rev23.pan-21'], bass:['bass','fingerbass.gate91.vol-2'],
    organ:['counter','organ.reg65.vo=shell.n3.pan26.hp139.rev22.vol-4'], solo:['lead','sax.reg61.port63.rev27.vol-2'],
    choir:['pad','choir.reg67.vo=triad.n3.hp178.rev31.vol-5'], band:['drums','kit.hp34.rev13.vol-4']
  },
  groove:'shuffle', chords:['I6.III7,vi9.I7,IVmaj9.iv6,I_5.V7'], bridge:['IVmaj9,ii9.V13,I6_3.VI7b9,ii9.V7'],
  write(r,p) {
    const changes = 'I6.III7,vi9.I7,IVmaj9.iv6,I_5.V13,I6.I7_3,IV6.sIVdim7,I_5.VI7b9,ii9.V7';
    const offer = pair(r,'..35--a6--5-3','....35a6-5-32','3--.5-6--523');
    const wait = pair(r,'1-----..d61-3','1--2-31--...','1-21---...35');
    const high = pair(r,'5-u1--6g55---3','a6--5u1-6--5-3','56u1-6-5--3-2');
    const land = pair(r,'2--3-21-----','3---21---...','2-1--d51----.');
    const call = line(offer,wait,'4-6--54---32','2------..g123',high,'4---6-5-s4-4-',offer,'2----...d51-2');
    const fill = 'V.,.x---...1234,.,..x---123412,.,.x---....x-.,.,..x--.x---2-';
    const piano = 'Vx--.23X----3,1.3X--x-1g23g4,x--3-xX----.,x---23x-1234';
    const sway = {keys:piano,bass:'R1----51--.bn1.,1--.5.1--.5n1',...kit('band',{
      k:'8.....7.5...,8....57...4.',s:'...7.....7..,...7...2.7.2',h:'6.35336.45.3,6.35236.45.4'})};
    const reply = 'V.,x----.x---..,.,x--..xx---..';
    const vamp = {keys:'Vx-xx--x--..x,1.3X--x---23',bass:'R1---5.1--.3.,1--5.31--.5n1',solo:line(high,land),choir:'V.,x-xx--x-----',
      organ:'V..x---..x---,1-23x-x----.',...kit('band',{k:'8....57.6...',s:'...7.....7.2',rd:'6.36.36.36.3',tb:'...6.3...6.3'})};
    // Move the register with the key. Lifting A flat to A otherwise
    // crosses the nearest-tonic boundary and drops the whole solo.
    const up = pitchClassName(p.key.tonic+1);
    return [
      section('Prelude',4,'I6.I7_3,IVmaj9.sIVdim7,I_5.VI7,ii9.V7',{keys:piano,organ:fill,solo:line('.*3','........d51-2')},72),
      section('Verse',8,changes,{...sway,solo:call,organ:fill,'band.h':'5..4.35..4.3'},85),
      section('Voices',8,changes,{...sway,solo:call,choir:reply,organ:'Vx-----..x---,1-32x-x-----','band.tb':'...5.....5..'},96),
      section('Bridge',4,'IVmaj9,iv6,I_5.VI7b9,ii9.V13',{bass:'R1----5u1----5,1-----5--.n1.',choir:'Vx-----x-----',keys:'V1-2343212343,1--.23x-----',organ:'V.3x---..x---',solo:line('6--5-4------','b6--5-4--3--2',high,'2------..g123'),'band.s':'...6.....6..*3,...6..4456rf'},86),
      section('Vamp',4,'IV6.V7,I6.I7_3',{...vamp,organ:null,'band.tb':null},92),
      section('Lift',4,'IV6.V7,I6.I7_3,IV6.V7,I6.bVI7',{...vamp,'band.cr':'5...,.*3','choir.vol':'-4~-2'}),
      section('Higher',4,'IV6.V7,I6.I7_3',{...vamp,key:up,'solo.reg':'62','solo.vol':'-1','choir.vol':'-2','band.cr':'7...,.*3'}),
      section('Amen',4,'IVmaj9,iv6,I_5.V7,I6',{key:up,'solo.reg':'62',tempo:94,keys:'Vx--123x----3,x-----x-----,1---23X----.,1.234x------',choir:'Vx-----x-----,x-----------,x-----x-----,x--------...',organ:'V1-3x--2--3--,x-----------,1--2--x-----,x---------..',bass:'R1-----5-----,1-----5-----,1-----1-----,1-----------',solo:line(high,'4--b6-54---32','3----.4-321d7','1--------...'),'band.k':'7.....5.....*3,7...........','band.cr':'.,.,.,6...'},91)
    ];
  }
});

export const blues = ensemble({
  name:'Chicago blues', about:'Guitar and amplified harmonica leave room for each other in twelve-bar choruses. A piano changes the turnaround before a stop-time break.',
  meter:[12,8], tempo:[108,128],tonics:['A','E','G','D'],mode:'mix',human:21,space:'booth',
  band:{
    drums:['drums','kit.hp39.vol-3.rev11'],bass:['bass','fingerbass.tape18.vol-2'],piano:['comp','upright.reg62.pan-27.rev17.hp112.vol-3'],
    rhythm:['comp2','clean.reg53.gate66.tape28.hp111.pan27.rev13.vol-3'],guitar:['lead','crunch.reg67.pan-13.port84.rev16.vol-3'],
    harp:['counter','harmonica.reg72.port79.hp185.rev14.tape35.pan14.vol-1']
  },
  chords:['I7,IV7,I7,I7,IV7,IV7,I7,I7,V7,IV7,I7,V7'],bridge:['IV7,IV7,I7,I7,V7,IV7,I7,V7'],groove:'shuffle',
  write(r) {
    const a = 'I7,IV7,I7,I7,IV7,IV7,I7,I7,V7,IV7,I7,V7';
    const q = pair(r,'..b3p3-5-a7---5','...1-b3p3-5-74','5--7--b5p5---3');
    const tail = pair(r,'4-pb31----....','4-b3-1--.d71..','4-b3p3-1--....');
    const answer = pair(r,'5-7u1--75-b3p3-','..b3p35-b5p5--7-','...1-4p5--7-5');
    const turn = pair(r,'3-1-b3-1--d51-','5-b5-4-b3p3-1-.','3-5b5-4-b3p3-1-');
    const ask = line(q,tail,'.','.','..b3p4-5-a7---5',tail,'.','.','5--7--u2---u1-','7-5b5-4-b3p3--1',turn,'.');
    const say = line('.','.........d71-',answer,turn,'.','.........1b34','7--b6p5-4-b3p3--',turn,'.','.','........57u1-',answer);
    const drive = 'R1+5.q1+51+6.q1+61+7.q1+71+6.q1+6,1+5..1+6.q1+61+5..1+6.1+5';
    const rhythm = {bass:'R1--3--5--6--,1-35--6--5n1-',rhythm:drive,piano:'V...x-..gx.x-.,.x-x--..gxX..',
      ...kit('drums',{k:'7.....6....4,7....56.....',s:'...7.....7..,...7...2.7..',h:'5.45.36.35.3'})};
    return [
      section('Count',2,'I7,V7',{rhythm:drive,piano:'V.,..1234X--x-.','drums.r':'5..5..5..5..,5..5..5.....','drums.s':'.,.........46f'},82),
      section('Question',12,a,{...rhythm,guitar:ask,harp:say},91),
      section('Reply',12,a,{...rhythm,guitar:say,harp:ask,'rhythm.vol':'-5','drums.h':null,'drums.rd':'5.46.35.46.3','drums.cr':'5...,.*11',piano:'V1..2..3.4x-.,..xg1g23..g23x.'}),
      section('Stop',4,'I7,IV7,I7,I7',{bass:'R1...*3,1--3--5--6--',piano:'VX...*3,x..23.x.3X-.',guitar:line(q,tail,answer,turn),'drums.k':'7...*3,7.....6.....','drums.s':'f...*3,...6..235r6f'},87),
      section('Shout',6,'IV7,IV7,I7,I7,V7,IV7',{...rhythm,guitar:line('7-5-4-b3p4-5--','7--b6p5-4-b3p3-1','.','.........57-',q,tail),harp:line('.','.........b34-','5-7u1--7-p5--3',turn,'u2--u1--7---5-',tail),'drums.h':'5.45..6.35..','drums.o':'.....4.....4','drums.cr':'6...,.*5'}),
      section('Tag',4,'I7,V7,IV7,I9',{bass:'R1--3--5--6--,1---5---1-5-,1---5---1---,1..',rhythm:drive+',1+5..1+6..1+5..1+6..,1+5...',piano:'Vx--321x-3x-.,x--..32-x--.,x--x--1.3x--,X---',guitar:line(turn,'5.7u1--7---5-',tail,'1...'),harp:line('.','5-----7---5-',tail,'1-----......'),'drums.k':'7.....6.....*3,7...','drums.s':'...7.....7..*3,f...'},95)
    ];
  }
});

export const secondline = ensemble({
  name:'New Orleans second line', about:'A bass drum and cymbal mark a street pulse under the snare. Listen for the tuba answering a three-horn call across the bar line.',
  tempo:[100,116],tonics:['Bb','F','Eb','C'],mode:'mix',space:'courtyard',human:24,shuffle:[53,57],groove:'funk',
  band:{
    bass:['bass','tuba.reg43.rev15.hp40.vol-1'], big:['drums','kit.hp43.rev12.pan-15.vol-1'],
    snare:['drums','kit.hp135.rev19.pan14.vol-3'], bone:['comp','trombone.reg57.port96.rev15.pan-26.vol-1'],
    sax:['counter','sax.reg59.rev22.pan21.vol-3'], top:['lead','trumpet.reg67.rev19.pan-6.vol-3']
  },
  chords:['I7,I7,IV7,I7,IV7,I7,V7,I7'],bridge:['IV7,IV7,I7,I7,II7,II7,V7,V7'],
  write(r) {
    const a='I7,I7,IV7,I7,IV7,I7,V7,I7', b='IV7,IV7,I7,I7,II7,II7,V7,V7';
    const upbeat=pair(r,'..q5a6--5.3-1-.d7-1','1--3.5a6-..5-3-q1.','...15-67--5-q3.q1.');
    const tag=pair(r,'5-b5p4-.b31.1--.d71.','3-1-..d7.a1-1-...3','a1--3q1...d7-1-..3-');
    const answer=pair(r,'..4-6.4-6-4...1-','4--6..4-1-6--.4-','1..4-6-4..6-4-1-');
    const pedal=pair(r,'1..5..1.1--5..n1.','1..5.-1.1.5..5n1-','1--5..q1.1..53.n1-');
    const head=line(upbeat,tag,answer,tag,answer,'..3-5-7-5--3.1..','5-.6-a7-.u2--u1-7-5',tag);
    const call=line(answer,'6-7.u1---7-6-4---',upbeat,tag,'..2-s45-6---2.6-.','2--s4-5-62-6--.2-','5--.7-2-5---...7','u2--.u1-765--...d71');
    const tail='K1..3..5.,d7.1..13-,4...6.4.,1--.d7-1-,4..6..4.,1--g35.31,2..4p5---,1..d7..1.';
    const ground={bass:'R'+pedal+',1...5.1-..15..bn1.',...kit('big',{k:'8.....6...7.....,7....4..7.....5.',cr:'....4.......4...,....4.......5...'}),
      ...kit('snare',{s:'3.27..35.23.7..3,..3.7.25..25f.34',r:'....4......3....,........4.......',tb:'..34.4.4..34.4.5'})};
    const breaks={...ground,'snare.r':null,'snare.s':'f.33r.53.752f.63,7..63r5.3r6.7.35,7..7..7.6..6..5.,f..3.25.3.45r.6f','big.k':'8..6..7...6.....,8.....7.6.....7.'};
    return [
      section('Street',4,'I7,I7,I7,V7',{...ground,top:line('.*3','............d71-3'),bone:'K.,.,.,....5-..'},83),
      section('Head',8,a,{...ground,top:head,bone:tail},97),
      section('Response',8,a,{...ground,sax:head,top:'K.,..3.5---,.,..5.7---,.,..3.5---,7.5.4-2-,1-..1...',bone:tail,'snare.s':'3.27..35.23.7..3*3,..3.7.r5..25f.r5'}),
      section('Bend',8,b,{...ground,top:call,sax:'V1..23-2-,2.1.3--.,.12.3-2-,..1.2---',bone:'K4--.1-4-,6-4-1.4.,1..3..5.,1-..d7-1-,2..s4..6.,2.s4.6-5-,5..2..5.,4--2.5-.'},95),
      section('Drums',4,'I7',{...breaks,bass:'R1--...5.1--.....,1..5..1.......5.','snare.vol':'-1'},92),
      section('Tuba',4,'IV7,I7,V7,I7',{...ground,bass:line(answer,upbeat,'5-4-2-..5..6..5-',tag),sax:'K4...6...,3...5...,2...5...,1.......','bass.vol':'2'},91),
      section('Shout',8,a,{...breaks,top:head,sax:head,bone:tail,tempo:117}),
      section('Turn',4,'IV7,I7,V7,I7',{bass:'R1..5..1.,1..5..1.,1..5..1.,1..1....',top:line(answer,tag,'5..6..7.u1-7.5...','1..1....'),bone:'K4..6..4.,1..3..5.,5..4..2.,1..1....',sax:'K6..1..4.,3..5..1.,2..4..5.,3..3....','snare.s':'f..7..7.,f..7..7.,3.r.3.6f,f..f....','big.k':'7..6..7.*3,8..8....'})
    ];
  }
});

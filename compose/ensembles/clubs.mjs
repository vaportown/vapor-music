// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {ensemble, kit, line, pair, section} from './parts.mjs';

export const metal = ensemble({
  name:'Thrash metal', about:'Two downpicked guitars interlock with a double kick. An open fifth rings while the other hand keeps the pedal churning.',
  tempo:[175,196],tonics:['E','Eb','D','F'],mode:'min',space:'booth',echo:'8.fb21',human:8,master:'glue28.sat14.ceil-2',
  band:{
    drums:['drums','kit.hp31.rev10.vol1'],bass:['bass','pickbass.reg34.hp44.tape23.vol-2'],
    left:['comp','heavy.reg46.pan-78.hp84.lp7040.rev7.vol-3'],right:['comp2','heavy.reg46.pan77.hp94.lp6460.lag6.rev8.vol-3.palm53'],
    lead:['lead','crunch.reg68.port56.pan-12.dly17.rev14.hp172.vol-2'],third:['counter','crunch.reg66.pan27.hp165.dly12.vol-5']
  },
  chords:['I5,bII5,I5,bIII5.bII5'],bridge:['bVI5,bVII5,I5,I5'],groove:'rock',bass:'pedal',comp:'power',lead:'riff',
  write(r) {
    const pick = pair(r,'a1-111-111-111-11','a1-11a1-1.1-111-11','a1-111-11a1-1.1-11');
    const turn = pair(r,'1-111-11b5-q4-q3-b2-','1-1-1-11q3-q4-b5-4-','1-111-113--b21-b21');
    const down = pair(r,'a1+5--.1-1-a1+5-1-1-11','1+5-1-1--.1+5--.1111','1+5--.1+5-1-11111-1-');
    const climb = pair(r,'5-u1-7-65u1---7-65','5--67-u15-4-35-45','5-34a5-67u1-76a5-3-');
    const i='I5,I5,I5,bIII5.bII5', refrain='bVI5,bVII5,I5,I5,bVI5,bVII5,bIII5,bII5', half='I5,I5,bII5,I5,I5,I5,bV5.IV5,bIII5.bII5';
    const gallop = 'K'+[pick,pick,turn,'3+7--.3+7...b2+6--.b2+6...'].join(',');
    const right = 'K'+[pick,'1+5---1-111+5---1-11',turn,'3+7---3+7-3+7-b2+6---b2+6-b2+6-'].join(',');
    // Once both hands agree on the pedal, let the right one
    // sustain over it, then join the unison in the last four bars.
    const answer = [right, '1+5-------1+5---1-1-', '1+5---1-111+5---1-11', turn,
      '3+7-------b2+6---....', pick, pick, turn, '3+7--.3+7...b2+6--.b2+6...'].join(',');
    const pocket={left:gallop,right:answer,bass:'R1-1-1-1-1-1-1-11*3,1---1-1-1---1-1-',...kit('drums',{k:'8.668.668.668.66,8.66....8.668.66,8.668.668.7.7.7.,8...7...8...7...',s:'....8.......8...*3,....8.....347.5f',h:'7.5.7.5.7.5.7.5.'})};
    const hit = 'R'+down+',1+5--.1-1.1+5-111-1-', sustain = 'R1+5---1+5-1-1+5---1+5-1-,1+5---1+5---1+5---1-1-';
    const theme=line('6---5-3-4---6-5-','7--u1-7-5a4--3-2-4',climb,'3----.d71-35-1---','6---5-3-4---6-5-','7-u1-u2--7u1---7-5-','3---4-5-b5p5--4-3-','b2-------1---....');
    const shout={left:hit,right:sustain,bass:'R1-1-1-1-1-1-5-1-',lead:theme,'right.gate':'94','right.palm':'7','left.palm':'57',...kit('drums',{k:'8...7.5.8.6...66',s:'....8.......8...',rd:'7.5.7.5.7.5.7.5.',cr:'7...,.*3'})};
    const cut={left:'Rq1+5..q1+5..1+5...1-1-11,1+5--.1-1-q1+5..1+5..1-',right:'R1+5..1+5..1+5-..1-1-11,1+5--.1-1-q1+5..1+5..1-',bass:'R1..1..1...1-1-11,1...1-1-1..1..1-','drums.k':'8..7..8...7.7.66,8...7.6.8..7..7.','drums.s':'........f.......','drums.o':'6...5...6...5...'};
    return [
      section('Spark',4,i,{left:gallop,right:'R.*3,1+5--.1+5...1+5--.1+5...', 'drums.p':'5...5...5...5...*3,.','drums.s':'....*3,....7...7.6f7r6f','left.pan':'-23~-78'},82),
      section('Charge',12,i,{...pocket,
        'drums.cr':'8...,.*3,7...,.*2,..6.,8...,.*3',
        'drums.h':'..5.7.5.7.5.7.5.,7.5.7.5.7.5.7.5.*2,7.5.7.5.7.......,..5.7.5.7.5.7.5.,7.5.7.5.7.5.7.5.*2,7.5.7.5.........,..5.7.5.7.5.7.5.,7.5.7.5.7.5.7.5.*2,7.5.7.5.........',
        'drums.s':'....8.......8...*3,....8.....347.5f,....7.......8...*3,....8...5...3.6.,....8.......8...*3,....8...6655443f',
        'drums.ht':'.*7,..........45....,.*4', 'drums.lt':'.*7,............65..,.*4'}),
      section('Drive',8,half,{...pocket,'left.palm':'45',left:hit,right:'R1+5-111-111+5-111-11',bass:'R1-1-1-1-1-1-1-11','drums.k':'8.668.668.668.66','drums.s':'..7...7...7...7.','drums.h':null,'drums.rd':'7...7...7...7...'},96),
      section('Open',8,refrain,shout),
      section('Clamp',8,half,{...cut,tempo:171},94),
      section('Pressure',8,half,{...cut,'drums.lt':'6....4....6.6.55','drums.mt':'......5.......5.','drums.s':'........f.......*3,........8..5rrrf',third:'K5-------,4---3---,b2-------,1-------,5---4---,3---5---,b5---4---,3---b2---'},98),
      section('Solo',8,refrain,{...shout,lead:line(climb,'7-u1u2g1u276u1-g765-45','3g434535765u1u2u3-7p8','u1---..7-5--.3-5-','63u16u13u16u3u16u16363','74u27u24u27u4u27u27474','357u1u3-u2-u1-7-5-3-','4---3-b21----....'),'lead.vol':'0'}),
      section('Sprint',12,i,{...pocket,right,'drums.h':null,'drums.rb':'7...6...6...6...','drums.s':'..7...7...7...7.*3,..7...7...7.5rf7',tempo:195}),
      section('Twin',8,refrain,{...shout,third:'K4---3-1-2---4-3-,5--6-5-3a2--1-d7-2,3-6-5-436---5-43,1----.d5d7-13-d5---,4---3-1-2---4-3-,5-6-7--56---5-3-,1---2-3-4p3--2-1-,d7-------d5---....'}),
      section('Lock',4,'I5,bII5,I5,I5',{...cut,left:'R'+pick+',1-111-111---1...,1+5..1+5..1+5-1-1-1111,1+5...',right:'R1+5-111-111-111-11,1-111-111+5---1...,1+5..1+5..1+5-1-1-1111,1+5...',bass:'R1-1-1-1-*2,1..1..1.1.1.1111,1...','drums.k':'8.668.668.668.66*2,8..7..7.8.7.6666,9...','drums.s':'....7.......7...*2,...7..7.7.6.6r6f,f...','drums.o':null,'drums.cr':'7...,7...,.,9...'})
    ];
  }
});

export const garage = ensemble({
  name:'UK garage',about:'The backbeat stays put as the kick skips and the hats swing in sixteenths. A sub answers chopped syllables between electric piano chords.',
  tempo:[127,137],tonics:['F','G','Fs','E'],mode:'dor',space:'plate',echo:'8d.fb29',human:9,shuffle:[57,61],
  band:{
    drums:['drums','k909.hp38.rev6'],ticks:['perc','k808.hp247.pan19.rev12.vol-3'],sub:['bass','sub.reg38.gate89.duck28.tape21.vol-3'],
    keys:['comp','epiano.reg63.vo=rootless.n4.rev23.pan-16.hp146.cho18.duck21'],mist:['pad','warm.reg66.hp206.rev35.duck42.vol-6'],
    cut:['lead','chop.reg71.gate68.hp212.dly18.rev15.vol-4'],reply:['counter','sinepluck.reg77.hp239.pan23.dly29.rev23.vol-4']
  },
  form:'edm',chords:['i9,IV13,bIIImaj9,ii9'],bridge:['bVIImaj7,ii9,iv9,V7b9'],groove:'garage',bass:'synth',comp:'stabs',lead:'chop',
  write(r) {
    const a='i9,IV13,bIIImaj9,ii9',b='bVIImaj7,ii9,iv9,V7b9',c='i9,IV13,bVIImaj7,bIImaj9';
    const kick=pair(r,'9......6..8.....','9......7..8...6.','9.....7...8.....');
    const hat=pair(r,'..65.3....64.3..','3.64....3.64.3..','..63.4....65.3.5');
    const first=pair(r,'..5-3..1...3..5-','...5-3.1..35....','5--..3.1...3..5.');
    const tail=pair(r,'7..6..5-...4.32.','...6-7.5--.4..3.','..76..5-..4-.3..');
    const hook=line(first,tail,'..3--5..7..5.3..','1---..2-3..2..d7.');
    const reply=line('.........5-7..u1-','....6--5..4.....','.......5..3-.5..','2..4..2.1----...');
    const sub='R1--...1-..5--..3,..1---.5-..1--5.,1..5--1..u1-..5..,..1--.5..1---p5-.';
    const step={...kit('drums',{k:kick+',9.....6..8...7..',s:'....7.......7...',h:hat+',...3.46...65.3..',o:'......5.......5.,..5...........4.'}),
      ...kit('ticks',{r:'....6.......6...',sh:'...3...2.3.3...4',cgh:'.......4.....3..'})};
    const keys='V..x-..x---...qx..,...x---..x-...qx.,.x--..x---...qx..,...x-.x--.x-..nx-';
    return [
      section('Dial',8,a,{...step,'drums.k':null,'drums.s':null,keys,mist:'Vx---',reply:line('.*4',reply.slice(1)),'keys.lp':'1380~7130','mist.vol':'-10~-5'},81),
      section('Step',8,a,{...step,keys,sub,cut:hook},96),
      section('Glint',8,a,{...step,keys,sub,cut:hook,reply,'ticks.r':'....6..3....6..4','drums.k':kick+',8.....6..8...5..,'+kick+',9.....7..6......'}),
      section('Side',8,c,{...step,mist:'Vx----..x,x-------',sub,reply,keys:'V...x--x-..x-..x.,..x-..x----..x..','drums.h':'..64.35...64.35.','drums.o':null,'ticks.cgh':'.......4.3...5..'},94),
      section('Call',8,b,{mist:'Vx---',cut:line('..7-6..5...3..2-','2---..4.5--.42..','4-b6--5-3..2..1..','d7---.d5.1-2......'),keys:'V1234x---,x---..2-','ticks.r':'....5.......4...','ticks.sh':step['ticks.sh'],'cut.dly':'23~46'},77),
      section('Fill',4,'iv9,iv9,V7sus4,V7b9',{...step,keys,mist:'Vx---','drums.k':kick+'*2,9.....7..7......,8...............','drums.s':'....7.......7...*2,....7..4....7.5.,....7...4.5.r...','mist.lp':'860~8500'},89),
      section('Drop',12,a,{...step,keys,sub,cut:hook,reply,mist:'V.,x---,.,..x-','ticks.c':'....5.......5...','reply.vol':'-3','drums.cr':'5...,.*11'}),
      section('Switch',8,c,{...step,sub,cut:reply,reply:hook,'drums.k':'9......7..6..5..,9.....6..8...7..','cut.dly':'31','ticks.r':'....5.3.....5..3',keys},95),
      section('Air',4,a,{keys,reply,sub:'R1--...1-..5--..3,..1---.5-..1--5.,1---....,1...','drums.h':hat+'*3,.','ticks.r':'....6.......6...*3,.','keys.lp':'5700~1040'},83)
    ];
  }
});

export const footwork = ensemble({
  name:'Chicago footwork',about:'Fast hats and a half-time clap set two clocks for dancers. Triplet kicks displace a pitched 808, then a clipped voice cuts the beat into smaller pieces.',
  tempo:[157,162],tonics:['F','G','E','Fs'],mode:'phr',space:'booth',echo:'8.fb17',human:3,master:'glue23.sat9.ceil-2',
  band:{
    drum:['drums','k808.hp45.rev5.vol1'],skin:['perc','k909.hp147.rev9.vol-4.pan-12'],bass:['bass','b808.reg38.hp30.duck24.vol-5'],
    cut:['lead','chop.reg64.gate61.hp187.rev12.pan-8.vol-3'],horn:['comp','stab.reg58.n3.vo=power.hp149.pan14.vol-4'],
    flick:['counter','blip.reg78.dly18.pan23.rev14.vol-6']
  },
  chords:['i,i,bII,i'],bridge:['i,bII,bVII,i'],form:'beat',groove:'breaks',bass:'slide',comp:'stabs',lead:'chop',
  write(r) {
    const kick=pair(r,'9.._..7_..6_87.','9.._.76_..._7.6','9.6_.7._..7_87.');
    const answer=pair(r,'9.._7.6_..._..8','9.._..7_.6._78.','987_..._..7_..6');
    const jab=pair(r,'1..1.1..3.3..2..','1.1..1..31..2...','1..1..1.33...2..');
    const end=pair(r,'5.3_..2_111_...','5.3_.2._1.1_..1','5.._332_1.1_.1.');
    const a='i,i,bII,i',b='i,bII,bVII,i',c='bII,bII,i,i';
    const cuts=line(jab,end,'2.2.2..4..2.4...','1.1_..._d7.._11.');
    const flips=line('1.1_1.1_3.._.31','2.2_4.2_..2_4..','d7.d7_..2_d7.2_4..',end);
    const low=line('1--_..1_..5_11.','1--_1.5_..._..1','2--_.2._..2_42.','1--_..1_..._d71.');
    const split={'drum.k':kick+','+answer,'drum.c':'........8.......','drum.h':'6.5.5.6.5.6.5.6.,6.5.5.6.5.6.5655','skin.r':'...6..5....6..5.','skin.mt':'......5......4..'};
    const fast={...split,'drum.h':'643_6.3_534_635,6.5_635_6.4_635','skin.mt':'..5_..4_..6_..5','skin.lt':'5.._.4._.6._..5','skin.r':'...6..5....6..5.'};
    const jabs='Vx..x..x...x..x..,x.._..x_..._xx.';
    const run=line('..._5.5_..5_.53','..._..5_3.2_1..','..4_.42_..._2.4','..._..3_1.1_...');
    return [
      section('Signal',4,a,{cut:cuts,'drum.h':split['drum.h'],'drum.c':split['drum.c'],'skin.r':split['skin.r'],'cut.lp':'1250~6800'},82),
      section('Grid',8,a,{...split,cut:cuts,bass:low},97),
      section('Triples',8,a,{...fast,bass:low,horn:jabs,flick:run}),
      section('Break',4,b,{cut:flips,'drum.c':'....8...','skin.mt':fast['skin.mt'],'skin.lt':fast['skin.lt']},85),
      section('Cross',8,b,{...fast,bass:'K1--_..1_1.._5..,2--_2.4_2.._..2,d7--_.d7._..2_d72.,1--_..5_..1_1..',cut:flips,'drum.k':answer+','+kick,'drum.c':'........8....5..'}),
      section('Pocket',8,c,{...split,horn:jabs,bass:'R1-----5..1--.5..,1-----..5..1.5..','drum.k':'9.....6..8...7..,9.......6..8.5..','drum.h':'6...5...6...5...',flick:run},92),
      section('Switch',8,a,{...fast,cut:cuts,bass:low,'drum.k':kick+','+answer+','+kick+',987_..._7.6_...','drum.s':'....5.......6...'}),
      section('Hollow',4,a,{cut:cuts,horn:'Vx...,.,x...,x...','skin.r':'...6..5....6..5.','cut.dly':'15~35'},78),
      section('Rush',8,b,{...fast,bass:'R1.1_.5._..1_5..,1--_..1_..5_11.',horn:jabs,cut:flips,'skin.ht':'..._.4._..._..5','drum.k':answer+','+kick}),
      section('Circle',8,a,{...split,bass:low,flick:run,cut:cuts,'drum.h':'6...5.6.5...5.6.,6...5.6.5...5655','drum.o':'..5.......4.....','drum.c':'....5...8...5...'}),
      section('Fold',8,a,{...fast,bass:low,cut:line(jab,'.','2.2.2..4..2.4...','.'),flick:line('.',end,'.','1.1_..._d7.._11.'),horn:jabs,'horn.vol':'-7~-4'}),
      section('Cut',4,a,{bass:'R1...5...,1..1....,1--..1..,1...',cut:line(jab,end,'2.2_4.2_..2_4..','1...'),'drum.k':kick+','+answer+','+kick+',9...','drum.c':'........8.......*3,.','skin.mt':'..5_..4_..6_..5*3,.'},95)
    ];
  }
});

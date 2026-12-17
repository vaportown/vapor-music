// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mod, noteName, parseChord} from '../../track/theory.mjs';
import {ensemble, kit, line, pair, section} from './parts.mjs';

export const samai = ensemble({
  name: 'Sama‘i', about: 'A four-bar refrain in ten answers each of four sections. Oud and flute exchange the tune, then the drum pivots to a quicker pulse.',
  tempo: [78, 89], tonics: ['D','G','A'], mode: 'phd', meter: [10,8], human: 18, space: 'chamber',
  // One measured Hijaz scale, shared with the Inlaid Door study.
  tuning:[0,0,0,0,4,3,0,-6,46,0,-3,0],
  band: {
    oud:['lead','oud.reg62.pan-8.rev18'], reed:['counter','flute.reg75.hp190.pan22.vol-2.rev29'],
    bow:['comp','violin.reg68.port52.pan-28.vol-4.rev26'], drum:['drums','skins.rev19.pan-4.vol-4.hp65']
  },
  chords: ['I5,I5,iv,I5'], bridge: ['iv,iv,bII,I5'], lead: 'line', groove: 'pulse',
  write(r) {
    const stay = pair(r,'a1--2-3-421','1-2321-2--','1-2-34-2-1');
    const raise = pair(r, '2-3-4-5-43','23-4-53g43-', '23-4--54g32');
    const drop = pair(r, '4-3-2-1---','4-g32-31---','3-42p1-----');
    const call = line(stay,raise,'5--4g345-62',drop);
    const taslim = line('5-4-353-21','2--3-4-3g43','2-1d72-3-42','1-----d7-1-');
    const answer = line('5--6-75-65','4-56-5-4-3','4--56-7-65',drop);
    const treble = line('56-78--9-8',pair(r,'u2-u1-7p6-75-','u1---7-65g65','78-9u1-7-65'),'6-5-4-32-3','4-3-2-4-5-');
    const drum = kit('drum',{lt:'8....65...',ht:'...7...6..',h:'..3.2....3'});
    const refrain = {oud:taslim,reed:taslim,bow:'K5----3--2-,2--3-43---,2----3--2-,1----d7--1-',...drum};
    // The fourth khana sets two groups of three against the returning ten.
    const dance = line('a5-4675','6-5432','a3-4543','4-3212','a3-4567','8--765','a6-5432','4-3-21');
    return [
      section('First',4,'I5',{oud:call,bow:'K1----5----,2-3-4-----,5---4---3-,2---1-----',...drum},81),
      section('Refrain',4,'I5',refrain,94),
      section('Second',4,'iv,iv,iv,I5',{reed:answer,oud:'K4-1-5--1--,6.-1.5-4..,4-5-6-5-4-,3-2-1-----',...drum},86),
      section('Return',4,'I5',{...refrain,'reed.vol':'-6~-2'},91),
      section('Summit',4,'iv,bVII,iv,I5',{bow:treble,reed:treble,oud:'K1.4.5.4.3.,d7.4.5.4.2.,4.1.4.1.4.,1...2.4.5.',...drum,'bow.vol':'1','reed.vol':'-6'},98),
      section('Whisper',4,'I5',{oud:taslim,'drum.ht':'...5...4..', 'drum.lt':'5....4....'},75),
      section('Sixes',16,'I5,I5,iv,iv,iv,iv,I5,I5',{
        'bars.meter':'6.8', tempo:125, oud:dance, reed:line('.*8',dance.slice(1)),
        bow:line('5--4-3','6--543','3--4--','4--2--','3--5--','8--7--','6--4--','3-2-1-'),
        'bow.vol':'-2', ...kit('drum',{lt:'7..6..',ht:'.64.5.',h:'.....2'})
      }),
      section('Taslim',4,'I5',{...refrain,'drum.lt':'8....65...*3,8.........','drum.ht':'...7...6..*3,.','drum.h':'..3.2....3*3,.','oud.rev':'19~35'},93)
    ];
  }
});

export const kopanitsa = ensemble({
  name: 'Kopanitsa', about: 'The five steps of this Bulgarian dance take two, two, three, two, and two eighths. Accordion and clarinet turn around the long third step.',
  tempo: [168, 195], tonics: ['D','E','A'], mode: 'hm', meter: [11,8], human: 10, space: 'courtyard', groove: 'pulse',
  band: {
    drum:['drums','skins.hp46.rev13.vol-2'], bass:['bass','ubass.gate58.vol-3'],
    box:['lead','accordion.reg67.pan-13.rev19.hp166.vol-2.double12.gate87'], reed:['counter','clarinet.reg72.pan18.rev23.hp182.gate90.pressure57.port39.vol-2'],
    strum:['comp','mandolin.reg66.vo=open.n3.strum7.pan-38.gate57.hp171.rev16.vol-6.pick14']
  },
  chords: ['i,i,iv,V7'], bridge: ['iv,i,V,i'], bass: 'roots',
  write(r) {
    const a = pair(r, '1-23a4-35-32', '12g32a3--43-2','1-35a4-32g32d7');
    const b = pair(r,'5-43a2-12-3-','3-45a6-54-32','5-67a8--7654');
    const turn = pair(r,'32d7-1--2d71-','321d7a1--51--','2-d7-1---d71-');
    const theme = line(a,b,'4-54a3-21-23',turn);
    const upper = line('6-78a9-87865',pair(r,'5-68a7--52-3','8786a5-42g324'),'4-32a1--45-4',turn);
    const step = {
      bass:'Rv0981.v0765.v1021..v0825.v0711.,v0941...v1015..v0781.v0705.',
      strum:'V.qx.qx..qD.qU.qU,.qx.qx..qD.qU..,.qx.qx..qD.qU.qU,.qx....qD.qU.qU',
      ...kit('drum',{lt:'8...9..6...,7...8..5...,8...9..6...,8...7..5.3.',ht:'..7...4..8.',h:'.3.2.3..3.3,.2.3.2..3.2'})
    };
    const low = 'K1.1.3--5.3.,1.5.3--2.1.,4.1.4--1.4.,2...1--1.1.';
    const pulse = r.pick(['..5.6..4.5.','5...4..5.3.','5.4.3..2.1.']);
    return [
      section('Steps',4,'i,i,iv,V',{...step,box:theme},78),
      section('Low',8,'i,i,iv,V.i',{...step,box:theme,reed:low,'reed.vol':'-5'},91),
      section('Hill',8,'iv,i,iv,V.i',{...step,box:low,reed:upper},96),
      section('Heel',8,'i,i,iv,V.i',{...step,reed:theme,box:theme,'drum.r':pulse}),
      section('Circle',8,'iv,i,iv,V.i',{
        box:line(upper.slice(1),low.slice(1)),strum:line(low.slice(1),upper.slice(1)),
        'strum.vol':'-5~-1','strum.gate':'91','strum.pan':'-19','box.vol':'-1~-5',
        'drum.ht':'..7...4..8.','drum.lt':'8...7......'
      },82),
      section('Chase',8,'i,i,iv,V.i',{...step,box:upper,reed:line('.*4',upper.slice(1)),tempo:196,'drum.r':pulse}),
      section('Crown',8,'i,i,iv,V.i',{...step,box:theme,
        reed:line(a,b,'4-54a3-2p1-23',turn,'1---3-5-a4-g543-2-g3-2-d7-',b,'4---5-4-a3-g432-1---2-3-',turn),
        strum:step.strum+',.qx.qx..qD.qU.qU*2,.*2',tempo:199,'drum.mt':'....7......'}),
      section('Stamp',4,'iv,i,V7,i',{...step,'drum.lt':'8...9..6...*3,9...9......','drum.ht':'..7...4..8.*3,.',box:line(b,a,'5-437--2-d7-','1-1-a1------'),reed:line(b,a,'2-34a5--42-d7','1-1-a1------'),bass:'R1.5.1..5.1.*3,1...1......',strum:'V.qx.qx..qD.qU.qU*3,X...X......'})
    ];
  }
});

export const klezmer = ensemble({
  name: 'Klezmer freylekhs', about: 'A clarinet leans into a raised third above a flattened second. Fiddle and accordion carry the next strain over a two-beat bass.',
  tempo: [105, 124], tonics: ['D','G','A'], mode: 'phd', meter: [2,4], human: 20, space: 'chamber',
  band: {
    bass:['bass','ubass.gate61.hp40.vol-2'], box:['comp','accordion.reg62.hp170.pan-28.gate51.rev16.vol-4'],
    reed:['lead','clarinet.reg70.rev22.pan-7.port48'], fiddle:['counter','violin.reg74.pan23.rev20.vol-2'], drum:['drums','skins.hp80.rev16.vol-6']
  },
  chords:['I,bII,I,I,iv,bII,I,I'], bridge:['iv,iv,I,I,bII,iv,I,I'], groove:'pulse', bass:'two', comp:'waltz',
  write(r) {
    const a = 'I,I,bII,I,iv,bII,I,I', b = 'iv,iv,I,I,iv,bII,I,I', c = 'bvii,bvii,iv,iv,bII,bII,I,I';
    const lift = pair(r,'1-23a4-32','1-2p3-4g32','1-3g43432');
    const cry = pair(r,'g2p3--g43-2', '2p3g43-2--','23p4-3g42-');
    const end = pair(r,'2d7p1---..','2-d71--d72','1--.1-..');
    const tune = line(lift,cry,'2--412g32','1-1-d7-1-','4-6-5g65-','4-3g42-1-',cry,end);
    const high = line('4-56a7-65',pair(r,'6-78-765','u1--76-54'),'5-g65-4g32','3-----..','4-654-5-','62-42d72-',cry,end);
    const walk = line('7-87a6-57','u2-u1-7---','6-56a7-65','4-4-1---','2-42a6-42','6-54g32--',cry,end);
    // The second bar of C starts on the lowered second, a minor third
    // above the bass. Keep it in the accordion when the fiddle drops out.
    const beat = {bass:'Rv0981.v0805.,v0921.v0755v074n1',
      box:'V.qx.v077qx,.v079qx.v088qx,.v085qx.v072qx,.qx.v065qx',
      ...kit('drum',{lt:'6...',ht:'.5.4,.4.5,.5.4,.4.6',h:'..3.'})};
    const sigh = 'K3-------,1---5---,2---4---,3-------,4-1-4-6-,4-------,3---2---,1----...';
    return [
      section('Call',4,'I,bII,I,I',{reed:line(lift,'2-4-6-4-',cry,end),box:'Vx...,.qx.qx*2,x...','tempo.rubato':'43,17,-29,38'},82),
      section('A',8,a,{...beat,reed:tune},96),
      section('A2',8,a,{...beat,reed:line('v1031-23a4-32',cry,'2--412g32','v0941-1-d7-1-','4-6-5g65-','4-3g42-1-','v0792p3g43-2--',end),fiddle:sigh,'fiddle.vol':'-5'}),
      section('B',8,b,{...beat,fiddle:high,reed:'K4---,6---,5-4-,3---,4--6,42-4,3-2-,1---','reed.vol':'-4'}),
      section('B2',8,b,{...beat,fiddle:high,reed:line('4-56a7-65','v101u1----v068q9.u176--5-4-','5-g65-4g32','v085p3-----..','v0864-654-5-','62-42d72-',cry,end),'fiddle.vol':'-3','reed.vol':'-2','box.vol':'-6'}),
      section('C',8,c,{bass:'R1...5...',fiddle:walk,box:'Vx---x---,.qx.qx'},82),
      section('C2',8,c,{...beat,reed:walk,fiddle:'K7..u1,7..5,4..6,4---,2.4.,2.6.,3.2.,1---','drum.r':'..3...45'}),
      section('Quiet',8,b,{bass:'R1.5.,1.5n1',box:high,reed:line('.*6',cry,end),'box.vol':'-1','box.gate':'88','tempo.rubato':'16,-11,17,32,-12,29,12,21'},82),
      section('Chairs',8,b,{...beat,reed:high,fiddle:line('.*4','1-4-6-5-','6-4-2---',cry,end),'drum.ht':'.5.5*7,.2.7.4.6'}),
      section('Steps',8,c,{...beat,fiddle:walk,reed:'K7...,...u2,4-6-,4--5,6-4-,2--4,5-4-,3-1-','drum.lt':'6...5...*7,6.4.6.5.'},96),
      section('Lift',8,c,{...beat,reed:walk,fiddle:walk,'drum.ht':'.5.5*6,..43,.7.6',tempo:123}),
      section('Home',8,a,{...beat,reed:tune,fiddle:sigh,tempo:125}),
      section('Cut',4,'iv,bII,I,I',{bass:'R1.5.*3,1...',box:'V.qx.qx*3,X...',reed:line('4-6-5g65-','4-3g42-1-',cry,'a1-..'),fiddle:'K4-1-4-6-,4---2---,3---2---,a1-..'})
    ];
  }
});

export const tango = ensemble({
  name: 'Argentine tango', about: 'Two bandoneons trade the melody against a walking marcato. Piano anticipations lead into a slower violin strain.',
  tempo: [111, 128], tonics: ['A','D','G'], mode: 'hm', space: 'chamber', human: 15, bass: 'walk', comp: 'stabs',
  band: {
    piano:['comp','piano.reg61.vo=close.n4.pan-14.hp145.gate61.rev21'],
    bass:['bass','ubass.reg41.gate69.vol-1'], band:['lead','bandoneon.reg65.pan-9.hp129.rev18'],
    breath:['comp2','bandoneon.reg60.pan24.gate54.rev17.vol-5'], first:['counter','violin.reg75.rev24.pan-28'],
    second:['pad','violin.reg69.rev23.pan27.vol-5']
  },
  chords:['i,iv6,V7b9,i,iv,bVI,V7,i'], bridge:['bIII,VI7b9,ii7b5,V7b9,i,iv6,V7,i'],
  write(r, {key}) {
    const minor = 'i,iv6,V7b9,i,iv,bVI,ii7b5.V7b9,i';
    const major = 'bIII,bIII7,bVI,bVI,ii7b5,V7b9,i.V7,i';
    const sweep = pair(r,'..d5d71--3a5---3-2-', '3--21---d7-1-3-5-', '...d71-235---.3-2');
    const answer = pair(r,'4-6-5g65-4---2---','4--5a6--54---.21d7','6-4-1---d6-124-5-');
    const draw = pair(r,'2.g1d72-4-a5---s45--', 'd7-2-4--2d7---5--4', '2-d7-5---g6p5-42-d7-');
    const close = pair(r,'3--21---....d5-d7-', 'a1--d71-------...2', '3-1-.d7-21---g2p1--');
    const theme = line(sweep,answer,draw,close,'6--5-4--3214-6--','u1---6-5-3-------',draw,close);
    const cantabile = line('3----5-6p5-----43','5---b7----6-5----','6-5-3---p1-------','3------2p1---d7---',answer,draw,'1---3---2-4-g21d7-',close);
    // Two sixteenths slide up to the following root. The piano is in
    // chord voicings, where finger 1 can be the third in an inversion.
    // Spell these two notes explicitly so they travel with the bass.
    const pull = symbol => {
      const root = parseChord(symbol, key).bass;
      const target = 51 + mod(root - 51, 12);
      return 'v076qx---v070qx---X-----v062' + noteName(target - 2, false) + 'v087' + noteName(target - 1, false);
    };
    const heavy = 'v106qx.v075qx.v096qx.v070qx.', light = 'qx.qx.X..v073qn1';
    const mark = {
      bass:'Rv1001.v070q5.v0931.v069q5.,v0911---q5---v0791---..v073bbn1v097pbn1,v107p1.5.d5.v0717.,1---5--v068n1',
      'bass.port':'65', piano:'V' + [heavy,pull('V7b9'),heavy,light,heavy,pull('ii7b5'),heavy,light].join(','),
      breath:'Vv098qx...v060qx...v088qx...v066qx...,v078x.......x...v073n2-..'
    };
    const sync = {bass:'R1..5--1.,1...5.bn1.',piano:'V1..X--1.,.1.x--qxn1',breath:'V...x--34,..1X--qx.'};
    const counter = 'K1-------3---2---,1-----d6-4-------,d7-------2-------,1------..d71-2---,4-------6-------,3-------1-------,4---2---d7-------,1---5---1-------';
    const under = 'K5---3---,4---2---,2---d7---,3---1---,1---4---,6---3---,2---4---,3---1---';
    return [
      section('Arrastre',4,'i,iv,V7,i',{...mark,band:line('..d5d7a1---','...34-6-','d7-2-54-2','1---..d5d7'),'tempo.rubato':'4_-9_-12,8_3_-22,14_7_-4,0_-9_-14'},88),
      section('Marcato',8,minor,{...mark,band:theme,second:counter},96),
      section('Syncopa',8,minor,{...sync,first:theme,band:counter,'first.vol':'1','band.vol':'-3'}),
      section('Song',8,major,{bass:'R1---5---',piano:'V1-3-2-4-,2-1-32g12',first:cantabile,
        second:'Kv0715---3---,v076b7---5---,v0866---3---,v0711---3---,v0802---4---,v0775---4-2-,v0863---d7---,v0801-------',
        'tempo.rubato':'62_21_-18,34_88_6,-18_34_51,43_66_-24,-25_-38_14,36_-8_-34,-14_20_55,53_86_36',
        'first.vol':'-1~1','first.port':'87','second.vol':'-4',tempo:106},78),
      section('Bellows',8,major,{...sync,band:cantabile,first:'K5-----3-,b7-----5-,6-------,....3-21,4----6--,5----2d7-,3---4---,1-------',tempo:111},88),
      section('Drive',8,minor,{...mark,band:theme,first:counter,second:under,'piano.gate':'48'}),
      section('Variation',8,minor,{...mark,band:line('135u1u3u1g75a31d712352','46146u1g765421d641d6','d72g45g42d72d75742d72d7','1353u1g753213531d71','1464a6u16g546541264','36u16u1u36536u165321',draw,close),first:line('..v0741---3-','v0844---v0682-..','v082d7---2---','1---..d71','4---v0856---','3---1-..',draw,close),'first.vol':'-4','band.gate':'86','breath.vol':'-8',tempo:127}),
      section('Button',4,'iv,ii7b5,V7,i',{bass:'R1.5.1.5.,1.5.1.5.,1...5...,q1...',piano:'Vx.x.x.x.*2,X---X-..,qX...',band:line(answer,'4-21-d6-4',draw,'q1...'),first:'K4-6-1---,2-4-6---,5---d7-..,q1...'})
    ];
  }
});

export const huayno = ensemble({
  name: 'Andean huayno', about: 'A long stroke and two short replies propel the dance. Quena and charango trade strains, then rush into a quicker fuga.',
  tempo: [82, 99], tonics: ['E','A','D'], mode: 'min', meter: [2,4], human: 17, space: 'courtyard',
  band: {
    drum:['drums','skins.hp55.rev14.vol-3'], guitar:['bass','nylon.reg50.pan-13.rev16'],
    lute:['comp','charango.reg74.vo=close.n4.strum17.gate62.pan19.hp188.rev24.vol-3'], flute:['lead','quena.reg77.pan-7.rev28.port49'],
    strings:['counter','violin.reg70.pan-25.rev26.vol-3']
  },
  chords:['i,i,bIII,bIII,bVII,bVII,i,i'],bridge:['bIII,bIII,iv,iv,bVII,bVII,i,i'],groove:'pulse',comp:'strum',
  write(r) {
    const first = 'i,i,bIII,bIII,bVII,bVII,i,i', other = 'bIII,bIII,iv,iv,bVII,bVII,i,i';
    const lead = pair(r,'1-3-5-43','..13a5-43','13g435--3');
    const turn = pair(r,'5-3g43-1-','5-431-31','3-g431-..');
    const fifth = pair(r,'5-7-u1g7u17','5g45-7-u1-','..57u1--7');
    const end = pair(r,'1---..d73','1-1-.d73-','1-----..');
    const a = line(lead,turn,fifth,'5---3-5-','4-2-d7-2-', '4--5g4p32-',turn,end);
    const b = line(fifth,'u37-u1-75-', '6-4-g565-', '4--.1-4-','d7-2-4-5-','4-2-3-d7-',turn,end);
    const run = line('1353a5-31','35g435-31','3575u1-75','3-535-43','d7242a4-2d7','42452-d7-','1-315-31',end);
    const low = line('v0753..5','7.5.','6.4.','4..1','d7..2','4..2','3..1','1---');
    const pulse = {guitar:'R1---5.1.,1---5.n1.',lute:'VD--.DUqU.,D---U.qD.',...kit('drum',{lt:'6...',ht:'..54',h:'.2..'})};
    return [
      section('Pickup',8,first,{lute:'V12343231,1..2g3212',guitar:pulse.guitar,flute:'K.*6,5-3-1-3-,1-----..'},75),
      section('Call',8,first,{...pulse,flute:a},92),
      section('Response',8,first,{...pulse,strings:a,flute:line('.*4','4---2---','2---d7---',turn,end)},93),
      section('Turn',8,other,{...pulse,flute:b,strings:low}),
      section('Plucked',8,other,{guitar:pulse.guitar,lute:b,'lute.gate':'91','lute.vol':'1','drum.ht':'..43'},84),
      section('Circle',8,first,{...pulse,flute:a,strings:run,'strings.vol':'-6'}),
      section('High',8,other,{...pulse,flute:b,strings:line('v0893-5-7-6-','7-5-3-7-','v0816-4-64-3','4---1-4-','d7..2','4.2.','v0793-5-3-1-','1---'),'strings.vol':'-4','drum.ht':'..54,..65,..54,.345'}),
      section('Fuga',16,first,{...pulse,'drum.h':'.2.2.2.3',strings:line(low.slice(1),run.slice(1)),flute:line(run.slice(1),low.slice(1)),
        'strings.vol':'-5~-1','lute.vol':'-5~-3',tempo:111}),
      section('Hill',8,first,{...pulse,strings:run,flute:a,'drum.ht':'..65*7,.','lute.vol':'-2','guitar.vol':'1',tempo:116}),
      section('Close',4,'bIII,bVII,i,i',{lute:'VD..U,D.UU,D.UU,X...',flute:line(fifth,'4-2-4-2-',turn,'a1...'),guitar:'R1-51*3,1...','drum.lt':'8...'})
    ];
  }
});

export const flamenco = ensemble({
  name: 'Soleá', about: 'A thumbed bass supports a twelve-count guitar solo. Follow the handclaps into a chord on ten, then hear the guitar play across that accent.',
  tempo:[45,52], tonics:['E','A','Fs'], mode:'phd', meter:[12,8], human:15, space:'courtyard',
  band:{
    thumb:['bass','nylon.reg48.hp68.pan-8.rev17.vol-2'], strings:['comp','nylon.reg61.vo=close.n4.strum15.rev21.pan-5.vol-4.pick13.body51'],
    fingers:['lead','nylon.reg68.rev18.pan-4.pick18.body56.port25.lag5.vol-2'], hands:['drums','skins.pan36.hp229.rev28.vol-4.lag11'],
    contra:['perc','skins.pan-44.hp185.rev24.vol-4.lag-5'],
    box:['drums','skins.pan-23.hp64.rev14.vol-6']
  },
  chords:['I.bII.I.I,bII.bII.I.I'],bridge:['iv.iv.bIII.bIII,bII.bII.I.I'],groove:'pulse',comp:'strum',
  write(r, {key}) {
    // Put a capo above the open E shape. Three written lines share six
    // strings. The inner fingers get out of the way of the high E and B
    // during a falseta, then the full brush returns for the dancers.
    const capo = mod(key.tonic - 4, 12);
    const hand = {'thumb.reg':String(48 + capo), 'strings.reg':String(61 + capo), 'fingers.reg':String(68 + capo)};
    const foot = 'Kv0831...v0772..v0852.v1041--,v0762..v0682.v0802.v0732.v0991-.';
    const bass = 'K4..b3..2..1..,2..2..2..1..';
    const cadence = 'iv.bIII.bII.I,bII.bII.bII.I';
    const home = 'I.bII.bII.I,bII.bII.bII.I';
    const clap = pair(r,'..6..5.6.7.4','..6...45.7.4','..6..4.6.7.3');
    const hands = {'hands.c':clap+',..7...46.7.5','box.r':'..5......6..','box.k':'5....4.5....'};
    // The second palmero slips into the spaces after one, four, seven,
    // and nine. Leave the final two counts to the guitar.
    const counters = '.......5....46...6......,.5....35.....6...6...4..';
    const feet = '35....45.....7...6......,.5.....6....46...7......';
    const close = '.......4.....5...6......,.............5...6......';
    const turn = pair(r, 'v0791-_v0662pb3','v0791p2_v093b3-','v090b3p2_v0731-');
    const call = pair(r,'v0741p2_v0934p5','v0871-_v0804p5','v086b3p4_v0965-');
    const peak = pair(r,'v1016v0645p4p5','v1026v0895','v0946-');
    const reply = pair(r,'v097b3-_1p2_v091b3p2','v0851p2_b3-_v0902-','v098b3p2_1-_v0791p2');
    const arrive = pair(r,'v0911-_-_.','v0961-_g2p1_.','v1041-_-_-');
    const brush = 'V._.....v057Dv068Dv081D_v107D_._qU_v087D_qU_v104D_v074U_v094D_._v065qU,' +
      '._v063DgU_v101D_._.v068U_v084D_._v096U_v065DqU_v104D_-_.';
    const solea = (name, chords, parts, energy) => section(name,2,chords,{...hand,...parts},energy);
    return [
      solea('Touch',home,{
        thumb:foot,strings:line('v0743+5+u1_-_._v0694+6_._v0784+6_._4+6_._v0953+5_-_.',
          'v0714+6_._4_._v0644_._v0744+6_._v0704+6_3+5_-_.'),
        fingers:line('._._'+turn+'_v0851-_v090b3p2_v0831d7_v1022-_v069d5d7_v0971-_-_d7d6',
          'v0801-_-_v091d7pd6_v071d5_d6-_d71_v0942-_b3p2_v0791g2_'+arrive),
        'tempo.rubato':'19_42_15_-17_25_0_20_-24_48_26_-19,29_56_6_-15_21_-11_25_-19_61_29_-26'
      },75),
      solea('Compas',home,{thumb:foot,strings:brush,'hands.c':hands['hands.c']},96),
      solea('Melody',cadence,{
        thumb:bass,strings:line('._._v0764+6+u1_v080b3+5_._b3+5_._v0784+6_._v0843+5_._.',
          'v0614+6_._v0804_._v0674+6_._._v0724+6_._v0893+5_-_.'),
        fingers:line('._'+call+'_v090b3-_4pb3_v089d71_v1042-_b3p2_v06712_v1023p2_v0811-_..',
          'v086b3-_v069p2p1_v090d7d6_v080d5-_v0741p2_v102b3-_v0842p1_v0882-_v079b3p2_'+arrive),
        'hands.c':hands['hands.c']
      },89),
      solea('Thumb',home,{
        thumb:line('v0921-_-_v099d7pd6_v085d5-_d6-_v102d7p1_-_v0922-_b3p2_v1001-_-_d7-',
          'v0885-_4pb3_v0932-_v0791-_-_2pb3_v0754-_v094b3p2_v07012_v1051-_-_.'),
        'thumb.reg':String(59+capo),'thumb.port':'26',
        strings:line('._v0745u1_v0915_._v0686u2_._v0786gu2_._v0636_3+5_._.',
          '._v0676u2_._v0756_v06646_._v0776u2_._v0626_v0873+5+u1_-_.'),
        'box.r':'..5..4...5..','thumb.vol':'0','strings.vol':'-6'
      },87),
      solea('Palmas',home,{thumb:foot,...hands,'contra.c':counters,'box.r':'..6..4.5.7..',tempo:52,
        strings:'V._v066qU_v106D_._v075qU_v098D_._v083Dv072U_v075Dv081Dv097D_v104D_._v065U,v076D_v059qU_v098D_._v061Uv070D_v093U_v068qD_v091D_.....v069Dv078Dv092D_v110D_._.'}),
      solea('Falseta',cadence,{
        thumb:bass,strings:line('._._._v081b3+5_._v074b3+5_._4_._v0893+5_._.',
          'v0694_._._4_._v0774+6_._4+6_._v0973+5_._.'),
        fingers:line('v0911-_4p5_'+peak+'_v099b3-_v0691p2_v102b3-_v0792p1_v098d7d6_v074d5d7_v1031-_2p1_.',
          'v074d6d7_v08512_v103b3p2p1d7_v081d6-_v07412_v100b3-_v0712p1_v0942b3_v0864pb32p1_v1043p2_v0781-_.'),
        'strings.vol':'-5','hands.c':'..5....5.5.3',tempo:48,'fingers.vol':'-1~0',
        'tempo.rubato':'18_35_0_-16_12_-14_22_-29_45_15_-9,7_24_2_-8_18_-4_23_-24_38_18_-12'
      },92),
      solea('Feet',home,{thumb:foot,...hands,'box.k':'6..5..5..6..','box.ht':'..4..6.5..45','contra.c':feet,tempo:55,
        strings:'V._v060Dv078D_v102D_._v075qU_v101D_._v087D_.....v060Dv075Dv092D_v111D_._v071U,v088D_v074U_v095D_v104D_._v067qU_v096D_._v060U_v115D_._.'}),
      solea('Ten',cadence,{
        thumb:'K4..b3..2..1..,2..2.2.2.1..',
        strings:line('._._._v077b3+5_._v090b3+5_._v0834+6_._v1083+5_._v0665+u1',
          'v0674+6_._4_._._v0794+6_._v0864+6_._v109d5+1+3+5_-_-'),
        fingers:line('v0945-_4p5_v0996-_b3-_v0744pb3_'+reply+'_v07512_v1001-_-_.',
          'v091b3-_v0702p1_v096d7d6_v075d5-_d61_v0932-_v0711p2_v088b3p2_v07212_v0981-_-_-'),
        'hands.c':'..6..5.6.7.5,..7..6.7.8..','contra.c':close,'box.k':'6....6.6.6..,5........7..',tempo:44,'fingers.rev':'17~29'
      },95)
    ];
  }
});

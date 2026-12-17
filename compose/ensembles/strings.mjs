// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {ensemble, kit, line, pair, section} from './parts.mjs';

export const bluegrass = ensemble({
  name: 'Bluegrass', about: 'An upright bass marks one and three. Muted mandolin chops answer it while banjo, fiddle, and guitar pass the break around.',
  tempo: [136, 159], tonics: ['G', 'A', 'D'], mode: 'maj', space: 'chamber', human: 13,
  band: {
    bass: ['bass', 'ubass.reg40.gate71.vol-2'], guitar: ['comp', 'steel.reg61.pan-23.hp85.gate66.strum14.rev12'],
    chop: ['comp2', 'mandolin.reg73.pan27.hp190.gate37.strum7.rev14'], roll: ['arp', 'banjo.reg61.pan-12.hp175.vol-4.rev14'],
    fiddle: ['lead', 'violin.reg74.pan12.rev26.vol-2']
  },
  chords: ['I,I,IV,I,I,I,V,I'], bridge: ['IV,I,V,I,IV,I,V7,I'], bass: 'two', comp: 'folk',
  write(r) {
    const a = 'I,I,IV,I,I,IV,V7,I', b = 'IV,IV,I,I,IV,I,V7,I';
    const start = pair(r, 'a1-3235-3', 'a1-235-32', '..d5d61-23');
    const rise = pair(r, 'a5-6-5-32', '35a6-5-32', '3-5-65g43');
    const bend = pair(r, '4-a6-u1-65', '46u1-65g64', '4-g56-54-');
    const tag = pair(r, '2-34d7-2-', '52g32d7-2-', '2-4-35d72');
    const tune = line(start,rise,bend,'3-2-1---',start,bend,tag,'a1---..d5d6');
    const high = line(bend,'6-u1-6-54','3-5-u1-u2u3','u1---..56',bend,'3-1-3253',tag,'a1-------');
    // On a mandolin in G, the closed grips run 7523, 5233, and 2432
    // from the low course to the high one. Reverse the guitar upstroke.
    const shapes = {
      I:   ['d1.1+3+5+u1.d5.u1+5+3.', 'g3+g5+gu1', 'd5+1+3+u1'],
      IV:  ['d4.d6+1+4+6.d1.6+4+1.', 'g1+g4+g6', 'd4+d6+4+u1'],
      V7:  ['d5.d5+2+4+7.d2.7+4+2.', '', 'd2+d7+4+7']
    };
    const guitar = (names, brush) => line(...names.split(',').map((name, i) => {
      const [stroke, ghost] = shapes[name];
      return brush && i % 2 && ghost ? stroke.slice(0,-1)+ghost : stroke;
    }));
    const backing = names => ({
      bass: 'R1...5...,1...5..n1', guitar: guitar(names,true),
      chop: line(...names.split(',').map(name => ('.'+shapes[name][2]).repeat(2)))
    });
    const boom = backing(a), lift = backing(b);
    // Carry the short fifth string through changes of chord. Its pitch
    // is the upper tonic of this tuning, independent of the current hand.
    const forward = pair(r, 'a135u135u15', 'a135u153u15', 'a15u135u135');
    const lowRoll = 'd535u13515', forth = 'a146u146u16', fifth = 'a245u14524';
    const answer = 'u15315g3u15', across = '46u146u146', space = 'a1-3u153u15';
    const turn = 'd545u145g24', tagRoll = '1---.3u15';
    const highRoll = line(forth,across,forward,space,forth,lowRoll,fifth,'135-u1-5.');
    const low = 'K1..3..2.,1...5...,4..6..5.,3-2-1---';
    return [
      section('Kickoff', 4, 'I,I,V7,I', {roll:line(forward,lowRoll,fifth,tagRoll), fiddle: line('.*2',tag,'1...d5d6d71'), guitar:'K.,.,d5+2+4+7.d5+2+4+7.,1+3+5+u1'}, 82),
      section('Head', 8, a, {...boom, fiddle:tune, roll:'K..35u135u1,3...5...,..46u146u1,3...5...,..35u135u1,4...6...,..45u145u1,3...5...','roll.vol':'-8'}, 96),
      section('High', 8, b, {...lift, fiddle:high, roll:highRoll}),
      section('Banjo', 8, a, {...boom, roll:line(forward,answer,forth,space,lowRoll,across,turn,tagRoll), fiddle:low, 'roll.vol':'-1','fiddle.vol':'-7'}),
      section('Mandolin', 8, b, {...lift, guitar:guitar(b,false), chop:high, 'chop.gate':'80', 'chop.vol':'1', 'guitar.vol':'1'}, 94),
      section('Guitar', 8, a, {...boom, guitar:tune, 'guitar.gate':'92', 'guitar.vol':'2', fiddle:'K...5+u1,..3+5.,.,d5-------'}, 88),
      section('Twin', 8, b, {...lift, fiddle:high, chop:'K1-34-1--,4-6-4-32,1-3-5-67,5---..34,1-34-1--,1-d5-1-3-,d7-2-d7-2-,d5+1', 'chop.gate':'71',roll:highRoll}),
      section('Home', 8, a, {...boom, fiddle:tune, roll:line(forward,lowRoll,forth,space,answer,across,turn,'1-35u135u1'), 'roll.vol':'-5~-1'}),
      section('Tag', 4, 'IV,I,V7,I', {bass:'R1.5.,1..5,1.5.,1...',guitar:'K.d6+1+4+6.d6+1+4+6,.1+3+5+u1.1+3+5+u1,.d5+2+4+7.d5+2+4+7,1+3+5+au1...',chop:'K.d4+d6+4+u1.d4+d6+4+u1,.d5+1+3+u1.d5+1+3+u1,.d2+d7+4+7.d2+d7+4+7,d5+1+3+au1...',roll:line(forth,lowRoll,turn,'3+5+u1...'),fiddle:line(bend,'3-5-3253',tag,'a1+5---....')})
    ];
  }
});

export const mande = ensemble({
  name: 'Mande kora', about: 'Two thumbs cycle through a low part. Interleaved high strings break into a run and settle back beside the balafon.',
  tempo: [146, 173], tonics: ['F', 'G', 'D'], mode: 'maj', meter: [12,8], space: 'courtyard', human: 14,
  band: {
    thumb: ['bass','kora.reg46.pan-8.hp54.rev15.vol-1'], left: ['comp','kora.reg58.pan-18.hp150.rev23'],
    right: ['lead','kora.reg70.pan9.hp190.rev25'], bala: ['counter','balafon.reg64.pan32.vol-4.hp135.rev21'],
    tap: ['perc','skins.hp105.pan-32.vol-7.rev13']
  },
  chords: ['I,I,IV,I'], bridge: ['vi,IV,I,V'], bass: 'pedal', lead: 'line',
  write(r) {
    const loom = pair(r,'1..5..1...5.','1..5.6...5..','1.....5.1.5.');
    // Below the full diatonic register this kora has only the low
    // tonic, fifth, sixth, and seventh. Reach up for the other notes.
    const floor = line(loom,'u4..u1..u4..5..','u1..5..1.u3...','5....5...61.');
    const fingers = pair(r,'..3.5..3..5.', '.3..5..3.5..','..35...3.5..');
    const left = line(fingers,'..6.4..6..4.','..5.3..5..3.','..2.5.2..5..');
    const right = line('.5...3..6..5','.1..6...4.3.','.5...3..2..3','.2.3.2..1...');
    const run = pair(r,'35u1-6u1653.5.', '5.6u1u2u1656532', '3.565u1-6u1653');
    const fall = pair(r,'6u165.3643.21', 'u1.653-5.32.1', '6-5.6u1.53.21');
    const returnBar = 'v1002-321..v062d5.v0781..';
    const release = line(run,fall,'3.2356.5g65.3',returnBar);
    // Alternate index fingers on the descent. Two empty bars leave
    // the high register to the balafon while both thumbs keep moving.
    const sweep = 'v1033-----v0716-v099u1v08176v09554v07532v0831-..v0653-...';
    const second = 'v100u1-v079765v077432v0921---v0622-v0873-v0765---3-..';
    const pulse = '-16_-18_1_-13_-15_0_-15_-17_2_-16_-19,-12_-15_0_-18_-17_1_-16_-15_0_-10_-16';
    const breath = {'tap.r': '5..3..5..3..', 'tap.h':'..2..4..2..4'};
    const low = 'K1..5..3..5..,4.6..1...4..,3..5..3.1...,2..5...2.1..';
    return [
      section('Thumbs',4,'I,IV,I,V',{thumb:floor,left,'tempo.rubato':pulse},71),
      section('Weave',8,'I,IV,I,V',{thumb:floor,left,right,...breath},87),
      section('Wood',8,'I,IV,I,V',{thumb:floor,left,right,bala:low,...breath},94),
      section('Flight',8,'I,IV,I,V',{thumb:floor,left,right:line(run,fall,sweep,returnBar,'.*2','.5...3..2..3','.2.3.2..1...'),'bala.vol':'-6~-3',bala:'K1.....3..5..,4..6..1.....,3.....5....3,2..5..1.....',...breath}),
      section('Answer',8,'vi,IV,I,V',{thumb:'K6..u3..6..u3..,u4..u1..u4..u1..,1..5..u3..5..,5..u2..u1..u2..',bala:release,left:'K..3.6..3..6.,..6.4..6..4.,..5.3..5..3.,..2.5.2..5..',right:'K.6......3...,..4...6.....,.5......3...,2..3..1.....','bala.vol':'0',...breath},95),
      section('Fingers',4,'I,IV,I,V',{thumb:floor,right:line(run,second,'v0973.235v0996.5g65.3',returnBar),'right.rev':'24~35','right.vol':'-2~0'},76),
      section('Gather',8,'I,IV,I,V',{thumb:floor,left,right:right+','+release.slice(1),bala:low,...breath,'tap.mt':'...4.....5..'}),
      section('Ring',4,'I,IV,V,I',{thumb:'K1..5..1..5..,u4..u1..u4..u1..,5..u2..u1..u2..,1...........',left:'K3.5.3.1.5.3.,..6..4..6.4.,..5.2...2.5.,1...........',right:line(run,fall,'2-3-2--d5.1..','5.u1.........'),'right.rev':'45'},84)
    ];
  }
});

export const yaman = ensemble({
  name: 'Yaman', about: 'A bansuri approaches Ga from low Ni through Re. The bass drum drops away at khali, and three repetitions return to sam.',
  tempo: [82, 99], tonics: ['D', 'E', 'C'], mode: 'lyd', space: 'chamber', human: 22,
  tuning:[0,0,0,0,-14,0,0,2,0,0,0,0],
  band: {
    ground: ['bass', 'tanpura.reg54.hp64.lp2650.pan-10.vol-11.rev31'],
    high: ['arp', 'tanpura.reg65.pan-17.hp220.lp2850.rev31.vol-15'],
    flute: ['lead', 'bansuri.reg68.port113.rev26.lag10.pressure57.body66.vib11.pan-6'],
    treble: ['counter','tabla.reg63.hp127.pressure87.pan21.vol-7.rev19.human8.lag13'],
    bass: ['bass2','tabla.reg43.lp2260.pressure79.pan15.vol-4.rev17.human8.lag15']
  },
  chords: ['I5'], bridge: ['I5'], bass: 'pedal', lead: 'long',
  write(r) {
    const ground = {
      ground:line('v074d5------v080l431--------','v065e321------v083d1--------',
        'v072l15d5-------v078e261-------','v068l391------v084l11d1--------'),
      high:'K......v0511.........,.,...v0561............,.'
    };
    // Four bars to the cycle. Na (q1) and Tin (1) stay on Sa. Add
    // Ge (5) to make Dha and Dhin. Leave the third group to one hand.
    const dayan = ['v102q1.v063l091.v0771.v085e06q1.', 'v094q1.v066l141.v0801.v077e11q1.',
      'v082q1.v052l171.v065l101.v069q1.', 'v055q1.v075l071.v0901.v096e08q1.'];
    const bayan = ['v111e045.v070l125.v0855.v089e105.', 'v098e045.v067l175.v0825.v075e155.',
      '.', '..v072l105.v0885.v095e125.'];
    const tala = {treble:line(...dayan), bass:line(...bayan)};
    // Answer the flute's rests. A flat palm (q5) checks the bass note.
    const answer = {
      treble:line(...dayan.slice(0,3),'v062q1.v081l081.v0941.v091e09q1v058l09q1',...dayan),
      bass:line('v1035.v073l175.v0815v052l125v094e095v072q5',...bayan.slice(1),...bayan)
    };
    const approach = pair(r, 'd7-2p3----','..d72p3---','d7---2p3--');
    const turn = pair(r, '4p3-2p3---','3---g4p3g2p3','4--3p2-g23');
    const rest = pair(r, '3--2p1-..','3-2d7p1---','32d7-2p1..');
    const theme = line(approach,turn,'2-4p5-4p32',rest);
    const climb = pair(r,'p56-7p8---', '56-7-p8g78', '5--6p7-u1-');
    const peak = line('3-4-p5-..',climb,'7p6-5g65-4','p3---..d72');
    const flow = line('3-4235p43','24765-43','2-34p56g76','5--4p3d72.',
      'v096d72p3-234-34p5-456-', pair(r,'v0905678v0987pu287v088u2pu3u2u17654','v0875678u2u176v0957u1u2u3u2u176'),
      'v0924p563p4524v0873-2d72p3-.','v1043---..v060d72');
    // The last four beats state a short tihai. The final Ga is the
    // downbeat of the next cycle (three five-step cells and a pickup).
    const tihai = line(approach,turn,'4p5--p3---','..432g23432g23432g2');
    return [
      section('Breath',4,'I5',{...ground,
        ground:line('v079d5--v071l271---v060e311---v086l36d1----','v068d5---v0771--v062l481---v081d1----'),
        flute:line('....v064l32d7---','v079l45p2---v104p3---','v0943--v0724v098p3------g2v082p3---','2---d7p1..'),
        tempo:65,'flute.port':'172','tempo.rubato':'56_105_35,108_86_-23,-75_42_95,-95_-46_72'},66),
      section('Gat',8,'I5',{...ground,...tala,flute:theme+','+peak.slice(1)},86),
      section('Answer',8,'I5',{...ground,...answer,flute:peak+','+theme.slice(1),'high.vol':'-15~-11','bass.pressure':'88'},91),
      section('Taan',8,'I5',{...ground,...tala,flute:flow,
        treble:line(...dayan,...dayan.slice(0,3),'v060q1.v076l071.v0881.v071e07q1v058l05q1'),
        'treble.vol':'-6','bass.pressure':'61','flute.port':'68','flute.atk':'47','high.vol':'-13',tempo:106}),
      section('Three',4,'I5',{...ground,...tala,flute:tihai,'bass.pressure':'61',tempo:106}),
      section('Sam',8,'I5',{...ground,...tala,flute:line('a3-----..',turn,'2-4p5-4p32',rest)+','+theme.slice(1),
        'flute.rev':'21~34','treble.pressure':'76','treble.vol':'-7~-9','bass.vol':'-4~-7'},88),
      section('Close',4,'I5',{...ground,flute:line('3-p4-p5---','6-5-4p3--','32d7-2p3-2','1-----..'),tempo:72,'ground.vol':'-11~-16','tempo.rubato':'68_29_-53,-16_46_99,-74_-45_75,115_86_74'},72)
    ];
  }
});

export const sizhu = ensemble({
  name: 'Jiangnan sizhu', about: 'Silk and bamboo share a skeletal tune. A bowed line lingers on the structural notes while the flute fills the spaces.',
  tempo: [83, 94], tonics: ['G','D','A'], mode: 'pent', human: 21, space: 'chamber',
  band: {
    silk: ['lead','erhu.reg70.rev23.port105.pan-14.pressure48.body58.lag9.vib21.vol-1'], bamboo:['counter','dizi.reg79.hp210.pan18.rev24.vol-2.pressure49.body60.vib8.lag-3'],
    lute: ['comp','pipa.reg63.pan-23.rev22.hp134.vol-6.pick12.lag-6.body56'], time:['perc','skins.hp350.vol-10.rev11.pan29']
  },
  chords: ['I5,V5,I5,I5'], bridge: ['vi,V5,I5,I5'], lead: 'line',
  write(r) {
    // One cipher per two beats. At half speed each pair becomes two bars.
    // Filling between pitches, not doubling the whole tune in parallel,
    // lets both players arrive at the next structural pitch together.
    const a = [pair(r,'13','12','23'),'54','32',pair(r,'12','22'),'34','53','21','11'];
    const b = ['45',pair(r,'65','64','63'),'43','23','54',pair(r,'35','53','43'),'32','11'];
    const hold = ([x,y]) => x + '---' + y + '---';
    const plain = arr => line(...arr.map(hold));
    const decorate = ([x,y], i, arr) => {
      const n = Number(x), step = n === 6 ? 5 : n + 1;
      if (i === arr.length - 1) return '1-------';
      return r.pick([x+'-g'+step+x+y+'---', x+'--'+step+y+'--.', x+'---'+y+'-g'+(Number(y)+1)+y]);
    };
    const turns = arr => line(...arr.map(decorate));
    const long = a.slice(0,4).flatMap(([x,y]) => [x+x, y+y]);
    long[long.length - 1] = '11';
    const low = arr => line(...arr.map(([x,y]) => x+'...'+y+'.'+x+'.'));
    const cycle = {'time.r':'4...2...','time.h':'..2...2.'};
    const walk = a.map(decorate);
    // Four fingers and thumb. Keep the last note of the second wheel
    // ringing while the other two players let their note die away.
    const wheels = line(...b.slice(0,7).map(([x,y]) => x+'--g'+(Number(x)+1)+y+'-g'+(Number(y)+1)+y),
      'a1g1111a1g1111------');
    return [
      section('First',8,'I5',{silk:turns(long),lute:plain(long),bamboo:line('.*2','3-2-p3---','4-p5---..','3-4-32--','2-p3---..','1-2-3-2-','1-----..'),tempo:71,
        'tempo.rubato':'24_36_-29,-21_-28_18,26_52_-14,-35_-20_39,34_14_-21,-12_-34_4,16_53_-37,-22_52_69'},73),
      section('Thread',8,'I5',{silk:plain(a),bamboo:line(...walk),lute:low(a),...cycle},87),
      section('Bend',8,'I5',{silk:turns(b),bamboo:plain(b),lute:low(b),...cycle},92),
      section('Flowers',8,'I5',{silk:line(...a.map((notes,i) => i < 4 ? decorate(notes,i,a) : hold(notes))),
        bamboo:line(...a.map((notes,i) => i < 4 ? hold(notes) : walk[i])),
        lute:low(a),...cycle,tempo:102,'lute.vol':'-5'}),
      section('Wood',8,'I5',{silk:plain(b),bamboo:turns(b),lute:wheels,...cycle,tempo:106,'bamboo.vol':'-5~-7','silk.vol':'0~-3','lute.vol':'-4~0'}),
      section('Unison',4,'I5',{silk:plain(a.slice(4)),bamboo:plain(a.slice(4)),lute:low(a.slice(4)),tempo:82,'silk.rev':'18~36'},81)
    ];
  }
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {barText} from '../write.mjs';
import {ensemble, kit, line, pair, section} from './parts.mjs';

const bar = (...notes) => barText(notes.map(([at, tok, len]) => ({at, tok, len})), 16);

// The drummer can move the backbeat to the bass drum without changing
// what the left foot plays. The two guitars share a single attack grid.
export const afro = ensemble({
  name: 'Afrobeat',
  about: 'Two guitars interlock over a bass ostinato. The drummer trades kick and snare figures while four horns answer the organ.',
  tempo: [100, 119], tonics: ['F', 'G', 'A', 'E'], mode: 'dor', human: 13, space: 'studio',
  groove: 'afrobeat', bass: 'afro', comp: 'palm', lead: 'riff',
  band: {
    drums: ['drums', 'kit.vol-3.comp18.hp35.rev14'],
    perc: ['perc', 'perc.pan-18.human14.rev16'],
    bell: ['perc2', 'perc.pan24.hp190.vol3'],
    bass: ['bass', 'fingerbass.reg38.lp2900.pick26.gate83.comp21'],
    chop: ['comp', 'clean.reg55.pan-49.hp197.gate52.pick18.strum5.rev13'],
    tenor: ['comp2', 'jazzgtr.reg54.pan43.lag11.gate68.hp154.bright72.pick19'],
    organ: ['pad', 'organ.reg65.pan-21.rotary29.vol-4.hp170'],
    top: ['lead', 'trumpet.reg67.pressure62.gate78.rev23.pan13.vol-2'],
    alto: ['counter', 'altosax.reg67.gate79.pan32.vol-4.lag5'],
    reed: ['counter2', 'sax.reg55.gate81.pan-18.vol-3.lag12'],
    bari: ['counter3', 'barisax.reg46.gate83.pan-7.vol-3.lag10']
  },
  chords: ['im9,im9.IV9', 'im7,im7,bVII9,bVII9'], bridge: ['IV9,IV9,im9,im9', 'bVII9,IV9,im9,im9'],
  write(r) {
    const vamp = 'im9,im9.IV9';
    const pedal = '..l115...l134...l105...l124.,..l136...l104...l135...l094.';
    const hands = {
      ...kit('perc', {cgh:'5..4...3...56...,..4..3.5..4...5.',cgl:'....5....6...4..,5...4....6...4.3'}),
      ...kit('bell', {cb:pair(r,'6.....7.....5...,....6.....5.....','7.....5...6.....,..6.....5...7...'),sh:'6...5...6...5...'})
    };
    const kitA = kit('drums', {
      p:pedal, k:'8.......7.......,8.......7......5',
      s:pair(r,'...3.7.3..5..7.2,.3..6.2..7.3..6.','...5.7.2..5..6..,.4..7..3.6..3.7.'),
      h:'5..4.6..4..46..4,4..54..64..5.5..',o:'.............5..,.....5..........'
    });
    const kitB = kit('drums', {
      p:pedal, s:'6..2..4.7..3...2,6..3..5.7..3..5.',
      rd:'7..4.6..54..6..4,5..54..64..5.5..',k:'...6.8....5..7..,....6..6..7...6.'
    });
    const push = pair(r, 1, 2, 3);
    const guitars = {
      chop:line(
        bar([2,'5+7+u3'], [6,'7+u3+u5'], [8,'5+u1'], [11,'5+7+u3'], [15,'5+7']),
        bar([2,'5+7+u3'], [7,'7+u3+u5'], [10,'6+u3+u5'], [13,'6+u1+u4'], [15,'6+u1'])),
      tenor:line(
        bar([1,'1'], [3,pair(r,'3','4')], [5,'5'], [9,'2'], [10,'3'], [12,'1',2]),
        bar([0,'5',2], [4,'4'], [5,'3',2], [9,'1'], [11,'d6',2], [14,pair(r,'1','4')]))
    };
    const ground = bar([0,'a1',3], [5+push%2,'5'], [8,'7',2], [11,'u1',2], [15,'5']);
    const tail = bar([push,'1',3], [6,'3',2], [9,'4',2], [12,'6'], [14,pair(r,'5','4','2')]);
    const motor = {...hands, ...kitA, ...guitars, bass:line(ground,tail)};
    // Each entry reads top down. Keep the lower voices outside the
    // trumpet's register. Let the low reed hold across the second call.
    const stacks = [
      ['5','3','u1','5'], ['u1','5','u3','u1'], ['7','4','u2','7'],
      ['4','2','7','4'], ['3','1','5','3'], ['1','d5','3','1']
    ];
    const pickup = pair(r,1,2,3);
    const cut = pair(r,9,10,11);
    const call = [[pickup,0],[5,1,3],[9,2],[12,0,2]];
    const answer = [[0,3,3],[5,4],[7,0,2],[cut,3],[13,5,2]];
    const riff = (i, notes) => bar(...notes.map(([at,k,len]) => [at,stacks[k][i],len]));
    const horns = {};
    for (const [i, player] of ['top','alto','reed','bari'].entries()) {
      horns[player] = line(riff(i,call), riff(i,answer),
        i === 3 ? '1--------..d71--.' : riff(i,call.slice(1)),
        i === 3 ? '1--...3-.4---..d7' : riff(i,answer.slice(0,3)));
    }
    const run = line(bar([pickup,'5'],[5,'u1',3],[9,'7'],[10,'6'],[11,'5',2],[14,'3']),
      bar([1,'4',2],[4,'3'],[7,'1',4]), '.', bar([cut,'d5'],[12,'d7'],[14,'1']));
    const swell = 'V.,..x-...3.x---...,.,x----...23X-..x.';
    const turn = {...hands, ...kitB, ...guitars, bass:line('1-.1..5...7u1-..5',tail)};
    return [
      section('Hands',4,vamp,{...hands,...guitars,'drums.p':pedal,'drums.s':'.,...3.6.2..4..6..'},79),
      section('Motor',8,vamp,{...motor,'chop.palm':'45~14'},89),
      section('Call',8,vamp,{...motor,...horns,'chop.gate':'48~63'},97),
      section('Relay',8,vamp,{...turn,organ:run,'organ.rotary':'37~73','organ.vol':'0'},96),
      section('Solo',8,vamp,{...turn,organ:swell,top:run,'top.reg':'72','top.vol':'0'}),
      section('Break',4,vamp,{...hands,bari:line(ground,tail),'drums.s':'6...2..4.6..3...',organ:swell},83),
      section('Return',8,vamp,{...turn,...horns,organ:swell,'drums.cr':'5...,.*7'},104),
      section('Cut',4,'im9,im9.IV9,im9,im9',{bass:line(ground,tail,ground,'1---............'),
        ...Object.fromEntries(['top','alto','reed','bari'].map((id,i) =>
          [id,line(riff(i,call),riff(i,answer),riff(i,call.slice(1)),riff(i,[[0,5,4]]))])),
        'drums.k':'8...7...*3,8...', 'bell.cb':'6.....7.....5...*3,7...', 'chop.gate':'52~28',
        tenor:line(guitars.tenor.slice(1),'.','.'),chop:line(guitars.chop.slice(1),'..5+7+u3...7+u3+u5.........','5+7+u3...')},95)
    ];
  }
});

// The third guitarist sings above a thumb and forefinger pattern.
// Put the lower notes under the bell. Each treble answer lands a
// sixteenth later, even as the chords start to change twice a bar.
export const highlife = ensemble({
  name: 'Guitar-band highlife',
  about: 'A nylon guitar picks around three bell strokes. Two electric guitars trade the tune over two chords to a bar. The bass takes the next verse.',
  tempo: [110,128], tonics: ['G','C','D'], mode: 'maj', space: 'studio', human: 18, shuffle: [51,54],
  groove: 'afro', bass: 'afro', comp: 'palm', lead: 'hook',
  band: {
    drums: ['drums','kit.hp57.vol-5.rev13'],
    bell: ['perc','perc.hp273.pan-28.vol6'],
    conga: ['perc2','perc.pan9.vol4.lag8.rev21'],
    bass: ['bass','fingerbass.reg39.lp2100.gate86.vol-2.pick18'],
    picking: ['comp','nylon.reg63.pan-42.lag-4.gate93.hp107.strum6.rev22.pick14'],
    reply: ['comp2','clean.reg63.pan41.hp211.gate74.lag12.bright56.pick16.rev19.vol-2'],
    lead: ['lead','jazzgtr.reg75.hp166.strum7.bright71.gate91.rev27.port44'],
    organ: ['pad','organ.reg62.vo=triad.n3.lp3160.vol-4.rotary37.pan14']
  },
  chords: ['I.I7,IV6.V7','I.vi7,ii7.V7'], bridge: ['iii7,IV6,iii7,IV6','vi7,ii7,IV6,V7'],
  write(r) {
    const time = {
      ...kit('bell',{cb:'......e027...5...l036.,......6...5...7.',sh:'6.345.436.345.43,6.435.346.435.34'}),
      ...kit('conga',{cgl:'..5.....6....5..,....4...6.....4.',cgh:'5...4..5..4.6..4,.5....4..5..6..5'})
    };
    const kitA = kit('drums', {k:'7.......6.......,7.....4.6.......',r:'....5.....4.5...,....5..3....6..3',h:'4...5...4...5...'});
    const changes = 'I.I7,IV6.V7,I.vi7,ii7.V7';
    const walking = 'iii7,IV6';
    function pick(low, thumb, upper, next, first, last) {
      return bar([0,low,2],[3,upper,2],[6,thumb],[7,upper,2],[10,next],[11,first,2],[14,next],[15,last]);
    }
    const one = pick('1','d5','3','1','b7','5');
    const two = pick('d4','d6','4','d5','4',pair(r,'2','4','7'));
    const three = pick('1','d5','5','d6','3',pair(r,'1','3'));
    const four = pick('d2','d6','4','d5','7','2');
    const refrain = {
      ...time,...kitA,picking:line(one,two,three,four),
      bass:line('1--..5..1-.3..5.','4--...1.5-.2..d7.',
        '1-..3.5.6--..5..','2--..6..5-.2..d7.')
    };
    const pickup = pair(r,0,1,2);
    const arc = pair(r,['5','3','2','1'], ['3','5','6','5'], ['1','2','3','5']);
    const question = bar([pickup,arc[0],3],[5,arc[1]],[8,'a'+arc[2],2],[11,arc[3],4]);
    const end = pair(r, '4--5.6--5---....','6---..4.2--.....','4-.6----5--.2...');
    const statement = line(question,end,question,'4--.6.4.2----...');
    const late = line('..........3+5--.1+3.', '..4+6.1+4-.....2+5-7--', '.......1+3-..3+5--..','..2+4...4+6....2+5--d7.');
    const climb = line('3--254..7..5-3..','4--356..u1..6-4..','3+5--.5+7...3+5--5+7.3..','4+6--.6+u1...4+6--6+u1.4..');
    const bass = line('3457....5-3-2-..','456u1....6-4-3-..','357u1....7-5-3-..','456u1....6-5-4-..');
    const other = {...time,...kitA,bass,
      picking:line(pick('3','d7','5','3','7','5'),pick('4','1','6','1','6','4')),
      'drums.k':'7.......6.......', 'drums.r':'....5.......5..3',
      organ:'V....x---...x--..,....1--.2.3-x---'};
    const tag = line(question,'6--.4...5-.2-...',question,'4----.6.5--2.d7..');
    return [
      section('Fingers',4,changes,{...time,picking:refrain.picking,reply:late},78),
      section('Call',8,changes,{...refrain,lead:statement,reply:late},92),
      section('Sing',8,changes,{...refrain,lead:late,reply:statement,organ:'Vx---....x-----..,x--...xx--..x-..'},96),
      section('Bass',4,walking,{...time,bass,'drums.r':'....5.......5...'},84),
      section('Climb',8,walking,{...other,lead:climb,reply:line('.','..........4+6.5+7-4+6.','.', '..........6+u1.4+6--.')},98),
      section('Answer',8,walking,{...other,reply:climb,'drums.h':null,'drums.rd':'5..35.435..35.43',
        lead:line('.......5-.7--5..','.......6-.u1--6..','...3-2--1-d7..d5-.','4----..6---5.4..')}),
      section('Together',8,changes,{...refrain,lead:statement,reply:late,organ:'V...x---.x---..x.,1--.23x.x-----..','drums.cr':'5...,.*7'},103),
      section('Home',4,changes,
        {lead:tag, reply:line('.',end,'.','2+4----...2+5--7----'), picking:line(one,two,three,four),
          bass:line(question,'4---.1..5-.2..d7.','1-.3--5.6-3--1..','2----.4.5--2.d7..'),
          'bell.cb':time['bell.cb'], 'drums.r':'....5.......5...','drums.k':'7.......6.......'},93),
      section('End',1,'I',{picking:'K1+3+5---',lead:'K1---',bass:'K1---','bell.cb':'6...','drums.k':'6...'},88)
    ];
  }
});

// Keep the shaker straight. A changing accent inside each beat gives
// the keyboard its pickup. Leave a whole chorus free of the log drum.
export const amapiano = ensemble({
  name: 'Amapiano',
  about: 'A four-stroke shaker and electric piano set the pace. The log drum slides through the low register, drops out for a sax solo, and takes a chorus of its own.',
  tempo: [108,115], tonics: ['A','G','B','Fs'], mode: 'min', human: 5,
  space: 'plate', echo: '8d.fb24.tone45', master: 'glue22.tape17.pump15.recover156.ceil-2',
  groove: 'amapiano', bass: 'log', comp: 'gospel', lead: 'sparse',
  band: {
    drums: ['drums','kit.comp15.hp32.vol-4.human3.rev10'],
    perc: ['perc','perc.pan-17.vol-1.human12.hp136'],
    bass: ['bass','logdrum.reg39.warp79.gate81.port82.comp14.drive11.vol1.hp27'],
    keys: ['comp','epiano.reg60.vo=close.n5.cho18.pan-21.lag13.strum7.rev29.dly8.hp105'],
    pad: ['pad','warm.reg62.vo=shell.n3.vol-7.duck28.hp188.rev42'],
    pluck: ['comp2','clean.reg63.vo=triad.n3.vol-2.pan33.pick17.hp166.rev19.dly21'],
    reed: ['lead','sax.reg67.gate91.port55.lag17.vol-3.vib13.rev27.dly18.hp185.pan9'],
    bows: ['pad2','strings.reg69.vo=shell.n3.atk192.hp272.duck35.rev41.vol-5'],
    top: ['counter','piano.reg68.pan-31.bright62.vol-3.hp190.rev25.dly14']
  },
  chords: ['bVImaj9,bVII13,im9,vm9', 'ivm9,vm9,im9,im9'], bridge: ['ivm9,bVII13,bIIImaj9,im9'],
  write(r) {
    const home = 'bVImaj9,bVII13,im9,vm9';
    const bridge = 'ivm9,bVII13,bIIImaj9,im9';
    const sand = {
      'drums.sh':pair(r,'7146614571466145,7146714561457146','8146714561357146,7145614671457146'),
      ...kit('perc',{cgh:'...4......5...3.,..4...3....5..4.',cgl:'......4......5..,....4....5......'})
    };
    const groove = {...sand,
      ...kit('drums',{k:'7...6...7...6...,7...6...6...6...',h:'..4...5...4.....,..5.......4...5.',
        o:'..............4.,......4.........',c:'....4.......5...,....4.......5.2.'})};
    const pickup = pair(r,1,2,3);
    const piano = 'V' + [
      bar([pickup,'x',6],[11,'2+3+5',2],[14,'3+4+5',2]),
      bar([2,'x',6],[9,'2+3+4',4]),
      bar([0,'x',6],[7,'x',2],[10,'2+3+5',4]),
      bar([3,'x',6],[10,'x',3],[14,'2+3',2])
    ].join(',');
    const root = bar([pickup,'d6',4],[7,'p3',2],[10,'6'],[13,'p3',2]);
    const fall = bar([2,'d7',3],[7,'p4',2],[11,'2'],[13,'d7']);
    const knock = bar([0,'a1',3],[6,'5'],[7,'pu1',3],[12,'1',2]);
    const rise = pair(r,'..5--.p2-..5-.pu2-.','.....5--..7.u2-p5-','..5-..7.5--...p2-');
    const dance = {...groove, keys:piano, bass:line(root,fall,knock,rise)};
    const question = pair(r,
      bar([3,'3',3],[6,'5'],[8,'p6',5],[14,'5']),
      bar([2,'5',4],[7,'3',2],[10,'2'],[12,'3',3]),
      bar([pickup,'1',4],[7,'2',2],[11,'3'],[13,'5',3]));
    const release = pair(r,'4----.3.2---....','7---.5--4--.2...','....4---52--....');
    const hum = line(question,release,'...1--3.p5---2...','3-p2-----........');
    const strings = 'V.,...3-------2----,3-------.2---...,1------------...';
    const response = 'V...2+3--.1.3--.2--,..3--.2.3---..2-,1+3----..2-..3--..,...2.3--..1--.2-';
    const reply = 'V.,.......3-.2.1---,.,........2-3.1---';
    const show = line(root,fall,knock,rise,'d6--.3..p6-.a3.2.d6.','....d7-.p4.2-d7..4.',
      pair(r,'1.p5.3--1..5pu1-.p5.','1--..5-pu1.7.5--1.'),'..5--7.5-.p2..d7p2.');
    return [
      section('Dust',4,home,{...sand,keys:piano,'keys.lp':'1750~8250'},76),
      section('Move',8,home,{...dance,pad:'Vx',pluck:response,'bass.warp':'52~83'},91),
      section('Theme',8,home,{...dance,reed:hum,top:reply,pad:'Vx-..',bows:strings},97),
      section('Air',8,bridge,{...sand,keys:'Vx----..x---.3...',bows:strings,top:reply,
        reed:line('1---...3--.4-p5--','7------.5.4--...','...3-2-3----..5.','3-p2--.1-----....',question,release,
          '5---.3..2.3--.21','1-----------....'),'reed.vol':'-2~0','keys.dly':'14~34'},84),
      section('Log',8,home,{...dance,bass:show,'drums.c':null,'bass.warp':'68~98','bass.vol':'1~3'}),
      section('Return',8,home,{...dance,bass:show,reed:hum,bows:strings,top:reply,'keys.cho':'19~34'},103),
      section('Guitar',8,home,{...dance,pluck:response,top:line('.','.',question,release),
        'pluck.dly':'20~48','bass.cut':'1100~620'},95),
      section('Walk',4,home,{...sand,keys:piano,top:reply,'keys.lp':'7250~1600'},78)
    ];
  }
});

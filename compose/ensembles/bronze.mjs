// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {ensemble, kit, line, pair, section} from './parts.mjs';

// Two ways to elaborate one tune. An alternating pair divides a line
// between beats and offbeats. In the three-tone figures each player
// takes one neighbour and both players can sound the middle pitch.
// See Wayne Vitale, Kotekan, Balungan 4(2), figures 1 and 7, and
// Michael Tenzer, MTO 6.2, sections 2.2 and 2.3.
export const gamelan = ensemble({
  name:'Gamelan', about:'Paired bronze plays around a slower wood melody. The players share a middle pitch and close each four-bar cycle with the low gong.',
  tempo:[83,104], tonics:['D','E','A','C','G'], mode:'pent', human:12, space:'courtyard', form:'process',
  // Kartawan, table 3.2, tirus mean intervals scaled to an octave.
  tuning:[0,0,28,0,93,0,0,10,0,79,0,0],
  master:'glue13.tape12.ceil-2.air2.low-1',
  band:{
    one:['arp','gamelan.reg63.pan-36.rev21.gate73.rel210.bright51.vol-2'],
    two:['arp2','gamelan.reg63.pan36.rev19.gate65.rel196.bright42.lag5.vol-3'],
    tune:['lead','marimba.reg51.gate84.pan-3.rev20.hp71'],
    gong:['bass','gong.reg39.rev28.vol-4.hp38.lp3200'],
    wind:['counter','ocarina.reg63.rev28.gate94.vol-3.port57.lag14'],
    drums:['drums','perc.rev15.lp5100.pan-13.vol-5']
  },
  chords:['Isus2'], bridge:['Isus2,Vsus2'], groove:'ticks', bass:'pedal', lead:'sparse',
  write(r, {tempo}) {
    const a = [pair(r,'3234','3423','2123'), pair(r,'5432','4323','3454'), '3232','1231'];
    const b = [pair(r,'3454','5434','4543'), '3234',pair(r,'4323','3432','4542'),'3211'];
    const gongs = line('.*3','...1');
    const clap = kit('drums',{r:'..3...4.',lt:'5...6...,5...3...',ht:'...3...4,...3....'});
    function divide(melody, fast, repeat = false) {
      const one = [], two = [];
      const alternate = r.chance(.5);
      for (let j = 0; j < (repeat ? 8 : 4); j++) {
        const bar = j % 4, phrase = melody[bar], answer = j >= 4;
        let left = '', right = '';
        for (let i = 0; i < 4; ++i) {
          const n = Number(phrase[i]), lower = n === 1 ? 'd5' : String(n-1), upper = n === 5 ? 'u1' : String(n+1);
          const center = (i === 3 ? ['v088','v102','v085','v108'][bar] : i === 1 ? 'v073' : '') + n;
          // The second cycle starts softly and lets the other player
          // reach the tune on the beat. The melody itself stays put.
          const touch = answer ? ['v058','v064','v077','v085'][bar] : 'v072';
          const even = (bar + (answer ? Math.floor(i/2) : i)) % 2 === Number(alternate);
          if (!fast) {
            left += center + '-';
            const toward = Number(phrase[i+1] ?? melody[(bar+1)%4][0]) < n;
            right += '.' + touch + (toward !== (answer && i === 1) ? lower : upper);
          } else if (bar === 3 && i === 3) {
            left += 'v1071---';
            right += 'v085u1---';
          } else if (even !== answer) {
            left += center + touch + lower + '..';
            right += '..' + n + touch + upper;
          } else {
            left += '..' + n + touch + lower;
            right += center + touch + upper + '..';
          }
        }
        one.push(left);
        two.push(right);
      }
      return {one:line(...one),two:line(...two),tune:line(...melody),gong:gongs};
    }
    const first = divide(a,false,true), second = divide(b,false), fine = divide(a,true,true), turn = divide(b,true,true);
    const high = line('3---4---','5---4-3-','v0834---3---','2---1---');
    const cycle = (name, bars, parts, energy) => section(name,bars,'Isus2',parts,energy);
    return [
      cycle('Door',4,{one:first.tune,tune:line(...a.map(x=>x[0]+'---'+x[2]+'-'+x[3]+'-')),gong:gongs,
        'tempo.rubato':'29_10_-25,-23_12_28,16_0_-18,-21_19_35'},74),
      cycle('Pairs',8,{...first,...clap,'two.vol':'-7~-2'},87),
      cycle('Reeds',4,{...second,wind:high,'one.vol':'-5','two.vol':'-6'},85),
      cycle('Turns',8,{...fine,...clap,'drums.r':'.2..3..4,..3...35','one.gate':'58','two.gate':'56',tempo:tempo+9},96),
      cycle('Breath',4,{tune:second.tune,gong:gongs,wind:line('5-6p5-4-3','2---3-4-','3-4-5p4-2','3--2p1---'),
        'wind.vol':'-3~0','drums.ht':'...3....,...3...4'},71),
      cycle('Flame',8,{...turn,...clap,'one.gate':'55','two.gate':'56','drums.r':'.2..4..5,.3...4..',
        'drums.ht':'...5.....32...3.,...4.......3....',tempo:tempo+13,'tune.vol':'1'},100),
      cycle('Return',4,{...first,wind:line('3---4--3','5--4p3-2-','3-------','....2-1-'),'wind.vol':'-4'},84),
      cycle('Last',4,{tune:second.tune,one:second.one,two:line('.*2','.3.2.3.4','.4.3..v081u1-'),
        gong:line('....','...4','....','...1'),'one.rev':'21~38','gong.rev':'37',tempo:tempo-7},77)
    ];
  }
});

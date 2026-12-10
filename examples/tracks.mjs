// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Scores written by hand, one per corner of the language. Each is the text
// after https://vapor.town/music/ and plays as it stands. They are the worked
// examples the documentation and the composing skill point at, and the test
// suite checks that every one reads without a warning.

const join = lines => lines.join('/');

export const tracks = [
  {
    name: 'Glass Hours',
    about: 'Deep house on a Dorian vamp: two arpeggios of different lengths drift against each other over a held pad.',
    text: join([
      'v19.Glass-Hours', 'tempo=122', 'key=D.dor', 'space=hall.decay34', 'echo=8d.fb38',
      'drums:k909.lp9500', 'bass:contour.duck35', 'arp:celestial.dly18', 'arp2:glasspluck.dly12.vol-2', 'pad:warm.duck45', 'top:vibes.vol-4.rev35',
      'Intro=chords:i9,i9,IV9,IV9;arp:~phase5;pad:x;pad.lp:500~6000;into:rise',
      'A=Intro;drums:~deep;bass:1--1--1-,1--1-n1-;arp2:~phase3;pad.lp:.;into:fill',
      'B=A;chords:bVIImaj7,bVIImaj7,vm9,IV13;top:K..5---3-,.2------,..3---5-,.6--5---',
      'Break=Intro;arp2:~phase7;pad.lp:700~9000;energy:60;into:build2',
      'Peak=B;chords:i9,i9,IV9,IV9;arp.oct:1;drums.sh:4264426442644264;top:Ku1---7-5-,.6--5---,u1---7-5-,.3--5---',
      'Out=Intro;arp2:~phase3;into:fade',
      'form=Intro.A.A.B.A.Break.Peak.Peak.B.Out'
    ])
  },
  {
    name: 'Paper Lanterns',
    about: 'Lo-fi soul: a dusty shuffled kit, upright bass, tremolo electric piano and a kalimba that answers the guitar.',
    text: join([
      'v19.Paper-Lanterns', 'tempo=78', 'key=Eb', 'shuffle=58', 'human=28', 'space=room', 'master=glue40.tape22',
      'drums:klofi.lp7000', 'bass:ubass', 'keys:wurli.trem20.rev18', 'gtr:nylon.rev20.vol-2', 'lead:kalimba.dly20', 'dust:vinyl',
      'A=chords:Imaj9,vi9,IVmaj9,V13sus;drums:~lofi;bass:1--5-1--,1---n1-.;keys:x---.x--,x--x-...;dust:x',
      'B=A;chords:ii9,V13,iii7,VI7b9;gtr:..3212..,.5.3.2.1;lead:K..5-6-u1-,.6-5-3--,..5-6-u2-,u1------',
      'C=A;lead:K3-2-1---,.d6-1---.,3-2-1-5-,.3-2----;keys.lp:900~6000;into:fill',
      'Out=A;drums:.;bass:1-------;into:fade',
      'form=A.A.B.C.B.Out'
    ])
  },
  {
    name: 'Tide Tables',
    about: 'Ambient in Lydian: no drums, a shimmer room, sparse harp notes scattered into a granular cloud, bowls and surf.',
    text: join([
      'v19.Tide-Tables', 'tempo=66', 'key=C.lyd', 'human=30', 'space=shimmer.decay70', 'echo=4.fb50', 'cloud=size180.dens40.pitch12',
      'pad:airpad', 'choir:oohs.vol-3', 'pluck:celestial.grain30.dly25', 'bowl:bowls.rev45', 'sea:surf',
      'A=chords:Imaj7s11,Imaj7s11,II_C,II_C;pad:x;sea:x;pluck:1...3...,..5...2.,1...4...,..3...5.;into:rise',
      'B=A;chords:vi9,vi9,iii7,II;choir:x;bowl:K5-------,.,u1-------,.',
      'C=B;pluck:~cascade;pluck.oct:1;energy:80',
      'Out=A;pluck:.;bowl:K3-------,.,1-------,.;into:fade',
      'form=A.B.A.C.B.Out'
    ])
  },
  {
    name: 'Half Past Blue',
    about: 'A swinging quartet: brushes, walking bass, rootless piano comping and a muted trumpet whose line follows the changes.',
    text: join([
      'v19.Half-Past-Blue', 'tempo=132', 'key=F', 'swing=66', 'human=24', 'space=studio',
      'drums:brushes', 'bass:ubass', 'keys:piano.vo=rootless.reg65.vel85', 'horn:mutetrumpet.rev22',
      'A=chords:Imaj7,vi7,ii9,V13,iii7,VI7b9,ii9,V7b9;drums:~brush;bass:~walk;keys:~charleston;horn:K..5-3-1-,d6------.,..6-4-2-,d7------.,3-5-u1-7-,b7--6-s1-.,2-4-6-u1-,7-b6-4-..',
      'B=A;chords:IVmaj7,sIVdim7,Imaj7_5,VI7b9,ii9,V13,Imaj9,V7s9;horn:Ku1------.,7-----6-,5-------,.3-5-6-.,4-------,..2-4-6-,5-------,.;into:fill',
      'Trio=A;horn:.;keys.vel:100',
      'Out=A;bars:4;into:fade',
      'form=A.A.B.A.Trio.B.A.Out'
    ])
  },
  {
    name: 'Rivermouth',
    about: 'Liquid drum and bass: a fast break under slow harmony, sub bass, FM piano and a sung line drenched in plate.',
    text: join([
      'v19.Rivermouth', 'tempo=172', 'key=Fsm', 'space=plate', 'echo=4.fb35',
      'drums:klofi', 'bass:sub', 'keys:dx.rev25', 'pad:airpad.duck30', 'vox:voice.vowel=ou.rev40.dly20',
      'Intro=chords:i9,bVImaj7,bIIImaj9,bVII6;keys:x---....,..x-----;pad:x;bars:8;into:build2',
      'A=Intro;drums:~dnb;bass:1-----..,1---5---;into:fill',
      'B=A;chords:ivm9,bVII13,bIIImaj9,bVImaj7;vox:K5---3---,2-------,3---5---,6---5---',
      'Break=Intro;keys:.;pad.lp:500~7000;vox:K5-------,.,3-------,.;energy:60;into:build2',
      'Out=Intro;into:fade',
      'form=Intro.A.A.B.A.Break.B.A.Out'
    ])
  },
  {
    name: 'Paper Crane Garage',
    about: 'A hybrid that does not exist: two-step garage drums and sub under a koto in the hirajoshi scale, with chopped voices in the echo.',
    text: join([
      'v19.Paper-Crane-Garage', 'tempo=132', 'key=A.hira', 'shuffle=56', 'space=plate', 'echo=8d.fb40',
      'drums:k909', 'bass:sub.duck20', 'pad:glass.duck40', 'koto:koto.dly22.rev25', 'vox:chop.dly30.rev35.vol-3',
      'A=chords:Am9,Fmaj7s11,Am9,E7sus;drums:~garage;bass:1--.1...,..1--5-.;pad:x;into:fill',
      'B=A;koto:K5-4-3--1,..3-4-5-,u1-5-4--3,1-------',
      'C=B;chords:Fmaj7s11,E7sus,Am9,Am9;vox:Kq5.q5..q3..,.,q4.q4..q3..,.;into:build',
      'Out=A;drums:.;bass:1-------;koto:K1---3---,5-------;into:fade',
      'form=A.B.B.C.B.A.C.B.Out'
    ])
  }
];

export const trackUrl = track => 'https://vapor.town/music/' + track.text;

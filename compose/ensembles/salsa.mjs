// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {mod, parseChord} from '../../track/theory.mjs';
import {baseOf, pitchToken} from '../counterpoint.mjs';
import {barText, joinBars} from '../write.mjs';
import {kit, line, pair, section} from './parts.mjs';

// The first bar marks beats two and three. Keep all five son clave
// strokes in order through the breaks, even when the other drums rest.
const clave = kit('drums', {cl: '..6.6...,7..6..6.'});
const shell = '4.4.24.2,4.24.4.2';
const marcha = kit('hands', {cgh: '32723265,327..365', cgl: '.,...66...'});
const martillo = kit('hands', {
  bgh: '43.424.2,43.4.3.2,43.424.2,4..3.423',
  bgl: '..5...6.,..5...5.,..5...6.,..5.6...'
});
const body = {...clave, ...marcha, ...martillo, ...kit('drums', {gu: '3..23..3,3.223..2'})};
// The timbalero signals the coro with a rimshot and a roll. The bongo
// player sets down both drums to pick up the bell.
const lift = {...clave, ...marcha, ...martillo, ...kit('drums', {
  r: [shell, shell, shell, '4.4.24.2,4.24.7..'].join(','), ht: '.*7,......tt'
})};
const bell = {...clave, ...marcha, ...kit('drums', {cb: '7.346.45,7.446..4', gu: '2..23..3,3.222..2'})};
const mambo = {...bell, ...kit('drums', {r: '4.4.2124,.2134.22'})};

const eighths = (...notes) => barText(notes.map(([at, tok, len]) => ({at, tok, len})), 8);

// Keep the thirds and sevenths together under an octave. The piano
// follows the bass into the next chord half a beat later, on four-and.
function piano(changes, {key, band}, finger, figure) {
  const base = baseOf(band.find(s => s.id === 'piano').inst, key);
  const name = midi => pitchToken(midi, base, key);
  const hands = changes.map(symbol => {
    const {root, tones} = parseChord(symbol, key);
    const pitch = (degree, floor) => floor + mod(root + tones[degree] - floor, 12);
    const guides = [pitch(3, 53), pitch(tones[7] ? 7 : 13, 53)].sort((a, b) => a - b);
    // Keep an exposed root out of the upper octave under a leading
    // tone or flat ninth. On minor chords leave the ninth to the tune.
    const middle = pitch(tones[7] === 11 || tones[9] === 13 ? 5 : finger, 54);
    const inner = tones[3] === 3 ? 5 : tones[13] ? 13 : tones[9] ? 9 : 1;
    return {
      chord: guides.map(name).join('+'),
      octave: name(middle) + '+' + name(middle + 12),
      inner: name(pitch(inner, 60)),
      low: name(guides[0])
    };
  });
  return line(...hands.map(({octave, chord, inner, low}, i) => {
    const next = hands[(i + 1) % hands.length].chord;
    if (figure === 'solo' && i === 6)
      return eighths([0, chord], [1, 'v064' + low], [2, octave], [3, inner], [4, low], [5, 'v098' + chord], [7, next]);
    if (figure === 'solo' && i === 7)
      return eighths([1, low], [3, 'v106' + octave], [4, inner], [5, chord], [7, next]);
    if (i % 2) return eighths([1, octave, 2], [3, 'v096' + chord, 2], [5, 'v073' + low], [7, next]);
    return figure !== 'verse'
      ? eighths([0, octave, 2], [2, chord], [3, 'v072' + inner, 2], [5, octave], [7, next])
      : eighths([0, chord, 2], [2, inner], [4, octave, 2], [7, next]);
  }));
}

// The next root enters on four and ties across the bar. Save the
// chromatic pickups for a return to the top of the four-bar phrase.
function tumbao(r, bars) {
  const middle = pair(r, 'v0845-.', 'v0785--', 'q5.gq3');
  const tail = pair(r, '5-gqbn1', 'q5.gqsn1', '5--');
  const shape = ['5-.', middle, '5-.', tail];
  return 'R' + joinBars(Array.from({length: bars}, (_, i) => {
    const low = i === 0 ? '1-.' : i % 2 ? '---' : '--.';
    return low + shape[i % 4] + 'v102n1-';
  }));
}

// A named flute or bass takes its own chair, including the written
// register. Two requests for the same chair need a different arrangement.
export function salsaFor(include) {
  if (!include.length) return salsa;
  const seats = salsa.style.seats.map(seat => {
    const pick = seat.inst.find(patch => include.includes(patch.split('.')[0]));
    return pick ? {...seat, inst: [pick]} : seat;
  });
  if (include.some(id => !seats.some(s => s.inst[0].split('.')[0] === id))) return null;
  return {...salsa, style: {...salsa.style, seats}};
}

const salsa = {
  style: {
    meter: [4, 4], human: 15, space: 'studio.decay14.pre11.damp47', echo: '8d.fb14', master: 'glue21.tape14.ceil-2',
    seats: [
      {id: 'drums', inst: ['perc.pan-18.human9.hp110.lp12800.rev11.vol2']},
      {id: 'hands', inst: ['perc.pan27.lag3.human18.hp76.lp9400.rev12.vol-2']},
      {id: 'bass', inst: ['ubass.reg38.lp1780.gate91.pick28.body58.lag9.hp39', 'fingerbass.reg38.lp1950.gate90.pick32.lag9.hp36']},
      {id: 'piano', inst: ['piano.reg64.hp131.pan-28.lag4.gate83.rev18.lp8100.tape12']},
      {id: 'horn', inst: ['flute.reg75.lag11.rev22.dly7.gate89.vib14.pressure53.port28', 'altosax.reg75.vol-1.lag10.rev24.gate87.vib11']},
      {id: 'top', inst: ['trumpet.reg74.vol-4.pan-12.hp162.gate79.rev24.lag3.vib9']},
      {id: 'slide', inst: ['trombone.reg62.vol-4.pan17.hp120.gate83.rev20.lag8.port48']}
    ]
  },
  roles: {drums: 'drums', hands: 'perc', bass: 'bass', piano: 'comp', horn: 'lead', top: 'counter', slide: 'counter2'},
  write(r, p) {
    const minor = p.key.scale === 'min';
    const seventh = minor ? 'sd7' : 'd7';
    const lower = minor ? 'd7' : 'd6';
    const theme = minor ? 'im9,I7b9,iv9,bVII13,bIIImaj9,bVImaj9,ii7b5,V7b9' : 'I69,VI7b9,ii9,V13,IVmaj9,bVII13,iii7,V7b9';
    const bridge = minor ? 'im9,I7b9,iv9,bVII13,im9,bVImaj9,ii7b5,V7b9' : 'I69,VI7b9,ii9,V13,iii7,VI7b9,ii9,V7b9';
    const turn = minor ? pair(r, 'im9,bVII13,bVImaj9,V7b9', 'im9,bVII9,bVI69,V7b9')
      : pair(r, 'I69,VI7b9,ii9,V13', 'I69,VI7b9,ii11,V9');
    const vamp = turn + ',' + turn;
    const octave = pair(r, 5, 1);
    // The bass player holds the same two-clave figure through the
    // responses. Change the pickup with the bell, then recall the first
    // figure when the opening tune returns.
    const verseBass = tumbao(r.fork(31),8), coroBass = tumbao(r.fork(41),8);
    const band = (changes, percussion, figure = 'montuno') => {
      const bars = changes.split(',');
      const bass = bars.length === 4 ? tumbao(r,bars.length)
        : changes === vamp && percussion !== lift ? coroBass : verseBass;
      return {...percussion, bass, piano: piano(bars, p, octave, figure)};
    };

    // A two-bar idea, a different ending, and a return. Leave a whole
    // breath between the head and the two horns that finish its answer.
    const hook = pair(r, '.v078l07d5v1011-3-2.', '..v1023-2q' + lower + '.v0823', 'd5-v0961.' + lower + '2v1053-');
    const rise = minor ? pair(r, 'v090b2-1.d7-v106s3.', 's3-v1065.4ps31.')
      : pair(r, 'v090s1-3.5-v070q3.', 'v1025--3s1-v078d6.');
    const reply = minor ? pair(r, '.141-34.,2-4p5-4d7.', '..41-4d6.,d7-2.4-p5.')
      : pair(r, '.d624-3p2.,d7-21d6-d5.', '..4-2d6.d6,d6-2.1-2.');
    const cadence = minor ? pair(r, '..4.2-d6.,2-4d6sd7-2.', '4-.1d6-2.,.d6sd7p2-4..')
      : pair(r, 'd7-23-d5..,..bd6d7v1032--.', '..d7q23-5.,4-p2.d7.d5.');
    const head = line(hook, rise, reply, minor ? '.d713-2d5.,d6-13-5..' : '..d613-5.,4-2.p1db7..', cadence);
    const answer = line(hook, rise, '.', '.', minor ? '..3-25..,.3-1d5-13' : '..3-25..,.5-3s1-d63', cadence);
    const figures = {
      top: line('.', '.', minor ? '..14-d61.,d7-24-...' : '..d62q4.1.,d7-25-...',
        '.', '.', minor ? '..2.4-..' : '..2.5-..', seventh + '..2..4.'),
      slide: line('.', '.', minor ? '..d61-d41.,d4-d7d6-...' : '..d4d62-d6.,d5-d74-...',
        '.', '.', '..d6.2-..', 'd5..' + seventh + '..2.')
    };
    const call = pair(r, '..v09513v1105-3.', '3-1.q3v1095-.', '.d5v1011-32.5');
    const signal = minor ? '2-.v1044..qd7.' : 's1-.v1043..q5.';
    const sing = minor ? pair(r, '.13-5-3.,2-4.d6sd72.', '..d713-5.,4-d6sd7-.d5.')
      : pair(r, '.d624-32.,d7-2.d6d72.', '..d61v1044-3.,2-d7d6-.d5.');
    const chorus = {
      top: line(call, signal, '.', '.', call, signal, '.', '.'),
      slide: line('..d5' + lower + '1-d5.', minor ? 'd7-.d6..d4.' : 'd6-.s1..3.', '.', '.',
        '.1' + lower + 'd5-.1.', minor ? 'd4-.2..d7.' : 'd3-.d6..s1.', '.', '.'),
      horn: line('.', '.', sing, '.', minor ? '.....d72.' : '.....d63.', sing)
    };

    // The trombone enters first. The trumpet moves across its rests,
    // then both players close together on the three-stroke side of clave.
    const high = line(pair(r, '.d5v1071-3q2.5', '.3v1105-3.2.', '..v1105q35-2.'), minor ? '4..2..d7.' : '5..3..s1.',
      minor ? '.31.5-3.,2..sd7..d5.' : '.42.1-d6.,d7..2..4.',
      '3-.5v1055-..', minor ? '4..2..d7.,.135-3..,4..sd7..2.' : '3..s1..d6.,.d624-1..,2..d7..d5.');
    const low = line(pair(r, 'v108d5.1.d5.d3', 'v0961-d5.1d5.', 'd3.d5v1031-..') + (minor ? 'd7' : 'd5'),
      minor ? 'd7-.d42-d7.,d6.1.d63.d5,d5..4..sd7.' : 'd6-.3s1-d6.,d4.d6.12.d6,d5..d7..2.',
      pair(r, '1-d5.d3-1.', '1.d5qd3.1..'),
      minor ? 'd7.2d7-.d4.,d6.1.3-1.,d5..2..d5.' : 'd6.s1d6-.d3.,d4.d61-2d6.,d5..4..d7.');
    const solo = line(pair(r, '.d5d71235-', '3.1d5' + lower + '15-'),
      minor ? '4-2d7.d5d6d7,13-5.3p1.,2-4d6sd7...' : '5-3s1.d6db71,24-5.4p2.,d7-2d6d5...',
      pair(r, '..d5d7v1061-35', 'd5.' + lower + '123-5'),
      minor ? '54p2.d7-..,..13p5-13,4-2sd7d5...' : '53ps1.d6-..,..d624-12,4-2d7d5...');
    const last = [...turn.split(',').slice(0, 2), 'V7b9', minor ? 'im69' : 'I69'].join(',');
    const tag = {
      ...clave, ...kit('hands', {cgh: '32723265,327..365,3.7..36.,8..6..8.', cgl: '.,...66...,.,.'}),
      bass: 'R1-.5-.n1-,--.5-.n1-,--.5-3..,1..5..1-',
      piano: line('3+5-1+u1.3+5..d5+5', minor ? '.d7+2.2+4-.d7+4.' : '.s1+3.3+5-.d6+s1.',
        seventh + '+4.d5+' + seventh + '.' + seventh + '+4.d5+2.', '1+3..d5+3..1+3+5+9-'),
      horn: line(hook, signal, '4-2.' + seventh + '-d5.', '3..d5..v1091-'),
      top: line('.', signal, '..4.2-..', '1..3..5-'),
      slide: line('1-.d5..1.', minor ? 'd7-.2..d4.' : 'd6-.s1..3.', '..d5.' + seventh + '-..', 'd5..1..1-')
    };
    const form = [
      section('Entrada', 4, turn, {...band(turn, clave, 'verse'), ...kit('hands', {cgh: '.*2,..7..365,32...367', cgl: '.*3,...65...'}),
        horn: line(pair(r, '..3.d51..', '...d51.3.', '....3.1.'), signal, '.', '...d5d6' + seventh + '2-')}, 82),
      section('Cuerpo', 8, theme, {...band(theme, body, 'verse'), horn: head}, 89),
      section('Respuesta', 8, bridge, {...band(bridge, body, 'verse'), ...kit('drums', {r: shell}), horn: answer, ...figures}, 91),
      section('Montuno', 8, vamp, {...band(vamp, lift, 'solo'), 'piano.vol': '0~2'}, 91),
      section('Coro', 8, vamp, {...band(vamp, bell), ...kit('drums', {r: '8,.*7'}), ...chorus}, 96),
      section('Mambo', 8, vamp, {...band(vamp, mambo), top: high, slide: low, 'top.vol': -1, 'slide.vol': -2}, 99),
      section('Conga', 4, turn, {...clave, ...kit('hands', {
        cgh: '3..252.6.5.7.453,4....3.5.7....48,5.6...658.5.6...,4..5.754..5.8...',
        cgl: '..5...6.5.6.....,.6.65.4.6.5.56..,.6..65...6.5.76.,.65.5...65.6.675'}),
        bass: 'R1-.5....,.,...5-...,..5...n1-', piano: 'Vx-.1+2....,.,...2+3-...,..1+3...nx-', 'hands.vol': '-2~1'}, 86),
      section('Pregon', 8, vamp, {...band(vamp, bell, 'verse'), horn: solo, 'horn.dly': 12, 'horn.vol': '-2~0'}, 94),
      // Build the moña by playing the trombone riff under the returning coro.
      section('Metales', 8, vamp, {...band(vamp, mambo), ...chorus, slide: low, 'top.vol': '-4~-1', 'slide.vol': '-3~-1'}, 99),
      section('Vuelta', 8, theme, {...band(theme, bell, 'verse'), horn: head, ...figures}, 96),
      section('Cierre', 4, last, tag, 99)
    ];
    // Four minutes in 4/4 allows one bar per bpm. At a slow requested
    // tempo leave room for the reprise and keep the cadence intact.
    const copies = p.length > 1.15 ? 2 : 1;
    for (const name of ['Vuelta', 'Respuesta', 'Metales', 'Pregon', 'Conga', 'Montuno', 'Mambo', 'Cuerpo']) {
      if (copies * form.reduce((n, s) => n + s.bars, 0) < p.tempo) break;
      form.splice(form.findIndex(s => s.name === name), 1);
    }
    return form;
  }
};

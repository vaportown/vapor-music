// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseTrack, formatTrack} from '../track/parse.mjs';
import {describeBuses} from '../audio/describe.mjs';
import {cloudDefaults, echoDefaults, masterDefaults} from '../audio/fx.mjs';

// Slider steps are whole score units. The first width position keeps
// repeats on the same side. In score text, ping1 has always meant full
// width, so position 1 writes ping0 and the rest write a percentage.
const times = [['2','Half'],['4d','Dotted quarter'],['4','Quarter'],['4t','Quarter triplet'],
  ['8d','Dotted eighth'],['8','Eighth'],['8t','Eighth triplet'],['16d','Dotted sixteenth'],
  ['16','Sixteenth'],['16t','Sixteenth triplet'],['32','Thirty-second']];
const layout = [
  ['space', 'Room', [
    ['decay','Room decay',2,300,'s'], ['pre','Pre-delay',0,240,'ms'], ['size','Room size',5,120],
    ['damp','Damping',0,98], ['mod','Modulation'], ['shim','Shimmer'], ['lo','Low cut',20,2000,'Hz',160],
  ]],
  ['echo', 'Echo', [
    ['time','Echo time'], ['fb','Feedback',0,95,'%'], ['ping','Echo width',1,100,'%'], ['tone','Echo tone'],
    ['wow','Drift'], ['lo','Echo cut',20,2000,'Hz'], ['rev','Echo to room',0,100,'%',25],
  ]],
  ['cloud', 'Grain cloud', [
    ['size','Grain size',15,900,'ms'], ['dens','Density',1], ['scatter','Scatter',0,400],
    ['pitch','Shift',-24,24,'st'], ['mix','Shifted',1,100,'%'], ['fb','Cloud return'],
    ['spread','Spread'], ['rev','Grains to room',0,100,'%',45],
  ]],
  ['master', 'Master', [
    ['glue','Glue'], ['sat','Saturation'], ['air','Air',-12,12,'dB'], ['low','Bass',-12,12,'dB'],
    ['wide','Mix width',0,200,'%'], ['tape','Tape'], ['gain','Input',-24,12,'dB'], ['ceil','Ceiling',-12,0,'dB'],
    ['pump','Kick duck'], ['recover','Recovery',45,1600,'ms'],
  ]],
];

function matches(key, name) {
  return key === name || (key === 'time' && /^\d+[dt]?$/.test(name));
}

export function mixControls(track, tempo = track.tempo) {
  const buses = describeBuses(track);
  const mix = {
    space:buses.space, echo:{...echoDefaults,...buses.echo},
    cloud:{...cloudDefaults,...buses.cloud}, master:{...masterDefaults,...buses.master},
  };
  const controls = [];
  for (const [bus,group,rows] of layout) {
    for (const [key,label,min=0,max=100,unit='',fallback=0] of rows) {
      const override = track[bus].some(p => matches(key,p.name));
      let start = mix[bus][key] ?? fallback;
      if (key === 'ping') start = !start ? 1 : start > 1 ? start : 100;
      if (key === 'mix' && !start) start = 50;
      if (key === 'recover' && !override) start = 720 * 60 / tempo;
      const choices = key === 'time' ? times : null;
      start = choices ? String(start) : Math.min(max,Math.max(min,Math.round(start)));
      controls.push({word:bus+'.'+key, label, group, bus, key, start, min, max, unit, override, choices});
    }
  }
  return controls;
}

// A change removes all earlier instances of the same word, so resetting
// a slider cannot revive an older value. Leave other buses and sends alone.
export function applyBus(text, word, value) {
  const track = parseTrack(text);
  const control = mixControls(track).find(k => k.word === word);
  if (!control) throw new RangeError('Choose a mix control.');
  const {bus,key,choices,min,max} = control;
  if (value === null && !control.override) return text;
  const params = track[bus].filter(p => !matches(key,p.name));
  if (value !== null) {
    if (choices) {
      if (!choices.some(([v]) => v === value)) throw new RangeError('Choose an echo time.');
      params.unshift({name:value,args:[]});
    } else {
      if (!Number.isInteger(value) || value < min || value > max)
        throw new RangeError('Use whole steps in the range shown for this control.');
      if (key === 'ping' && value === 1) value = 0;
      params.push({name:key,args:[String(value)]});
    }
  }
  track[bus] = params;
  return formatTrack(track);
}

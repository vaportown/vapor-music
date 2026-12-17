// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {midiHz} from '../audio/dsp.mjs';
import {patches, renderNote} from '../audio/patches.mjs';

const rate = 24000;
function play(id, pitch, overrides={}) {
  return renderNote({...patches[id],...overrides}, {
    pitch, hz:midiHz(pitch), dur:1.6, vel:.74, seed:5712+pitch*383
  },rate);
}
function energy(x, from, length) {
  let total=0;
  for(let j=from; j<from+length; j++) total+=x[j]**2;
  return total/length;
}

// The fundamental can carry a high note. Across a lower register the
// other partials must share the load. Use a Hann window over whole cycles.
function root(x, hz) {
  const n = Math.round(rate * Math.max(10,Math.round(hz*.12))/hz);
  let a=0,b=0,total=0;
  for(let j=0; j<n; j++) {
    const w=1-Math.cos(2*Math.PI*j/n);
    const y=x[Math.floor(rate*.5)+j];
    const angle=2*Math.PI*j*hz/rate;
    a+=y*w*Math.cos(angle);
    b+=y*w*Math.sin(angle);
    total+=y*y*w;
  }
  return (a*a+b*b)*2/(n*total);
}
const sorted = a => a.slice().sort((x,y)=>x-y);
const median = a => sorted(a)[Math.floor(a.length/2)];

test('a sustained lower string speaks through the body above the fundamental', () => {
  for(const [id,base] of [['violin',55],['viola',48],['cello',41]]) {
    const share = Array.from({length:8}, (_,i)=>{
      const n=base+2*i;
      return root(play(id,n,{vib:0,drift:0}),midiHz(n));
    });
    assert.ok(median(share)<.58, id + ' median fundamental ' + median(share));
  }
});

test('slow changes of bow speed shape a long note after the initial attack', () => {
  for(const id of ['violin','viola','cello','erhu']) {
    const x=play(id,62);
    const levels=sorted(Array.from({length:55},(_,i)=>energy(x,rate*.28+i*480,960)));
    const excursion=10*Math.log10(levels[49]/levels[5]);
    assert.ok(excursion>1.2 && excursion<12,id+' dB range '+excursion);
  }
});

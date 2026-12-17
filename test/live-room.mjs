// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import {createLivePlayer} from 'vapor-music/live';
import {liveRenderer} from '../audio/live-render.mjs';
import {performanceFor} from '../check.mjs';

const rate=44100;
const score='v19.Courtyard/tempo=120/human=0/auto=off/bass:sub/lead:sine/A=chords:C,G,Am,F;bass:C3,G2,A2,F2;lead:E4G4A4G4,D4G4A4B4,C5B4A4G4,A4G4F4E4';
const changed=score.replace('C5B4A4G4','E5D5C5B4');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1/rate,[a,b].join(' vs '));

function levelAt(param,time) {
  let at=0, value=param.initial;
  for(const [end,target,linear] of param.changes){
    if(end>time) return linear ? value+(target-value)*(time-at)/(end-at) : value;
    at=end;
    value=target;
  }
  return value;
}

// Control the worker, audio device, and completion callbacks independently.
// No wall-clock sleeps. A queued slice can arrive after stop or cancellation.
function room({loop=false,actual=false,setup}={}) {
  const turns=[], sources=[], workers=[], errors=[], ticks=[];
  const node=()=>({connect(to){this.to=to;},disconnect(){this.to=null;}});
  const context=Object.assign(new EventTarget(),{
    currentTime:0,state:'running',destination:{},
    createBuffer(channels,length){return {length,getChannelData(){return new Float32Array(length);}};},
    createGain(){
      return {...node(),gain:{
        changes:[],initial:1,
        get value(){return levelAt(this,context.currentTime);},
        set value(v){this.initial=v;},
        cancelScheduledValues(at){this.changes=this.changes.filter(([t])=>t<at);},
        setTargetAtTime(v,t){this.changes.push([t,v]);},
        setValueAtTime(v,t){this.changes.push([t,v]);},
        linearRampToValueAtTime(v,t){this.changes.push([t,v,true]);}
      }};
    },
    createBufferSource(){
      const n={...node(),start(t){this.when=t;},stop(at){this.stopped=true;this.stopAt=at;}};
      sources.push(n);
      return n;
    },
    change(state){this.state=state;this.dispatchEvent(new Event('statechange'));},
  });
  function createWorker(){
    const w=Object.assign(new EventTarget(),{
      send(data){
        this.dispatchEvent(new MessageEvent('message',{data}));
        this.onmessage?.({data});
      },
      chunk(at,length=1){
        const data=new Float32Array(Math.round(length*rate));
        this.send({type:'chunk',id:this.id,at,left:data,right:data,levels:[]});
      },
      terminate(){this.closed=true;}
    });
    workers.push(w);
    const receive=actual ? liveRenderer(m=>w.send(m),t=>turns.push(t)) : m=>{
      if (m.type==='prepare') {
        try{
          const song=performanceFor(m.text),starts=[];
          for(const s of song.sections)for(let i=0;i<s.bars;i++) starts.push(s.start+(s.end-s.start)*i/s.bars);
          w.send({type:'prepared',seconds:song.seconds,starts});
        }catch(error){w.send({type:'invalid',message:error.message});}
      } else if(m.type==='load'){
        w.id=m.id;
        w.chunk(Math.round(m.from*rate)/rate,1);
      }
    };
    w.postMessage=m=>turns.push(()=>{if(!w.closed)receive(m);});
    return w;
  }
  const options={context,loop,createWorker,onError:e=>errors.push(e),onTick:t=>ticks.push(t)};
  setup?.(options);
  const player=createLivePlayer(options);
  async function flush(){
    await Promise.resolve();
    while(turns.length)turns.shift()();
    await Promise.resolve();
  }
  function advance(t,callback=true){
    context.currentTime=t;
    if (callback) for(const s of sources)
      if(!s.stopped && s.onended && s.when<=t) s.onended();
  }
  async function begin(){
    const playing=player.play(score);
    assert.equal(player.state,'preparing');
    assert.equal(player.playing,false);
    await flush();
    assert.equal(player.score,null);
    const when=sources.find(n=>n.onended).when;
    advance(when+.01);
    assert.equal((await playing).revision,1);
    assert.equal(player.state,'playing');
    return when;
  }
  return {context,createWorker,player,sources,workers,errors,ticks,flush,advance,begin,turns};
}

export {room, levelAt, score, changed, near};

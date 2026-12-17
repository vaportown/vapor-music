// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {librarySlot} from '../compose/set.mjs';
import {deckSlider,entryControls} from '../studio/dj-entry.mjs';
import {grooveFor} from '../compose/groove.mjs';
import {markHere, withMark} from '../studio/dj-feedback.mjs';
import {setPlayer} from '../studio/dj-player.mjs';

test('a parked Studio deck renders a short window and grows it only for a mix', async t => {
  const prior = globalThis.self;
  t.after(() => prior === undefined ? delete globalThis.self : (globalThis.self = prior));
  const queue = [], messages = [];
  globalThis.self = {postMessage: data => messages.push([data.type, data.at])};
  await import('../studio/dj-worker.mjs');
  t.mock.method(globalThis, 'setTimeout', fn => queue.push(fn));
  const send = data => {
    self.onmessage({data});
    while (queue.length) queue.shift()();
    return messages.at(-1);
  };
  const text = 'v19.Test/tempo=120/drums:k808/A=drums.k:x;bars:32';
  assert.deepEqual(send({type:'load',id:1,text}), ['chunk',6]);
  assert.deepEqual(send({type:'clock',time:1,prebuffer:12}), ['chunk',13]);
  assert.deepEqual(send({type:'clock',time:3}), ['chunk',13]);
  assert.deepEqual(send({type:'clock',time:8}), ['chunk',14]);
});

function fixture(score=librarySlot('club').score, onClock = () => {}){
  const transfers=[],faults=[],changes=[];
  let events,desk;
  const player={
    playing:false, time:0,
    load(text,time=0){this.time=time;this.text=text;this.ended=false;},
    volume(){},
    seek(time){this.time=time;},
    play(){this.playing=true;},
    pause(){this.playing=false;this.cancelTransition();},
    transition(text,plan,options){
      const reply=Promise.withResolvers();
      this.transitionState={phase:'preparing',text,plan};
      transfers.push({text,plan,options, ...reply});
      return reply.promise;
    },
    cancelTransition(){this.transitionState=null;},
    dispose(){this.closed=true;},
  };
  desk=setPlayer({
    score,create:callbacks=>{events=callbacks;return player;},
    notify:m=>faults.push(m),
    change(){if (desk) changes.push({playing:desk.playing,pending:desk.pending});},
    clock(){if (desk) onClock(desk);},
  });
  const advance=async(i,status='complete')=>{
    const transition=transfers[i];
    if (player.transitionState?.text===transition.text) player.transitionState=null;
    transition.resolve({status,plan:transition.plan});
    await transition.promise;
  };
  return {desk,player,transfers,faults,advance,events,changes};
}

test('a seek belongs to the track under the pointer when the drag began',async()=>{
  const {desk,player,advance}=fixture();
  const input={}, commits=[], previews=[];
  const drag=deckSlider(input,()=>desk.current,{
    preview:value=>previews.push(value),
    commit:value=>{commits.push(value);desk.seek(value);},
    restore:()=>{input.value=desk.time;},
  });
  const move=value=>{input.value=value;input.oninput();};
  desk.pin('jazz');
  await desk.toggle();
  desk.mix();
  input.onpointerdown();
  move(11);
  assert.equal(drag.active(),true);
  assert.equal(desk.time,0);
  player.time=.75;
  await advance(0);
  assert.equal(desk.current.style,'jazz');
  assert.equal(drag.active(),false);
  move(13);
  input.onpointerup();
  input.onchange();
  assert.deepEqual(previews,[11]);
  assert.deepEqual(commits,[]);
  assert.equal(input.value,.75);
  assert.equal(desk.time,.75);
  move(14);
  input.onchange();
  assert.equal(desk.time,14);
  desk.dispose();
});

test('a disabled slider ignores continued pointer motion after blur and accepts a fresh key',()=>{
  const {desk}=fixture();
  desk.pin('jazz');
  const input={};
  deckSlider(input,()=>desk.current,{
    preview(){},commit:value=>desk.seek(value),restore:()=>{input.value=desk.time;},
  });
  input.onpointerdown();
  input.value=8;
  input.oninput();
  input.disabled=true;
  input.onblur();
  desk.mix();
  input.disabled=false;
  input.value=11;
  input.oninput();
  input.onpointerup();
  input.onchange();
  assert.equal(desk.time,0);
  assert.equal(input.value,0);
  input.onpointerdown();
  input.onpointercancel();
  input.onkeydown({key:'ArrowRight'});
  input.value=2;
  input.oninput();
  input.onchange();
  assert.equal(desk.time,2);
  desk.dispose();
});

test('an open entry or mix menu cannot pin a different track after a queue revision',t=>{
  const {desk}=fixture();
  t.after(()=>desk.dispose());
  class Option {
    constructor(text,value){Object.assign(this,{text,value,dataset:{}});}
  }
  for (const [key,value] of Object.entries({Option,devicePixelRatio:1})) {
    const old=globalThis[key];
    globalThis[key]=value;
    t.after(()=>{if (old===undefined) delete globalThis[key]; else globalThis[key]=old;});
  }
  const menu=()=>({
    options:[], add(o){this.options.push(o);},
    querySelector(){return null;}, replaceChildren(...options){this.options=options;},
  });
  const Entry=menu(),Method=menu();
  const nodes={Entry,Method,Bar:{setAttribute(){}},IncomingNotes:{clientWidth:0,clientHeight:0}};
  const controls=entryControls({
    el:id=>nodes[id]??{style:{}},select:settings=>desk.setCue(settings),
    restore:()=>controls.update(desk),
  });
  desk.auto(false);
  desk.pin('jazz');
  controls.update(desk);
  for (const [input,value,style,key] of [[Entry,'2','dub','bar'],[Method,'cut','disco','mix']]) {
    input.onpointerdown?.();
    desk.pin(style);
    controls.update(desk);
    const next=desk.queue[0];
    input.value=value;
    input.onchange();
    assert.equal(desk.queue[0],next);
    input.onkeydown?.({key:'ArrowDown'});
    input.value=value;
    input.onchange();
    assert.equal(String(desk.queue[0][key]),value);
    controls.update(desk);
  }
  Method.onpointerdown?.();
  for (let i=desk.queue.length;i>0;i--) desk.skip(0);
  controls.update(desk);
  Method.onchange();
  assert.equal(desk.queue.length,0);
});

test('an incoming cue survives a queue edit only for the same track',()=>{
  const {desk}=fixture();
  desk.auto(false);
  desk.pin('jazz');
  const input={};
  deckSlider(input,()=>desk.queue[0],{
    preview(){},commit:bar=>desk.setCue({bar}),restore:()=>{input.value=desk.queue[0].bar;},
  });
  for (const cancel of ['onpointercancel','onblur']) {
    input.onpointerdown();
    input.value=2;
    input.oninput();
    input[cancel]();
    input.onchange();
    assert.equal(desk.queue[0].bar,undefined);
  }
  input.onpointerdown();
  input.value=2;
  input.oninput();
  desk.pin('dub');
  input.onpointerup();
  input.onchange();
  assert.equal(desk.queue[0].bar,undefined);
  input.onpointerdown();
  input.value=3;
  input.oninput();
  desk.skip(1);
  input.onchange();
  input.onpointerup();
  assert.equal(desk.queue[0].bar,3);
  desk.dispose();
});

test('Cue next uses the automatic entrance shown to the listener and the agent', () => {
  const {desk}=fixture(librarySlot('minimal').score);
  desk.auto(false);
  desk.pin('bossa');
  const {inBar}=desk.clockState().transition;
  assert.ok(inBar>1);
  const at=desk.cue.incomingAt;
  desk.mix();
  assert.equal(desk.clockState().bar,inBar);
  assert.equal(desk.time,at);
  assert.deepEqual(desk.history,[]);
  desk.dispose();
});

test('an original can open with rests even after the outgoing track has ended', () => {
  const {desk,player}=fixture();
  desk.auto(false);
  player.ended=true;
  player.time=desk.performance.seconds+.8;
  const score='v19.Late/tempo=96/human=0/p:piano/A=chords:C;bars:6;p:.,.,.,.,C4D4E4G4,E4D4C4D4';
  desk.replace([{style:null,source:'agent',score}]);
  assert.equal(desk.cue,undefined);
  desk.mix();
  assert.equal(desk.clockState().bar,5);
  assert.equal(desk.time,10);
  desk.dispose();
});

test('Played ignores unheard cues, paused seeks, and starts cancelled before the first frame',async()=>{
  const {desk,player}=fixture();
  desk.auto(false);
  desk.replace(['jazz','dub','garage','funk'].map(style=>librarySlot(style,'agent')));
  desk.setCue({bar:3});
  desk.mix();
  assert.ok(desk.time>0);
  assert.deepEqual(desk.history,[]);
  desk.seek(17);
  await desk.toggle();
  await desk.toggle();
  desk.mix();
  assert.deepEqual(desk.history,[]);
  await desk.toggle();
  player.time=.08;
  await desk.toggle();
  desk.seek(0);
  desk.mix();
  desk.mix();
  assert.deepEqual(desk.history.map(item=>item.style),['dub']);
  desk.dispose();
});

test('silent cueing and playing through tracks keep the same recent choices out of Auto fill',async()=>{
  const silent=fixture(), live=fixture();
  for (let i=0;i<10;i++) {
    await live.desk.toggle();
    live.player.time+=1;
    await live.desk.toggle();
    silent.desk.mix();
    live.desk.mix();
    assert.deepEqual(silent.desk.queue.map(t=>t.style),live.desk.queue.map(t=>t.style));
  }
  assert.equal(silent.desk.history.length,0);
  assert.equal(live.desk.history.length,10);
  silent.desk.dispose();
  live.desk.dispose();
});

test('Pin and Cue next publish new queue snapshots even without auto fill',()=>{
  const {desk}=fixture();
  desk.auto(false);
  desk.replace([librarySlot('jazz','agent'),librarySlot('dub','agent')]);
  const first=desk.queue;
  desk.move(1);
  const pinned=desk.queue;
  assert.deepEqual(first.map(t=>t.style),['jazz','dub']);
  assert.deepEqual(pinned.map(t=>[t.style,t.source]),[['dub','manual'],['jazz','agent']]);
  desk.mix();
  assert.equal(desk.current.style,'dub');
  assert.equal(pinned.length,2);
  const last=desk.queue;
  assert.deepEqual(last.map(t=>t.style),['jazz']);
  desk.mix();
  assert.equal(last.length,1);
  assert.deepEqual(desk.queue,[]);
  assert.equal(desk.cue,undefined);
  desk.dispose();
});

// A suspended device can wake after a queue edit or a second gesture.
// The deck retires pending play calls when pause or dispose runs.
function suspended(){
  const stage=fixture();
  const {player}=stage;
  const wake=Promise.withResolvers();
  let request=0;
  player.play=async()=>{
    const id=++request;
    await wake.promise;
    if (id===request && !player.closed) player.playing=true;
  };
  const pause=player.pause.bind(player);
  player.pause=()=>{request++;pause();};
  return {...stage,wake};
}

test('a queue change while Play is starting keeps the request and updates the controls',async()=>{
  const {desk,wake,changes}=suspended();
  const start=desk.toggle();
  assert.deepEqual(changes.at(-1),{playing:false,pending:true});
  desk.pin('jazz');
  assert.equal(desk.pending,true);
  wake.resolve();
  await start;
  assert.equal(desk.playing,true);
  assert.deepEqual(changes.at(-1),{playing:true,pending:false});
  desk.dispose();
});

test('cancel, cue, interruption, and close retire a pending start',async()=>{
  for (const action of ['cancel','cue','interrupt','close']) {
    const {desk,events,wake}=suspended();
    desk.pin('jazz');
    const start=desk.toggle();
    let cancel;
    if (action==='cancel') cancel=desk.toggle();
    if (action==='cue') desk.mix();
    if (action==='interrupt') events.onInterrupt('interrupted');
    if (action==='close') desk.dispose();
    wake.resolve();
    await Promise.all([start,cancel]);
    assert.equal(desk.playing,false,action);
    assert.equal(desk.pending,false,action);
    assert.equal(desk.current.style,action==='cue'?'jazz':'club',action);
    desk.dispose();
  }
});

test('an old device error cannot overwrite a successful retry',async()=>{
  const {desk,player,wake,faults}=suspended();
  const first=desk.toggle();
  const cancel=desk.toggle();
  player.play=()=>{player.playing=true;};
  await desk.toggle();
  wake.reject(new Error('old start'));
  await Promise.all([first,cancel]);
  assert.equal(desk.playing,true);
  assert.deepEqual(faults,[]);
  desk.dispose();
});

test('replace a queued track, ignore its late completion and keep a mixing track', async()=>{
  const {desk,transfers,player,advance}=fixture();
  desk.pin('techno');
  await desk.toggle();
  desk.mix();
  assert.equal(transfers.length,1);
  desk.pin('garage');
  await advance(0);
  assert.equal(desk.current.style,'club');
  assert.equal(desk.queue[0].style,'garage');
  desk.mix();
  assert.equal(transfers.length,2);
  player.transitionState.phase='mixing';
  assert.throws(()=>desk.skip(0),/mix/);
  desk.pin('synthwave');
  desk.replace([librarySlot('jazz','agent')]);
  assert.deepEqual(desk.queue.map(t=>t.style),['garage','synthwave','techno','jazz']);
  await advance(1);
  assert.equal(desk.current.style,'garage');
  assert.equal(desk.queue[0].style,'synthwave');
  assert.equal(desk.history.at(-1).style,'club');
  desk.dispose();
  assert.equal(player.closed,true);
});

test('near the end an automatic transition arms once and a paused set keeps the upcoming track', async()=>{
  const {desk,player,events,transfers,advance}=fixture();
  desk.pin('jazz');
  await desk.toggle();
  assert.equal(transfers.length,0);
  player.time=desk.performance.seconds-13;
  events.onTick(player.time);
  events.onTick(player.time);
  assert.equal(transfers.length,1);
  assert.equal(transfers[0].options.origin,'auto');
  await desk.toggle();
  await advance(0,'cancelled');
  assert.equal(desk.queue[0].style,'jazz');
  assert.equal(desk.playing,false);
  await desk.toggle();
  assert.equal(transfers.length,2);
  await advance(1);
  assert.equal(desk.current.style,'jazz');
  assert.ok(desk.queue.length>=2);
  desk.dispose();
});

test('a veto survives a revision, and an interrupt or close cannot advance the set', async()=>{
  const {desk,player,events,transfers,advance}=fixture();
  desk.pin('jazz');
  desk.skip(0);
  desk.replace([librarySlot('jazz','agent'),librarySlot('dub','agent')]);
  assert.equal(desk.queue[0].style,'dub');
  await desk.toggle();
  desk.mix();
  player.playing=false;
  events.onInterrupt('interrupted');
  await advance(0);
  assert.equal(desk.current.style,'club');
  assert.equal(desk.queue[0].style,'dub');
  await desk.toggle();
  desk.mix();
  desk.dispose();
  await advance(transfers.length-1);
  assert.equal(desk.current.style,'club');
});

test('a failed incoming worker does not take the on-air deck or leave a retry loop', async()=>{
  const {desk,player,events,transfers,advance,faults}=fixture();
  desk.pin('dub');
  await desk.toggle();
  desk.mix();
  await advance(0,'failed');
  player.time=desk.performance.seconds-6;
  events.onTick(player.time);
  assert.equal(transfers.length,1);
  assert.equal(desk.current.style,'club');
  assert.ok(faults.length);
  desk.skip(0);
  assert.equal(transfers.length,2);
  desk.dispose();
});

test('an ended deck may report its tail while the next track changes or playback is paused',async()=>{
  const {desk,player,events,transfers}=fixture();
  desk.auto(false);
  await desk.toggle();
  player.time=desk.performance.seconds+.8;
  player.playing=false;
  player.ended=true;
  events.onEnd();
  desk.pin('jazz');
  assert.equal(desk.cue,undefined);
  assert.equal(transfers.length,0);
  desk.mix();
  assert.equal(desk.current.style,'jazz');
  assert.equal(player.time,0);
  desk.dispose();
});

test('Mix next during the room tail starts a short handoff from the live clock',async()=>{
  const {desk,player,transfers,advance}=fixture();
  desk.auto(false);
  await desk.toggle();
  player.time=desk.performance.seconds+.8;
  desk.pin('jazz');
  assert.equal(desk.cue,undefined);
  assert.equal(transfers.length,0);
  desk.mix();
  assert.equal(transfers.length,1);
  const {plan,options}=transfers[0];
  assert.equal(options.origin,'explicit');
  assert.equal(plan.strategy,'cut');
  assert.ok(plan.at>player.time && plan.at<=player.time+.25);
  const {clock}=desk.snapshot(1);
  assert.equal(clock.transition.outBar,clock.bars);
  assert.ok(plan.duration>0 && plan.duration<=.12);
  assert.ok(plan.incomingAt>=0 && plan.incomingAt<desk.candidate.seconds);
  await advance(0);
  assert.equal(desk.current.style,'jazz');
  assert.equal(desk.playing,true);
  desk.dispose();
});

test('an incoming deck that ended before the handoff settled can advance the queue once',async()=>{
  const {desk,player,events,advance}=fixture();
  desk.auto(false);
  desk.replace([librarySlot('jazz','agent'),librarySlot('dub','agent')]);
  await desk.toggle();
  desk.mix();
  // A delayed tab can receive both audio markers before the player
  // gets to handle the completed transition.
  player.time=desk.candidate.seconds+4;
  player.playing=false;
  player.ended=true;
  events.onEnd();
  assert.equal(desk.current.style,'club');
  await advance(0);
  assert.deepEqual(desk.history.map(t=>t.style),['club','jazz']);
  assert.equal(desk.current.style,'dub');
  assert.equal(player.text,desk.current.score);
  assert.equal(desk.time,0);
  assert.equal(desk.playing,true);
  assert.deepEqual(desk.queue,[]);
  desk.dispose();
});

test('a cancel callback from a runout guard cannot take the next deck during a pause',async()=>{
  const {desk,player,events}=fixture();
  desk.pin('jazz');
  await desk.toggle();
  desk.mix();
  player.cancelTransition=()=>{
    if (player.transitionState) {
      player.transitionState=null;
      player.ended=true;
      events.onEnd();
    }
  };
  await desk.toggle();
  assert.equal(desk.current.style,'club');
  assert.equal(desk.queue[0].style,'jazz');
  assert.equal(player.playing,false);
  desk.dispose();
});

test('Pause lets the deck read the audible guard position before it retires the cue',async()=>{
  const {desk,player,events,advance,faults}=fixture();
  desk.pin('jazz');
  await desk.toggle();
  desk.mix();
  const heard=desk.performance.seconds-1.25;
  const paused=Promise.withResolvers();
  player.cancelTransition=()=>{
    if (!player.transitionState) return;
    player.transitionState=null;
    player.time=desk.performance.seconds;
    events.onEnd();
  };
  player.pause=async()=>{
    const position=player.transitionState ? heard : player.time;
    player.playing=false;
    player.cancelTransition();
    await paused.promise;
    player.time=position;
  };
  const stop=desk.toggle();
  await advance(0,'cancelled');
  paused.resolve();
  await stop;
  assert.equal(desk.time,heard);
  assert.equal(desk.playing,false);
  assert.equal(desk.queue[0].style,'jazz');
  assert.deepEqual(faults,[]);
  desk.dispose();
});

test('changing the agent direction respects a set with Auto fill off', t=>{
  const {desk}=fixture();
  t.after(()=>desk.dispose());
  desk.auto(false);
  desk.direct('lift');
  assert.equal(desk.automatic,false);
  assert.deepEqual(desk.queue,[]);
  desk.replace([librarySlot('garage','agent')]);
  desk.pin('jazz');
  desk.direct('ease');
  const deck=desk.snapshot(1);
  assert.equal(deck.arc,'ease');
  assert.deepEqual(deck.queue,['jazz','garage']);
  assert.deepEqual(deck.pinned,['jazz']);
  desk.auto(true);
  assert.equal(desk.queue.length,3);
  assert.equal(desk.queue[2].source,'local');
});

test('changing direction replaces auto fill and keeps an agent set and the armed cue', async()=>{
  const {desk,player,transfers}=fixture();
  desk.replace([librarySlot('jazz','agent'),librarySlot('tango','agent')]);
  await desk.toggle();
  player.time=2;
  desk.mix();
  const cue=desk.cue;
  desk.replace([librarySlot('jazz','agent'),librarySlot('blues','agent')]);
  desk.move(0);
  desk.direct('ease');
  assert.equal(transfers.length,1);
  assert.deepEqual(desk.queue.slice(0,2).map(x=>x.style),['jazz','blues']);
  assert.equal(desk.queue[0].source,'manual');
  assert.ok(desk.armed);
  assert.equal(desk.cue,cue);
  desk.dispose();
});

test('Mix next commits its target across agent revisions until the listener intervenes',async()=>{
  const {desk,player,transfers}=fixture();
  desk.replace([librarySlot('jazz','agent')]);
  await desk.toggle();
  desk.mix();
  desk.replace([librarySlot('blues','agent')]);
  assert.equal(desk.queue[0].style,'jazz');
  assert.equal(transfers.length,1);
  desk.pin('dub');
  assert.equal(desk.queue[0].style,'dub');
  assert.equal(transfers.length,2);
  assert.equal(transfers[1].options.replace,true);
  assert.equal(player.transitionState.text,librarySlot('dub').score);
  desk.dispose();
});

test('a mix that starts during replanning keeps its deck, queue, and completion',async()=>{
  for (const edit of ['skip','pin','replace','mix']) {
    const {desk,player,advance,transfers,faults}=fixture();
    desk.auto(false);
    desk.replace([librarySlot('jazz','agent'),librarySlot('dub','agent')]);
    player.time=desk.performance.seconds-6;
    await desk.toggle();
    assert.equal(transfers.length,1);
    const queue=desk.queue;
    player.transitionState.phase='scheduled';
    player.transitionProgress={startsIn:.005};
    player.transition=()=>{
      // The gain automation has begun, but the marker is waiting for JS.
      player.transitionProgress.startsIn=0;
      return Promise.resolve({status:'failed',message:'A transition is already active'});
    };
    assert.throws(()=>{
      if (edit==='skip') desk.skip(0);
      if (edit==='pin') desk.pin('techno');
      if (edit==='replace') desk.replace([librarySlot('blues','agent')]);
      if (edit==='mix') desk.mix();
    },/mix/,edit);
    assert.equal(desk.queue,queue,edit);
    assert.deepEqual(desk.snapshot(1).skipped,[],edit);
    player.time=0;
    await advance(0);
    assert.equal(desk.current.style,'jazz',edit);
    assert.equal(desk.queue[0].style,'dub',edit);
    assert.deepEqual(faults,[],edit);
    desk.dispose();
  }
});

test('a seek out of a runout loop keeps playback intent, while Pause stays paused',async()=>{
  for (const action of ['seek','pin','mix','pause']) {
    const {desk,player,events,transfers}=fixture();
    desk.pin('jazz');
    await desk.toggle();
    desk.mix();
    player.time=desk.performance.seconds-.5;
    player.snapshotState=()=>({guardActive:true,outState:'ended'});
    player.cancelTransition=()=>{
      if (player.transitionState) {
        player.transitionState=null;
        player.playing=false;
        player.ended=true;
        events.onEnd();
      }
    };
    if (action==='seek') { desk.seek(1); assert.equal(player.time,1); }
    if (action==='pin') { desk.pin('dub'); assert.equal(transfers.at(-1).options.replace,true); }
    if (action==='mix') desk.mix();
    if (action==='pause') await desk.toggle();
    assert.equal(desk.playing,action!=='pause',action);
    desk.dispose();
  }
});

test('the reviewed brief follows the current key and tempo without transmitting the score',()=>{
  const {desk}=fixture(librarySlot('classical').score);
  const minore=desk.performance.sections.find(s=>s.name==='Minore');
  desk.seek(minore.start+.5);
  const brief=desk.brief('review','Keep the melody');
  assert.equal(brief.onAir.tempo,minore.tempo);
  assert.equal(brief.onAir.key,'Dm');
  assert.ok(!JSON.stringify(brief).includes(desk.current.score));
  desk.dispose();
});

test('a new pin replans automatic followers without altering human or agent choices',()=>{
  const {desk}=fixture(librarySlot('classical').score);
  desk.pin('garage');
  assert.equal(desk.queue.length,3);
  assert.equal(desk.queue[0].source,'manual');
  assert.ok(['techno','club','disco','dnb','footwork'].includes(desk.queue[1].style));
  desk.replace([librarySlot('folk','agent')]);
  desk.pin('dub');
  assert.deepEqual(desk.queue.map(t=>t.style),['dub','garage','folk']);
  desk.dispose();
});

test('an entry chosen on the next deck pins that cue through feedback, pause, and transfer',async()=>{
  const {desk,transfers,player}=fixture();
  desk.pin('techno');
  const original=desk.queue;
  assert.throws(()=>desk.setCue({bar:9999}),/bar/);
  assert.equal(desk.queue,original);
  desk.setCue({bar:9,mix:'cut'});
  desk.replace([librarySlot('funk','agent')]);
  assert.equal(desk.cue.incomingAt,8*240/132);
  assert.equal(desk.cue.strategy,'cut');
  await desk.toggle();
  desk.mix();
  desk.setCue({bar:5,mix:'echo'});
  assert.equal(transfers.length,2);
  assert.equal(transfers[1].options.replace,true);
  assert.equal(transfers[1].plan.incomingAt,4*240/132);
  assert.equal(transfers[1].plan.strategy,'echo');
  player.transitionState.phase='mixing';
  assert.throws(()=>desk.setCue({bar:1}),/mix/);
  await desk.toggle();
  desk.mix();
  assert.equal(desk.current.style,'techno');
  assert.equal(desk.time,4*240/132);
  assert.equal(desk.queue[0].style,'funk');
  desk.dispose();
});

test('the DJ clock follows the audible bar, tempo, key, and mix points without disclosing a score', async () => {
  const score = 'v19.Secret/tempo=120/human=0/lead:flute/SecretRoom=chords:C,F;lead:C4,G4' +
    '/Upstairs=key:Dm;tempo:90;bars.meter:7.8;chords:Dm,Gm;lead:F4,D4';
  const {desk} = fixture(score);
  desk.pin('techno');
  desk.setCue({bar:9,mix:'cut'});
  const first = desk.snapshot(0);
  assert.deepEqual(first.clock,{track:1,bar:1,bars:4,tempo:120,key:'C',meter:[4,4],
    state:'paused',transition:{mix:'cut',outBar:4,inBar:9}});
  desk.seek(4.2);
  await desk.toggle();
  const {clock} = desk.snapshot(1);
  assert.equal(clock.state,'playing');
  assert.equal(clock.tempo,90);
  assert.equal(clock.key,'Dm');
  assert.equal(clock.bar,3);
  assert.deepEqual(clock.meter,[7,8]);
  assert.doesNotMatch(JSON.stringify(desk.snapshot(1)),/Secret|Upstairs|lead|flute|v19/);
  await desk.toggle();
  desk.mix();
  const {clock:after} = desk.snapshot(1);
  assert.equal(after.track,2);
  assert.equal(after.bar,9);
  assert.equal(after.state,'paused');
  desk.dispose();
});

test('a bar change during an automatic cue replacement publishes only the accepted queue', async t => {
  const frames=[];
  const {desk,player,events}=fixture(undefined,d=>frames.push(d.snapshot(2)));
  t.after(()=>desk.dispose());
  desk.auto(false);
  desk.replace([librarySlot('garage','agent')]);
  player.time=desk.performance.seconds-7;
  await desk.toggle();
  const start=player.transition.bind(player);
  player.transition=(...args)=>{
    const old=player.transitionState;
    player.transitionState=null;
    events.onTransition({...old,phase:'cancelled',replaced:true});
    const result=start(...args);
    events.onTransition(player.transitionState);
    return result;
  };
  frames.length=0;
  // The sound clock crossed the bar before the next timer tick.
  player.time=desk.performance.seconds-4;
  desk.replace([librarySlot('jazz','agent'),librarySlot('blues','agent')]);
  events.onTransition({...player.transitionState,phase:'scheduled'});
  assert.ok(frames.length);
  for (const frame of frames) assert.deepEqual(frame.queue,['jazz','blues']);
});

test('a completed transition never publishes the new playhead under the outgoing title', async () => {
  const frames = [];
  const {desk,player,events,transfers} = fixture(undefined,d => frames.push(d.snapshot(0)));
  desk.pin('techno');
  await desk.toggle();
  player.time = 35;
  desk.mix();
  player.transitionState.phase = 'mixing';
  events.onTransition(player.transitionState);
  const count = frames.length;
  assert.equal(frames.at(-1).clock.state,'mixing');
  // The audio player emits completion on its own stack. The promise
  // handler advances the queue in the following microtask.
  player.time = 0;
  player.transitionState = null;
  transfers[0].resolve({status:'complete'});
  events.onTransition({phase:'complete'});
  assert.equal(frames.length,count);
  await transfers[0].promise;
  events.onTick(0);
  assert.equal(frames.at(-1).playing,'techno');
  assert.equal(frames.at(-1).clock.track,2);
  assert.equal(frames.at(-1).clock.bar,1);
  desk.dispose();
});

for (const action of ['pause', 'interruption']) {
  test('a delayed handoff before ' + action + ' keeps the new track and advances history once', async (t) => {
    const {desk, player, events, transfers} = fixture();
    t.after(() => desk.dispose());
    desk.pin('jazz');
    await desk.toggle();
    desk.mix();
    const first = transfers[0];
    player.pause = () => {
      player.playing = false;
      player.transitionState = null;
      player.text = first.text;
      player.time = .75;
      events.onTransition({phase: 'complete', text: first.text, plan: first.plan});
      first.resolve({status: 'complete', plan: first.plan});
    };
    if (action === 'pause') await desk.toggle();
    else {
      player.pause();
      events.onInterrupt('interrupted');
      await first.promise;
    }
    assert.equal(desk.current.style, 'jazz');
    assert.deepEqual(desk.history.map(item => item.style), ['club']);
    assert.equal(desk.playing, false);
    assert.equal(desk.time, .75);
    await desk.toggle();
    assert.equal(desk.current.style, 'jazz');
    assert.equal(desk.history.length, 1);
    assert.equal(desk.playing, true);
  });
}

test('a mark guides future fills and the reviewed example without changing the active queue', async()=>{
  const {desk,player,transfers}=fixture();
  desk.pin('garage');
  const before=desk.queue;
  const marks=[{track:1,bar:1,style:'club',preference:'less'}];
  desk.mark(marks);
  assert.equal(desk.queue,before);
  const brief=desk.brief('request-2','Play on');
  assert.deepEqual(brief.feedback,marks);
  assert.ok(!brief.example.tracks.some(t=>['club','garage'].includes(t.style)));
  await desk.toggle();
  desk.mix();
  const armed=player.transitionState;
  desk.direct(desk.arc);
  assert.equal(player.transitionState,armed);
  assert.equal(desk.queue[0].style,'garage');
  assert.equal(transfers.length,1);
  desk.mark([]);
  assert.equal(desk.brief('request-3','Try it').feedback,undefined);
  desk.dispose();
});

test('Auto fill keeps a lift entrance through a deck change and yields to a manual cue', t=>{
  const {desk}=fixture();
  t.after(()=>desk.dispose());
  desk.direct('lift');
  // The seed decides whether techno or garage leads the run from club.
  // Ask again until techno leads, so garage follows a deck change.
  for (let i=0; desk.queue[0].style!=='techno' && i<8; i++) {
    desk.direct('keep');
    desk.direct('lift');
  }
  desk.mix();
  assert.equal(desk.current.style,'techno');
  assert.equal(desk.queue[0].style,'garage');
  assert.equal(desk.queue[0].bar,9);
  assert.equal(desk.clockState().transition.inBar,9);
  assert.equal(desk.incomingAt,desk.candidate.sections[1].start);
  desk.setCue({bar:1});
  desk.direct('ease');
  desk.mix();
  assert.equal(desk.current.style,'garage');
  assert.equal(desk.time,0);
});

async function overlap(t, from, to, settings) {
  const stage = fixture(librarySlot(from).score);
  const {desk, player, events} = stage;
  t.after(() => desk.dispose());
  desk.auto(false);
  desk.pin(to);
  if (settings) desk.setCue(settings);
  await desk.toggle();
  const plan = desk.cue;
  player.time = plan.at - 2;
  events.onTick(player.time);
  // The faders can start before the scheduled marker reaches JavaScript.
  player.transitionState.phase = 'scheduled';
  function press(progress, incoming=false) {
    player.time = plan.at + plan.duration * progress;
    player.transitionProgress = {phase:'mixing', startsIn:0, progress,
      duration:plan.duration, strategy:plan.strategy};
    if (incoming) player.transitionProgress.incomingMarkTime = plan.incomingAt + plan.duration * progress;
    return markHere(desk,'more');
  }
  return {...stage, plan, press};
}

test('feedback follows the dry faders and keeps the outgoing clock through the handoff', async t => {
  for (const [from,to,settings,mix,first,second,bar] of [
    ['garage','footwork',{bar:5},'echo',.01,.15,5],
    ['afro','synthwave',null,'blend',.45,.90,2],
    ['club','techno',{mix:'cut'},'cut',.10,.90,1],
    ['club','disco',null,'pickup',.10,.99,null],
  ]) {
    const {desk, player, plan, press, advance} = await overlap(t,from,to,settings);
    assert.equal(plan.strategy,mix);
    assert.equal(press(first).style,from);
    const mark = press(second,mix!=='pickup');
    assert.equal(desk.snapshot(0).playing,from);
    if (mix==='pickup') {
      // A pickup quotes the drummer before the new arrangement begins.
      assert.equal(mark.style,from);
      continue;
    }
    assert.deepEqual(mark,{track:2,bar,style:to,preference:'more',groove:grooveFor(desk.candidate,bar)});
    desk.replace([librarySlot('folk','agent')]);
    player.time = plan.incomingAt + plan.duration;
    player.transitionProgress = null;
    await advance(0);
    assert.equal(desk.clockState().track,mark.track);
    assert.equal(desk.current.style,mark.style);
    assert.equal(desk.queue[0].style,'folk');
  }
});

test('an interrupted incoming mark cannot overwrite the next track at the same bar', async t => {
  const {desk, player, events, press} = await overlap(t,'club','techno');
  const before = press(.8,true);
  player.transitionProgress = null;
  player.playing = false;
  events.onInterrupt('interrupted');
  assert.equal(desk.current.style,'club');
  assert.equal(desk.clockState().track,1);
  desk.pin('jazz');
  desk.setCue({bar:1});
  desk.mix();
  const after = markHere(desk,'less');
  assert.equal(before.bar,after.bar);
  assert.equal(before.style,'techno');
  assert.equal(after.style,'jazz');
  assert.equal(withMark([before],after).length,2);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {rate} from '../audio/live-clock.mjs';
import {room, levelAt, score, changed, near} from './live-room.mjs';

test('a real worker render resolves the third bar on the old clock even with a new tempo and a delayed marker',async t=>{
  const r=room({actual:true,loop:true}), p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  r.advance(start+2.1);
  r.workers[0].postMessage({type:'clock',time:2.1});
  const next=changed.replace('tempo=120','tempo=100');
  const edit=p.edit(next,{bar:3,expectedRevision:1});
  await r.flush();
  const when=start+4;
  const first=r.sources.find(n=>n.at>4.7 && n.at<4.8);
  assert.ok(first);
  near(first.when+(4.8-first.at),when);
  r.advance(when-.03);
  assert.equal(p.bar,2);
  assert.equal(p.score,score);
  assert.equal(p.pending,true);
  r.advance(when+.04,false);
  assert.equal(p.score,next);
  assert.equal(p.bar,3);
  near(p.time,4.84);
  assert.equal(p.pending,false);
  assert.deepEqual(await edit,{bar:3,when,revision:2});
  assert.equal(r.workers[0].closed,true);
  assert.equal(r.workers[1].closed,undefined);
  p.dispose();
  assert.equal(r.context.state,'running');
  assert.equal(r.workers[1].closed,true);
});

test('errors, stale revisions, overlap, cancellation, and missing workers leave the sounding take intact',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  await assert.rejects(p.edit(changed,{expectedRevision:0}),/revision/);
  assert.equal(r.workers.length,1);
  for(const [text,bar] of [['bad',2],['v19/lead:sine/A=lead:....',2],[changed,8],[changed,1]]){
    const edit=p.edit(text,{bar});
    await r.flush();
    await assert.rejects(edit,RangeError);
    assert.equal(p.score,score);
    assert.equal(p.revision,1);
    assert.equal(p.playing,true);
  }
  const bad=p.edit(changed,{bar:2});
  r.workers.at(-1).dispatchEvent(new Event('error'));
  await assert.rejects(bad,/worker/);
  const pending=p.edit(changed,{bar:2});
  await assert.rejects(p.edit(changed),/pending/);
  const ready=assert.rejects(pending,{name:'AbortError'});
  await r.flush();
  // Incoming audio is ready but the old worker hasn't covered the downbeat.
  assert.equal(r.sources.filter(n=>n.onended && !n.stopped).length,0);
  r.workers[0].chunk(1);
  await r.flush();
  assert.equal(r.sources.filter(n=>n.onended && !n.stopped).length,1);
  assert.equal(p.cancelEdit(),true);
  await ready;
  r.workers[0].chunk(2);
  r.advance(start+2.1);
  assert.equal(p.score,score);
  near(p.time,2.1);
  assert.equal(p.cancelEdit(),false);
  assert.equal(r.workers.slice(1).every(w=>w.closed),true);
  assert.equal(r.errors.length,0);
});

test('a missed cue never starts late, and a loop can use its next occurrence',async t=>{
  for (const loop of [true,false]) {
    const r=room({loop}),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    r.workers[0].chunk(1,10);
    const edit=p.edit(changed,{bar:2});
    // Only compilation finishes before the downbeat. The new worker
    // delivers its first audio after the old deck has passed that cue.
    r.turns.shift()();
    r.advance(start+2.2);
    await r.flush();
    if(loop){
      r.advance(start+10.04);
      const cue=await edit;
      near(cue.when,start+10);
      near(p.time,2.04);
      assert.equal(p.revision,2);
    }else{
      await assert.rejects(edit,/missed/);
      assert.equal(p.score,score);
    }
    p.dispose();
  }
});

test('interruption or pause during preparation cancels exactly one request and frees its workers',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  const job=p.edit(changed);
  const aborted=assert.rejects(job,{name:'AbortError'});
  r.advance(start+.7);
  r.context.change('interrupted');
  await aborted;
  assert.equal(p.state,'paused');
  assert.equal(r.workers.every(w=>w.closed),true);
  near(p.time,.7);
  r.context.change('running');
  const resume=p.play();
  await r.flush();
  const now=r.sources.findLast(s=>s.onended).when;
  r.advance(now+.04);
  assert.equal((await resume).revision,1);
  near(p.time,.74);
  p.stop();
  assert.equal(p.time,0);
  const launch=p.play(changed);
  p.pause();
  await r.flush();
  await assert.rejects(launch,{name:'AbortError'});
  assert.equal(p.score,score);
  p.dispose();
  await assert.rejects(p.play(score),/closed/);
  assert.equal(p.state,'closed');
});

test('a failed initial worker or invalid score can be retried without a stuck playing state',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const failed=p.play(score);
  r.workers[0].dispatchEvent(new Event('error'));
  await assert.rejects(failed,/worker/);
  assert.equal(p.state,'idle');
  const invalid=p.play('bad');
  await r.flush();
  await assert.rejects(invalid,/v19/);
  assert.equal(p.playing,false);
  await r.begin();
  r.workers.at(-1).dispatchEvent(new Event('error'));
  assert.equal(p.state,'failed');
  assert.equal(r.errors.length,1);
  assert.equal(r.workers.every(w=>w.closed),true);
});

test('a delayed clock tick asks the loop worker for one buffer of audio after a stall',async t=>{
  let tick;
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 0;});
  const r=room({actual:true,loop:true}),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  const edge=r.sources.findLast(s=>s.until!==undefined).until;
  assert.ok(edge>2 && edge<=2.25);
  // The tab skipped its timers and the device drained every queued slice.
  // A single clock message after the gap must not queue the whole gap.
  r.advance(start+60.5);
  tick();
  near(p.time,edge);
  near(r.ticks.at(-1),edge);
  await r.flush();
  const next=r.sources.find(s=>s.at===edge);
  assert.ok(next.when>r.context.currentTime);
  assert.ok(r.sources.findLast(s=>s.until!==undefined).until-edge<=2.25);
  near(p.time,edge);
  r.advance(next.when+.2);
  near(p.time,edge+.2);
});

test('a stalled score keeps the requested bar until the worker schedules its downbeat',async t=>{
  let tick;
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 0;});
  for (const during of [false,true]) {
    const r=room(),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    if(during) r.advance(start+16);
    const edit=p.edit(changed,{bar:2,expectedRevision:1});
    await r.flush();
    r.advance(start+16.3);
    tick();
    r.workers[0].chunk(1,2);
    await r.flush();
    const second=r.sources.find(s=>s.at===1);
    r.advance(second.when+1.01);
    const cue=await edit;
    near(cue.when,second.when+1);
    near(p.time,2.01);
    assert.equal(p.revision,2);
    assert.equal(p.score,changed);
    p.dispose();
  }
});

test('pause and interruption resume at the last delivered frame during a stall',async t=>{
  for(const interrupt of [true,false]){
    const r=room(),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    r.advance(start+16.3);
    if(interrupt) r.context.change('interrupted');
    else p.pause();
    near(p.time,1);
    assert.equal(p.state,'paused');
    r.context.change('running');
    const resume=p.play();
    await r.flush();
    const cue=r.sources.findLast(s=>s.onended);
    r.advance(cue.when+.03);
    assert.equal((await resume).bar,1);
    near(p.time,1.03);
    p.dispose();
  }
});

test('a failed output connection is retried before a worker can start',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const create=r.context.createGain;
  let attempts=0;
  r.context.createGain=()=>{
    const gain=create();
    const connect=gain.connect;
    gain.connect=function(node){
      if(node===r.context.destination){
        attempts++;
        throw new DOMException('Destination uses another context.','InvalidAccessError');
      }
      connect.call(this,node);
    };
    return gain;
  };
  for(let i=0;i<2;i++){
    const play=p.play(score);
    await r.flush();
    r.advance(r.context.currentTime+1);
    await assert.rejects(play,{name:'InvalidAccessError'});
    assert.equal(p.state,'idle');
  }
  assert.equal(attempts,2);
  assert.equal(r.workers.length,0);
});

test('reusing an options object cannot transfer ownership of a shared context',async t=>{
  for(const output of ['context','destination']){
    let saved;
    const r=room({setup(options){
      if(output==='destination'){
        options.destination={context:options.context};
        delete options.context;
      }
      saved=options;
    }});
    t.after(r.player.dispose);
    r.context.close=()=>r.context.change('closed');
    await r.begin();
    delete saved[output];
    r.player.dispose();
    assert.equal(r.context.state,'running');
  }
});

test('a worker factory cannot reuse the sounding worker for an edit',async t=>{
  const r=room({setup(options){
    const open=options.createWorker;
    let shared;
    options.createWorker=()=>shared??=open();
  }}),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  const edit=p.edit(changed,{bar:2});
  await r.flush();
  if(p.pending) p.cancelEdit();
  await assert.rejects(edit,/worker/i);
  assert.equal(r.workers[0].closed,undefined);
  r.workers[0].chunk(1);
  r.advance(start+1.5);
  near(p.time,1.5);
  assert.equal(p.score,score);
});

test('a failed or cancelled start after the score ends keeps replay at bar one',async t=>{
  for(const action of ['invalid','cancel','pause']){
    const r=room(),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    r.workers[0].chunk(1,9);
    r.advance(start+10);
    r.workers[0].send({type:'end',id:r.workers[0].id,at:10});
    assert.equal(p.state,'ended');
    if(action==='pause') p.pause();
    else {
      const attempt=p.play(action==='cancel'?changed:'bad');
      if(action==='cancel') p.pause();
      await r.flush();
      await assert.rejects(attempt,{name:action==='cancel'?'AbortError':'RangeError'});
    }
    assert.equal(p.state,'ended');
    const replay=p.play();
    await r.flush();
    r.advance(r.sources.findLast(s=>s.onended).when+.01);
    assert.equal((await replay).bar,1);
    near(p.time,.01);
    p.dispose();
  }
});

test('a closed player-created context can reopen on the next gesture',async t=>{
  const r=room({setup(options){delete options.context;}}),p=r.player;
  const replacement=room();
  const prior=globalThis.AudioContext;
  const contexts=[r.context,replacement.context];
  globalThis.AudioContext=class {constructor(){return contexts.shift();}};
  t.after(()=>{
    p.dispose();
    if(prior) globalThis.AudioContext=prior;
    else delete globalThis.AudioContext;
  });
  replacement.context.close=()=>replacement.context.change('closed');
  const start=await r.begin();
  r.advance(start+.5);
  r.context.change('closed');
  assert.equal(p.state,'paused');
  near(p.time,.5);
  const replay=p.play();
  await r.flush();
  replacement.advance(.25);
  const cue=await replay;
  assert.equal(p.context,replacement.context);
  assert.equal(cue.revision,1);
  near(p.time,.5+.25-cue.when);
  p.dispose();
  assert.equal(replacement.context.state,'closed');
});

test('a failure while scheduling an edit cannot publish a silent revision',async t=>{
  for(const stage of ['marker','start','audio']){
    const r=room(),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    r.workers[0].chunk(1,3);
    const create=r.context.createBuffer;
    const source=r.context.createBufferSource;
    r.context.createBuffer=(channels,n)=>{
      if(channels===1 && stage==='marker') throw new Error('Marker failed.');
      if(channels===2 && stage==='audio'){
        r.advance(start+2.02,false);
        throw new Error('Audio failed.');
      }
      return create(channels,n);
    };
    if(stage==='start')r.context.createBufferSource=()=>{
      const node=source();
      node.start=function(when){
        if(this.buffer.length===1) throw new Error('Start failed.');
        this.when=when;
      };
      return node;
    };
    const edit=p.edit(changed,{bar:2});
    await r.flush();
    r.advance(start+2.05);
    await assert.rejects(edit,/failed/);
    assert.equal(p.revision,1);
    assert.equal(p.score,score);
    assert.equal(p.state,'playing');
    assert.equal(r.workers[1].closed,true);
    assert.equal(r.errors.length,0);
    p.dispose();
  }
});

test('a stall during Web Audio setup leaves the original audible through a missed cue',async t=>{
  for(const loop of [false,true]){
    const r=room({loop}),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    r.workers[0].chunk(1,10);
    r.advance(start+1.8);
    const edit=p.edit(changed,{bar:2});
    r.turns.shift()();
    r.advance(start+1.945);
    const create=r.context.createBuffer;
    r.context.createBuffer=(channels,n)=>{
      if(channels===2) {
        r.context.createBuffer=create;
        r.advance(start+2.026,false);
      }
      return create(channels,n);
    };
    await r.flush();
    await r.flush();
    r.advance(start+2.05);
    assert.equal(p.revision,1);
    assert.equal(p.score,score);
    near(p.time,2.05);
    const gain=r.sources.find(s=>s.at===0).to.to.gain;
    assert.ok(!gain.changes.some(([at,value])=>at<=start+2.05 && value===0));
    if(loop){
      r.advance(start+10.05);
      const cue=await edit;
      near(cue.when,start+10);
      near(p.time,2.05);
      assert.equal(cue.revision,2);
    } else await assert.rejects(edit,/missed/);
    p.dispose();
  }
});

test('cancelling in the overlap reverses both gains before the incoming attack',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin(), when=start+2;
  r.workers[0].chunk(1,3);
  const edit=p.edit(changed,{bar:2});
  await r.flush();
  const incoming=r.sources.find(s=>s.at>1.9);
  const a=r.sources.find(s=>s.at===0).to.to.gain;
  const b=incoming.to.to.gain;
  const middle=(incoming.when+when)/2;
  r.advance(middle);
  near(a.value,.5);
  near(b.value,.5);
  assert.equal(p.cancelEdit(),true);
  await assert.rejects(edit,{name:'AbortError'});
  near(a.value,.5);
  near(b.value,.5);
  near(levelAt(a,(middle+when)/2),.75);
  near(levelAt(b,(middle+when)/2),.25);
  near(levelAt(a,when),1);
  near(levelAt(b,when),0);
  near(incoming.stopAt,when);
  assert.equal(r.workers[1].closed,true);
  r.advance(when+.02);
  assert.equal(p.score,score);
  near(p.time,2.02);
});

test('pause, resume inside a note, and stop ramp the audio without moving the saved position',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  const old=r.sources.find(s=>s.at===0), a=old.to.to.gain;
  r.advance(start+.5);
  p.pause();
  near(p.time,.5);
  near(a.value,1);
  near(levelAt(a,old.stopAt),0);
  assert.ok(old.stopAt>start+.5 && old.stopAt<start+.52);
  const play=p.play();
  await r.flush();
  const cue=r.sources.findLast(s=>s.onended).when;
  const resumed=r.sources.find(s=>s.at===.5), b=resumed.to.to.gain;
  near(levelAt(b,cue),0);
  near(levelAt(b,cue+.02),1);
  r.advance(cue+.1);
  await play;
  near(p.time,.6);
  p.stop();
  near(p.time,0);
  near(b.value,1);
  assert.ok(resumed.stopAt>cue+.1 && resumed.stopAt<cue+.12);
  near(levelAt(b,resumed.stopAt),0);
});

test('repeated edits keep the original frame clock through pre-roll',async t=>{
  const r=room({loop:true,actual:true}),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  for(const [text,bar] of [[changed,2],[score,3]]){
    r.workers.at(-1).postMessage({type:'clock',time:p.time});
    const edit=p.edit(text,{bar});
    await r.flush();
    const marker=r.sources.findLast(s=>s.onended);
    r.advance(marker.when+.02);
    const cue=await edit;
    assert.ok(Math.abs(cue.when-start-2*(bar-1))*rate<.001);
  }
});

test('the loop clock reports bar one on the exact wrap of a fractional duration',async t=>{
  const r=room({loop:true}),p=r.player;
  t.after(p.dispose);
  const play=p.play(score.replace('tempo=120','tempo=200'));
  await r.flush();
  const start=r.sources.findLast(s=>s.onended).when;
  r.advance(start+.01);
  await play;
  r.workers[0].chunk(1,14);
  const wrap=start+3*p.duration;
  r.advance(wrap-1/rate);
  assert.equal(p.bar,4);
  r.advance(wrap);
  assert.equal(p.bar,1);
  near(p.time,0);
});

test('an automatic loop edit waits for a shared bar when the new score is shorter',async t=>{
  const short='v19.One/tempo=120/lead:sine/A=bars.meter:3.4;chords:C;lead:E4G4A4';
  for(const loop of [false,true]){
    const r=room({loop}),p=r.player;
    t.after(p.dispose);
    const start=await r.begin();
    r.workers[0].chunk(1,8);
    const explicit=p.edit(short,{bar:2});
    await r.flush();
    await assert.rejects(explicit,RangeError);
    const edit=p.edit(short);
    await r.flush();
    if(loop){
      r.advance(start+8.02);
      const cue=await edit;
      assert.equal(cue.bar,1);
      near(cue.when,start+8);
      near(p.duration,1.5);
      near(p.time,.02);
    }else{
      await assert.rejects(edit,RangeError);
      assert.equal(p.score,score);
    }
    p.dispose();
  }
});

test('a broken worker port cannot strand a start or the cue that retires it',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const initial=p.play(score);
  r.workers[0].postMessage=({type})=>{throw new Error(type+' failed');};
  await r.flush();
  await assert.rejects(initial,/load failed/);
  assert.equal(p.state,'idle');
  assert.equal(r.workers[0].closed,true);
  const start=await r.begin();
  const old=r.workers[1];
  old.chunk(1,3);
  const edit=p.edit(changed,{bar:2});
  await r.flush();
  old.postMessage=()=>{throw new Error('Port closed.');};
  r.advance(start+2.01);
  assert.equal((await edit).revision,2);
  assert.equal(old.closed,true);
  assert.equal(p.score,changed);
});

test('later audio failures reject an edit or stop the sounding score once',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  r.workers[0].chunk(1,3);
  const edit=p.edit(changed,{bar:2});
  await r.flush();
  const next=r.sources.find(s=>s.at>1.9);
  r.context.createBuffer=()=>{throw new Error('Audio allocation failed.');};
  r.workers[1].chunk(next.until);
  await assert.rejects(edit,/allocation/);
  assert.equal(p.pending,false);
  assert.equal(p.score,score);
  assert.equal(r.errors.length,0);
  r.advance(start+2.01);
  r.workers[0].chunk(4);
  r.workers[0].chunk(5);
  assert.equal(p.state,'failed');
  near(p.time,2.01);
  assert.deepEqual(r.errors.map(e=>e.message),['Audio allocation failed.']);
  assert.ok(r.workers.every(w=>w.closed));
});

test('a failed worker clock message leaves the score ready for a retry',async t=>{
  let tick;
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 0;});
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  r.advance(start+.5);
  r.workers[0].postMessage=()=>{throw new Error('Clock failed.');};
  tick();
  assert.equal(p.state,'failed');
  assert.equal(r.workers[0].closed,true);
  assert.equal(r.errors.length,1);
  near(p.time,.5);
});

test('a worker must deliver both channels from the next frame',async t=>{
  for(const [at,left,right] of [[1,0,0],[1,8,4],[3,4,4],[NaN,4,4]]){
    const r=room(),p=r.player;
    t.after(p.dispose);
    await r.begin();
    const w=r.workers[0];
    w.send({type:'chunk',id:w.id,at,left:new Float32Array(left),right:new Float32Array(right)});
    assert.equal(p.state,'failed');
    assert.equal(r.errors.length,1);
    assert.equal(w.closed,true);
    p.dispose();
  }
});

test('failed graph setup and an invalid worker factory return to idle without leaking a worker',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  const create=r.context.createGain;
  let count=0;
  r.context.createGain=()=>{
    if(++count===2) throw new Error('Gain unavailable.');
    return create();
  };
  await assert.rejects(p.play(score),/Gain unavailable/);
  assert.equal(p.state,'idle');
  assert.ok(r.workers.every(w=>w.closed));
  const broken=room({setup(options){options.createWorker=()=>null;}}).player;
  t.after(broken.dispose);
  await assert.rejects(broken.play(score),/worker/i);
  assert.equal(broken.state,'idle');
  assert.equal(broken.pending,false);
});

test('invalid bar times from an incoming worker leave the sounding score intact',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  await r.begin();
  const pending=p.edit(changed);
  r.workers[1].send({type:'prepared',starts:[0,2,1],seconds:0});
  await r.flush();
  if(p.pending) p.cancelEdit();
  await assert.rejects(pending,RangeError);
  assert.equal(p.revision,1);
  assert.equal(p.score,score);
  assert.equal(p.playing,true);
});

test('a silent worker fails once after the buffer drains and a fresh worker can resume',async t=>{
  let tick;
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 0;});
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  const aborted=assert.rejects(p.edit(changed,{bar:2}),{name:'AbortError'});
  await r.flush();
  r.advance(start+1.2);
  tick();
  r.advance(start+31.1);
  tick();
  assert.equal(p.pending,true);
  assert.equal(p.playing,true);
  r.advance(start+31.3);
  tick();
  assert.equal(p.state,'failed');
  await aborted;
  assert.equal(r.errors.length,1);
  assert.ok(r.workers.every(w=>w.closed));
  near(p.time,1);
  const resume=p.play();
  await r.flush();
  r.advance(r.sources.findLast(s=>s.onended).when+.1);
  assert.equal((await resume).revision,1);
  near(p.time,1.1);
});

test('delivered audio resets the worker timeout even if the next clock tick is late',async t=>{
  let tick;
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 0;});
  const r=room(),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  r.advance(start+1.2);
  tick();
  r.advance(start+25);
  r.workers[0].chunk(1);
  r.advance(start+45);
  tick();
  near(p.time,2);
  assert.equal(p.playing,true);
  assert.equal(r.errors.length,0);
});

test('the final clock tick keeps the last rendered frames of a finite take',async t=>{
  let tick, ends=0;
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 0;});
  const r=room({actual:true,setup(options){options.onEnd=()=>ends++;}}),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  for(const time of [2,4,6,8]){
    r.advance(start+time);
    tick();
    await r.flush();
  }
  r.advance(start+9.985);
  tick();
  assert.equal(p.playing,true);
  assert.equal(ends,0);
  r.advance(start+10);
  tick();
  assert.equal(p.state,'ended');
  assert.equal(ends,1);
  near(p.time,8);
});

test('a worker end beyond the delivered audio reports a failure',async t=>{
  const r=room(),p=r.player;
  t.after(p.dispose);
  await r.begin();
  const w=r.workers[0];
  w.send({type:'end',id:w.id,at:2});
  assert.equal(p.state,'failed');
  assert.equal(r.errors.length,1);
});

test('a missed loop cue waits for the old clock to restart after the buffer drains',async t=>{
  const r=room({loop:true}),p=r.player;
  t.after(p.dispose);
  const start=await r.begin();
  await r.flush();
  const old=r.workers[0];
  old.chunk(1,1.25);
  const edit=p.edit(changed,{bar:2});
  // Compile before bar two. After a long stall, the incoming worker
  // replies first, while the old clock is parked just past bar two.
  r.turns.shift()();
  r.advance(start+25.5);
  await r.flush();
  near(p.time,2.25);
  old.chunk(2.25,8);
  await r.flush();
  const restart=r.sources.find(s=>s.at===2.25).when;
  const when=restart+(10-2.25);
  r.advance(when+.01);
  if(p.pending) p.cancelEdit();
  near((await edit).when,when);
  assert.equal(p.revision,2);
  near(p.time,2.01);
});

test('one snapshot uses a single clock sample even when an edit lands between reads', async t => {
  const r = room(), p = r.player;
  t.after(p.dispose);
  assert.deepEqual(p.snapshot(), {state:'idle',score:null,revision:0,pending:false,time:0,bar:0,duration:0});
  const start = await r.begin();
  r.workers[0].chunk(1,5);
  const edit = p.edit(changed,{bar:3,expectedRevision:1});
  await r.flush();
  const before = start + 3.99, after = start + 4.01;
  let calls = 0;
  Object.defineProperty(r.context, 'currentTime', {configurable:true,get: () => ++calls === 1 ? before : after});
  const a = p.snapshot();
  assert.equal(calls,1);
  assert.deepEqual([a.state,a.score,a.revision,a.pending,a.bar], ['playing',score,1,true,2]);
  near(a.time,3.99);
  const b = p.snapshot();
  assert.deepEqual([b.state,b.score,b.revision,b.pending,b.bar], ['playing',changed,2,false,3]);
  near(b.time,4.01);
  assert.equal((await edit).revision,b.revision);
  b.score = 'local scratch';
  assert.equal(p.score,changed);
});

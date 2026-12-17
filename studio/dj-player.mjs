// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {performanceFor} from './core.mjs';
import {applySet, arcs, chooseSet, librarySlot, makeBrief, maxSlots, withCue} from '../compose/set.mjs';
import {listeningSet} from '../examples/listening.mjs';
import {formatKey} from '../track/theory.mjs';
import {djContext, planTransition} from '../track/dj.mjs';

const identity = entry => entry.style ?? entry.score;
const fail = message => { throw new RangeError(message); };

// One live performance and one candidate. Planning a different track does
// not start a second renderer until the transition is within reach.
export function setPlayer({score,create,notify,change,clock}) {
  let performance = performanceFor(score);
  const song = listeningSet.find(s=>s.a===score);
  let current = song ? librarySlot(song.source.style) : {
    style:null, title:performance.track.title || 'Current project', score, name:'Project', energy:3,
    meter:performance.sections[0].meter, tempo:performance.sections[0].tempo, key:formatKey(performance.sections[0].key)
  };
  let queue = [], history = [], veto = [], automatic = true, arc = 'keep', seed=1, trackNumber=1;
  let feedback = [], replacingCue = false;
  let disposed=false, blocked=false, serial=0, armed, cue, next, candidate, starting;
  let recent=[], heard=false, entryAt=0;
  const mixing = () => {
    const phase = out.transitionState?.phase;
    if (phase!=='scheduled') return phase==='mixing';
    const state = out.snapshotState?.();
    return out.transitionProgress?.startsIn===0 || (state?.outState==='ended' && !state.guardActive);
  };
  const committed = () => Boolean(armed?.soon || mixing());
  const skipped = () => veto.map(t=>t.style).filter(Boolean);
  const protectedQueue = () => queue.map((slot,i) =>
    i===0 && committed() ? {...slot,source:'manual'} : slot);
  const out = create({
    onTick(time){
      if (disposed) return;
      if (time>entryAt) heard=true;
      clock(time);
      schedule();
    },
    onInterrupt(){
      if (disposed) return;
      cancelStart();
      stopCue();
      notify('Audio interrupted. Press Play to resume.');
      change();
    },
    onError(error){
      if (disposed) return;
      starting=undefined;
      invalidate();
      void out.pause();
      notify('Playback stopped. ' + error.message);
      change();
    },
    onEnd,
    // Completion reads the incoming clock. A pause can deliver it
    // synchronously, before the transition promise reaches the desk.
    onTransition(state){
      if (disposed) return;
      if (state?.phase === 'complete') {
        if (armed && armed.score === state.text) armed.completed = true;
      } else if (!replacingCue) clock(out.time);
    }
  });

  function invalidate() {
    serial++;
    // A guard may finish the old deck synchronously during cancellation.
    // Keep the old job visible to onEnd until the callback has returned.
    if (out.transitionState) out.cancelTransition();
    armed=undefined;
    blocked=false;
  }

  // An interruption or Pause can observe a completed mix before the
  // transition promise runs. Retire the request and advance exactly once.
  function stopCue() {
    const completed=armed?.completed;
    invalidate();
    if (completed) advance(false);
  }

  function fill(items,direction,skips) {
    const start = items.at(-1) ?? current;
    const avoid = [...items, current, ...recent].map(identity).concat(skips.map(identity));
    const picks = chooseSet(start,{arc:direction,seed,count:3-items.length,avoid,feedback});
    return [...items,...picks.map(p=>({...librarySlot(p.style),...p}))];
  }

  function refresh(items=queue,{auto=automatic,direction=arc,skips=veto}={}) {
    const upcoming=auto && items.length<3 ? fill(items,direction,skips) : items;
    // Pinning or reissuing the same music must not discard buffered
    // audio. Its owner or position in the queue may have changed.
    const entry=upcoming[0];
    const changed=next?.score!==entry?.score || next?.bar!==entry?.bar || next?.mix!==entry?.mix;
    const prepared=next?.score===entry?.score ? candidate : entry && performanceFor(entry.score);
    if (changed && mixing()) fail('Wait for this mix to finish.');
    if (changed && entry && armed && out.playing && out.transitionState) {
      // A replacement transfers the guard in one step. Keep the old queue
      // and skips until the audio clock accepts the handoff.
      // Cancellation and preparation can both report a new bar inside
      // begin(). Publish it with the accepted queue in change() below.
      replacingCue=true;
      try { begin(entry,plan(prepared,armed.soon,true,entry),armed.soon,true); }
      finally { replacingCue=false; }
    } else if (changed) invalidate();
    if (upcoming!==items) seed++;
    queue=upcoming;
    automatic=auto;
    arc=direction;
    veto=skips;
    next=entry;
    candidate=prepared;
    if (!armed) {
      cue=candidate && plan(candidate,false,false);
      schedule();
    }
    change();
  }

  // Cue next and the Start control use the same entrance. After the
  // outgoing deck ends there is no scheduled mix, but the next track
  // may begin with several bars of rest.
  function incomingAt() {
    if (!candidate) return 0;
    return (cue ?? plan(candidate,true,false)).incomingAt;
  }

  // A marked incoming track has already sounded. If an interruption
  // cancels its cue, a different track needs a different mark number.
  let numbered, count = trackNumber;
  function incomingNumber() {
    if (numbered !== next.score) {
      numbered = next.score;
      count++;
    }
    return count;
  }

  function advance(load) {
    const [entry,...remaining]=queue;
    if (!entry || entry!==next) throw new Error('The next track changed.');
    const at=load ? incomingAt() : 0;
    queue=remaining;
    // Cue next can move through a silent deck. Avoid those choices on the
    // next draw, but only list a track under Played once its clock advanced.
    recent=[...recent.slice(-7),current];
    if (!load || heard || out.time>entryAt) history=[...history.slice(-11),current];
    // Both tracks sounded when a mix completed, even between timer ticks.
    heard=!load;
    performance=candidate;
    current=entry;
    trackNumber = incomingNumber();
    numbered = undefined;
    cue=next=candidate=undefined;
    blocked=false;
    if (load) out.load(entry.score,at);
    entryAt=out.time;
    refresh();
  }

  function onEnd() {
    // A short score can finish while the incoming renderer is preparing.
    // The outgoing deck owns playback until the transition promise resolves.
    if (disposed || armed) return;
    heard=true;
    if (queue.length && !blocked) {
      advance(true);
      void resume();
    } else change();
  }

  function plan(prepared,soon,replace,entry=next) {
    // The score can finish before the room falls silent. Ask the planner
    // for the incoming downbeat, then cut from the audible tail on Mix.
    const time=out.time;
    const tail=time>=performance.seconds-1e-6;
    if (tail && !soon && !replace) return;
    const at=tail ? Math.max(0,performance.seconds-.12) : time;
    const planned=planTransition(performance,prepared,{at,entryBar:entry.bar,mix:entry.mix,
      leadSeconds:soon?1.25:1.75,drums:true,mode:soon?'soon':'outro'});
    return tail ? {...planned,strategy:'cut',at:time+.12,duration:Math.min(.09,planned.duration),
      reason:'Bring in the next track over the room tail'} : planned;
  }

  function schedule() {
    if (disposed || !out.playing || !cue || armed || blocked || cue.at-out.time>18) return;
    begin(next,cue,false,false);
  }

  function begin(entry,planned,soon,replace) {
    const previous=replace && out.transitionState;
    const completion=out.transition(entry.score,planned,{origin:soon||replace?'explicit':'auto',replace});
    // The gain curve can start while we plan. A refused replacement keeps
    // the same transition state and its completion owns the next deck.
    if (previous && out.transitionState===previous) fail('Wait for this mix to finish.');
    blocked=false;
    cue=planned;
    const job=armed={score:entry.score,serial:++serial,soon};
    // Superseded promises may settle after the listener pins another track.
    completion.then(result=>{
      if (disposed || armed!==job || next?.score!==job.score || serial!==job.serial) return;
      armed=undefined;
      if (result.status==='complete') {
        advance(false);
        // Both decks can end before a background tab processes the handoff.
        if (out.ended && queue.length) onEnd();
      } else {
        blocked=true;
        notify(result.message || 'Transition stopped. Try Mix next or choose another track.');
        change();
      }
    });
  }

  function replace(slots) {
    refresh(applySet(slots,queue,{active:current,mixing:committed(),
      veto:veto.flatMap(slot=>[identity(slot),slot.score])}));
  }

  // An automatic follower was picked for the old lead record. Replan
  // after a move but keep every explicit choice and the sounding deck.
  function afterMove(items, locked) {
    return items.filter((t,i) => i < locked || t.source !== 'local');
  }

  function pin(style) {
    const slot = librarySlot(style,'manual');
    const i = mixing()?1:0;
    if (current.style===style || (i && next.style===style)) fail('That track is on air.');
    const available=afterMove(queue,i).filter(t=>t.style!==style);
    if (available.length>=maxSlots) {
      const last=available.findLastIndex((t,n)=>n>=i && t.source!=='manual');
      if (last<0) fail('The queue is full. Remove one track first.');
      available.splice(last,1);
    }
    available.splice(i,0,slot);
    refresh(available,{skips:veto.filter(s=>s.style!==style)});
  }

  function skip(index) {
    if (!queue[index]) fail('Choose a queued track.');
    if (index===0 && mixing()) fail('Wait for this mix to finish.');
    refresh(queue.filter((_,i)=>i!==index),{skips:[...veto.slice(-7),queue[index]]});
  }

  function move(index) {
    const start=mixing()?1:0;
    if (!queue[index] || index<start) fail('Wait for this mix to finish.');
    // The view keeps the previous order to follow focus across moves.
    const available=queue.slice();
    const [choice]=available.splice(index,1);
    available.splice(start,0,{...choice,source:'manual'});
    refresh(afterMove(available,start));
  }

  function cancelStart() {
    if (!starting) return;
    starting=undefined;
    void out.pause();
  }

  async function resume() {
    // A queue edit can retire the next cue while the audio device wakes.
    // Only a transport action can retire this Play request.
    const request=starting={};
    try {
      const playback=out.play();
      if (starting===request && !out.playing) change();
      await playback;
    } catch (error) {
      if (disposed || starting!==request) return;
      starting=undefined;
      notify('Could not play. ' + error.message);
      change();
      return;
    }
    if (disposed || starting!==request) return;
    starting=undefined;
    refresh();
  }

  // Report musical position without the private scene, part names,
  // chord text, title, or score returned by the full player context.
  function clockState() {
    const at = Math.min(performance.seconds,Math.max(0,out.time));
    const {bar,tempo,meter,key} = djContext(current.score,performance,at);
    const last = performance.sections.at(-1);
    const state = mixing() ? 'mixing' : out.ended ? 'ended' : out.playing ? 'playing' : 'paused';
    const moment = {track:trackNumber, bar, bars:last.startBar + last.bars, tempo, key, meter, state};
    const transition = out.transitionState?.plan ?? cue;
    if (candidate && transition) {
      moment.transition = {
        mix:transition.strategy,
        outBar:djContext(current.score,performance,Math.min(transition.at, performance.seconds)).bar,
        inBar:djContext(next.score,candidate,transition.incomingAt).bar,
      };
    }
    return moment;
  }

  out.volume(.9);
  out.load(score,0);
  // Resolve the first cue before Play, while the outgoing track is buffering.
  refresh();

  return {
    get current(){return current;}, get queue(){return queue;}, get history(){return history;},
    get automatic(){return automatic;}, get arc(){return arc;},
    get pending(){return !!starting && !out.playing;},
    get playing(){return out.playing;}, get ended(){return out.ended;}, get time(){return out.time;},
    get mixing(){return mixing();}, get armed(){return !!armed;},
    get performance(){return performance;}, get candidate(){return candidate;},
    get incomingAt(){return incomingAt();},
    get cue(){return out.transitionState?.plan ?? cue;}, get progress(){return out.transitionProgress;},
    // A mark can guide the next fill without unseating the cue that
    // the listener just prepared. Refill is a separate gesture.
    mark(marks) { feedback=marks; },
    brief(setId,instruction) {
      const at = Math.min(performance.seconds,Math.max(0,out.time));
      const {tempo,key,meter}=djContext(current.score,performance,at);
      return makeBrief({setId,style:current.style,energy:current.energy,tempo,key,meter},
        instruction,protectedQueue(),{arc,skipped:skipped(),feedback});
    },
    clockState, incomingNumber,
    snapshot(revision) {
      const pinned=protectedQueue().filter(t=>t.source==='manual').map(t=>t.style);
      return {playing:current.style,revision,queue:queue.map(t=>t.style),pinned,arc,
        skipped:skipped(),clock:clockState()};
    },
    replace,pin,skip,move,
    setCue(settings) {
      if (!next) fail('Queue a track first.');
      if (mixing()) fail('Wait for this mix to finish.');
      const entry=withCue({...next,source:'manual'},settings,candidate);
      refresh([entry,...queue.slice(1)]);
    },
    volume(value){out.volume(Math.max(0,Math.min(1,value)));},
    direct(value) {
      if (!Object.hasOwn(arcs,value)) fail('Choose a direction.');
      refresh(queue.filter((t,i)=>t.source!=='local' || (i===0 && committed())),
        {direction:value});
    },
    auto(value) {
      refresh(value ? queue : queue.filter((t,i)=>t.source!=='local' || (i===0 && committed())),
        {auto:Boolean(value)});
    },
    async toggle() {
      if (!out.playing && !starting) return resume();
      starting=undefined;
      // Pause reads the guard clock before canceling the transition.
      // Retire the cue before its promise can publish a late result.
      const paused=out.pause();
      stopCue();
      await paused;
      if (!disposed) refresh();
    },
    seek(at) {
      if (!Number.isFinite(at) || mixing()) fail('Wait for this mix to finish.');
      const live=out.playing;
      heard ||= out.time>entryAt;
      invalidate();
      out.seek(Math.min(Math.max(0,at),performance.seconds-.01));
      entryAt=out.time;
      if (live && !out.playing) void resume();
      refresh();
    },
    mix() {
      if (!next) fail('Queue a track first.');
      if (mixing()) fail('Wait for this mix to finish.');
      if (!out.playing) {cancelStart();invalidate();advance(true);return;}
      if (armed?.soon) return;
      const replace=!!out.transitionState;
      begin(next,plan(candidate,true,replace),true,replace);
      change();
    },
    dispose() {
      if (disposed) return;
      disposed=true;
      starting=undefined;
      serial++;
      out.dispose();
    },
  };
}

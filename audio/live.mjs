// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createAudioContext, createPlayback} from './play.mjs';
import {rate} from './live-clock.mjs';

const makeWorker = () => new Worker(new URL('./live-worker.mjs', import.meta.url), {type:'module'});
const cancelled = () => new DOMException('Playback request cancelled.', 'AbortError');
const margin = .045;
// The worker seeks to whole frames. Round the overlap once so its
// fractional part cannot shift every later downbeat after an edit.
const overlap = Math.round(.012*rate)/rate;
const smoothing = .008;
const epsilon = 1e-7;
const timeout = 30;

function indexAt(starts, seconds) {
  let lo=0, hi=starts.length;
  while (lo+1<hi) {
    const mid=(lo+hi)>>>1;
    if (starts[mid]<=seconds+epsilon) lo=mid;
    else hi=mid;
  }
  return lo;
}

// Compare performed bars, not elapsed seconds. In a replacement a
// different tempo or meter can put the same downbeat at a different time.
function target(song, after, bar, loop, incomingBars=song.starts.length) {
  const cycle = loop ? Math.floor(after/song.seconds) * song.seconds : 0;
  const first = bar===undefined ? 0 : bar-1;
  const end = bar===undefined ? Math.min(song.starts.length,incomingBars) : bar;
  if (end>song.starts.length) throw new RangeError('Choose a bar in the playing score.');
  for (let i=first; i<end; i++) {
    const at = cycle + song.starts[i];
    if (at>=after) return {bar:i+1,at};
  }
  if (!loop) throw new RangeError('The requested downbeat has passed. Choose a later bar.');
  return {bar:first+1,at:cycle+song.seconds+song.starts[first]};
}

function ramp(param, from, to, start, end) {
  param.cancelScheduledValues(start);
  param.setValueAtTime(from,start);
  if (end>start) param.linearRampToValueAtTime(to,end);
}

// Keep the current take audible while another worker prepares its room
// and first slices. Only the context clock can commit the new revision.
export function createLivePlayer(options={}) {
  const {loop=false, createWorker=makeWorker, destination} = options;
  let context = options.context ?? destination?.context ?? null;
  const ownsContext = !context;
  let master, volume=1, current, request, accepted, revision=0, parked=0, state='idle';

  function ensure() {
    if (ownsContext && context?.state==='closed') {
      master?.disconnect();
      master=undefined;
      context=null;
    }
    context ??= createAudioContext();
    if (context.state==='closed') throw new Error('The audio context is closed.');
    if (!master) {
      const output=context.createGain();
      output.gain.value=volume;
      output.connect(destination ?? context.destination);
      master=output;
    }
  }
  function elapsed(clock) {
    if (!current) return parked;
    const now=current.deck.timeAt(clock), duration=current.song.seconds;
    if (!loop) return Math.min(now,duration);
    const time=now%duration;
    return duration-time<=epsilon ? 0 : time;
  }
  function retire(voice,releaseAt) {
    if (!voice) return;
    if (!voice.deck) return voice.worker.terminate();
    voice.worker.removeEventListener('message',voice.ready);
    voice.deck.dispose(releaseAt,()=>voice.fader.disconnect());
  }
  function release(job) {
    clearTimeout(job.timer);
    if (job.marker) {
      job.marker.onended=null;
      if (job.when!==undefined) job.marker.stop();
      job.marker.disconnect();
    }
  }
  function reject(job,error,keep=true) {
    if (job!==request) return;
    request=undefined;
    release(job);
    let releaseAt;
    if (current && job.when!==undefined) {
      // Reverse an overlap already in progress. Stop the incoming
      // pre-roll by the downbeat, even for a last-moment cancellation.
      const at=context.currentTime, end=Math.min(at+smoothing,job.when);
      if (keep) {
        const gain=current.fader.gain;
        if (at<=job.when-overlap) gain.cancelScheduledValues(job.when-overlap);
        else ramp(gain,end>at ? gain.value : 1,1,at,end);
      }
      if (at>job.when-job.fade && end>at) {
        const gain=job.voice.fader.gain;
        ramp(gain,gain.value,0,at,end);
        releaseAt=end;
      }
    }
    retire(job.voice,releaseAt);
    if (!current) state=job.previous;
    job.reject(error);
  }
  function settle(clock) {
    const job=request;
    if (!job || job.when===undefined || (clock ?? context.currentTime)<job.when) return;
    request=undefined;
    release(job);
    const old=current;
    current=job.voice;
    if (accepted?.text!==current.song.text) revision++;
    accepted=current.song;
    parked=job.from;
    state='playing';
    retire(old);
    job.resolve({bar:job.bar,when:job.when,revision});
  }
  function fail(voice,error) {
    settle();
    if (request?.voice===voice) return reject(request,error);
    if (current!==voice) return;
    halt('failed');
    options.onError?.(error);
  }
  function ended(voice) {
    settle();
    if (current!==voice) return;
    halt('ended');
    options.onEnd?.();
  }

  function watch(job) {
    job.timer=setTimeout(()=>reject(job,new Error('Audio preparation timed out.')),timeout*1000);
  }

  // Stage the new deck at zero gain. Building a graph can run past
  // the requested beat, and a failed start must leave the old deck up.
  async function schedule(job,when) {
    const next=job.voice.deck;
    const start=when-job.fade;
    await next.play(start);
    if (request!==job) return;
    const marker=context.createBufferSource();
    marker.buffer=context.createBuffer(1,1,rate);
    if (context.state!=='running') throw new Error('Resume the audio context to play.');
    const actual=next.contextTime(job.from);
    const deadline=current ? when-overlap : start;
    if (actual===null || Math.abs(actual-when)>1/rate || context.currentTime>=deadline) {
      if (!current || !loop) throw new RangeError('The new audio missed the requested downbeat.');
      await next.pause();
      if (request!==job) return;
      job.arming=false;
      watch(job);
      next.load(job.text,job.from-job.fade);
      return;
    }
    job.marker=marker;
    marker.connect(master);
    marker.onended=()=>settle();
    marker.start(when);
    job.when=when;
    // Resume inside a note with a short fade. For edits, finish both
    // fades by the downbeat so the first attack has full gain.
    if (job.resume) ramp(job.voice.fader.gain,0,1,when,when+smoothing);
    else ramp(job.voice.fader.gain,job.fade ? 0 : 1,1,start,when);
    if (current) ramp(current.fader.gain,1,0,when-overlap,when);
  }

  function arm() {
    settle();
    const job=request;
    if (!job || job.arming || !job.unlocked || job.from===undefined) return;
    const next=job.voice.deck;
    // For a loop that wraps inside the first slice, wait for the next
    // turn too. An interruption must never expose an empty deck.
    if (next.bufferedTo+1/rate < Math.min(next.endAt,job.from+.18)) return;
    clearTimeout(job.timer);
    if (context.state!=='running') return reject(job,new Error('Resume the audio context to play.'));
    let when=context.currentTime+margin;
    if (current) {
      const old=current.deck;
      const origin=old.contextTime(0);
      if (origin===null) return reject(job,new Error('The playing score ended before the edit.'));
      // A late slice moves the origin. Until the old worker delivers
      // this bar, its downbeat can move with it.
      if (old.bufferedTo+1/rate>=job.at && origin+job.at<when) {
        if (!loop) return reject(job,new RangeError('The new audio missed the requested downbeat.'));
        // A drained queue has no future clock yet. Counting the silent
        // gap as music here could skip entire turns of a short loop.
        if (old.time>=old.bufferedTo) return;
        job.at=target(current.song,when-origin,job.bar,true).at;
      }
      if (old.bufferedTo+1/rate<job.at) return;
      when=origin+job.at;
    }
    job.arming=true;
    schedule(job,when).catch(error=>reject(job,error));
  }

  function prepare(job, data) {
    if (!data || request!==job || job.voice.song) return;
    if (data.type==='invalid') return reject(job,new RangeError(data.message));
    if (data.type!=='prepared') return;
    try {
      const {seconds,starts}=data;
      if (!Number.isFinite(seconds) || seconds<=0 || !Array.isArray(starts) || starts[0]!==0 ||
          starts.some((at,i)=>!Number.isFinite(at) || at>=seconds || (i && at<=starts[i-1])))
        throw new RangeError('The live worker sent invalid bar times.');
      const voice=job.voice;
      voice.song={seconds,starts,text:job.text};
      if (current) {
        const point=target(current.song,current.deck.time+(job.bar ? .08 : .3),job.bar,loop,starts.length);
        job.bar=point.bar;
        job.at=point.at;
      }
      if (job.bar>starts.length) throw new RangeError('Choose a bar in the incoming score.');
      job.from=job.bar ? starts[job.bar-1] : job.resume;
      job.bar ??= indexAt(starts,job.from)+1;
      job.fade=current ? Math.min(job.from,overlap) : 0;
      voice.deck.load(job.text,job.from-job.fade);
    } catch (error) { reject(job,error); }
  }

  function open(job) {
    ensure();
    const fader=context.createGain();
    fader.gain.value=0;
    const worker=createWorker();
    if (current?.worker===worker || !['postMessage','terminate','addEventListener','removeEventListener']
      .every(key=>typeof worker?.[key]==='function')) throw new TypeError('Create a new worker for each take.');
    const voice=job.voice={worker,fader,ready:({data})=>prepare(job,data)};
    voice.deck=createPlayback({
      worker,context,destination:fader,followBuffer:true,
      onBuffer(){voice.waitingSince=undefined;arm();},
      onTick(time){
        arm();
        if (voice!==current) return;
        // A worker can close without sending an error. Hidden tabs can
        // skip ticks, so start counting only once we see an empty queue.
        if (context.state==='running' && !Number.isFinite(voice.deck.endAt) && time>=voice.deck.bufferedTo) {
          voice.waitingSince ??= context.currentTime;
          if (context.currentTime-voice.waitingSince>=timeout)
            return fail(voice,new Error('The live worker stopped sending audio. Press Play to retry.'));
        } else voice.waitingSince=undefined;
        if (options.onTick) {
          const t=elapsed();
          options.onTick(t,indexAt(accepted.starts,t)+1);
        }
      },
      onInterrupt(){ if (current===voice || request?.voice===voice) halt('paused'); },
      onEnd:()=>ended(voice),
      onError:error=>fail(voice,error),
    });
    fader.connect(master);
    worker.addEventListener('message',voice.ready);
    watch(job);
    // Resume in the original gesture, even if the worker needs a moment.
    const unlocked=current ? Promise.resolve() : voice.deck.unlock();
    unlocked.then(()=>{
      if (request!==job) return;
      job.unlocked=true;
      arm();
    },error=>reject(job,error));
    worker.postMessage({type:'prepare',text:job.text,loop});
  }

  async function begin(text, bar, edit, expectedRevision) {
    settle();
    if (current && context.state==='closed') halt('paused');
    if (state==='closed') throw new Error('The player is closed.');
    if (request) throw new Error('Wait for the pending take or cancel it.');
    if (edit && !current) throw new Error('Play a score before editing.');
    if (!edit && current) throw new Error('A score is playing. Use edit to change it.');
    if (expectedRevision!==undefined && expectedRevision!==revision)
      throw new Error('This edit belongs to a different revision.');
    if (bar!==undefined && (!Number.isSafeInteger(bar) || bar<1)) throw new RangeError('Bar numbers start at 1.');
    const resume=!edit && text===undefined && bar===undefined && (state==='paused' || state==='failed') ? parked : 0;
    if (!edit) text ??= accepted?.text;
    if (typeof text!=='string' || !text.length || text.length>65536)
      throw new RangeError('Choose a v19 score up to 64 KiB.');
    return new Promise((resolve,rejectPromise)=>{
      const job=request={text,bar,resume,previous:state,resolve,reject:rejectPromise};
      if (!current) state='preparing';
      try { open(job); } catch(error) { reject(job,error); }
    });
  }
  function halt(next) {
    if (state==='closed') return;
    settle();
    if (request) reject(request,cancelled(),false);
    if (next==='paused' && !current) return;
    parked=next==='idle' ? 0 : elapsed();
    const old=current;
    current=undefined;
    state=next;
    let releaseAt;
    if (old && context.state==='running' && (next==='paused' || next==='idle')) {
      const gain=old.fader.gain, at=context.currentTime;
      releaseAt=at+smoothing;
      ramp(gain,gain.value,0,at,releaseAt);
    }
    retire(old,releaseAt);
  }
  return {
    // Read the context clock once. A worker or marker callback may run
    // late, and the audio thread can cross the cut between two getters.
    snapshot() {
      const clock = context?.currentTime;
      settle(clock);
      const time = elapsed(clock);
      return {
        state, score:accepted?.text ?? null, revision, pending:!!request, time,
        bar:accepted ? indexAt(accepted.starts,time)+1 : 0,
        duration:accepted?.seconds ?? 0,
      };
    },
    get state(){settle();return state;},
    get playing(){settle();return !!current && context.state==='running';},
    get pending(){settle();return !!request;},
    get score(){settle();return accepted?.text ?? null;},
    get context(){return context;},
    get revision(){settle();return revision;},
    get duration(){settle();return accepted?.seconds ?? 0;},
    get time(){settle();return elapsed();},
    get bar(){settle();return accepted ? indexAt(accepted.starts,elapsed())+1 : 0;},
    play(text,{bar}={}){return begin(text,bar,false);},
    edit(text,{bar,expectedRevision}={}){return begin(text,bar,true,expectedRevision);},
    cancelEdit(){
      settle();
      if (!current || !request) return false;
      reject(request,cancelled());
      return true;
    },
    volume(value){
      if (!Number.isFinite(value) || value<0 || value>1) throw new RangeError('Use a volume from 0 to 1.');
      volume=value;
      if (master) master.gain.setTargetAtTime(value,context.currentTime,.008);
    },
    pause(){halt('paused');},
    stop(){halt('idle');},
    dispose(){
      if (state==='closed') return;
      halt('closed');
      master?.disconnect();
      if (ownsContext && context && context.state!=='closed') void context.close();
    },
  };
}

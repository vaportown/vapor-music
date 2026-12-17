// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {parseArgs} from 'node:util';
import {agentText} from './agent-input.mjs';
import {arcs, cards, chooseSet, librarySlot, maxSlots, onAir, parseSet} from '../compose/set.mjs';

const help = `Plan a DJ set for Vapor Music. Paste the JSON into DJ set or write it to take.json in a DJ session.

  vapor-music set --from club --arc lift --count 4
  vapor-music set --request request.json --revision 2 garage funk disco
  vapor-music set --deck deck.json --count 3
  vapor-music set --fresh --seed 37 gospel blues jazz

Use style IDs from vapor-music demo. Choose keep, lift, ease, or roam for --arc.
--request reads a Studio request. --deck reads a live DJ snapshot and starts
at the next revision. Use - for stdin. Marks guide suggestions. Listing styles
chooses them in the order you give. --fresh generates a seed for each track.`;

async function read(file, live=false) {
  const text = await agentText(file,'set request');
  let brief;
  try { brief=JSON.parse(text); } catch {}
  if (live) return liveBrief(brief);
  if (brief?.kind!=='dj-set' || brief.version!==1 || !brief.example?.setId || !brief.onAir ||
    !Array.isArray(brief.pinned) || !Array.isArray(brief.skipped ?? [])) throw new RangeError('Use a request from DJ set.');
  return brief;
}

// Read one atomic snapshot. An agent can keep using --deck while the
// terminal stays open. A stale response is rejected when it returns.
function liveBrief(data) {
  const style = id => id === null || cards.some(c => c.style === id);
  const list = ids => Array.isArray(ids) && ids.length<=8 && ids.every(style);
  if (typeof data?.setId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(data.setId) ||
      !Number.isSafeInteger(data.revision) || data.revision < 0 || data.revision >= 0xffffffff ||
      !style(data.playing) || !list(data.pinned) || !list(data.queue) || !list(data.skipped) ||
      typeof data.arc !== 'string' || !Object.hasOwn(arcs,data.arc))
    throw new RangeError('Use a snapshot from deck.json.');
  const {playing, clock, pinned, skipped, arc, feedback, revision, recent = []} = data;
  if (!list(recent) || recent.includes(null)) throw new RangeError('Use the recent style IDs in deck.json.');
  let current;
  if (clock !== undefined) {
    if (!Array.isArray(clock?.meter) || ![2,4,8,16].includes(clock.meter[1]) || clock.meter[0]>24)
      throw new RangeError('Use the meter in deck.json.');
    if (clock.track!==undefined && (!Number.isSafeInteger(clock.track) || clock.track<1))
      throw new RangeError('Use a snapshot from deck.json.');
    current = onAir({style:playing, tempo:clock.tempo, meter:clock.meter, key:clock.key});
  } else if (playing) {
    current = librarySlot(playing);
  }
  return {onAir:current, track:clock?.track, pinned, skipped, recent, arc, feedback, revision, example:{setId:data.setId}};
}

// Vary a new run but keep retries on the same track deterministic. A
// prior mark can describe a groove without calling back the same record.
function liveRotation({track, onAir, feedback}, excluded) {
  const index = cards.findIndex(c=>c.style===onAir.style) + 1;
  const turn = Math.imul(track-1,cards.length+1) + index;
  const avoid = [...excluded];
  if (Array.isArray(feedback)) for (const mark of feedback) {
    if (Number.isSafeInteger(mark?.track) && mark.track<track && track-mark.track<=maxSlots)
      avoid.push(mark.style);
  }
  return {seed:(1 + Math.imul(turn,maxSlots)) >>> 0, avoid};
}

function number(raw, fallback) {
  if (raw===undefined) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw)>0xffffffff) throw new RangeError('Use a whole number from 0 to 4294967295.');
  return Number(raw);
}

export async function runSet(args) {
  const str={type:'string'};
  const {values:v,positionals:names}=parseArgs({args,allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},request:str,deck:str,revision:str,from:str,arc:str,count:str,seed:str,fresh:{type:'boolean'}
  }});
  if (v.help) return console.log(help);
  if (names.length && (v.arc!==undefined || v.count!==undefined))
    throw new RangeError('Use a list of style IDs or a direction and count.');
  if (v.request!==undefined && v.deck!==undefined)
    throw new RangeError('Choose either --request or --deck.');
  const brief=v.deck!==undefined ? await read(v.deck,true) :
    v.request===undefined ? null : await read(v.request);
  if (!brief?.onAir && v.deck!==undefined && v.from===undefined && !names.length)
    throw new RangeError('Wait for the playing clock or choose a starting style with --from.');
  const current=brief?.onAir && v.from===undefined ? onAir(brief.onAir) : librarySlot(v.from ?? 'club');
  const count=number(v.count,4);
  const excluded = [...(brief?.pinned ?? []), ...(brief?.skipped ?? []), brief?.onAir?.style];
  const live = v.deck!==undefined && !names.length && v.from===undefined;
  if (live) excluded.push(...brief.recent);
  const {seed,avoid} = live && v.seed===undefined && brief.track>1
    ? liveRotation(brief,excluded)
    : {seed:number(v.seed,1),avoid:excluded};
  const pinned = v.from===undefined ? brief?.pinned : undefined;
  const choices = names.length ? names.map(style=>({style})) :
    chooseSet(current,{seed,arc:v.arc ?? brief?.arc,count,avoid,pinned,feedback:brief?.feedback});
  const tracks=v.fresh ? choices.map(({style},i)=>({style,seed:(seed+i)>>>0})) : choices;
  const setId=brief?.example.setId ?? 'manual';
  const after=v.deck===undefined ? 0 : brief.revision;
  const response=JSON.stringify({setId,revision:number(v.revision,after+1),tracks},null,2);
  parseSet(response,setId,after);
  console.log(response);
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {highlightFor, listeningSet} from '../examples/listening.mjs';
import {exits, grooves} from './library-grooves.mjs';
import {checkedMarks, grooveDistance, preferences} from './groove.mjs';
import {entryTime, mixNames} from '../track/entry.mjs';
import {formatKey, mod, parseKey} from '../track/theory.mjs';
import {parseTrack, resolveScene, sceneMeter} from '../track/parse.mjs';
import {performanceFor} from '../studio/core.mjs';
import {randomSource} from './generate.mjs';
import {produce} from './production.mjs';

// This is a curator's estimate of the energy of the performance as a whole.
// djContext.energy instead measures a single bar, which can be a rest.
const levels = [
  'ambient impressionist renaissance yaman lofi',
  'bossa romantic hiphop dub chamber folk gamelan mande sizhu samai minimal',
  'celtic jazz reggae citypop synthwave process classical baroque cinematic tango blues flamenco amapiano club',
  'funk latin disco garage techno rock shoegaze chiptune bluegrass huayno gospel secondline klezmer afro highlife',
  'metal footwork trap dnb hyperpop industrial kopanitsa'
].map(group => new Set(group.split(' ')));

function opening(score) {
  const t = parseTrack(score);
  const intro = resolveScene(t,t.form[0]);
  const tempo = Number(intro.get('tempo')?.value) || t.tempo;
  const key = intro.get('key')?.value;
  return {tempo, key: key && key !== '.' ? key : formatKey(t.key), meter: sceneMeter(t, intro)};
}

export const cards = listeningSet.map(({source, title, style: name, family, a, cue}) => ({
  style: source.style, title, name, family, ...opening(a), cue,
  energy: 1 + levels.findIndex(group => group.has(source.style))
}));
const library = new Map(cards.map((card, i) => [card.style, {...card, score:listeningSet[i].a}]));
const byScore = new Map(listeningSet.map(song => [song.a, song.source.style]));
const fail = message => { throw new RangeError(message); };
const valid = n => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
const session = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
export const maxSlots = 8;
// One complete library arrangement plus the revision and queue metadata.
export const setLimit = 32 * 1024;
export const arcs = {keep:'Keep the pulse', lift:'Build energy', ease:'Ease off', roam:'Change styles'};

export function librarySlot(style, source = 'local') {
  if (!library.has(style)) fail('Choose a style from the library.');
  return {...library.get(style), source};
}

// These are listening paths through the album. A record can join
// several paths. For instance, a disco bass line can carry a funk set
// into the club run. The style index keeps one home for each record.
const paths = [
  'club disco garage techno',
  'techno industrial garage footwork dnb',
  'dub reggae hiphop lofi',
  'dub trap footwork dnb',
  'trap hyperpop footwork dnb industrial',
  'minimal process ambient impressionist cinematic',
  'lofi bossa jazz',
  'lofi hiphop funk',
  'lofi ambient',
  'hiphop funk secondline',
  'reggae highlife',
  'reggae latin',
  'metal industrial',
  'shoegaze cinematic ambient',
  'minimal lofi',
  'chiptune industrial',
  'celtic baroque',
  'impressionist gamelan sizhu',
  'sizhu chamber',
  'chamber folk',
  'kopanitsa klezmer tango',
  'chiptune process',
  'gospel funk',
  'minimal club',
  'process gamelan',
  'synthwave disco citypop funk',
  'synthwave chiptune hyperpop',
  'rock shoegaze metal',
  'jazz bossa blues gospel secondline',
  'afro funk disco secondline',
  'highlife afro mande',
  'amapiano club disco garage',
  'highlife amapiano bossa',
  'latin afro bossa tango',
  'blues rock folk',
  'bluegrass celtic folk',
  'bluegrass blues rock',
  'klezmer celtic kopanitsa huayno',
  'klezmer tango flamenco samai',
  'huayno folk flamenco mande',
  'mande sizhu gamelan yaman',
  'yaman samai ambient',
  'renaissance baroque chamber classical romantic impressionist',
].map(line=>new Set(line.split(' ')));

// Compare the pulse the listener counts. A compound beat covers
// three eighths. A half-time chorus can share the faster track's beat.
const pulse = ({tempo,meter:[n,d]}) => d===8 && [6,9,12].includes(n) ? tempo*2/3 : tempo;
const familyOf = track => track.family ?? library.get(track.style)?.family;
const neighbors = (a,b) => paths.some(path=>path.has(a) && path.has(b));

// Compare the end of this arrangement with the next opening. A change
// to the entry, a different seed, or a private score can change the mix.
function fitBetween(current, card, exit) {
  const a = exit?.end ?? current;
  const fresh = familyOf(current) !== card.family;
  const close = neighbors(current.style,card.style);
  const same = a.meter.join() === card.meter.join();
  const shift = Math.abs(Math.log2(pulse(a)/pulse(card)));
  const gap = Math.min(shift,Math.abs(1-shift)+.15);
  const x=parseKey(a.key), y=parseKey(card.key);
  const tones = new Set(x.steps.map(n=>mod(x.tonic+n,12)));
  const common = y.steps.filter(n=>tones.has(mod(y.tonic+n,12))).length;
  const overlap = common / Math.min(x.steps.length,y.steps.length);
  const layered = exit?.blend?.includes(card.style) ? 1.95 : exit?.pickup?.includes(card.style) ? 1.7 : 0;
  const fit = (same ? 1.4 : 0) + (1-gap*2)*3.7 + (overlap-.5)*3.4 + layered;
  const groove = Object.hasOwn(grooves,current.style) ? grooves[current.style] : null;
  const distance = groove ? grooveDistance(groove,grooves[card.style]) : 0;
  return {fresh,close,fit,gap,distance};
}

// Only the finite catalog can populate this cache. A player's musical
// clock and a project's own key stay local to the current search.
const edges = new Map();
function libraryArrangement(current) {
  const base = library.get(current.style);
  return base && current.seed===undefined && (!current.score || current.score===base.score) &&
    current.key===base.key && current.tempo===base.tempo && current.meter.join()===base.meter.join();
}
function linksFrom(current) {
  const known = libraryArrangement(current);
  if (known && edges.has(current.style)) return edges.get(current.style);
  const exit = known ? exits[current.style] : undefined;
  const links = cards.map(card=>fitBetween(current,card,exit));
  if (known) edges.set(current.style,links);
  return links;
}

// In these arrangements the next section brings in a fuller rhythm
// part without changing the opening key, meter, or tempo. A sparse
// ending leaves room for the intro. A driving one can go straight in.
const liftBars = {
  garage:9, dnb:9, amapiano:9, footwork:5, hyperpop:5,
  metal:5, rock:5, shoegaze:5, afro:5, funk:5
};
const drivingEnds = new Set([
  'club','techno','disco','garage','footwork','trap','chiptune','metal',
  'blues','gospel','secondline','funk','afro','highlife'
]);

export function chooseSet(start, {arc='keep', count=4, seed=1, avoid=[], pinned=[], feedback=[]}={}) {
  if (typeof arc!=='string' || !Object.hasOwn(arcs,arc)) fail('Choose keep, lift, ease, or roam.');
  if (!valid(count) || count < 1 || count > maxSlots) fail('Choose one to eight tracks.');
  if (!valid(seed)) fail('Use a whole-number seed between 0 and 4294967295.');
  const weights = preferences(feedback,grooves);
  const r = randomSource(seed);
  const excluded = new Set([...avoid,...pinned,start.style]);
  // A pin is played before the first suggestion. Start the run there.
  const anchor = library.get(pinned.at(-1)) ?? start;
  const firstFamily = familyOf(anchor);
  const directed = arc==='lift' || arc==='ease';
  const influence = directed ? 14 : arc==='keep' ? 10 : 7;
  const variation = directed ? 4 : arc==='roam' ? 5 : 2.7;
  let runs = [{last:anchor,path:[],score:0}];
  for (let index=0; index<count; index++) {
    const step = 1 + Math.floor(index/2);
    const target = arc === 'ease' ? Math.max(1,anchor.energy-step)
      : arc === 'lift' ? Math.min(5,anchor.energy+step) : anchor.energy;
    // Use one random draw per slot and song. Trying another path must
    // not change the variation assigned to its neighbors.
    const bias = cards.map(card=>(weights.get(card.style) ?? 0) * influence /
      (1 + .12 * index) + r()*variation);
    const candidates=[];
    for (const {last,path,score} of runs) {
      const links = linksFrom(last);
      for (const [i,card] of cards.entries()) {
        if (excluded.has(card.style) || path.includes(card)) continue;
        const {fresh,close,fit,gap,distance} = links[i];
        const difference = Math.abs(target-card.energy);
        let points;
        if (arc==='roam') {
          // Travel by family, retaining a common pulse or shared tones.
          const heard = path.some(q=>q.family===card.family) || firstFamily===card.family;
          points = (fresh?5:0) + fit*.59 - (close?1:0) - Math.abs(last.energy-card.energy)*.5 - (heard?2:0);
        } else {
          // Keep the first handoff close even when a distant track
          // offers a better route to the target two records later.
          const detour = index===0 ? 4 : 1.6;
          points = fit + (fresh?0:1.4) + (close?4.9:-detour) - difference * (directed?5.6:1.7);
          if (directed) {
            const reverse = arc==='lift' ? last.energy-card.energy : card.energy-last.energy;
            points -= 2 * Math.max(0,reverse) + 3 * gap;
            // A listener's bar marks take precedence over a guess from the whole track.
            if (!weights.size) points -= 6 * distance;
          }
        }
        candidates.push({last:card, path:[...path,card], score:score+(points+bias[i])*(directed ? .5 : .68)**index});
      }
    }
    if (!candidates.length) fail('No more styles are available. Clear the skipped tracks.');
    // Keep five alternatives. This lets a good second handoff improve
    // the first choice without enumerating every possible queue.
    runs=candidates.sort((a,b)=>b.score-a.score).slice(0,5);
  }
  return runs[0].path.map(({style},i,path)=>{
    const previous = i ? path[i-1] : anchor;
    const bar = arc==='lift' && drivingEnds.has(previous.style) && libraryArrangement(previous) && liftBars[style];
    if (bar && feedback.some(mark=>mark.style===style && mark.bar<bar && mark.preference==='more'))
      return {style};
    return bar ? {style,bar} : {style};
  });
}

// Only public library identifiers and musical metadata cross the boundary.
// In particular, a project title, history and raw score stay in the editor.
export function onAir({style,tempo,key,meter,energy}) {
  const card = library.get(style);
  if (!Number.isFinite(tempo) || tempo < 20 || tempo > 300 || !Array.isArray(meter) ||
      meter.length !== 2 || !meter.every(n => Number.isInteger(n) && n > 0 && n <= 32))
    fail('Use the tempo and meter from the set request.');
  if (typeof key !== 'string' || key.length > 128) fail('Use the key from the set request.');
  return {style:card?.style ?? null, key:formatKey(parseKey(key)), tempo, meter:[...meter],
    energy:card?.energy ?? (Number.isInteger(energy) && energy>=1 && energy<=5 ? energy : 3)};
}

export function makeBrief(current, instruction, queue, {arc = 'keep', skipped = [], feedback=[]} = {}) {
  if (!session(current.setId)) fail('Open the set again for a new request.');
  if (typeof instruction !== 'string' || !instruction.trim() || instruction.length>1000)
    fail('Give a direction in 1 to 1,000 characters.');
  const start = onAir(current);
  const pinned = queue.filter(slot=>slot.source==='manual').map(slot=>slot.style).filter(Boolean);
  const example = {setId:current.setId, revision:1,
    tracks:chooseSet(start,{count:3,arc,pinned,avoid:skipped,feedback})};
  return {kind:'dj-set', version:1, instruction:instruction.trim(), onAir:start, arc,
    queue:queue.map(slot=>slot.style), pinned, skipped,
    ...(feedback.length ? {feedback:checkedMarks(feedback,grooves)} : {}),
    grooveGuide:'Marks describe one bar. Library grooves describe a whole track. Compare attacks per four quarter notes, the percent of attacks between beats (offbeat), and the percent of time with a note lasting a beat or more (held).',
    mixGuide:'For library arrangements at their usual entrance, end gives a changed closing pulse, key, or meter. Blend and pickup list compatible next styles. Studio checks the actual cue again.',
    library:cards.map(card=>({...card,groove:grooves[card.style],...exits[card.style]})),
    format:'Choose one to eight different style IDs in order. Supply a seed for a fresh score. An original track can be a score field containing compact v19 instead of a style. Use the same setId and increase revision for each new queue. Energy runs from 1 to 5. Use IDs for library tracks. Optional bar chooses the first bar to play, counting from 1. On library tracks without a seed, bar can also be "highlight". Optional mix can be "auto", "drums" for a drum pickup when possible, "echo", or "cut". Write one JSON object up to ' + setLimit / 1024 + ' KiB.',
    example};
}

const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function resolveSlot(item,source) {
  const fields=Object.keys(item);
  if (fields.length===1 && typeof item.score==='string') {
    const known = byScore.get(item.score);
    if (known) return librarySlot(known,source);
    const p = performanceFor(item.score);
    return {...opening(item.score), score:item.score, style:null, title:p.track.title || 'Original',
      name:'Original score', energy:3, source};
  }
  if (fields.some(key=>!['style','seed'].includes(key))) fail('Use a style with an optional seed, or a score.');
  const entry = librarySlot(item.style,source);
  if (item.seed === undefined) return entry;
  if (!valid(item.seed)) fail('Use a whole-number seed between 0 and 4294967295.');
  const score = produce({style:item.style,seed:item.seed});
  const p = performanceFor(score);
  return {...entry,...opening(score),score,title:p.track.title,seed:item.seed};
}

// A cue belongs to an occurrence, so it also works when the same
// scene returns in another key. Resolve highlights before queueing.
export function withCue(entry, {bar, mix = 'auto'}, performance) {
  if (typeof mix!=='string' || !Object.hasOwn(mixNames,mix)) fail('Choose a mix from auto, drums, echo, or cut.');
  if (bar !== undefined) {
    const p = performance ?? performanceFor(entry.score);
    if (bar === 'highlight') {
      const song = listeningSet.find(s=>s.a===entry.score);
      if (!song) fail('Choose a highlight on a library track without a seed.');
      bar = highlightFor(song,p).bar;
    }
    entryTime(p, bar);
  }
  const result = {...entry};
  if (bar !== undefined) result.bar = bar; else delete result.bar;
  if (mix !== 'auto') result.mix = mix; else delete result.mix;
  return result;
}

function slot(item, source) {
  if (!object(item)) fail('List each track as an object.');
  const {bar, mix, ...track} = item;
  return withCue(resolveSlot(track,source),{bar,mix});
}

export function parseSet(raw, setId, after = 0, source = 'agent') {
  if (typeof raw !== 'string' || raw.length > setLimit || new TextEncoder().encode(raw).length > setLimit)
    fail('Use one JSON set up to ' + setLimit / 1024 + ' KiB.');
  let data;
  try { data = JSON.parse(raw); } catch { fail('Paste one complete set in JSON.'); }
  if (!object(data) || !session(setId) || data.setId !== setId) fail('That reply belongs to a different set.');
  const {revision,tracks} = data;
  if (!valid(revision) || revision <= after) fail('Use a newer revision number for this set.');
  if (!Array.isArray(tracks) || tracks.length<1 || tracks.length>maxSlots) fail('Choose one to eight tracks.');
  const next = tracks.map(t=>slot(t,source));
  if (new Set(next.map(x=>x.style ?? x.score)).size!==next.length ||
      new Set(next.map(x=>x.score)).size!==next.length) fail('Leave each track in the set once.');
  return {revision,tracks:next};
}

// Keep manual choices in order, even when the agent revises its whole run.
// The deck already in a crossfade belongs to playback until it completes.
export function applySet(incoming, current, {active, mixing=false, veto=[]}) {
  const fixed=current.filter((slot,i)=>slot.source==='manual'||(mixing && i===0));
  // A seeded track can come back as a literal score in the next reply.
  // Match both its style and its actual bytes, even for unnamed originals.
  const taken=new Set([active,...fixed].flatMap(x=>[x.style ?? x.score,x.score]).concat(veto));
  const next=incoming.filter(x=>!taken.has(x.style ?? x.score)&&!taken.has(x.score));
  if (!next.length || fixed.length >= maxSlots) fail('No room for these choices. The queue stays as written.');
  return [...fixed,...next].slice(0,maxSlots);
}

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import test from 'node:test';
import assert from 'node:assert/strict';
import {grooveFor, grooveDistance} from '../compose/groove.mjs';
import {cards, chooseSet, librarySlot, makeBrief} from '../compose/set.mjs';
import {grooves} from '../compose/library-grooves.mjs';
import {performanceFor} from '../studio/core.mjs';
import {markHere, markPress, withMark, deckWriter} from '../studio/dj-feedback.mjs';

test('a preference follows the pressed bar across a deck change, without its title', () => {
  let track=1;
  const current = {title:'Private',style:null,score:'v19.Private'};
  const desk = {current,clockState:()=>({track,bar:8})};
  const first = markHere(desk,'more');
  track++;
  current.style = 'techno';
  const next = withMark([first],markHere(desk,'less'));
  assert.deepEqual(next,[{track:1,bar:8,style:null,preference:'more'},
    {track:2,bar:8,style:'techno',preference:'less'}]);
  let marks = withMark(next,markHere(desk,'more'));
  assert.equal(marks.length,2);
  assert.equal(marks[1].preference,'more');
  for (track=3; track<=19; ++track) marks = withMark(marks,markHere(desk,'less'));
  assert.deepEqual(marks.map(m=>m.track),[12,13,14,15,16,17,18,19]);
});

test('a stalled clock update cannot build a queue of obsolete bar numbers', async () => {
  const sent=[], first = Promise.withResolvers();
  const put = deckWriter(data=>{sent.push(data);return first.promise;},()=>true,assert.fail);
  const published = put({bar:3,revision:1});
  const feedback = [{bar:4,track:3,style:'techno',preference:'more'}];
  for(let bar=4; bar<=250; bar++) put({bar,revision:2,feedback});
  assert.equal(sent.length,1);
  first.resolve(true);
  await published;
  await put({bar:250,revision:2,feedback});
  assert.deepEqual(sent,[{bar:3,revision:1},{bar:250,revision:2,feedback}]);
});
test('after a failed publication, resend the latest bar, and retire outstanding callbacks at session end', async () => {
  let live=true, missed=0;
  const sent=[], last=Promise.withResolvers();
  const put=deckWriter(data=>{
    sent.push(data);
    if (sent.length===1) throw new Error('offline');
    return sent.length===2 || last.promise;
  },()=>live,()=>missed++);
  await put({bar:1});
  await put({bar:1});
  const writing=put({bar:2});
  put({bar:3});
  live=false;
  last.resolve(false);
  await writing;
  await put({bar:4});
  assert.deepEqual(sent,[{bar:1},{bar:1},{bar:2}]);
  assert.equal(missed,1);
});
test('a change reverted during a write does not publish the abandoned state', async () => {
  const sent=[], hold=Promise.withResolvers();
  const put=deckWriter(data=>{sent.push(data);return hold.promise;},()=>true,assert.fail);
  const writing=put({bar:3});
  put({bar:4});
  put({bar:3});
  hold.resolve(true);
  await writing;
  assert.deepEqual(sent,[{bar:3}]);
});

test('a held chord crosses a 6/8 bar line and early kicks belong to their own bar', () => {
  const performance={seconds:3,beats:6,parts:[{role:'drums'},{role:'chords'}],
    sections:[{start:0,startBar:0,bars:2,tempo:120,beatsPerBar:3}],events:[
      {part:0,lane:'h',t:0,d:.1,section:0},
      {part:1,t:.25,d:2,section:0},
      {part:0,lane:'k',t:1.48,d:.1,section:0},
      {part:0,lane:'s',t:2,d:.1,section:0},
      {part:0,lane:'k',t:2.5,d:.1,section:0},
    ]};
  assert.deepEqual(grooveFor(performance,1),{kick:0,snare:0,percussion:1,bass:0,melody:0,chords:1,offbeat:50,held:83});
  assert.deepEqual(grooveFor(performance,2),{kick:3,snare:1,percussion:0,bass:0,melody:0,chords:0,offbeat:0,held:50});
  assert.equal(grooveFor(performance).held,67);
  assert.throws(()=>grooveFor(performance,3),/bar/);
});

test('the reviewed brief contains counts from the sounding project and no nested score or title', () => {
  const performance=performanceFor(librarySlot('club').score);
  const desk={current:{style:null},performance,clockState:()=>({track:3,bar:9})};
  const mark=markHere(desk,'more');
  assert.deepEqual(mark.groove,grooveFor(performance,9));
  const start={...cards[0],setId:'fresh'};
  const withFeedback=feedback=>makeBrief(start,'Ease out',[],{feedback});
  const brief=withFeedback([{...mark,title:'Secret',groove:{...mark.groove,project:'Secret'}}]);
  assert.deepEqual(brief.feedback,[mark]);
  assert.equal(JSON.stringify(brief).includes('Secret'),false);
  assert.deepEqual(brief.example.tracks,chooseSet(brief.onAir,{count:3,feedback:[mark]}));
  for (const change of [{held:-1},{offbeat:101},{bass:1.5},{chords:'Title'},{kick:undefined}])
    assert.throws(()=>withFeedback([{...mark,groove:{...mark.groove,...change}}]),RangeError);
  assert.throws(()=>withFeedback(Array(9).fill(mark)),RangeError);
  assert.throws(()=>withFeedback([{...mark,style:'constructor'}]),RangeError);
  const old={track:1,bar:7,style:null,preference:'less'};
  assert.deepEqual(withFeedback([old]).example,withFeedback([]).example);
});

test('the first automatic pick moves toward or away from the marked groove in every style', () => {
  let changed=0;
  for (const current of cards) {
    const style=current.style;
    const performance=performanceFor(librarySlot(style).score);
    const groove=grooveFor(performance);
    assert.deepEqual(groove,grooves[style]);
    const dist=feedback=>{
      const [choice]=chooseSet(current,{seed:7,count:1,feedback});
      return grooveDistance(grooves[choice.style],groove);
    };
    const normal=dist([]);
    const more=dist([{style,track:1,bar:1,preference:'more',groove}]);
    const less=dist([{style,track:1,bar:1,preference:'less',groove}]);
    assert.ok(more<=normal && normal<=less,style);
    if (more<less) changed++;
  }
  assert.ok(changed>cards.length/3);
});

test('a missed publication recovers only after the latest deck reaches the session', async()=>{
  const updates=[], second=Promise.withResolvers(), third=Promise.withResolvers();
  const put=deckWriter(
    ({bar})=>bar===1 ? false : bar===2 ? second.promise : third.promise,
    ()=>true, ()=>updates.push('missed'), ()=>updates.push('current'));
  await put({bar:1});
  const writing=put({bar:2});
  put({bar:3});
  second.resolve(true);
  await second.promise;
  assert.deepEqual(updates,['missed']);
  third.resolve(true);
  await writing;
  await put({bar:4});
  assert.deepEqual(updates,['missed','current']);
});

test('each lift cue brings the rhythm section in on a compatible downbeat', () => {
  const choose = (from,style,arc) => chooseSet(librarySlot(from),{
    arc,count:1,avoid:cards.filter(c=>c.style!==style).map(c=>c.style)
  })[0];
  const cues=[];
  for (const {style} of cards) {
    if (style==='techno') continue;
    const {bar}=choose('techno',style,'lift');
    if (!bar) continue;
    cues.push(style);
    const p=performanceFor(librarySlot(style).score);
    const [intro,section]=p.sections;
    assert.equal(bar,section.startBar+1,style);
    for (const field of ['key','meter','tempo']) assert.deepEqual(section[field],intro[field],style);
    const {kick,bass}=grooveFor(p,bar);
    assert.ok(kick && bass,style);
    for (const arc of ['keep','ease','roam']) assert.deepEqual(choose('techno',style,arc),{style});
  }
  assert.ok(cues.includes('garage'));
  assert.deepEqual(choose('shoegaze','rock','lift'),{style:'rock'});
});

test('a changed on-air arrangement cannot select a lift cue from the catalog ending', () => {
  const avoid=cards.filter(c=>c.style!=='garage').map(c=>c.style);
  const choose = start => chooseSet(start,{arc:'lift',count:1,avoid})[0];
  const record=librarySlot('techno');
  assert.deepEqual(choose(record),{style:'garage',bar:9});
  for (const different of [{tempo:58}, {meter:[3,4]}, {seed:0}, {score:'v19.Out/p:piano/A=chords:C;p:C4'}])
    assert.deepEqual(choose({...record,...different}),{style:'garage'});
});

test('a request for more of an intro keeps that intro in a lift', () => {
  const avoid=cards.filter(c=>c.style!=='garage').map(c=>c.style);
  const feedback=[{track:2,style:'garage',bar:1,preference:'more'}];
  const [track]=chooseSet(librarySlot('techno'),{arc:'lift',count:1,avoid,feedback});
  assert.deepEqual(track,{style:'garage'});
});

test('Space and the pointer mark the pressed bar, including across a handoff', () => {
  let track = 1;
  const desk = {current:{style:null},clockState:()=>({track,bar:3})};
  const button = {};
  const click = markPress(button,desk,'less');
  button.onkeydown({key:' '});
  track++;
  button.onkeydown({key:' ',repeat:true});
  assert.equal(click({detail:0}).track,1);
  assert.equal(click({detail:0}).track,2);
  button.onpointerdown({isPrimary:true,button:0});
  track++;
  assert.equal(click({detail:1}).track,2);
  button.onkeydown({key:' '});
  button.onblur();
  track++;
  assert.equal(click({detail:0}).track,4);
  button.onpointerdown({isPrimary:true,button:0});
  button.onpointercancel();
  track++;
  assert.equal(click({detail:1}).track,5);
});

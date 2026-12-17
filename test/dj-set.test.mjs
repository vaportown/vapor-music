// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cards, chooseSet, onAir, makeBrief, parseSet, applySet, librarySlot, setLimit} from '../compose/set.mjs';
import {styleNames} from '../compose/styles.mjs';

const context = {setId:'desk-23', style:'club', tempo:119, key:'Fm', meter:[4,4], energy:3};
const active = librarySlot('club');
const pack = (styles, revision=1) => JSON.stringify({setId:context.setId, revision, tracks:styles.map(style=>({style}))});
const command = (args, input='') => spawnSync(process.execPath,
  [fileURLToPath(new URL('../bin/vapor-music.mjs',import.meta.url)),'set',...args], {input,encoding:'utf8'});

test('every track can lead a set, and a direction changes the next run without duplicates', () => {
  assert.deepEqual(cards.map(c=>c.style).sort(), [...styleNames].sort());
  for(const current of cards){
    const recent = ['trap','techno','gospel','gamelan'];
    const fill = arc => chooseSet(current, {arc,count:4,seed:7,avoid:recent});
    assert.deepEqual(fill('keep'),fill('keep'));
    const more = fill('lift'), less = fill('ease');
    const energy = picks => picks.reduce((v,x)=>v+cards.find(c=>c.style===x.style).energy,0);
    assert.ok(energy(more)>energy(less),current.style);
    for(const picks of [more,less,fill('keep'),fill('roam')]){
      assert.equal(new Set(picks.map(x=>x.style)).size,4);
      assert.ok(picks.every(x=>![current.style,...recent].includes(x.style)));
    }
  }
});

test('the DJ sees musical metadata and direction, never the source project or its history', () => {
  const brief = makeBrief({...context,score:'v19.Private',title:'Hidden',secret:'private'},'A slow build',[active]);
  assert.ok(!JSON.stringify(brief).includes('Private')&&!JSON.stringify(brief).includes('Hidden'));
  assert.equal(brief.example.setId,context.setId);
  assert.equal(brief.instruction,'A slow build');
  assert.equal(brief.library.length,52);
  assert.match(brief.format,/32 KiB/);
  assert.equal(parseSet(JSON.stringify(brief.example),context.setId).tracks.length,3);
  assert.ok(JSON.stringify(brief).length<64000);
});

test('a replacement rejects old replies, malformed slots and an oversized set as one unit', () => {
  const bad = [
    '{', 'null', '{}', pack([]),pack(['dub','dub']),pack(['house']),pack(['dub'],0),
    pack(['dub']).replace('desk-23','another'),pack(styleNames.slice(0,9)),
    ...[{style:'dub',seed:-1},{style:'club',url:'https://example.org'},{score:'v19/tempo=90'},null,
      {style:'dance',score:active.score},{score:'v19/keys:bogus/A=keys:1'}].map(
      t=>JSON.stringify({setId:context.setId,revision:1,tracks:[{style:'dub'},t]}))
  ];
  for(const input of bad)assert.throws(()=>parseSet(input,context.setId),RangeError);
  assert.throws(()=>parseSet(pack(['dub']),context.setId,1),/newer/);
  assert.equal(setLimit,32*1024);
  const exact=pack(['dub']).padEnd(setLimit);
  assert.equal(parseSet(exact,context.setId).tracks[0].style,'dub');
  assert.throws(()=>parseSet(exact+' ',context.setId),/32 KiB/);
  assert.throws(()=>parseSet(exact.slice(0,-1)+'é',context.setId),/32 KiB/);
});

test('a new agent choice preserves pinned picks, the mixing deck and vetoes', () => {
  const sent = parseSet(pack(['dub','garage','jazz','bossa','club','metal']),context.setId);
  const current = [librarySlot('dub'),librarySlot('lofi','manual'),librarySlot('garage','manual'),librarySlot('folk')];
  const result=applySet(sent.tracks,current,{mixing:true,active,veto:['jazz']});
  assert.deepEqual(result.map(x=>x.style), ['dub','lofi','garage','bossa','metal']);
  assert.equal(result[0],current[0]);
  assert.deepEqual(current.map(x=>x.style), ['dub','lofi','garage','folk']);
  assert.throws(()=>applySet([librarySlot('club')],current,{active}),/queue/);
});

test('a manual set can include an original score and a new composition from the library palette', () => {
  const response = {setId:'manual',revision:1,tracks:[{score:'v19.A/tempo=102/p:piano/A=chords:Am;p:K1-3-'},{style:'tango',seed:314}]};
  const {tracks:[own,generated]} = parseSet(JSON.stringify(response),'manual');
  assert.equal(own.score,response.tracks[0].score);
  assert.notEqual(generated.score,librarySlot('tango').score);
  assert.match(generated.score,/seed=314/);
});

test('the set CLI handles a reviewed brief, a numbered revision, and unusable input', () => {
  const request=makeBrief(context,'Swap styles',[]);
  for(const args of [['--count','3','--arc','ease'],['gospel','blues','secondline']]){
    const result=command(['--request','-','--revision','5',...args],JSON.stringify(request));
    assert.equal(result.status,0,result.stderr);
    const set=parseSet(result.stdout,context.setId,4);
    assert.equal(set.tracks.length,3);
    if(args[0]==='gospel')assert.deepEqual(set.tracks.map(t=>t.style),args);
  }
  for(const args of [['--request','-'],['dub','dub'],['--count','0'],['--from','invalid'],['--revision','1.5'],['--arc','unknown']]){
    const r=command(args,'{"private":"concealed"}');
    assert.notEqual(r.status,0,args.join(' '));
    assert.equal(r.stdout,'');
    assert.doesNotMatch(r.stderr,/concealed/);
  }
});

test('each complete library score fits in a set reply with room for the arrangement',()=>{
  for(const {style} of cards){
    const raw=JSON.stringify({setId:context.setId, revision:1, tracks:[{score:librarySlot(style).score}]});
    assert.equal(parseSet(raw,context.setId).tracks[0].style,style);
  }
});

test('score and style aliases cannot duplicate a current, pinned, or skipped track',()=>{
  const parse=tracks=>parseSet(JSON.stringify({setId:'manual',revision:1,tracks}),'manual').tracks;
  const copy={score:librarySlot('jazz').score};
  assert.throws(()=>parse([{style:'jazz'},copy]),/once/);
  const [canonical]=parse([copy]);
  assert.equal(canonical.style,'jazz');
  assert.throws(()=>applySet([canonical],[],{active,veto:['jazz']}),/queue/);
  assert.throws(()=>applySet(parse([{score:active.score}]),[],{active}),/queue/);
  const [seeded]=parse([{style:'jazz',seed:21}]);
  const [raw]=parse([{score:seeded.score}]);
  assert.throws(()=>applySet([raw],[],{active:seeded}),/queue/);
  assert.throws(()=>applySet([raw],[{...seeded,source:'manual'}],{active}),/queue/);
});

test('the reviewed queue, direction, and recent skips also guide a pasted DJ request', () => {
  const pinned = librarySlot('garage', 'manual');
  const own = {style: null, score: 'v19.Title', source: 'agent'};
  const arc = 'lift';
  const skipped = chooseSet(context, {arc, count: 2}).map(track => track.style);
  const brief = makeBrief(context, 'Keep it moving', [pinned, own], {arc, skipped});
  assert.deepEqual(brief.queue, ['garage', null]);
  assert.equal(brief.arc, arc);
  assert.deepEqual(brief.skipped, skipped);
  assert.doesNotMatch(JSON.stringify(brief), /v19\.Title/);
  const avoid = [...skipped, pinned.style];
  const expected = chooseSet(pinned, {arc, count: 3, avoid:[...avoid,context.style]});
  assert.deepEqual(brief.example.tracks, expected);
  const result = command(['--request', '-', '--count', '3'], JSON.stringify(brief));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).tracks, expected);
});

test('energy and feel guide the pulse, including compound and half-time grooves', () => {
  for (const card of cards) assert.ok(card.energy >= 1 && card.energy <= 5,card.style);
  const pairs = {
    synthwave:'citypop disco funk club minimal chiptune',
    club:'disco techno garage minimal synthwave amapiano',
    garage:'techno club disco dnb footwork',
    dub:'reggae hiphop lofi trap',
    classical:'chamber baroque romantic impressionist renaissance',
    jazz:'bossa blues gospel secondline funk latin',
    dnb:'trap hyperpop footwork industrial',
    bluegrass:'celtic folk blues rock klezmer',
  };
  for (const [from,ids] of Object.entries(pairs)) for (const seed of [1,9,14,25,37]) {
    const [next]=chooseSet(librarySlot(from),{seed,count:1});
    assert.ok(ids.split(' ').includes(next.style),from+' leads to '+next.style);
  }
});

test('manual and agent replies can specify entry and mix without partially accepting a bad cue',()=>{
  const read=t=>parseSet(JSON.stringify({setId:'yes',revision:2,tracks:[{style:'garage'},t]}),'yes').tracks[1];
  const t=read({style:'techno',bar:9,mix:'cut'});
  assert.equal(t.bar,9);
  assert.equal(t.mix,'cut');
  const written=read({score:librarySlot('techno').score,bar:2,mix:'echo'});
  assert.deepEqual([written.style,written.bar,written.mix],['techno',2,'echo']);
  const highlight=read({style:'jazz',bar:'highlight',mix:'drums'});
  assert.ok(highlight.bar>1);
  for (const extra of [{bar:1000},{bar:0},{bar:true},{bar:NaN},{mix:1},{mix:'blend'},{mix:null},
      {seed:1,bar:'highlight'},{bar:'hook'},{from:1}]) assert.throws(()=>read({style:'dub',...extra}),RangeError);
});

test('a live deck advances its revision and keeps the playing track, pins, and skips out of suggestions', () => {
  const deck={setId:'tonight',revision:8,playing:'disco',pinned:['garage'],skipped:['techno'],
    queue:['garage','club'],arc:'keep',clock:{tempo:118,key:'Am',meter:[4,4]}};
  const propose=(change={},args=[])=>command(['--deck','-',...args], JSON.stringify({...deck,...change}));
  const result=propose();
  assert.equal(result.status,0,result.stderr);
  const next=parseSet(result.stdout,deck.setId,deck.revision);
  assert.equal(next.revision,9);
  assert.equal(next.tracks.length,4);
  assert.ok(next.tracks.every(t=>!['disco','garage','techno'].includes(t.style)));
  const recent=next.tracks.map(t=>t.style);
  const rotated=parseSet(propose({recent}).stdout,deck.setId,deck.revision);
  assert.ok(rotated.tracks.every(t=>!recent.includes(t.style)));
  const called=parseSet(propose({recent},[recent[0]]).stdout,deck.setId,deck.revision);
  assert.equal(called.tracks[0].style,recent[0]);
  assert.equal(propose({playing:null}).status,0);
  assert.equal(propose({clock:undefined}).status,0);
  assert.equal(propose({playing:null,clock:undefined},['--from','folk']).status,0);
  for(const change of [{playing:null,clock:null},{playing:'unknown'},{revision:'8'},{revision:0xffffffff},
    {pinned:'garage'},{queue:[{}]},{skipped:Array(9).fill('folk')},{setId:'bad id'}, {feedback:[{}]},
    {clock:{...deck.clock,track:0}},{clock:{...deck.clock,track:'2'}},
    {recent:null},{recent:'garage'},{recent:['no-such-style']},{recent:Array(9).fill('folk')},{recent:[null]},
    {clock:{tempo:0,key:'A',meter:[4,4]}},{clock:{tempo:100,key:'A',meter:[4,3]}}]){
    assert.notEqual(propose(change).status,0,JSON.stringify(change));
  }
  for(const args of [['--request','-'],['--revision','7'],['--revision','8']])
    assert.notEqual(propose({},args).status,0);
});

test('a mark changes suggestions while an explicit list stays under the DJ’s control', () => {
  const brief=makeBrief(context,'Keep the bass line',[]);
  const give=preference=>JSON.stringify({...brief,feedback:[{
    track:1,bar:5,style:'club',preference,groove:{kick:4,snare:2,percussion:8,bass:7,chords:0,melody:1,offbeat:54,held:0}
  }]});
  const result=(mark,styles=[])=>JSON.parse(command(['--request','-',...styles],give(mark)).stdout);
  assert.notDeepEqual(result('more').tracks,result('less').tracks);
  const names=['dub','folk','garage'];
  for(const mark of ['more','less']) assert.deepEqual(result(mark,names).tracks,names.map(style=>({style})));
});

test('live choices follow the track and stay stable across revisions and explicit seeds', () => {
  const music = (track,revision,args=[],feedback=[]) => {
    const clock={track,tempo:119,key:'Fm',meter:[4,4]};
    const deck={setId:'floor',playing:'club',revision,clock,pinned:['garage'],skipped:['techno'],
      queue:['garage'],feedback,arc:'keep'};
    const result=command(['--deck','-','--count','3',...args],JSON.stringify(deck));
    assert.equal(result.status,0,result.stderr);
    return JSON.parse(result.stdout).tracks;
  };
  const first=music(1,0);
  const next=music(7,2);
  assert.notDeepEqual(first,next);
  assert.deepEqual(music(7,42),next);
  assert.deepEqual(music(7,42,['--seed','1']),first);
  const mark={track:6,bar:1,preference:'more',style:next[0].style};
  const marked=music(7,2,[],[mark]);
  assert.ok(marked.every(t=>!['club','garage','techno',mark.style].includes(t.style)));
});

test('the public clock and the library hear the same starting family', () => {
  const opts={arc:'roam',count:3};
  for (const card of cards)
    assert.deepEqual(chooseSet(onAir(card),opts),chooseSet(card,opts),card.style);
});

test('a DJ asking for three tracks at a time can roam beyond the first two batches', () => {
  let playing='club';
  const styles=[];
  for (let revision=0;revision<4;revision++) {
    const {tempo,key,meter} = librarySlot(playing);
    const deck={setId:'floor',playing,revision,clock:{tempo,key,meter,track:styles.length+1},
      pinned:[],skipped:[],queue:[],arc:'roam'};
    const result=command(['--deck','-','--count','3'],JSON.stringify(deck));
    assert.equal(result.status,0,result.stderr);
    const next=parseSet(result.stdout,deck.setId,revision);
    styles.push(...next.tracks.map(t=>t.style));
    playing=styles.at(-1);
  }
  assert.ok(new Set(styles).size>6,styles.join(','));
});

test('a rise or release keeps the first groove close in a longer run', () => {
  for (const [arc,from,options] of [
    ['ease','jazz',['bossa','blues','lofi']],
    ['ease','klezmer',['tango','celtic','huayno']],
    ['lift','funk',['afro','disco','secondline']],
    ['lift','club',['techno','garage','disco']],
  ]) {
    for (const seed of [1,7,14]) for (const count of [1,3,6]) {
      const [first] = chooseSet(librarySlot(from),{arc,count,seed});
      assert.ok(options.includes(first.style),from+' to '+first.style+' for '+arc+' over '+count+' tracks');
    }
  }
});

test('lift cues follow the previous arrangement and stay out of fresh and named sets', () => {
  const args=['--from','club','--arc','lift','--count','3'];
  const picks=(options,input) => {
    const result=command(options,input);
    assert.equal(result.status,0,result.stderr);
    return JSON.parse(result.stdout).tracks;
  };
  const tracks=picks(args);
  assert.deepEqual(tracks.slice(0,2),[{style:'techno'},{style:'garage',bar:9}]);
  assert.deepEqual(picks([...args,'--fresh']),tracks.map(({style},i)=>({style,seed:i+1})));
  assert.deepEqual(picks(['techno','garage']),[{style:'techno'},{style:'garage'}]);
  const deck={setId:'live',revision:2,playing:'club',arc:'lift',queue:[],pinned:[],skipped:[]};
  assert.deepEqual(picks(['--deck','-','--count','3'],JSON.stringify(deck)),tracks);
});

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {isTransitionPlan} from '../track/dj-contract.mjs';
import {check} from '../check.mjs';
import {styles} from 'vapor-music/compose';
import {djContext, generateForContext, planTransition, submissionURL, readSubmission} from 'vapor-music/dj';

const set = 'v19.Late/tempo=120/key=C/keys:piano/drums:k808/Intro=bars:8;chords:C;keys:x-x-;drums:~house';
const play = score => check(score).performance;
const cli = (args, input) => spawnSync(process.execPath, ['bin/vapor-music.mjs', ...args],
  {cwd: new URL('..', import.meta.url), encoding: 'utf8', input});

test('compatible scores mix on actual grid boundaries and retain their natural clocks', () => {
  const outgoing = play(set), incoming = play(set.replace('Late','Next'));
  const options = {at: 1.5, leadSeconds: 1};
  const plan = planTransition(outgoing, incoming, options);
  assert.equal(plan.strategy, 'blend');
  assert.deepEqual(planTransition(outgoing, incoming, options), plan);
  assert.equal(plan.barSeconds, 2);
  assert.equal(plan.outgoingSeconds, outgoing.seconds);
  assert.equal(isTransitionPlan({...plan, outgoingSeconds: NaN}), false);
  assert.equal(isTransitionPlan({...plan, outgoingSeconds: undefined}), true);
  assert.equal(plan.at % 2, 0);
  assert.equal(plan.incomingAt % 2, 0);
  assert.ok(plan.at >= 2.5 && plan.at <= 10.5);
  assert.ok([2,4].includes(plan.duration));
  assert.ok(plan.at + plan.duration <= outgoing.seconds);
  assert.ok(plan.incomingAt + plan.duration <= incoming.seconds);
});

test('performed note density changes overlap length', () => {
  const mellow = 'v19/keys:piano/tempo=120/A=bars:8;chords:C;keys:x';
  const busy = mellow.replace('keys:x','keys:' + 'x'.repeat(32));
  assert.equal(planTransition(play(mellow), play(mellow), {at:0,leadSeconds:0}).duration, 4);
  assert.equal(planTransition(play(busy), play(busy), {at:0,leadSeconds:0}).duration, 2);
});

test('a four-bar outro blend must fit the twelve-second overlap', () => {
  for (const [tempo, bars] of [[120, 4], [80, 4], [60, 2]]) {
    const score = play('v19/keys:piano/tempo=' + tempo + '/A=bars:8;chords:C;keys:x');
    const plan = planTransition(score, score, {at: 0, leadSeconds: 0, mode: 'outro'});
    assert.equal(plan.strategy, 'blend');
    assert.equal(plan.duration, bars * plan.barSeconds);
    assert.ok(plan.duration <= 12);
  }
});

test('tempo, harmony and meter clashes get a rhythmic tail; a written drop and runout get a short cut', () => {
  const outgoing = play(set);
  const altered = [set.replace('120','78'), set.replace('chords:C','chords:Cm'), set.replace('key=C','key=Db').replace('chords:C','chords:Db'),
    set.replace('/keys:piano','/meter=3.4/keys:piano')];
  for (const score of altered) {
    const p = planTransition(outgoing, play(score), {at:1,leadSeconds:.25});
    assert.equal(p.strategy, 'echo');
    assert.equal(p.at % 2, 0);
    assert.equal(p.duration, 1);
  }
  const drop = play(set.replace('bars:8','bars:2') + ';into:drop/B=Intro;into:none');
  for (const target of [set, altered[0]]) assert.equal(planTransition(drop, play(target), {at:3.8,leadSeconds:.1}).strategy, 'cut');
  const longMeter = play(set.replace('tempo=120','tempo=20/meter=24.2'));
  const long = planTransition(longMeter, play(altered[0]), {at:1.5});
  assert.equal(long.strategy, 'echo');
  assert.equal(long.at, 6);
  const late = planTransition(outgoing, play(altered[0]), {at:outgoing.seconds - .04});
  assert.equal(late.strategy, 'cut');
  assert.ok(late.duration > 0 && late.at >= outgoing.seconds - .04 && late.at + late.duration <= outgoing.seconds);
  assert.throws(() => planTransition(outgoing, outgoing, {at:outgoing.seconds}), /ended/);
  assert.throws(() => planTransition(outgoing, play('v19/keys:piano/A=keys:.'), {at:0}), /audible/);
  assert.throws(() => planTransition(outgoing, outgoing, {at:0,leadSeconds:-1}), /nonnegative/);
});

test('a silent intro is skipped at a musical cue; long held notes remain valid incoming audio', () => {
  const next = play('v19/tempo=120/keys:piano/A=bars:2;chords:C;keys:./B=A;keys:x');
  const plan = planTransition(play(set), next, {at:0,leadSeconds:0});
  assert.equal(plan.incomingAt, 4);
  assert.equal(plan.strategy, 'blend');
});

test('all planned overlaps fit the transport, even for giant bars and long silent introductions', () => {
  for (const meter of ['1.16','3.4','4.4','24.2','24.4']) for (const tempo of [20,120,300]) {
    const score = 'v19/tempo=' + tempo + '/meter=' + meter + '/pad:warm/A=bars:4;chords:C;pad:x';
    const outgoing = play(score);
    const plan = planTransition(outgoing, outgoing, {at:0,leadSeconds:0});
    assert.ok(isTransitionPlan(plan), JSON.stringify(plan));
    assert.ok(plan.at + plan.duration <= outgoing.seconds + 1e-6);
    if (meter === '24.4' && tempo === 20) assert.equal(plan.strategy,'echo');
  }
  const longIntro = play('v19/tempo=120/pad:warm/A=bars:256;chords:C;pad:./B=A;bars:4;pad:x');
  const plan = planTransition(play(set), longIntro, {at:1});
  assert.ok(isTransitionPlan(plan));
  assert.ok(plan.incomingAt >= 512);
});

test('a player brief follows performed changes of key, tempo, section and bar', () => {
  const score = set.replace('bars:8','bars:2') + '/B=Intro;tempo:96;key:D.dor;chords:i9/meter=3.4';
  const performance = play(score), at = performance.sections[1].start + .5;
  const ctx = djContext(score, performance, at);
  assert.deepEqual([ctx.version,ctx.scene,ctx.bar,ctx.tempo,ctx.key,ctx.meter,ctx.chord], [1,'B',3,96,'D.dor',[3,4],'Dm9']);
  assert.ok(ctx.energy >= 0 && ctx.energy <= 100 && ctx.parts.includes('keys'));
  const opts = {style:'lofi',with:'jazz',seed:29};
  const written = generateForContext(ctx, opts);
  assert.equal(written, generateForContext(ctx,opts));
  const level = check(generateForContext(ctx, {...opts, contrast: 0})).track;
  assert.deepEqual(level.meter, ctx.meter);
  assert.equal(level.tempo, ctx.tempo);
  // The compact score leaves out the default strength of 100.
  assert.ok(level.scenes.every(s => s.fields.every(f => f.target !== 'energy')));
  assert.notEqual(written, generateForContext(ctx, {...opts, contrast: 0}));
  const {track,warnings} = check(written);
  assert.deepEqual(warnings, []);
  assert.equal(track.tempo, ctx.tempo);
  assert.equal(track.key.tonic, 2);
  assert.equal(track.key.scale, 'dor');
  assert.deepEqual(track.meter, ctx.meter);
  assert.throws(() => generateForContext({...ctx,version:2}, opts), /version 1/);
});

test('Camelot mode can leave the current tempo and meter outside the style range', () => {
  const context = {version: 1, key: 'C', meter: [3, 4]};
  const [low, high] = styles.lofi.tempo;
  const write = (tempo, follow) => check(generateForContext({...context, tempo}, {style: 'lofi', seed: 29, follow})).track;
  for (const tempo of [low - 17, low - 16, high + 16, high + 17]) {
    const exact = write(tempo);
    assert.equal(exact.tempo, tempo);
    assert.deepEqual(exact.meter, context.meter);
    const next = write(tempo, 'camelot');
    if (tempo === low - 16 || tempo === high + 16) {
      assert.equal(next.tempo, tempo);
      assert.deepEqual(next.meter, context.meter);
    } else {
      assert.ok(next.tempo >= low && next.tempo <= high);
      assert.deepEqual(next.meter, [4, 4]);
    }
  }
});

test('a handoff limits the compact score and the full input separately', () => {
  const options = {sessionId: 'listener', requestId: 'take-29'};
  const score = set.replace('Late', 'Late' + 'A'.repeat(32768 - set.length));
  const url = submissionURL(score, options);
  assert.equal(score.length, 32768);
  assert.ok(url.length > score.length);
  assert.equal(readSubmission(url).score, score);
  assert.throws(() => submissionURL(score + 'x', options), RangeError);
  const input = score.padEnd(65536);
  assert.equal(submissionURL(input, options), url);
  assert.throws(() => submissionURL(input + ' ', options), RangeError);
  const [address, hash] = url.split('#');
  assert.ok(hash.startsWith('/v19.'));
  const padded = (address + '&extra=').padEnd(65535 - hash.length, 'x') + '#' + hash;
  assert.equal(readSubmission(padded).score, score);
  assert.equal(readSubmission(padded + 'x'), null);
});

test('handoff links must explicitly address one session and request, and carry only a bounded valid score', () => {
  const sessionId = 'listener-123', requestId = 'set.42';
  const options = {sessionId,requestId,mix:'club.jazz'};
  const url = submissionURL(set.replaceAll('/', '\n'), options);
  assert.deepEqual(readSubmission(url), {version:1,score:set,...options});
  assert.ok(new URL(url).pathname.startsWith('/music/v19.Late/'));
  assert.equal(readSubmission('https://vapor.town/music/' + set), null);
  for (const change of ['submit','id','session']) {
    const bad = new URL(url);
    bad.searchParams.delete(change);
    assert.equal(readSubmission(bad), null);
  }
  for (const tail of ['&session=other','&submit=0','&mix=jazz','&id=second']) assert.equal(readSubmission(url + tail), null);
  for (const invalid of ['', 'bad id', 'x'.repeat(129)]) assert.throws(() => submissionURL(set,{sessionId:invalid}));
  assert.throws(() => submissionURL('v18.Legacy', options));
  assert.throws(() => submissionURL('v19.' + 'H'.repeat(32768), options));
  assert.throws(() => submissionURL('v19/tempo=92/%2e%2e/key=C', options));
  assert.throws(() => submissionURL(set,{...options,mix:'unknown'}));
  assert.deepEqual(play(readSubmission(submissionURL(set.replace('chords:C','chords:F#m7'), options)).score).track.scenes[0].fields[1].value,'Fsm7');
  assert.notEqual(readSubmission(submissionURL(set,{sessionId})).requestId, readSubmission(submissionURL(set,{sessionId})).requestId);
});

test('agent can compose from a brief then print an idempotent submission; an offline context never selects a live listener', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vapor-dj-'));
  try {
    const snapshot = cli(['dj-context','-','--at','2.5'],set);
    assert.equal(snapshot.status,0,snapshot.stderr);
    const ctx = JSON.parse(snapshot.stdout);
    const file = join(dir,'brief.json');
    await writeFile(file, JSON.stringify(ctx));
    assert.equal(cli(['submit',set,'--context',file]).status, 1);
    ctx.sessionId = 'owner-1';
    await writeFile(file, JSON.stringify(ctx));
    const composed = cli(['new','--context',file,'--style','lofi','--seed','29']);
    assert.equal(composed.status,0,composed.stderr);
    const link = cli(['submit','-','--context',file,'--id','take-29','--mix','lofi'],composed.stdout);
    assert.equal(link.status,0,link.stderr);
    const payload = readSubmission(link.stdout.trim());
    assert.equal(payload.sessionId,ctx.sessionId);
    assert.equal(payload.requestId,'take-29');
    assert.equal(payload.mix,'lofi');
    assert.equal(check(payload.score).track.tempo,ctx.tempo);
    assert.equal(link.stdout,cli(['submit',composed.stdout.trim(),'--session',ctx.sessionId,'--id','take-29','--mix','lofi']).stdout);
    assert.equal(cli(['dj-context',set,'--at','NaN']).status,1);
  } finally { await rm(dir, {recursive:true,force:true}); }
});


test('the packaged versioned schema names each public contract and its required output fields', () => {
  const schema = createRequire(import.meta.url)('vapor-music/dj/schema');
  const performance = play(set);
  const examples = {context:djContext(set,performance,0),transition:planTransition(performance,performance,{at:0}),
    submission:readSubmission(submissionURL(set,{sessionId:'studio',requestId:'one'}))};
  assert.deepEqual(schema.oneOf.map(ref => ref.$ref.split('/').at(-1)).sort(), Object.keys(examples).sort());
  for (const [key, value] of Object.entries(examples)) {
    const type = schema.$defs[key];
    assert.equal(type.properties.version.const, value.version);
    assert.ok(type.required.every(field => Object.hasOwn(value,field)), key);
    assert.ok(Object.keys(value).every(field => Object.hasOwn(type.properties,field)), key);
  }
});

test('an entry names a performed bar and a requested cut or echo cannot be optimized away', () => {
  const other=play(set.replace('Late','Cue').replace('bars:8','bars:2')+'/Turn=Intro;tempo:96;bars.meter:3.4');
  const initial=play(set);
  for (const mix of ['cut','echo']) {
    const cue=planTransition(initial,initial,{at:1, entryBar:5, mix});
    assert.equal(cue.strategy,mix);
    assert.equal(cue.incomingAt,8);
  }
  const cue=planTransition(initial,other,{at:0,entryBar:4});
  assert.equal(cue.incomingAt,4+3*60/96);
  assert.equal(cue.incomingBpm,96);
  for (const entryBar of [0,NaN,1.2,'2',5])
    assert.throws(()=>planTransition(initial,other,{at:0,entryBar}),/bar/);
  assert.throws(()=>planTransition(initial,other,{at:0,mix:'rush'}),/mix/);
  const rests=play(set.replace('Intro=','Gap=bars:2;chords:C;keys:./Intro='));
  assert.throws(()=>planTransition(initial,rests,{at:0,entryBar:1}),/sound/);
});

test('a sustained bass semitone rules out a blend even when the chord symbols agree', () => {
  const bass = (clip, chord='C', volume='') => play(
    'v19/tempo=120/key=C/human=0/b:sub' + volume + '/A=bars:8;chords:' + chord + ';b:' + clip);
  const route = (a,b) => planTransition(a,b,{mode:'outro',at:0});
  const low = bass('KC2---'), high = bass('KCs2---');
  assert.equal(route(low,high).strategy,'echo');
  assert.equal(route(high,low).strategy,'echo');
  assert.equal(route(JSON.parse(JSON.stringify(low)),high).strategy,'echo');
  const clockOnly = {...low,parts:undefined};
  assert.equal(route(clockOnly,high).strategy,'blend');
  assert.equal(route(bass('1','C_E'),bass('1','C_F')).strategy,'echo');
  assert.equal(route(low,bass('KCs2...............')).strategy,'blend');
  assert.equal(route(bass('KC2-..'),bass('K..Cs2-')).strategy,'blend');
  assert.equal(route(low,bass('KCs2---','C','.vol-60')).strategy,'blend');
  assert.equal(route(low,bass('KG2---')).strategy,'blend');
  const later = route(low,bass('KCs2---,G2---,G2---,G2---'));
  assert.equal(later.strategy,'blend');
  assert.ok(later.incomingAt >= 2 || later.duration < 8);
});

test('a drumless final V to I gets two beats before the automatic echo', () => {
  const duo = 'v19/tempo=80/key=C/human=0/p:piano/A=bars:4;chords:C;p:x/End=bars:2;chords:G7,C;p:x';
  const next = play('v19/tempo=107/key=F/human=0/f:flute/A=bars:8;chords:F;f:x');
  const cue = (s=duo,options={},b=next) => planTransition(play(s),b,{mode:'outro',at:0,drums:true,...options});
  const auto = cue();
  assert.equal(auto.strategy,'echo');
  assert.equal(auto.at,16.5);
  assert.equal(auto.at + auto.duration,18);
  assert.equal(cue(duo,{mix:'echo'}).at,15);
  assert.equal(cue(duo,{mix:'cut'}).at,15);
  assert.equal(cue(duo,{mix:'drums'}).at,15);
  assert.equal(cue(duo,{entryBar:3}).at,15);
  assert.equal(cue(duo,{mode:'soon'}).at,3);
  assert.equal(cue(duo.replace('G7,C','F,C')).at,15);
  assert.equal(cue(duo + ';into:fade').at,15);
  assert.equal(cue(duo + ',.').at,15);
  assert.equal(cue(duo.replace('G7,C;p:x','G7,C;p:x.')).at,15);
  assert.equal(cue(duo,{},play(set)).at,15);
  assert.equal(cue(duo.replace('/p:piano','/kit:k808/p:piano')+';kit:~house').at,15);
  assert.equal(cue(duo,{},play(duo)).strategy,'blend');
});

test('automatic echoes catch a thinning ostinato before a busy entrance', () => {
  const line='v19/tempo=120/key=C/human=0/p:piano/A=bars:8;chords:C;p:V13131313*5,1313,1---,1---';
  const next='v19/tempo=115/key=Db/human=0/p:piano/A=bars:8;chords:Db;p:V13131313';
  const cue=(a=line,b=next,options={})=>planTransition(play(a),play(b),{mode:'outro',at:0,...options});
  const auto=cue();
  assert.equal(auto.strategy,'echo');
  assert.equal(auto.at,10);
  assert.equal(cue(line,next,{mix:'echo'}).at,14);
  assert.equal(cue(line,next,{entryBar:1}).at,14);
  assert.equal(cue(line,next,{at:10}).at,14);
  assert.equal(cue(line,next,{mode:'soon'}).at,2);
  assert.equal(cue(line,next.replace('13131313','1---')).at,14);
  assert.equal(cue(line.replace('chords:C','chords:C,F')).at,14);
  assert.equal(cue(line.replace('chords:C','chords:C,Cm')).at,14);
  assert.equal(cue(line.replace('1313,1---,1---','1313,1---,1313')).at,14);
  assert.equal(cue(line.replace('1---,1---','1---,.')).at,14);
  assert.equal(cue(line,next.replace('115','120').replaceAll('Db','C')).strategy,'blend');
});

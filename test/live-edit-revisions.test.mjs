// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import {openProject, createBrief, propose, revise} from '../studio/project.mjs';
import {clipFor, replaceClip, performanceFor} from '../studio/core.mjs';
import {adjustGain} from '../studio/decisions.mjs';
import {
  changedBars,
  manualTake,
  replyFor,
  reconcile,
  resolve,
  reviewBars,
  keepWithAlternatives,
  offerReply,
  sessionTakes,
} from '../studio/live-revision.mjs';
import {documentFor, addTake, commit, shelf} from '../studio/workspace.mjs';

const base = openProject('v19.Sketch/human=0/p:piano/q:epiano/A=chords:C,F,C,G;p:C4,D4,E4,F4;q:G4');
const scope = {section: 0, start: 0, end: 4, part: 'p'};
const edit = (project, clip, target = scope) =>
  revise(project, {score: replaceClip(project.score, {...target, clip})}, target);
const notes = (option, target = scope) => clipFor(option.project.score, target);
const mixed = (project) => ({...project, score: adjustGain(project.score, 'q', -1)});
const jobFor = async (p = base, target = scope) => ({
  base: p.score,
  scope: target,
  tag: Symbol(),
  version: 0,
  brief: await createBrief(p.score, target, 'Change the voicing'),
});
const raw = (job, clip, extra = {}) =>
  JSON.stringify({...job.brief.example, model: 'Pianist', clip, ...extra});
const credits = (option) => option.project.credits.map(({start, end, model}) => [start, end, model]);

test('validate the reply against the sent score, then apply only its changed bars to the latest revision', async () => {
  const job = await jobFor();
  const brief = raw(job, 'G4,D4,G4,F4');
  const latest = mixed(edit(edit(base, 'G4,A4,G4,G4', {...scope, part: 'q'}), 'C4,A4,E4,F4'));
  await assert.rejects(propose(latest.score, job.brief, brief), /does not match/);
  const source = await replyFor(job, brief);
  const take = reconcile(latest, source);
  assert.equal(notes(take), 'G4,A4,G4,F4');
  assert.deepEqual(changedBars(take), [0, 2]);
  assert.deepEqual(take.scope, scope);
  assert.equal(notes(take, {...scope, part: 'q'}), 'G4,A4,G4,G4');
  assert.match(take.project.score, /q:epiano.vol-1/);
  assert.deepEqual(credits(take), [
    [0, 1, 'Pianist'],
    [2, 3, 'Pianist'],
  ]);
  assert.equal(take.conflicts, undefined);
  assert.equal(clipFor(latest.score, scope), 'C4,A4,E4,F4');
  for (const extra of [
    {request: 'stale'},
    {part: 'q'},
    {base: '0'.repeat(64)},
    {bars: 2},
    {unrecognized: 1},
  ]) {
    await assert.rejects(replyFor(job, raw(job, 'G4,D4,G4,F4', extra)), /does not match/);
  }
});

test('simultaneous edits in the same bar need a choice, with exact attribution after choosing A or B', async () => {
  const job = await jobFor();
  const latest = edit(base, 'A4,A4,E4,B4');
  latest.credits.push({...scope, model: 'Earlier', source: 'self-reported'});
  const option = reconcile(latest, await replyFor(job, raw(job, 'G4,F4,D4,F4')));
  assert.deepEqual(option.conflicts, [0, 1]);
  assert.equal(notes(option), 'G4,F4,D4,B4');
  assert.deepEqual(reviewBars(latest, option), [
    {start: 0, end: 1, a: 'A4', b: 'G4'},
    {start: 1, end: 2, a: 'A4', b: 'F4'},
  ]);
  const blend = resolve(latest, option, new Set([1]));
  assert.equal(notes(blend), 'A4,F4,D4,B4');
  assert.deepEqual(credits(blend), [
    [0, 1, 'Earlier'],
    [3, 4, 'Earlier'],
    [1, 3, 'Pianist'],
  ]);
  assert.equal(notes(resolve(latest, option, new Set())), 'A4,A4,D4,B4');
  assert.equal(notes(resolve(latest, option, new Set([0, 1]))), notes(option));
  assert.equal(notes(option), 'G4,F4,D4,B4');
  assert.equal(clipFor(latest.score, scope), 'A4,A4,E4,B4');
});

test('harmonic frames move as a whole and matching edits never claim credit for the player’s notes', async () => {
  const job = await jobFor();
  const current = edit(base, 'G4,D4,E4,F4');
  const same = await replyFor(job, raw(job, 'G4,D4,E4,F4'));
  assert.equal(reconcile(current, same), null);
  const frame = reconcile(current, await replyFor(job, raw(job, 'K1,2,3,4')));
  assert.deepEqual(reviewBars(current, frame), [{start: 0, end: 4, a: 'G4,D4,E4,F4', b: 'K1,2,3,4'}]);
  assert.equal(resolve(current, frame, new Set()), null);
  assert.equal(notes(resolve(current, frame, new Set([0]))), 'K1,2,3,4');
});

test('repeated sections and independent drum lanes keep the original scope', async () => {
  const song = openProject('v19/beat:k909/A=chords:C,F;beat.k:x...,x...;beat.s:..x.,..x./form=A.A');
  const lane = {section: 1, part: 'beat', lane: 's', start: 2, end: 4};
  const job = await jobFor(song, lane);
  const current = edit(song, 'X.x.,x.x.', {...lane, lane: 'k'});
  const take = reconcile(current, await replyFor(job, raw(job, '..X.,o.x.')));
  assert.equal(notes(take, lane), '..X.,o.x.');
  assert.equal(notes(take, {...lane, lane: 'k'}), 'X.x.,x.x.');
  assert.equal(notes(take, {...lane, section: 0, start: 0, end: 2}), '..x.,..x.');
  assert.equal(take.project.credits[0].lane, 's');
  await assert.rejects(replyFor(job, raw(job, '..X.,o.x.', {lane: 'k'})), /does not match/);
});

test('an incoming revision cannot evict a manual take or the one being heard', async () => {
  const book = documentFor([base]);
  const page = () => book.history.at(-1);
  const job = await jobFor();
  const first = await replyFor(job, raw(job, 'G4,D4,E4,F4'));
  const second = await replyFor(job, raw(job, 'C4,B4,E4,F4'));
  const manual = {project: edit(base, 'C4,D4,D4,F4'), scope, manual: true};
  addTake(book, manual);
  assert.throws(
    () => offerReply(book, job, {...first, clip: 'C4,D4,D4,F4', verified: null}, 1),
    /your own take/,
  );
  assert.equal(offerReply(book, job, first, 0), 2);
  assert.equal(offerReply(book, job, second, 2), 0);
  assert.equal(page().takes[0], manual);
  assert.equal(notes(page().takes[1]), 'G4,D4,E4,F4');
  assert.equal(offerReply(book, job, second, 0), 2);
  assert.deepEqual(sessionTakes(page(), job), [2]);
  const remaining = keepWithAlternatives(page(), job, 1, 2);
  commit(book, manual.project);
  page().takes = remaining;
  assert.equal(notes(remaining[0]), 'C4,B4,D4,F4');
  assert.deepEqual(sessionTakes(page(), job), [1]);
  assert.deepEqual(sessionTakes(page(), await jobFor()), []);
  assert.equal(offerReply(book, job, first, 1), 2);
  assert.deepEqual(sessionTakes(page(), job), [2, 1]);
  book.history.pop();
  assert.deepEqual(sessionTakes(page(), job), [2]);
  assert.equal(JSON.stringify(book).includes(job.brief.example.request), false);
});

test('a manually kept bar can be compared with a previously queued reply without losing either version', async () => {
  const book = documentFor([base]);
  const job = await jobFor();
  const source = await replyFor(job, raw(job, 'G4,D4,E4,F4'));
  assert.equal(offerReply(book, job, source, 0), 1);
  const manual = {project: edit(base, 'F4,D4,E4,F4'), manual: true, scope};
  addTake(book, manual);
  const [waiting] = keepWithAlternatives(book.history.at(-1), job, 2, 1);
  assert.deepEqual(waiting.conflicts, [0]);
  assert.equal(notes(waiting), 'G4,D4,E4,F4');
  const [saved] = keepWithAlternatives(book.history.at(-1), job, 1, 0);
  assert.equal(notes(saved), 'F4,D4,E4,F4');
  assert.equal(saved.manual, true);
  assert.deepEqual(saved.conflicts, [0]);
});

test('keeping a take after reopening carries the other manual edit forward without reviving its session', async () => {
  const book = documentFor([base]);
  const job = await jobFor();
  const keys = {...scope, part: 'q'};
  const reply = await replyFor(job, raw(job, 'B4,D4,E4,F4'));
  offerReply(book, job, reply, 0);
  addTake(book, manualTake(base, keys, 'G4,G4,A4,G4'));
  const reopened = shelf(() => ({getItem: () => JSON.stringify(book)})).load('keys');
  for (const [page] of [book.history, reopened.history]) {
    const [other] = keepWithAlternatives(page, null, 1, 0);
    assert.equal(other.manual, true);
    assert.equal(notes(other), 'B4,D4,E4,F4');
    assert.equal(notes(other, keys), 'G4,G4,A4,G4');
    assert.deepEqual(credits(other), [[0, 1, 'Pianist']]);
    assert.deepEqual(keepWithAlternatives(page, null, 2, 1), []);
    assert.deepEqual(keepWithAlternatives(page, await jobFor(), 2, 1), []);
  }
});

test('two local takes on the same bar need a choice after the first Keep', () => {
  const book = documentFor([base]);
  addTake(book, manualTake(base, scope, 'C4,G4,E4,F4'));
  addTake(book, manualTake(base, scope, 'C4,B4,E4,A4'));
  const page = book.history[0];
  const [other] = keepWithAlternatives(page, undefined, 1, 0);
  const next = page.takes[0].project;
  assert.deepEqual(reviewBars(next, other), [{start: 1, end: 2, a: 'G4', b: 'B4'}]);
  assert.equal(notes(resolve(next, other, new Set())), 'C4,G4,E4,A4');
  assert.equal(notes(resolve(next, other, new Set([1]))), 'C4,B4,E4,A4');
});

test('a reply waits for the requested and sounding proposals to finish switching', async () => {
  const book = documentFor([base]);
  const job = await jobFor();
  const first = await replyFor(job, raw(job, 'G4,D4,E4,F4'));
  const second = await replyFor(job, raw(job, 'A4,D4,E4,F4'));
  const third = await replyFor(job, raw(job, 'B4,D4,E4,F4'));
  offerReply(book, job, first, 0);
  offerReply(book, job, second, 0);
  const page = book.history.at(-1);
  const [heard, requested] = page.takes;
  assert.equal(offerReply(book, job, third, 2, undefined, 1), 0);
  assert.equal(offerReply(book, job, third, 0, 2, 1), 0);
  assert.equal(offerReply(book, job, first, 2, undefined, 1), 0);
  assert.equal(job.version, 2);
  assert.equal(addTake(book, manualTake(base, scope, 'E4,D4,E4,F4'), 2, [1]), 0);
  assert.equal(page.takes[0], heard);
  assert.equal(page.takes[1], requested);
  assert.equal(offerReply(book, job, third, 2), 1);
  assert.equal(job.version, 3);
  assert.equal(page.takes[1], requested);
});

test('trying a blend cannot evict the proposal under review while A or a second alternative is playing', async () => {
  const book = documentFor([base]);
  const job = await jobFor();
  const first = await replyFor(job, raw(job, 'G4,D4,E4,F4'));
  const second = await replyFor(job, raw(job, 'B4,D4,E4,F4'));
  const third = await replyFor(job, raw(job, 'A4,D4,E4,F4'));
  assert.equal(offerReply(book, job, first, 0), 1);
  const held = book.history.at(-1).takes[0];
  assert.equal(offerReply(book, job, second, 0, 1), 2);
  assert.equal(offerReply(book, job, first, 0, 1), 0);
  assert.equal(offerReply(book, job, third, 2, 1), 0);
  assert.equal(offerReply(book, job, third, 0, 1), 2);
  assert.equal(book.history.at(-1).takes[0], held);
});

test('editing another bar of an agent take keeps the unresolved choice through save and restore', async () => {
  const job = await jobFor();
  const latest = edit(base, 'A4,D4,E4,F4');
  latest.credits.push({...scope, model: 'Earlier', source: 'self-reported'});
  const source = await replyFor(job, raw(job, 'G4,F4,E4,F4'));
  const take = reconcile(latest, source);
  const manual = manualTake(latest, scope, 'G4,F4,E4,G4', take);
  const book = documentFor([latest]);
  addTake(book, manual);
  const recovered = shelf(() => ({getItem: () => JSON.stringify(book)})).load('keys').history[0];
  const [restored] = recovered.takes;
  assert.equal(restored.manual, true);
  assert.deepEqual(restored.conflicts, [0]);
  assert.deepEqual(reviewBars(recovered.project, restored), [{start: 0, end: 1, a: 'A4', b: 'G4'}]);
  assert.deepEqual(credits(restored), [[2, 3, 'Earlier'], [0, 2, 'Pianist']]);
  const chosen = resolve(recovered.project, restored, new Set());
  assert.equal(notes(chosen), 'A4,F4,E4,G4');
  assert.deepEqual(credits(chosen), [[0, 1, 'Earlier'], [2, 3, 'Earlier'], [1, 2, 'Pianist']]);
  const both = resolve(recovered.project, restored, new Set([0]));
  assert.equal(notes(both), 'G4,F4,E4,G4');
  assert.deepEqual(credits(both), credits(restored));
  const reverted = manualTake(latest, scope, 'A4,F4,E4,G4', restored);
  assert.equal(reverted.conflicts, undefined);
  assert.deepEqual(credits(reverted), credits(chosen));
  const third = manualTake(latest, scope, 'B4,F4,E4,G4', restored);
  assert.deepEqual(third.conflicts, [0]);
  assert.deepEqual(credits(third), [[2, 3, 'Earlier'], [1, 2, 'Pianist']]);
  assert.equal(notes(resolve(latest, third, new Set())), 'A4,F4,E4,G4');
});

test('keeping a different reply leaves the unresolved manual alternative intact, with its own credits', async () => {
  const job = await jobFor();
  const latest = edit(base, 'A4,D4,E4,F4');
  const book = documentFor([latest]);
  const source = await replyFor(job, raw(job, 'G4,F4,E4,F4'));
  const manual = manualTake(latest, scope, 'G4,F4,E4,G4', reconcile(latest, source));
  addTake(book, manual);
  const second = await replyFor(job, raw(job, 'C4,D4,B4,F4', {model: 'Guest'}));
  assert.equal(offerReply(book, job, second, 1), 2);
  const [kept] = keepWithAlternatives(book.history[0], job, 2, 0);
  assert.equal(notes(kept), 'G4,F4,B4,G4');
  assert.deepEqual(kept.conflicts, [0]);
  assert.deepEqual(credits(kept), [[2, 3, 'Guest'], [0, 2, 'Pianist']]);
  const manualOnly = manualTake(latest, scope, 'A4,D4,B4,F4');
  assert.equal(manualOnly.conflicts, undefined);
  assert.deepEqual(changedBars(manualOnly), [2]);
});

test('a second writer returning the same score cannot replace the credits or scope under audition', async () => {
  const book = documentFor([base]);
  const job = await jobFor();
  const first = await replyFor(job, raw(job, 'G4,D4,E4,F4'));
  const bar = await jobFor(base, {...scope, end:1});
  const later = await replyFor(bar, raw(bar, 'G4', {model:'Guest'}));
  assert.equal(offerReply(book, job, first, 0), 1);
  const [heard] = book.history[0].takes;
  assert.equal(offerReply(book, bar, later, 1), 0);
  assert.equal(book.history[0].takes[0], heard);
  assert.deepEqual(credits(heard), [[0, 1, 'Pianist']]);
  assert.equal(bar.waiting, later);
  assert.equal(offerReply(book, bar, later, 0, 0, 1), 0);
  assert.equal(offerReply(book, bar, later, 0), 1);
  assert.deepEqual(book.history[0].takes[0].scope, bar.scope);
  assert.deepEqual(credits(book.history[0].takes[0]), [[0, 1, 'Guest']]);
});

test('keep selected bars in a single voice with credits only for the chosen differences', async () => {
  const job = await jobFor();
  const take = reconcile(base, await replyFor(job, raw(job, 'A4,D4,G4,F4')));
  const rows = reviewBars(base, take);
  assert.deepEqual(rows.map(({start,end,a,b}) => [start,end,a,b]), [[0,1,'C4','A4'],[2,3,'E4','G4']]);
  const pick = index => resolve(base, take, new Set([rows[index].key]));
  assert.equal(notes(pick(1)), 'C4,D4,G4,F4');
  assert.deepEqual(credits(pick(1)), [[2,3,'Pianist']]);
  assert.equal(notes(pick(0)), 'A4,D4,E4,F4');
  assert.equal(resolve(base, take, new Set()), null);
  assert.equal(resolve(base, take, new Set(rows.map(row=>row.key))), take);
  assert.equal(notes(take), 'A4,D4,G4,F4');
});

test('choose both ends of a held note or a glide even when the following clip looks identical', async () => {
  for (const next of ['pF4','-F4']) {
    const song = openProject('v19/human=0/p:piano/A=chords:C,F,C,G;p:C4---,' + next + ',E4,F4');
    const job = await jobFor(song);
    const take = reconcile(song, await replyFor(job, raw(job, 'D4---,' + next + ',E4,A4')));
    const rows = reviewBars(song, take);
    assert.deepEqual(rows.map(({start,end}) => [start,end]), [[0,2],[3,4]]);
    const mix = resolve(song,take,new Set([rows[0].key]));
    assert.equal(notes(mix), 'D4---,' + next + ',E4,F4');
    assert.deepEqual(credits(mix), [[0,1,'Pianist']]);
    assert.equal(notes(resolve(song,take,new Set([rows[1].key]))), 'C4---,' + next + ',E4,A4');
  }
});

test('never change the voicing in an unselected bar to make a combination work', async () => {
  const song = openProject('v19/human=0/p:piano/A=chords:Cmaj7,Abmaj7,Dm7,G7;p:Vx,x,x,x');
  const job = await jobFor(song);
  const take = reconcile(song, await replyFor(job, raw(job, 'V.,x,x,3')));
  const rows = reviewBars(song,take);
  assert.deepEqual(rows.map(b => b.start), [0,3]);
  assert.throws(() => resolve(song,take,new Set([rows[0].key])), /bar 2 outside your picks/);
  assert.equal(resolve(song,take,new Set(rows.map(b => b.key))), take);
  assert.equal(resolve(song,take,new Set()), null);
});

test('drum choices stay on the requested repeat and snare lane', async () => {
  const song = openProject('v19/human=90/beat:k909/A=chords:C,F;beat.k:x...,x...;beat.s:..x.,..x./form=A.A');
  const lane = {part:'beat', lane:'s', section:1, start:2, end:4};
  const job = await jobFor(song, lane);
  const take = reconcile(song, await replyFor(job, raw(job, '..X.,o.x.')));
  const rows = reviewBars(song,take);
  assert.deepEqual(rows.map(b=>b.start),[2,3]);
  const mix = resolve(song,take,new Set([rows[1].key]));
  assert.equal(notes(mix,lane),'..x.,o.x.');
  assert.equal(notes(mix,{...lane,lane:'k'}),'x...,x...');
  assert.equal(notes(mix,{...lane,section:0,start:0,end:2}),'..x.,..x.');
  assert.deepEqual(credits(mix),[[3,4,'Pianist']]);
});

test('preserve the timing and touch of each chosen bar across changes in attack count', async () => {
  const song = openProject('v19/human=88/p:piano/A=chords:C,F,C,G;p:C4,D4,E4,F4;p.timing:3.27');
  const job = await jobFor(song);
  const take = reconcile(song,await replyFor(job,raw(job,'F4G4,E4F4A4,C4D4,F4G4')));
  const rows = reviewBars(song,take);
  const a = performanceFor(song.score), b = performanceFor(take.project.score);
  for (let mask = 1; mask < 15; mask++) {
    const pick = i => (mask & (1 << i)) !== 0;
    const mix = resolve(song,take,new Set(rows.filter((_,i) => pick(i)).map(row=>row.key)));
    const result = performanceFor(mix.project.score);
    const bar = (p,i) => p.events.filter(e => Math.floor(e.beat / 4) === i);
    for (let i = 0; i < 4; i++)
      assert.deepEqual(bar(result,i),bar(pick(i)?b:a,i),'mask ' + mask + ', bar ' + (i+1));
  }
});

test('a tie or glide that only the mix creates stays in one row with the bars it reaches', async () => {
  for (const [a,b,groups,pick,kept] of [
    // B rests before its tie. Beside A's first bar the tie would extend C4.
    ['C4,D4,E4,F4','C4.,-D4,E4,A4',[[0,2],[3,4]],1,'C4,D4,E4,A4'],
    // A glides out of a silent bar that B fills.
    ['.,pD4.,E4,F4','C4,D4E4,E4,A4',[[0,2],[3,4]],0,'C4,D4E4,E4,F4'],
    ['pD4.,pD4.,-,C4','.G4,D4E4,.G4,C4',[[0,3]],0,'.G4,D4E4,.G4,C4'],
  ]) {
    const song = openProject('v19/human=0/p:piano/A=chords:C,F,C,G;p:' + a);
    const job = await jobFor(song);
    const take = reconcile(song, await replyFor(job, raw(job, b)));
    const rows = reviewBars(song,take);
    assert.deepEqual(rows.map(r => [r.start,r.end]), groups, a);
    // Every row can be taken alone.
    for (const row of rows) assert.doesNotThrow(() => resolve(song,take,new Set([row.key])), a);
    assert.equal(notes(resolve(song,take,new Set([rows[pick].key])) ?? take), kept);
  }
});

test('a tie after a rest links nothing, and a tie or glide past the range keeps its last note whole', async () => {
  const rows = async (a, b, target, form = '') => {
    const song = openProject('v19/human=0/p:piano/A=chords:C,F,C,G;p:' + a + form);
    const job = await jobFor(song,target);
    const take = reconcile(song, await replyFor(job, raw(job, b)));
    const list = reviewBars(song,take);
    // Every row can be taken alone.
    for (const row of list) assert.doesNotThrow(() => resolve(song,take,new Set([row.key])), a);
    return list.map(r => [r.start,r.end]);
  };
  const all = {section:0, start:0, end:4, part:'p'}, half = {...all, end:2};
  // Both takes rest before the tie, so it sustains nothing in any mix.
  assert.deepEqual(await rows('C4.,-D4,E4,F4','G4.,-E4,E4,F4',all), [[0,1],[1,2]]);
  assert.deepEqual(await rows('C4,.D4,E4,F4','G4,.-E4,E4,F4',all), [[0,1],[1,2]]);
  // One take still sounds into the tie, so the mix could extend its note.
  assert.deepEqual(await rows('C4,D4,E4,F4','C4.,-D4,E4,A4',all), [[0,2],[3,4]]);
  // Bar 3 glides from the last note of the range. Taking only B's held
  // second bar would move the start of that glide.
  assert.deepEqual(await rows('C4,D4,pE4,F4','D4,.',half), [[0,2]]);
  assert.deepEqual(await rows('C4,D4,.,pE4','D4,.',half), [[0,2]]);
  // The same phrase in a later section counts its bars from the start
  // of the arrangement.
  const later = {section:1, start:4, end:6, part:'p'};
  assert.deepEqual(await rows('C4,D4,pE4,F4','D4,.',later,'/form=A.A'), [[4,6]]);
  assert.deepEqual(await rows('C4,D4,E4,F4','D4,E4',later,'/form=A.A'), [[4,5],[5,6]]);
  // Without a tie or glide after the range the bars stay separate.
  assert.deepEqual(await rows('C4,D4,E4,F4','D4,E4',half), [[0,1],[1,2]]);
});

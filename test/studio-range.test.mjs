// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {clipFor, replaceClip, performanceFor} from '../studio/core.mjs';
import {createBrief, propose, openProject, revise} from '../studio/project.mjs';
import {demos} from '../studio/demos.mjs';

const blue = demos[0];
const scope = {section: 1, part: 'lead', start: 8, end: 12};

function outside(text, {part, start, end, lane}) {
  const p = performanceFor(text);
  const beats = p.sections[0].beatsPerBar;
  return p.events.filter(
    (e) =>
      p.parts[e.part].id !== part ||
      (lane && e.lane !== lane) ||
      e.beat < start * beats ||
      e.beat >= end * beats,
  );
}

test('a four-bar request carries only those notes and rejects the bundled eight-bar reply', async () => {
  const first = await createBrief(blue.a, {...scope, start: 4, end: 8}, 'Make room');
  const last = await createBrief(blue.a, scope, 'Make room');
  assert.deepEqual([first.firstBar, first.bars, last.firstBar, last.bars], [5, 4, 9, 4]);
  assert.deepEqual(
    last.chords.map((c) => [c.symbol, c.beat]),
    [
      ['i7', 0],
      ['IV', 4],
      ['i7', 8],
      ['V7', 12],
    ],
  );
  assert.notEqual(first.example.clip, last.example.clip);
  assert.equal(
    last.example.clip,
    'K5-------au1-------,pau1-------6-------,3--------------.,p2-----------....',
  );
  const clip = 'K' + blue.clip.split(',').slice(4).join(',');
  const reply = (fields) => JSON.stringify({...last.example, clip, ...fields});
  for (const bad of [
    {clip: blue.clip},
    {clip: 'K5'},
    {firstBar: 5},
    {bars: 8},
    {request: first.example.request},
    {version: 1},
  ])
    await assert.rejects(propose(blue.a, last, reply(bad)));
  const {score} = await propose(blue.a, last, reply());
  assert.equal(clipFor(score, scope), clip);
  assert.deepEqual(outside(score, scope), outside(blue.a, scope));
  assert.equal(outside(score, scope).length, 2611);
  assert.equal(openProject(JSON.stringify({version: 1, score, credits: []})).score, score);
});

test('a range crossing scenes or using the wrong occurrence cannot become a wider request', async () => {
  for (const [start, end] of [
    [10, 14],
    [3, 8],
    [8, 8],
    [-1, 5],
    [6, 8.5],
    [4, undefined],
  ]) {
    const range = {...scope, start, end};
    await assert.rejects(createBrief(blue.a, range, 'Try again'));
    assert.throws(() => replaceClip(blue.a, {...range, clip: 'K5'}));
  }
});

test('a partial edit keeps repetitions, silent bars, and the active chord in 6/8', async () => {
  const text = 'v19.Six/human=0/meter=6.8/p:piano/q:tri/A=chords:C,-,D.G7,-;p:K1,3/form=A.A';
  const chosen = {section: 1, part: 'p', start: 5, end: 7};
  const brief = await createBrief(text, chosen, 'Try an answer');
  assert.equal(brief.example.clip, 'K3,1');
  assert.deepEqual(brief.chords, [
    {symbol: 'C', beat: 0},
    {symbol: 'D', beat: 3},
    {symbol: 'G7', beat: 4.5},
  ]);
  const score = replaceClip(text, {...chosen, clip: 'K2,5'});
  assert.deepEqual(outside(score, chosen), outside(text, chosen));
  assert.equal(clipFor(score, {...chosen, start: 4, end: 8}), 'K1,2,5,3');
  const silent = {...chosen, part: 'q'};
  assert.equal(clipFor(text, silent), '.,.');
  const entered = replaceClip(text, {...silent, clip: 'C4,D4'});
  assert.deepEqual(outside(entered, silent), outside(text, silent));
  assert.throws(() => replaceClip(text, {...chosen, clip: 'V1,3'}), /frame/);
});

test('overwriting part of a take retains attribution on both surviving regions', async () => {
  const text = 'v19/p:tri/d:k909/A=chords:C*4;p:K1;d:~house';
  const base = {part: 'p', section: 0, model: 'Composer', source: 'self-reported'};
  const project = openProject(JSON.stringify({version: 1, score: text, credits: [base]}));
  const scope = {part: 'p', section: 0, start: 1, end: 3};
  const brief = await createBrief(text, scope, 'Answer');
  const result = await propose(
    text,
    brief,
    JSON.stringify({...brief.example, clip: 'K3,2', model: 'Second'}),
  );
  const after = revise(project, result, scope);
  assert.deepEqual(after.credits, [
    {...base, start: 0, end: 1},
    {...base, start: 3, end: 4},
    {...base, model: 'Second', start: 1, end: 3},
  ]);
  const kick = {part: 'd', section: 0, start: 0, end: 4, lane: 'k'};
  const job = await createBrief(after.score, kick, 'Take out a hit');
  const beat = await propose(
    after.score,
    job,
    JSON.stringify({...job.example, clip: 'x,x,x,x', model: 'Kick'}),
  );
  const drums = revise(after, beat, kick);
  assert.deepEqual(drums.credits.at(-1), {...kick, model: 'Kick', source: 'self-reported'});
  const snare = {...kick, lane: 's'};
  assert.deepEqual(revise(drums, {score: drums.score}, snare).credits, drums.credits);
  assert.throws(
    () => openProject(JSON.stringify({...after, credits: [{...base, start: 2, end: 7}]})),
    /credit/,
  );
});

test('a glide crossing the edit cannot silently change the following E', () => {
  const edit = {...scope, start: 7, end: 11, clip: 'K' + blue.clip.split(',').slice(3, 7).join(',')};
  assert.throws(() => replaceClip(blue.a, edit), /bar 12/i);
});

test('a kit lane expands a repeated pattern without writing into another occurrence or lane', () => {
  const text = 'v19/human=0/d:k909/A=bars:4;d:~house/form=A.A';
  const edit = {section: 1, part: 'd', lane: 's', start: 5, end: 6};
  const lane = clipFor(text, edit);
  assert.equal(lane.includes(','), false);
  const score = replaceClip(text, {...edit, clip: '....x.....X.....'});
  assert.deepEqual(outside(score, edit), outside(text, edit));
  assert.equal(clipFor(score, edit), '....x.....X.....');
  for (const lane of ['vol', 'words', 'k:', '', null])
    assert.throws(() => replaceClip(text, {...edit, lane, clip: 'x---'}));
});

test('a shorter spelling of the unchanged reply cannot receive credit or displace a take', async () => {
  const score = 'v19/p:tri/A=chords:C*4;p:C4';
  const scope = {part: 'p', section: 0, start: 1, end: 3};
  const job = await createBrief(score, scope, 'Try another phrase');
  await assert.rejects(
    propose(score, job, JSON.stringify({...job.example, clip: 'C4*2', model: 'Example'})),
    /changed clip/,
  );
});

test('a right-edge hold belongs to the following bar even when its attack is inside the edit', async () => {
  const scope = {section: 0, part: 'p', start: 0, end: 1};
  for (const [first, clip] of [
    ['C4', 'D4'],
    ['.', 'D4'],
    ['C4', '.'],
    ['C4+E4', 'D4+E4'],
  ]) {
    const score = 'v19/human=0/p:tri/A=chords:C*3;p:' + first + ',-,E4';
    const request = await createBrief(score, scope, 'Change one bar');
    await assert.rejects(
      propose(score, request, JSON.stringify({...request.example, clip})),
      /held note.*bar 2/,
    );
    const longer = replaceClip(score, {...scope, end: 2, clip: clip + ',-'});
    assert.deepEqual(outside(longer, {...scope, end: 2}), outside(score, {...scope, end: 2}));
  }
  // The last attack is the same. Only an earlier note in the phrase changed.
  const score = 'v19/human=0/p:tri/A=chords:C*3;p:C4F4,-,E4';
  assert.equal(clipFor(replaceClip(score, {...scope, clip: 'D4F4'}), scope), 'D4F4');
});

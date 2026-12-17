// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {demos} from '../studio/demos.mjs';
import {openProject, createBrief, propose, revise, performanceFor} from '../studio/project.mjs';
import {clipFor} from '../studio/core.mjs';
import {timeline} from '../studio/transport.mjs';
import {editorPerformance, roll, stepEdit} from '../studio/roll.mjs';

const {a, b, part} = demos[0],
  scope = {part, section: 1};

test('a proposal stays separate, saves its model only after Keep, and loses that credit on manual overwrite', async () => {
  const working = openProject(a);
  const brief = await createBrief(a, scope, 'Move the answer.');
  const take = {...brief.example, clip: clipFor(b, scope), model: 'example/composer-1'};
  const proposed = await propose(a, brief, JSON.stringify(take));
  const accepted = revise(working, proposed, scope);
  assert.deepEqual(working, {version: 1, score: a, credits: []});
  const saved = JSON.stringify(accepted);
  assert.doesNotMatch(saved, /Move the answer|request|instruction/);
  assert.deepEqual(openProject(saved), accepted);
  assert.deepEqual(accepted.credits, [{...scope, model: take.model, source: 'self-reported'}]);
  assert.deepEqual(revise(accepted, {score: a}, scope), working);
  for (const bad of [
    {model: 'a\nb'},
    {model: {}},
    {clip: '1---/tempo=160'},
    {code: 'print()'},
    {part: 'low'},
    {base: 'abc'},
  ])
    await assert.rejects(propose(a, brief, JSON.stringify({...take, ...bad})));
  await assert.rejects(propose(a, await createBrief(a, scope, 'Try again.'), JSON.stringify(take)));
  await assert.rejects(propose(b, brief, JSON.stringify(take)));
});

test('a matching mix sends its style guidance with the edit and leaves other clips out', async () => {
  const {composeScore} = await import('../studio/composer.mjs');
  const trap = demos.find((d) => d.source.style === 'trap');
  const fresh = composeScore({style: 'trap', seed: 7, mix: true});
  for (const score of [trap.a, trap.b, fresh]) {
    const brief = await createBrief(score, {part: 'lead', section: 2}, 'Leave a breath.');
    const {studies} = await import('vapor-music/examples');
    const {writing, sound} = studies.trap;
    assert.deepEqual(brief.mixReference, {style: trap.style, production: trap.production,
      example: {title: trap.title, writing, sound}});
    assert.ok(!JSON.stringify(brief).includes(studies.trap.tryIt));
    assert.ok(!('mixReference' in brief.example));
    assert.ok(!JSON.stringify(brief).includes('boot:kimpact'));
  }
  const custom = await createBrief(
    'v19.Test/lead:tri/A=chords:C;lead:K3',
    {part: 'lead', section: 0},
    'Rest.',
  );
  assert.ok(!JSON.stringify(custom).includes('mixReference'));
});

test('invalid project data cannot supply credit, editor state, or a non-score', () => {
  for (const input of [
    '{',
    '{}',
    'v18.abc',
    'x'.repeat(131073),
    JSON.stringify({...openProject(a), credits: [null]}),
  ])
    assert.throws(() => openProject(input));
  assert.deepEqual(openProject(JSON.stringify({...openProject(a), request: 'private'})), openProject(a));
});

test('the ruler uses performed time across tempo changes and counts tail seconds outside the last bar', () => {
  const score = 'v19.Turn/human=0/tempo=120/keys:piano/A=chords:C,F;keys:C4/B=tempo:60;chords:C;keys:C4';
  const t = timeline(performanceFor(score));
  assert.deepEqual(t.starts, [0, 2, 4, 8]);
  assert.deepEqual([0, 1, 2, 4, 6, 8, 10].map(t.barAt), [0, 0.5, 1, 2, 2.5, 3, 3]);
});

test('pitch edits keep articulation and change one attack without rewriting the surrounding notes', () => {
  const clip = 'K1-u2-,ap3--Fs4';
  const p = editorPerformance('v19/p:piano/A=chords:C,D;p:' + clip);
  const notes = roll(p, {section: 0, part: 'p', start: 0, end: 2});
  assert.equal(stepEdit(clip, notes[2], 'pitch', 63), 'K1-u2-,apEb4--Fs4');
  assert.equal(stepEdit(clip, notes[3], 'pitch', 67), 'K1-u2-,ap3--G4');
});

test('only the exact published bytes of a demo get its short link', async () => {
  const {createHash} = await import('node:crypto');
  for (const demo of demos) assert.equal(createHash('sha256').update(demo.a).digest('hex'), demo.published);
});

test('note edits address written attacks even when lag moves two notes to the same frame', () => {
  const clip = 'G4C4..............';
  const p = editorPerformance('v19.Tick/tempo=240/human=0/p:piano.lag-100/A=chords:C;p:' + clip);
  assert.equal(p.events[0].pitch, 60);
  const note = roll(p, {section: 0, part: 'p', start: 0, end: 1}).find((n) => n.event === p.events[0]);
  assert.equal(stepEdit(clip, note, 'pitch', 61), 'G4Cs4..............');
});

test('six eighth notes occupy the six ruler divisions of a 6/8 measure', () => {
  const p = performanceFor('v19.Six/meter=6.8/p:piano/A=chords:C,F;p:C4');
  const ruler = timeline(p);
  assert.equal(ruler.divisions, 6);
  assert.equal(ruler.beatAt(ruler.starts[1] * 0.92), 6);
});

test('a project with over 512 credited clips can reopen after a take', () => {
  const score =
    'v19.Many/tempo=200/human=0/a:piano/b:piano/c:piano/d:piano/e:piano/A=chords:C;a:C4;b:C4;c:C4;d:C4;e:C4/form=' +
    Array(128).fill('A').join('.');
  const project = openProject(score);
  const credit = {model: 'Example', source: 'self-reported'};
  for (let section = 0; section < 128; section++) {
    for (const part of 'abcd') project.credits.push({...credit, part, section});
  }
  const target = {part: 'e', section: 0};
  const revision = revise(project, {score, credit: {...credit, ...target}}, target);
  assert.deepEqual(openProject(JSON.stringify(revision)), revision);
  assert.throws(() => openProject('é'.repeat(66000)), /128 KiB/);
});

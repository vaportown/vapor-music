// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createBrief, propose} from '../studio/project.mjs';

const score = 'v19.Secret-Song/human=0/lead:piano/low:sub/d:k909/A=chords:C,F,G,C;lead:C4,F4,G4,C5;low:D2,F2,G2,E2;d.k:x...,..x.;d.h:...X;d.s:....,....,....,xx../B=A;low:A1';
const scope = {part:'lead', section:0, start:1, end:3};

test('a private brief shares only one part unless the player asks for the other lines', async () => {
  const basic = await createBrief(score,scope,'Leave a rest');
  assert.ok(!Object.hasOwn(basic,'accompaniment'));
  assert.doesNotMatch(JSON.stringify(basic),/G2|F2|\.\.\.X|Secret/);
  const extra = await createBrief(score,scope,'Leave a rest',{withParts:true});
  assert.deepEqual(extra.accompaniment,[
    {part:'low',instrument:'sub',clip:'F2,G2'},
    {part:'d',instrument:'k909',lane:'k',clip:'..x.,x...'},
    {part:'d',instrument:'k909',lane:'h',clip:'...X,...X'},
  ]);
  assert.doesNotMatch(JSON.stringify(extra),/C5|D2|E2|A1|xx\.\.|Secret/);
  const reply = {...extra.example,clip:'F4,.'};
  assert.ok((await propose(score,extra,JSON.stringify(reply))).score.includes('C4,F4,.,C5'));
  for (const change of [{part:'low'},{accompaniment:[]},{lane:'k'},{request:basic.example.request}])
    await assert.rejects(propose(score,extra,JSON.stringify({...reply,...change})),/match/);
});

test('the agent can hear how another drum lane and an expanded pattern fit the same two bars', async () => {
  const s = 'v19/p:tri/d:k909/A=chords:C*4;p:K13,24;d:~house';
  const brief = await createBrief(s,{...scope,part:'d',lane:'k'},'Match the hat',{withParts:true});
  const parts = brief.accompaniment;
  assert.ok(parts.some(p=>p.part==='p' && p.clip==='K24,13'));
  assert.ok(parts.some(p=>p.part==='d' && p.lane==='h'));
  assert.ok(!parts.some(p=>p.part==='d' && p.lane==='k'));
  assert.ok(parts.every(p=>p.clip.split(',').length===2));
});

test('CLI only includes the accompaniment on an explicit brief request', () => {
  const run = (...args) => spawnSync(process.execPath,[fileURLToPath(new URL('../bin/vapor-music.mjs',import.meta.url)), ...args],
    {input:score,encoding:'utf8'});
  const brief=['brief','-','--section','1','--part','lead','--start','2','--end','3','--instruction','Rest'];
  const opt='--with-parts';
  const withParts=run(...brief,opt);
  assert.equal(withParts.status,0,withParts.stderr);
  assert.equal(JSON.parse(withParts.stdout).accompaniment[0].clip,'F2,G2');
  assert.ok(!Object.hasOwn(JSON.parse(run(...brief).stdout),'accompaniment'));
  for (const bad of [[...brief,opt,opt],['check','-',opt],['excerpt','-','--start','1','--end','2',opt]])
    assert.notEqual(run(...bad).status,0);
});

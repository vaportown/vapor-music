// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {analyzeScore, completeScore, tokenizeScore} from 'vapor-music/language';
import {check} from '../check.mjs';
import {generate} from '../compose/index.mjs';

const select = (source, range) => source.slice(range.from, range.to);

test('highlighted spans point to the original buffer across escapes, aliases and CRLF', () => {
  const source = ['https://vapor.town/music/v19.%F0%9F%8E%B5',
    't=108', 'lead:flute.reverb12', 'A=h%3AF%23m9%2CC7', '   lead%3AK5--,b3--', 'B=A;lead:~hold', 'f=A.B?mix=0'].join('\r\n');
  const expected = 'v19.%F0%9F%8E%B5/t=108/lead:flute.reverb12/A=h%3AF%23m9%2CC7;lead%3AK5--,b3--/B=A;lead:~hold/f=A.B';
  const result = analyzeScore(source);
  assert.equal(result.score, expected);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.tokens, tokenizeScore(source));
  const byKind = kind => result.tokens.filter(t => t.kind === kind).map(t => select(source, t));
  const sharp = 'https://vapor.town/music/v19.Test/key=F?mix=1#m';
  assert.deepEqual(tokenizeScore(sharp).filter(t => t.kind === 'value').map(t => select(sharp,t)), ['F','#m']);
  assert.deepEqual(byKind('title'), ['%F0%9F%8E%B5']);
  assert.deepEqual(byKind('chord'), ['F%23m9', 'C7']);
  assert.deepEqual(byKind('pattern'), ['K5--', 'b3--']);
  assert.deepEqual(byKind('effect'), ['reverb']);
  assert.deepEqual(byKind('scene'), ['A','B','A','A','B']);
  assert.deepEqual(byKind('idiom'), ['~hold']);
  assert.deepEqual(result.symbols.map(s => [s.kind, s.name, select(source,s)]),
    [['part','lead','lead'],['scene','A','A'],['scene','B','B']]);
  for (const [i,t] of result.tokens.entries()) {
    assert.ok(t.from >= (result.tokens[i-1]?.to ?? 0) && t.to > t.from && t.to <= source.length);
    assert.doesNotMatch(select(source,t), /[\r\n?]/);
  }
});

test('diagnostics match the checker and navigate to the originating declaration, including inherited fields', () => {
  const source = 'v19.靴🎹\nkeys:epiano\nkeys:noSuch.lpp100\nA=chords:C;ghost:x;bars:0\nB=A;into:snw\nform=A.B.X.X';
  const {diagnostics, score} = analyzeScore(source);
  assert.deepEqual(diagnostics.map(d => d.message), check(score).warnings);
  const slices = exp => diagnostics.filter(d => exp.test(d.message)).map(d => select(source,d));
  assert.deepEqual(slices(/Unknown instrument/), ['noSuch']);
  assert.deepEqual(slices(/is not an effect/), ['lpp']);
  assert.deepEqual(slices(/part that has no seat/), ['ghost:x','ghost:x']);
  assert.deepEqual(slices(/is not a transition/), ['into:snw']);
  assert.deepEqual(slices(/bars is a whole/), ['bars:0','bars:0']);
  const missing = diagnostics.filter(d => d.message.includes('not written: X'));
  assert.deepEqual(missing.map(d => d.from), [source.length-3,source.length-1]);
  assert.equal(diagnostics.find(d => d.message.startsWith('Nothing plays')).from, null);
  assert.equal(analyzeScore('v1.piece/A=x').diagnostics[0].to, 8);
});

test('incomplete scores tokenize, complete and inspect without requiring a valid performance', () => {
  const source = 'v19.%ZZ🎵/dr:k808/keys:epiano/Intro=dr:~house/A=Int;keys:~ho/form=Int';
  function at(text) {
    const offset = source.indexOf(text) + text.length;
    const completion = completeScore(source, offset);
    return [select(source, completion), completion.options.map(o => o.label)];
  }
  assert.deepEqual(at('/keys:ep'), ['epiano',['epiano']]);
  assert.deepEqual(at('dr:~hou'), ['~house',['~house']]);
  assert.deepEqual(at('keys:~ho'), ['~ho',['~hold','~hocket']]);
  assert.deepEqual(at('/A=Int'), ['Int',['Intro','into']]);
  assert.deepEqual(at('/form=Int'), ['Int',['Intro']]);
  assert.ok(at('/Intro=d')[1].includes('dr'));
  for (const [escaped, label] of [['%65p', 'epiano'], ['%7Eho', '~hold']]) {
    const url = 'https://vapor.town/music/v19/keys:%65piano/A=keys:%7Eho';
    const completion = completeScore(url, url.indexOf(escaped) + escaped.length);
    assert.equal(select(url, completion), escaped === '%65p' ? '%65piano' : escaped);
    assert.ok(completion.options.some(o => o.label === label));
  }
  const badClip = 'v19/keys:piano/A=chords:QQQ;keys:~mispelled/B=A/form=B';
  const ranges = analyzeScore(badClip).diagnostics.map(d => select(badClip,d));
  assert.ok(ranges.includes('chords:QQQ'));
  assert.ok(ranges.includes('keys:~mispelled'));
  const texture = 'v19.Wet/atmo:rain/A=atmo:~ho';
  const hold = completeScore(texture,texture.length).options.find(o => o.label === '~hold');
  assert.deepEqual(hold, {label:'~hold',detail:'x'});
  assert.deepEqual(check(texture.slice(0,-3) + hold.label).warnings, []);
  assert.ok(completeScore('v19/keys:',9).options.some(o => o.label === 'epiano'));
  assert.deepEqual(completeScore('v19',0), {from:0,to:0,options:[]});
  assert.throws(() => completeScore('v19',4), RangeError);
  assert.doesNotThrow(() => tokenizeScore('v19/%E0%A4%A/odd=?'));
  assert.equal(analyzeScore('').diagnostics[0].severity, 'error');
});

test('published CLI reads multiline UTF-8 input and returns the programmatic schema', () => {
  const fixture = 'v19.🌛\nkeys:ep';
  const offset = fixture.length;
  const cmd = spawnSync(process.execPath, ['bin/vapor-music.mjs','inspect','-','--offset',String(offset)],
    {cwd: new URL('..',import.meta.url), input:fixture, encoding:'utf8'});
  assert.equal(cmd.status, 0, cmd.stderr);
  assert.deepEqual(JSON.parse(cmd.stdout), {...analyzeScore(fixture), completion:completeScore(fixture,offset)});
});

test('generated compact scores retain their performance and declarations', () => {
  const score = generate({style:'club', with:'jazz', seed:7});
  const analysis = analyzeScore(score), {track, warnings} = check(score);
  assert.equal(analysis.score, score);
  assert.deepEqual(analysis.diagnostics.map(d => d.message), warnings);
  assert.deepEqual(analysis.symbols.filter(s => s.kind === 'scene').map(s => s.name), track.scenes.map(s => s.name));
  assert.deepEqual(analysis.symbols.filter(s => s.kind === 'part').map(s => s.name), track.parts.map(p => p.id));
});

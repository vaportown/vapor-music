// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {check, instruments, kitIdioms, clipIdioms, render, loudness} from '../index.mjs';
import {tracks} from '../examples/tracks.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const documents = ['README.md', 'docs/language.md', 'docs/composing.md', 'docs/legacy.md', 'docs/vocals.md', 'docs/stems.md', 'docs/samples.md', 'skill/SKILL.md'];
const scores = text => (text.match(/v19\.[A-Za-z0-9\-._~,;:=+/]+/g) ?? []).filter(s => s.includes('/'));

test('every score in the documentation reads without a warning', () => {
  let count = 0;
  for (const name of documents) for (const score of scores(read(name))) {
    assert.deepEqual(check(score).warnings, [], name + ': ' + score.slice(0, 60));
    count++;
  }
  assert.ok(count >= 5, 'the documents show complete scores');
});

test('the First Light quickstart prints the report shown for the opening score', () => {
  const readme = read('README.md').replaceAll('\r\n', '\n');
  const link = readme.match(/^https:\/\/vapor\.town\/music\/v19\.First-Light\/[A-Za-z0-9\-._~,;:=+/]+$/m)?.[0];
  assert.ok(link, 'expected the full First Light score URL');
  assert.ok(readme.split('\n').includes(`./node_modules/.bin/vapor-music check "${link}"`));
  const expected = readme.match(/^```text\n(First Light: [^\n]+\nform: [^\n]+\nparts: [^\n]+\nmix: [^\n]+)\n```$/m)?.[1];
  assert.ok(expected, 'expected the four-line report');
  // Pass the score as data. Never execute a shell command from the guide.
  const bin = fileURLToPath(new URL('../bin/vapor-music.mjs', import.meta.url));
  const actual = execFileSync(process.execPath, [bin, 'check', link], {encoding: 'utf8'});
  assert.equal(actual.trimEnd(), expected);
});

test('every idiom the documentation names exists', () => {
  for (const name of documents) for (const word of new Set(read(name).match(/`~[a-z0-9]+`/g) ?? [])) {
    const idiom = word.slice(2, -1);
    if (['idiom', 'name', 'phase'].includes(idiom)) continue;
    assert.ok(kitIdioms[idiom] || clipIdioms[idiom], name + ' names ' + word);
  }
});

test('the offline example places the same labels an octave higher at each return', () => {
  const score = scores(read('docs/vocals.md')).find(text => text.includes('/vox:emma.words=light,night.'));
  assert.ok(score);
  const notes = check(score).performance.events.filter(e => e.word);
  assert.deepEqual(notes.map(e => e.word), ['light', 'night', 'light', 'night', 'light', 'night']);
  assert.deepEqual(notes.map(e => e.pitch), [52, 55, 64, 67, 76, 79]);
  assert.ok(!read('docs/reference.md').includes('Emma syllables'));
  assert.ok(!read('skill/SKILL.md').includes('Emma syllables'));
});

test('the hand-written examples are clean, finished and balanced', () => {
  for (const track of tracks) {
    const {warnings, performance} = check(track.text);
    assert.deepEqual(warnings, [], track.name);
    assert.ok(performance.seconds > 40 && performance.seconds < 240, track.name + ' lasts ' + performance.seconds);
    assert.ok(track.text.length < 1200, track.name + ' is ' + track.text.length + ' characters');
    assert.match(track.text, /into:fade/, track.name + ' ends');
  }
  const mix = render(tracks[0].text, {tail: 2}), lufs = loudness(mix.left, mix.right, mix.rate).integrated;
  assert.ok(lufs > -18 && lufs < -13, 'loudness ' + lufs);
});

test('the skill carries the whole palette and the reference is current', () => {
  const skill = read('skill/SKILL.md');
  for (const entry of instruments) assert.ok(skill.includes('`' + entry.id + '`'), 'the skill lists ' + entry.id);
  for (const name of [...Object.keys(kitIdioms), ...Object.keys(clipIdioms)]) assert.ok(skill.includes('`~' + name + '`'), 'the skill lists ~' + name);
  assert.match(skill, /^---\nname: vapor-music\ndescription: /);
  assert.ok(skill.length < 16000, 'the skill stays small enough for a small model: ' + skill.length);
  execFileSync(process.execPath, [new URL('../tools/reference.mjs', import.meta.url).pathname, '--check']);
});

test('the command line writes, checks and extends a score', () => {
  const bin = new URL('../bin/vapor-music.mjs', import.meta.url).pathname, run = (...args) => execFileSync(process.execPath, [bin, ...args], {encoding: 'utf8'});
  const link = run('new', '--style', 'bossa', '--seed', '5').trim();
  assert.match(link, /^https:\/\/vapor\.town\/music\/v19\./);
  assert.match(run('check', link), /LUFS/);
  const longer = run('evolve', link, '--steps', '2').trim();
  assert.ok(longer.length > link.length);
  assert.match(run('list', 'instruments'), /celestial/);
});

test('the downloaded guides point to the matching release outside the package', () => {
  const {version} = JSON.parse(read('package.json'));
  const root = `https://github.com/vaportown/vapor-music/blob/v${version}/`;
  const guides = {
    'skill/SKILL.md': ['docs/vocals.md#record-a-connected-line', 'docs/samples.md'],
    'docs/stems.md': ['docs/vocals.md#build-a-local-bank', 'docs/samples.md'],
    'docs/language.md': ['README.md'],
  };
  for (const [guide, targets] of Object.entries(guides)) {
    const links = [...read(guide).matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]);
    for (const target of targets) {
      assert.ok(links.includes(root + target), guide + ' needs ' + root + target);
      const [path, anchor] = target.split('#');
      assert.ok(read(path).length > 0, target);
      if (anchor) {
        const headings = [...read(path).matchAll(/^## (.+)$/gm)].map(m => m[1].toLowerCase().replaceAll(' ', '-'));
        assert.ok(headings.includes(anchor), target);
      }
    }
  }
});

test('the documents install the version they describe', () => {
  // npm may lag a release, so every command names the release it was written for.
  const {version} = JSON.parse(read('package.json'));
  for (const name of documents) {
    const pinned = read(name).match(/releases\/download\/v[^/]+\/vapor-music-[^\s"`)]+\.tgz/g) ?? [];
    for (const url of pinned) assert.equal(url, `releases/download/v${version}/vapor-music-${version}.tgz`, name);
    assert.doesNotMatch(read(name), /npx vapor-music /, name + ' runs whatever npm has');
  }
  const asset = `https://github.com/vaportown/vapor-music/releases/download/v${version}/vapor-music-${version}.tgz`;
  for (const name of ['README.md', 'docs/legacy.md', 'docs/vocals.md'])
    assert.ok(read(name).split('\n').some(line => line.trim() === 'npm install ' + asset), name);
  assert.ok(read('skill/SKILL.md').split('\n').includes(`npx -y ${asset} check "<link>"`));
  assert.ok(read('docs/legacy.md').includes('./node_modules/.bin/vapor-music midi --seed 14 --bars 16'));
});

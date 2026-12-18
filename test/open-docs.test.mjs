// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {check, instruments, kitIdioms, clipIdioms, render, renderAll, loudness} from '../index.mjs';
import {tracks} from '../examples/tracks.mjs';
import {listeningSet} from '../examples/listening.mjs';
import {dna, styles} from '../compose/index.mjs';
import {parseSet} from 'vapor-music/set';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const documents = ['README.md', 'docs/language.md', 'docs/composing.md', 'docs/legacy.md', 'docs/vocals.md', 'docs/stems.md', 'docs/media.md', 'docs/dj.md', 'desktop/README.md', 'docs/samples.md', 'skill/SKILL.md'];
const scores = text => (text.match(/v19\.[A-Za-z0-9\-._~,;:=+/]+/g) ?? []).filter(s => s.includes('/'));

test('every score in the documentation reads without a warning', () => {
  let count = 0;
  for (const name of documents) for (const score of scores(read(name))) {
    assert.deepEqual(check(score).warnings, [], name + ': ' + score.slice(0, 60));
    count++;
  }
  assert.ok(count >= 5, 'the documents show complete scores');
});

function languageExample(title) {
  const doc = read('docs/language.md');
  const shown = doc.split('\n').find(s => s.startsWith('v19.' + title + '/'));
  assert.ok(shown, title);
  assert.ok(doc.includes('(https://vapor.town/music/' + shown + ')'), title + ' plays the printed score');
  return check(shown).performance;
}

test('Half Step moves the piano and hi-hat together and restores the eighths in B', () => {
  const {events, sections} = languageExample('Half-Step');
  const ms = e => Math.round(e.t * 1000);
  const right = events.filter(e => e.part === 0);
  assert.deepEqual(right.slice(0, 6).map(ms), [0, 564, 1224, 1800, 2418, 2988]);
  assert.equal(ms(events.find(e => e.lane === 'p' && e.beat === 2)), 1224);
  assert.deepEqual(events.filter(e => e.beat === 3).map(ms), [1800, 1800, 1800]);
  assert.deepEqual(sections.map(s => s.meter), [[3, 4], [6, 8]]);
  assert.deepEqual(right.slice(6, 12).map(ms), [3600, 3900, 4200, 4500, 4800, 5100]);
});

test('After keeps the late G, the split chord, and two different pedal lifts', () => {
  const {events, parts} = languageExample('After');
  assert.deepEqual(events.map(e => [e.pitch, Math.round(127 * e.vel)]),
    [[60, 64], [69, 92], [67, 71], [62, 47], [65, 85]]);
  assert.equal(Math.round((events[2].t - 2) * 1000), 16);
  assert.equal(Math.round((events[4].t - events[3].t) * 1000), 9);
  assert.deepEqual(parts[0].pedal.map(p => [Math.round(p.t * 90 / 60), p.depth]), [[0, 9], [2, 0], [4, 9], [7, 0]]);
});

test('the two tuning tables in Beating give a fast pulse, a unison, and one slow dip', () => {
  const performance = languageExample('Beating');
  const rate = 24000, {left} = renderAll(performance, {rate, tail:0});
  // Skip each attack and release. Count dips in 1.8 seconds of a held note.
  const counts = performance.sections.map(s => {
    const n = rate / 20, start = Math.round((s.start + .15) * rate);
    const power = Array.from({length:36}, (_, i) => {
      const at = start + n * i;
      return left.subarray(at,at+n).reduce((a,x) => a+x*x,0);
    });
    const below = power.map(x => x < .2 * Math.max(...power));
    return below.filter((low,i) => low && !below[i-1]).length;
  });
  assert.ok(counts[0] >= 5 && counts[0] <= 6);
  assert.deepEqual(counts.slice(1),[0,1]);
});

test('Two Hands alternates the two tabla heads and changes the stroke on the second pair', () => {
  const {events} = languageExample('Two-Hands');
  assert.deepEqual(events.map(e => [e.pitch, !!e.short]), [[48, false], [60, false], [48, true], [60, true]]);
});

test('the set in the guide cues the library highlight and a numbered entrance', () => {
  const raw = read('docs/dj.md').split('```json')[1].split('```')[0];
  const {tracks} = parseSet(raw, 'manual');
  const [first, next, last] = tracks;
  assert.deepEqual(tracks.map(t => t.style), ['garage', 'funk', 'dub']);
  assert.ok(first.bar > 1);
  assert.equal(first.mix, 'drums');
  assert.equal(next.bar, 5);
  assert.equal(last.mix, 'echo');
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

test('the style index pairs each generator with a playable study and its available feels', () => {
  const rows = read('docs/reference.md').split('## Styles the composer knows')[1].split('\n').filter(l => l.startsWith('| `'));
  assert.equal(rows.length, Object.keys(styles).length);
  for (const {source: {style}, title} of listeningSet) {
    const [row] = rows.filter(line => line.startsWith('| `' + style + '` | '));
    assert.ok(row, style);
    assert.ok(row.includes('| ' + styles[style].tempo.join('–') + ' | '));
    assert.ok(row.includes('[Hear ' + title + '](https://vapor.town/music#style-' + style + ')'));
    assert.ok(!row.includes('| None |'));
    for (const feel of dna[style].feels ?? []) assert.ok(row.includes('`' + feel.name + '`'), feel.name);
  }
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

test('the language guide counts the instruments the reference lists', () => {
  const families = new Set(instruments.map(row => row.family));
  assert.ok(read('docs/language.md').includes(
    `lists ${instruments.length} instruments in ${families.size} families.`));
  assert.ok(read('docs/reference.md').includes(`## Instruments (${instruments.length})`));
});

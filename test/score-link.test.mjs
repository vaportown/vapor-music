// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreURL, parseTrack} from 'vapor-music/track';
import {readSubmission, submissionURL} from 'vapor-music/dj';
import {listeningSet} from '../examples/listening.mjs';
import {replaceClip} from '../studio/core.mjs';
import {documentPath} from '../track/source.mjs';

const options = {sessionId:'late', requestId:'chorus'};
const short = 'v19.Turn/key=Fs/p:piano/A=chords:Fsm7;p:K13';

test('all library arrangements fit in a listening link and a DJ request', () => {
  let long = 0;
  for (const song of listeningSet) for (const score of [song.a, replaceClip(song.a,song)]) {
    const url = new URL(scoreURL(score));
    assert.ok(url.pathname.length <= 6144);
    if (score.length > 6144) {
      assert.equal(url.pathname, '/music/play/');
      assert.equal(url.hash, '#/' + score);
      ++long;
    }
    assert.equal(readSubmission(url), null);
    assert.equal(documentPath(url.href).score, score);
    const submit = submissionURL(url.href, options);
    assert.deepEqual(readSubmission(submit), {version:1, ...options, score});
    assert.equal(documentPath(submit).score, score);
    assert.equal(scoreURL(submit), url.href);
  }
  assert.ok(long);
});

test('link length uses the encoded path, with DJ metadata before the fragment', () => {
  assert.equal(scoreURL(short.replaceAll('/', '\n')), 'https://vapor.town/music/' + short);
  const score = short.replace('Turn','é'.repeat(1040)).replaceAll('Fs','F#');
  const url = new URL(submissionURL(score, options));
  assert.equal(url.pathname, '/music/play/');
  assert.equal(url.searchParams.get('session'), options.sessionId);
  assert.ok(url.hash.startsWith('#/v19.'));
  assert.deepEqual(parseTrack(readSubmission(url).score), parseTrack(score));
  assert.deepEqual(parseTrack(url.href), parseTrack(score));
  const manual = new URL(url);
  manual.hash = '/' + score;
  assert.deepEqual(parseTrack(readSubmission(manual).score), parseTrack(score));
  url.searchParams.append('session','earlier');
  assert.equal(readSubmission(url), null);
});

test('a listening link never carries submission parameters forward or traverses a path', () => {
  assert.equal(scoreURL(submissionURL(short, options)), scoreURL(short));
  for (const score of ['v19/../doc', 'v19/%2e./b', 'v19/hi\\there', 'v18.Legacy', '/music/play/#bad'])
    assert.throws(() => scoreURL(score), RangeError);
  for (const path of ['/music/play/#' + short, '/music/bad/#/' + short, '/music/play/#/bad/' + short]) {
    const url = new URL(path, 'https://vapor.town');
    url.search = new URL(submissionURL(short, options)).search;
    assert.equal(readSubmission(url), null, path);
  }
});

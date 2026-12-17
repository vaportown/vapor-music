// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {isOpenScore, scoreStart} from './parse.mjs';

export function scorePath(score) {
  // URL parsers collapse both literal and escaped dot segments.
  return scoreStart(score) === 0 && isOpenScore(score) && !score.includes('\\') &&
    !score.split('/').some(line => /^(?:\.|%2e){1,2}$/i.test(line));
}

/** Keep short scores readable in the path. The browser reads a long
 * score from the fragment, so its notes never enter the HTTP request. */
export function scoreURL(source, origin = 'https://vapor.town') {
  const {score} = documentPath(source);
  if (!scorePath(score)) throw new RangeError('Choose a text score starting with v19 or later.');
  const url = new URL('/music/', origin);
  url.pathname += score;
  if (url.pathname.length > 6144) {
    url.hash = url.pathname.slice('/music'.length);
    url.pathname = '/music/play/';
  }
  return url.href;
}

/** A sharp typed in the path starts a fragment in the middle of a chord. */
export function addressScore(path, hash = '') {
  if (path === '/music/play/' || path === '/music/play') {
    if (!hash.startsWith('#/')) return null;
    return hash.slice(2);
  }
  return path.startsWith('/music/') ? path.slice('/music/'.length) + hash : null;
}

export function documentPath(source) {
  let path = '';
  const offsets = [];
  // An indented line continues a scene. Explicit semicolons also work.
  for (const match of source.matchAll(/[^\n]+/g)) {
    const line = match[0].trim();
    if (!line) continue;
    const leading = match[0].length - match[0].trimStart().length;
    const start = match.index + leading;
    if (path && (!leading || (!path.endsWith(';') && !path.endsWith('=')))) {
      path += leading ? ';' : '/';
      offsets.push(null);
    }
    path += line;
    for (let i = 0; i < line.length; i++) offsets.push(start + i);
  }
  const head = Math.max(0, scoreStart(path));
  const query = /\?[^#]*/.exec(path.slice(head));
  if (!query) return {score: path.slice(head), offsets: offsets.slice(head)};
  const end = head + query.index, next = end + query[0].length;
  return {score: path.slice(head, end) + path.slice(next), offsets: offsets.slice(head, end).concat(offsets.slice(next))};
}

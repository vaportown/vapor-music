// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {scoreStart} from './parse.mjs';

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

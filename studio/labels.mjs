// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Words the editor shows for takes, scenes, and saved files. Nothing here
// reads the page, so tests can call it.

const generated = /^Edit[1-9][0-9]*$/;

// Editing one occurrence of a repeated scene stores a copy named Edit1,
// Edit2, and so on. Show the scene the copy came from.
export function sceneTitle(track, name) {
  const find = id => track.scenes.find(s => s.name === id);
  const seen = new Set();
  let scene = find(name);
  while (scene && generated.test(scene.name) && scene.base && !seen.has(scene.name)) {
    seen.add(scene.name);
    scene = find(scene.base) ?? {name: scene.base};
  }
  return scene?.name ?? name;
}

export function takeWord(take, {queued = false, two = false} = {}) {
  if (two) return '';
  if (queued) return ' Hear take';
  return take?.manual ? ' Your edit' : ' Proposal';
}

// The hint beside a selected note is cut when the panel is narrow. The
// footer is not, so it says where an edit made by hand went.
export const editStatus = (take, name) =>
  take?.manual ? 'Your edit is in ' + name + ' · Keep ' + name : '';

export const takeTitle = (take, key) =>
  (take?.manual ? 'Hear your edit' : key === 3 ? 'Hear the second proposal' : 'Hear the proposal') + ' · ' + key;

export function keepReason({selected, takes}) {
  if (selected) return '';
  if (takes < 2) return 'Change a note or ask for a take first';
  return takes === 2 ? 'Select B to keep it' : 'Select B1 or B2 to keep it';
}

// With one take there is nothing to tell apart, so leave the letter out.
export const withTake = (label, name, count, joiner = ' ', end = '') =>
  label + (count > 1 ? joiner + name : '') + end;

const limit = 120;
const reserved = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|(com|lpt)[0-9¹²³])$/i;
const bytes = text => new TextEncoder().encode(text).length;
const trim = text => text.replace(/^[. ]+|[. ]+$/g, '');

// A title can come from a pasted score. Drop path separators, control
// characters, characters that do not show or that reorder the name, halves
// of a character, and the characters and device names Windows refuses.
// Keep the whole name within the shortest common limit. The desktop app
// checks the result again in saveName.
export function fileName(title, take, extension) {
  const end = (take ? ' ' + take : '') + '.' + extension;
  let stem = trim(String(title ?? '').replace(/[\ud800-\udfff]|\p{Cf}/gu, '').normalize('NFC')
    .replace(/[\p{Cc}<>:"/\\|?*]/gu, ' ').replace(/\s+/g, ' '));
  if (bytes(stem + end) > limit) {
    const points = Array.from(stem);
    while (points.length && bytes(points.join('') + end) > limit) points.pop();
    stem = trim(points.join(''));
  }
  if (!stem || reserved.test((stem + end).split('.')[0].trim())) stem = 'Music';
  return stem + end;
}

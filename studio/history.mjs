// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A score revision owns its alternatives. Keep pencil edits separate from
// the saved score history so a run of arrow keys cannot evict a whole song.
// Object identity distinguishes an incoming reply from the take it replaced.
const phrases = new WeakMap();

export function rememberTake(page, take) {
  const before = page.takes.slice();
  return (selected) => {
    const after = page.takes;
    const removed = before.find(t => !after.includes(t));
    const added = after.find(t => !before.includes(t));
    if (!removed && !added) return;
    const log = phrases.get(page) ?? {past:[], future:[]};
    log.past.push({
      before: {option:removed, index:before.indexOf(removed), selected:before[take-1]},
      after: {option:added, index:after.indexOf(added), selected:after[selected-1]},
    });
    if (log.past.length > 32) log.past.shift();
    log.future.length = 0;
    phrases.set(page,log);
  };
}

function gesture(page, forward) {
  const log = phrases.get(page);
  if (!log) return;
  const [source, dest] = forward ? [log.future,log.past] : [log.past,log.future];
  if (!source.length) return;
  const step = source.at(-1);
  const [from,to] = forward ? [step.before,step.after] : [step.after,step.before];
  return {from,to,source,dest};
}

export function nextEdit(book, forward) {
  if (gesture(book.history.at(-1),forward)) return 'take';
  if (forward ? book.redo?.length : book.history.length > 1) return 'score';
  return null;
}

function restoreTake(page, {from,to,source,dest}, selected, queued) {
  const takes = page.takes.slice();
  const incoming = takes[queued-1], active = takes[selected-1];
  // A reply can arrive between two gestures. Only remove the side we
  // edited. Reserve room before committing either half of this move.
  const pos = takes.indexOf(from.option);
  if (pos >= 0) takes.splice(pos,1);
  if (to.option) {
    if (takes.some(t => t.project.score === to.option.project.score))
      throw new Error('Another take has those notes. Compare it before restoring this edit.');
    if (takes.length >= 2) throw new Error('Both take slots are in use. Free a slot before restoring this edit.');
    takes.splice(to.index,0,to.option);
  }
  const take = takes.indexOf(to.selected)+1;
  // Never start an agent reply that has not been auditioned.
  const unplayed = incoming ?? (to.option !== to.selected && !to.option?.manual ? to.option : undefined);
  const waiting = takes.indexOf(unplayed)+1;
  dest.push(source.pop());
  page.takes = takes;
  return {kind:'take', take, queued:waiting === take ? 0 : waiting, changed:active !== to.selected};
}

export function recall(book, forward, selected, queued, mayVisit = () => true) {
  const current = book.history.at(-1);
  const edit = gesture(current,forward);
  if (edit) return restoreTake(current,edit,selected,queued);
  const next = forward ? book.redo?.at(-1) : book.history.at(-2);
  if (!next || !mayVisit(next)) return null;
  if (forward) {
    book.history.push(book.redo.pop());
    if (!book.redo.length) delete book.redo;
  } else {
    (book.redo ??= []).push(book.history.pop());
  }
  return {kind:'score', take:0, queued:0};
}

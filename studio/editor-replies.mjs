// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {offerReply, replyCandidate} from './live-revision.mjs';

// Keep the original replies on the active request. Try compares each
// against the latest A. No reply enters project history until it has a slot.
const limit = 4;
export const waitingCount = job => job?.waiting ? 1 + (job.later?.length ?? 0) : 0;

export function skipReply(job) {
  job.waiting = job.later?.shift() ?? null;
}

// A request fixes the selection and the source score. Ignore formatting,
// author names, and the order in which sound controls were supplied.
function signature(source) {
  if (source.edits)
    return JSON.stringify(source.edits.map(({scope,clip}) => [scope.part, scope.lane, clip]));
  if (!source.sound) return source.clip;
  return JSON.stringify(source.sound.changes.map(({word,value}) => [word,value]).sort());
}

export function admitReply(book, job, source, ...slots) {
  if (job.waiting && job.waiting !== source) {
    replyCandidate(book, job, source);
    const key = signature(source);
    if ([job.waiting, ...(job.later ?? [])].some(other => signature(other) === key))
      throw new RangeError('That take is already waiting.');
    if (waitingCount(job) >= limit)
      throw new RangeError('The queue holds ' + limit + ' replies. Try or skip one.');
    (job.later ??= []).push(source);
    return 0;
  }
  try {
    return offerReply(book, job, source, ...slots);
  } finally {
    // Try rechecks the oldest reply against A. Only a successful offer
    // or a reply that matches A clears it. A busy slot leaves it in place.
    if (!job.waiting && job.later?.length) skipReply(job);
  }
}

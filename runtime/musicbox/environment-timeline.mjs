// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const step = 0.18, period = 9.8;
export const shoreRelease = 0.7;
const ease = x => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));

export function shoreRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function swell(seed, index) {
  const r = shoreRandom(seed ^ Math.imul(index + 1, 0x9e3779b9));
  return {
    crest: index * period + 3.3 + 2.0 * (r() - 0.5),
    approach: 2.2 + 0.9 * r(),
    retreat: 4.7 + 1.8 * r(),
    height: (0.67 + 0.39 * r()) * (0.91 + 0.09 * Math.sin(index * 1.27)),
    pan: 0.56 * (r() - 0.5), frequency: 1270 + 670 * r()
  };
}

function envelope(time, peak, rise, fall) {
  return time < peak ? ease(1 - (peak - time) / rise) : ease(1 - (time - peak) / fall);
}

export function shoreShape(seed) {
  let previousIndex, waves;
  return age => {
    const index = Math.floor(age / period);
    if (previousIndex !== index) {
      previousIndex = index;
      waves = [index - 1, index, index + 1].filter(i => i >= 0).map(i => swell(seed, i));
    }
    let body = 0, foam = 0, cutoff = 0, pan = 0;
    for (const w of waves) {
      const b = w.height * (envelope(age, w.crest, w.approach, w.retreat * 0.72) +
        0.40 * envelope(age, w.crest + 2.3, 1.6, w.retreat * 0.65));
      const f = w.height * (envelope(age, w.crest + 0.48, 0.88, w.retreat * 0.61) +
        0.26 * envelope(age, w.crest + 2.08, 0.57, 1.46));
      body += b;
      foam += f;
      cutoff += f * w.frequency;
      pan += b * w.pan;
    }
    return {body, foam, cutoff, pan};
  };
}

export function shoreControls(since, at, end, visit) {
  const next = Math.floor((at - since) / step + 1e-7) + 1;
  for (let t = since + next * step; t < end - 0.001; t += step) visit(t);
  visit(end);
}

export const fieldLevels = {wind: .12, brook: .15, insects: .13, surf: .074};
export const hasShore = bar => bar.edition >= 13 && bar.edition <= 15 && bar.atmosphere === 3 &&
  Number.isInteger(bar.shoreSeed) && bar.shoreSeed >= 0 && bar.shoreSeed <= 0xffffffff;

// Keep a continuous archived scene in phase when a player retires old bars.
export function shoreOrigin(bar, start, previous) {
  if (!hasShore(bar)) return undefined;
  if (previous && previous.shoreStart !== undefined && previous.bar.shoreSeed === bar.shoreSeed &&
    Math.abs(previous.end - start) < .003) return previous.shoreStart;
  return start;
}

export function fieldRegion(event, bar, start, reservedUntil) {
  if (!event || !Object.hasOwn(fieldLevels, event.kind) || !(event.level > 0)) return null;
  const sec = 60 / bar.qpm, when = start + event.at * sec;
  const length = Math.min(2.35, event.length * sec);
  if (!(length > .03) || when < reservedUntil - .001) return null;
  return {kind: event.kind, start: when, end: when + length,
    pan: Math.max(-.6, Math.min(.6, event.pan)), bar: bar.number};
}

// Exact linear automation endpoints are shared with the Web Audio graph. At
// the final zero the source may survive briefly while its node is retired.
export function controlPair(points, time) {
  if (!points.length || !(time >= points[0].at && time < points.at(-1).at)) return null;
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].at <= time) lo = mid;
    else hi = mid;
  }
  const a = points[lo], b = points[hi];
  return {a, b, f: (time - a.at) / (b.at - a.at)};
}

// Return audible source intervals (seconds on the caller's clock), including
// the natural gaps and final release of historical procedurally generated surf.
// An optional shoreStart preserves the phase of a scene in a sliding window.
export function environmentRegions(records) {
  const regions = [];
  let reservedUntil = -Infinity, scene;
  function finish() {
    if (scene?.region) scene.region.end = scene.end + shoreRelease;
    scene = undefined;
  }
  for (const {bar, start, shoreStart} of records) {
    const end = start + bar.beats * 60 / bar.qpm;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    if (scene && (!hasShore(bar) || scene.seed !== bar.shoreSeed || Math.abs(scene.end - start) >= .003)) finish();
    if (bar.edition >= 16) {
      const region = fieldRegion(bar.environment, bar, start, reservedUntil);
      if (region) {
        regions.push(region);
        reservedUntil = region.end;
      }
    }
    if (!hasShore(bar)) continue;
    if (!scene) {
      const since = Number.isFinite(shoreStart) && shoreStart < start ? shoreStart : start;
      scene = {since, end: start, seed: bar.shoreSeed, shape: shoreShape(bar.shoreSeed)};
      // A clipped window may open inside a tail that is about to reach zero.
      const first = since < start && scene.shape(start - since);
      scene.positive = !!(first && (first.body > 0 || first.foam > 0));
    }
    let last = start;
    shoreControls(scene.since, start, end, time => {
      const {body, foam} = scene.shape(time - scene.since);
      const positive = body > 0 || foam > 0;
      if (positive || scene.positive) {
        if (!scene.region) {
          scene.region = {kind: 'shore', start: last, end: time, pan: null, bar: bar.number};
          regions.push(scene.region);
        }
        scene.region.end = time;
      }
      if (!positive) scene.region = undefined;
      scene.positive = positive;
      last = time;
    });
    scene.end = end;
  }
  finish();
  return regions;
}

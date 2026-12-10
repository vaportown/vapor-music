// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A scored Ambient passage opens one distant shore. Each swell has a low
// approach, a brighter spilling crest, then a darker, longer return.
import {shoreControls, shoreRandom, shoreRelease as release, shoreShape, controlPair} from './environment-timeline.mjs';

function noise(ctx, seed) {
  // A common centre survives a mono fold. Independent decorrelated noise
  // gives the upper water width without displacing the low musical pedal.
  const rate = Math.min(ctx.sampleRate, 22050), length = Math.round(4.713 * rate);
  const buffer = ctx.createBuffer(2, length, rate);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const next = shoreRandom(seed ^ 0xfd5245af);
  let low = 0, sideLow = 0;
  for (let i = 0; i < length; i++) {
    const white = next() * 2 - 1, side = next() * 2 - 1;
    low += 0.11 * (white - low);
    sideLow += 0.17 * (side - sideLow);
    const mid = 0.47 * white + 0.85 * low, width = 0.24 * side + 0.38 * sideLow;
    // The loop passes through zero on both sides, ahead of the band filters.
    const seam = Math.min(1, i / 40, (length - i - 1) / 40);
    left[i] = seam * (mid + width);
    right[i] = seam * (mid - width);
  }
  return buffer;
}

export function createShoreWash(ctx, destination) {
  const scenes = new Set();
  let current, prepared;
  function bufferFor(seed) {
    if (current?.seed === seed) return current.sources[0].buffer;
    if (prepared?.seed !== seed) prepared = {seed, buffer: noise(ctx, seed)};
    return prepared.buffer;
  }
  function dispose(s) {
    if (!scenes.delete(s)) return;
    for (const source of s.sources) source.onended = null;
    for (const node of s.nodes) node.disconnect();
    if (current === s) current = null;
  }
  function create(seed, at, buffer) {
    const nodes = [], sources = [];
    function band(cut, freq, rate, offset) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
      const pan = ctx.createStereoPanner?.();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      filter.type = cut;
      filter.frequency.setValueAtTime(freq, at);
      filter.Q.value = 0.58;
      level.gain.value = 0;
      source.connect(filter).connect(level);
      if (pan) {
        pan.pan.setValueAtTime(0, at);
        level.connect(pan).connect(destination);
        nodes.push(pan);
      }
      else level.connect(destination);
      sources.push(source);
      nodes.push(source, filter, level);
      source.start(at, offset);
      return {filter, level, pan};
    }
    const body = band('bandpass', 300, 0.71, 0.1);
    const foam = band('bandpass', 1400, 1.07, 2.284);
    const s = {seed, since: at, end: at, body, foam, sources, nodes, shape: shoreShape(seed), controls: [], lastBody: 0, lastFoam: 0};
    // Both branches share one stop time and retire together.
    sources[1].onended = () => dispose(s);
    scenes.add(s);
    current = s;
    return s;
  }
  function schedule(seed, at, end, focus, buffer) {
    const s = current?.seed === seed && Math.abs(current.end - at) < 0.003 ? current : create(seed, at, buffer ?? bufferFor(seed));
    if (prepared?.seed === seed) prepared = undefined;
    for (const [band, level] of [[s.body, s.lastBody], [s.foam, s.lastFoam]]) {
      band.level.gain.cancelScheduledValues(at + 0.000001);
      band.level.gain.setValueAtTime(level, at);
    }
    // Retain the interpolation point preceding the current audio clock. When
    // a neighboring bar extends this scene, replace its provisional release.
    const past = s.controls.findLastIndex(point => point.at <= ctx.currentTime);
    if (past > 0) s.controls.splice(0, past);
    if (s.controls.at(-1)?.release) s.controls.pop();
    if (!s.controls.length) s.controls.push({at, body: 0, foam: 0, bodyPan: 0, foamPan: 0});
    function control(t) {
      const age = t - s.since;
      const {body, foam, cutoff, pan} = s.shape(age);
      const space = 1 - 0.28 * focus(t);
      s.lastBody = 0.10 * body * space;
      s.lastFoam = 0.042 * foam * space;
      s.body.level.gain.linearRampToValueAtTime(s.lastBody, t);
      s.foam.level.gain.linearRampToValueAtTime(s.lastFoam, t);
      s.body.filter.frequency.linearRampToValueAtTime(215 + 200 * body, t);
      s.foam.filter.frequency.linearRampToValueAtTime(820 + 0.57 * cutoff, t);
      s.body.pan?.pan.linearRampToValueAtTime(0.52 * pan, t);
      const foamPan = pan + 0.13 * Math.sin(age * 0.47);
      s.foam.pan?.pan.linearRampToValueAtTime(foamPan, t);
      s.controls.push({at: t, body: s.lastBody, foam: s.lastFoam,
        bodyPan: s.body.pan ? 0.52 * pan : 0, foamPan: s.foam.pan ? foamPan : 0});
    }
    shoreControls(s.since, at, end, control);
    s.controls.push({...s.controls.at(-1), at: end + release, body: 0, foam: 0, release: true});
    for (const band of [s.body, s.foam]) band.level.gain.linearRampToValueAtTime(0, end + release);
    for (const source of s.sources) source.stop(end + release + 0.005);
    s.end = end;
  }
  return {
    bufferFor, schedule,
    count: () => scenes.size,
    readings(time) {
      const result = [];
      for (const scene of scenes) {
        const pair = controlPair(scene.controls, time);
        if (!pair) continue;
        const {a, b, f} = pair;
        const value = key => a[key] + f * (b[key] - a[key]);
        const body = value('body') ** 2, foam = value('foam') ** 2;
        if (body + foam > 0) result.push({kind: 'shore', gain: Math.sqrt(body + foam),
          pan: (value('bodyPan') * body + value('foamPan') * foam) / (body + foam)});
      }
      return result;
    },
    retire() {
      prepared = undefined;
      for (const s of scenes) if (ctx.currentTime > s.end + release + 0.02) dispose(s);
    },
    close() {
      prepared = undefined;
      for (const s of scenes) {
        for (const source of s.sources) source.stop();
        dispose(s);
      }
    }
  };
}

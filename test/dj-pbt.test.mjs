// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check, generate, styleNames} from '../index.mjs';
import {djContext, generateForContext, planTransition} from '../track/dj.mjs';
import {isTransitionPlan} from '../track/dj-contract.mjs';
import {createPlayback} from '../audio/play.mjs';
import {createRenderer} from '../audio/mixer.mjs';

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const int = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Fs', 'G', 'Ab', 'A', 'Bb', 'B'];
const MODES = ['', 'm', '.dor', '.mix', '.lyd', '.phr'];
const METERS = ['4.4', '3.4', '6.8', '5.4', '7.8', '12.8', '2.4', '9.8'];
const CHORDS_MINOR = ['i7', 'iv7', 'bVI7', 'V7', 'bVII', 'ii7b5'];
const CHORDS_MAJOR = ['Imaj7', 'vi7', 'ii7', 'V7', 'IVmaj7', 'iii7'];

function randomSyntheticScore(rng, id) {
  const root = pick(rng, ROOTS);
  const mode = pick(rng, MODES);
  const meter = pick(rng, METERS);
  const tempo = int(rng, 48, 220);
  const scenes = int(rng, 1, 4);
  const chordPool = mode === '' || mode === '.lyd' || mode === '.mix' ? CHORDS_MAJOR : CHORDS_MINOR;
  const parts = ['keys:epiano'];
  if (rng() < 0.7) parts.push('bass:sub');
  if (rng() < 0.65) parts.push('drums:k909');
  const body = [];
  const form = [];
  const silentIntro = rng() < 0.2 && scenes > 1;
  for (let i = 0; i < scenes; i++) {
    const name = String.fromCharCode(65 + i);
    const bars = int(rng, 2, 8);
    const c1 = pick(rng, chordPool);
    const c2 = pick(rng, chordPool);
    const into = i === scenes - 1 && rng() < 0.65 ? ';into:' + pick(rng, ['fade', 'stop']) : i < scenes - 1 && rng() < 0.25 ? ';into:drop' : '';
    if (i === 0 && silentIntro) {
      body.push(`${name}=chords:${c1};keys:.;bars:1`);
    } else {
      const extras = [];
      if (parts.includes('bass:sub')) extras.push('bass:1---');
      if (parts.includes('drums:k909')) extras.push('drums:~house');
      body.push(`${name}=chords:${c1},${c2};keys:x-x-;${extras.join(';')}${extras.length ? ';' : ''}bars:${bars}${into}`);
    }
    form.push(name);
    if (rng() < 0.3 && scenes <= 3) form.push(name);
  }
  return `v19.Prop${id}/tempo=${tempo}/meter=${meter}/key=${root}${mode}/human=0/${parts.join('/')}/form=${form.join('.')}/${body.join('/')}`;
}

function assertDeckInvariants(state, label) {
  if (state.phase === 'scheduled' || state.phase === 'mixing') {
    assert.equal(state.inBuffered, 'overlap', `${label}: NoAudibleGap`);
  }
  if (state.outBuffered === 'ahead') {
    assert.equal(state.guardActive, false, `${label}: NoPrematureGuardLoop`);
  }
  if (state.ctxState === 'running' && (state.phase === 'scheduled' || state.phase === 'mixing')) {
    assert.equal(state.reportedPlaying, true, `${label}: PlayingReflectsAudibleOutput (active mix)`);
  }
  if (state.ctxState === 'interrupted') {
    assert.equal(state.reportedPlaying, false, `${label}: PlayingReflectsAudibleOutput (interrupted)`);
  }
  assert.equal(state.retiredGenAlive, false, `${label}: SingleActiveIncoming`);
}

test('property: planTransition satisfies timing, schema, determinism, and outro-window invariants across 320 generated score pairs', () => {
  const rng = mulberry32(0x51ced109);
  const pool = Array.from({length: 64}, (_, i) => {
    const score = randomSyntheticScore(rng, i);
    const {warnings, performance} = check(score);
    assert.deepEqual(warnings, [], `synthetic score ${i}: ${score}`);
    return {score, performance};
  });

  for (let trial = 0; trial < 320; trial++) {
    const out = pick(rng, pool);
    const inc = pick(rng, pool);
    const mode = rng() < 0.55 ? 'outro' : 'soon';
    const maxAt = Math.max(0, out.performance.seconds - 0.25);
    const at = maxAt * (rng() ** 1.4);
    const leadSeconds = rng() * 3.5;

    const plan = planTransition(out.performance, inc.performance, {at, leadSeconds, mode});
    const repeat = planTransition(out.performance, inc.performance, {at, leadSeconds, mode});
    assert.deepEqual(plan, repeat, `trial ${trial}: deterministic plan`);
    assert.equal(isTransitionPlan(plan), true, `trial ${trial}: valid TransitionPlan schema (${ JSON.stringify(plan) })`);
    assert(plan.at >= at - 1e-6, `trial ${trial}: plan.at (${plan.at}) >= at (${at})`);
    assert(plan.duration > 0 && plan.duration <= 30, `trial ${trial}: bounded duration (${plan.duration})`);
    assert(plan.at + plan.duration <= out.performance.seconds + 1e-5, `trial ${trial}: outgoing bounds (${plan.at} + ${plan.duration} <= ${out.performance.seconds})`);
    assert(plan.incomingAt >= 0 && plan.incomingAt + plan.duration <= inc.performance.seconds + 1e-5, `trial ${trial}: incoming bounds (${plan.incomingAt} + ${plan.duration} <= ${inc.performance.seconds})`);

    // In outro mode on multi-scene tracks with plenty of runway, the cue must target the exit window rather than cutting early.
    if (mode === 'outro' && out.performance.seconds - (at + leadSeconds) > Math.max(14, plan.barSeconds * 6)) {
      const fadeScene = out.performance.sections.find(s => s.into === 'fade');
      const floor = fadeScene ? Math.max(at, fadeScene.start - plan.barSeconds * 2) : out.performance.seconds * 0.45;
      assert(plan.at >= floor - 1e-5, `trial ${trial}: outro cue ${plan.at}s respected exit floor ${floor}s of ${out.performance.seconds}s`);
    }
  }
});

test('property: generateForContext produces warning-free scores in exact and camelot follow modes across 96 contexts', () => {
  const rng = mulberry32(0xc0ffee42);
  for (let trial = 0; trial < 96; trial++) {
    const baseStyle = pick(rng, styleNames);
    const base = generate({style: baseStyle, seed: trial + 1});
    const baseChecked = check(base);
    assert.deepEqual(baseChecked.warnings, []);
    const probeAt = Math.min(baseChecked.performance.seconds * 0.5, Math.max(0, baseChecked.performance.seconds - 1));
    const ctx = djContext(base, baseChecked.performance, probeAt);
    const nextStyle = rng() < 0.7 ? pick(rng, styleNames) : undefined;
    const withStyle = nextStyle && rng() < 0.35 ? pick(rng, styleNames) : undefined;
    const follow = trial % 2 === 0 ? 'camelot' : 'exact';
    const next = generateForContext(ctx, {style: nextStyle, with: withStyle, seed: 1000 + trial, follow});
    const checked = check(next);
    assert.deepEqual(checked.warnings, [], `trial ${trial} (${follow} ${baseStyle}->${nextStyle}): ${next}`);
    if (follow === 'exact') {
      assert.deepEqual(checked.performance.track.meter, ctx.meter, `trial ${trial}: exact meter preserved`);
      assert(Math.abs(checked.performance.sections[0].tempo - ctx.tempo) <= 1, `trial ${trial}: exact tempo preserved`);
    }
    const plan = planTransition(baseChecked.performance, checked.performance, {at: 0, leadSeconds: 1.5, mode: 'outro'});
    assert.equal(isTransitionPlan(plan), true, `trial ${trial}: valid outro plan for generated follow-up`);
  }
});

test('property: randomized dual-deck schedules uphold TLA+ safety invariants and finite bounded PCM across 80 runs', async () => {
  const rate = 44100;
  const scoreA = 'v19.DeckA/tempo=120/human=0/keys:epiano/bass:sub/A=chords:Am7 Dm7;keys:x-x-;bass:x---;bars:4';
  const scoreB = 'v19.DeckB/tempo=120/human=0/pad:warm/keys:tines/A=chords:Cmaj7 Fmaj7;pad:x;keys:--x-;bars:4';
  const scoreC = 'v19.DeckC/tempo=128/human=0/lead:saw/drums:k909/A=chords:Em7 Bm7;lead:1-3-;drums:~house;bars:4';
  const pcmA = createRenderer(check(scoreA).performance, {rate}).render(rate * 6);
  const pcmB = createRenderer(check(scoreB).performance, {rate}).render(rate * 6);
  const pcmC = createRenderer(check(scoreC).performance, {rate}).render(rate * 6);
  const rng = mulberry32(0xdecafbad);

  for (let run = 0; run < 80; run++) {
    const param = () => ({
      value: 1, changes: [],
      setValueAtTime(v, t) { this.changes.push({v, t}); },
      linearRampToValueAtTime(v, t) { this.changes.push({v, t, ramp: true}); },
      setValueCurveAtTime(values, at, duration) {
        values.forEach((v, i) => this.changes.push({v, t: at + duration * i / (values.length - 1), ramp: i > 0}));
      },
      cancelScheduledValues(t) { this.changes = this.changes.filter(e => e.t < t); },
      at(t) {
        let v = this.value, when = 0;
        for (const e of this.changes) {
          if (e.t > t) return !e.ramp || e.t === when ? v : v + (e.v - v) * (t - when) / (e.t - when);
          v = e.v; when = e.t;
        }
        return v;
      },
    });
    const node = () => ({connect(target) { this.target = target; }, disconnect() { this.target = null; }});
    const listeners = new Set();
    const context = {
      currentTime: 0, state: 'suspended', destination: node(), sources: [],
      addEventListener(type, fn) { if (type === 'statechange') listeners.add(fn); },
      removeEventListener(type, fn) { if (type === 'statechange') listeners.delete(fn); },
      setState(state) { this.state = state; for (const fn of listeners) fn(); },
      async resume() { this.state = 'running'; for (const fn of listeners) fn(); },
      createGain() { return {...node(), gain: param()}; },
      createBiquadFilter() { return {...node(), gain: {...param(), value: 0}, frequency: param()}; },
      createBuffer(channels, length, sampleRate) {
        const data = Array.from({length: channels}, () => new Float32Array(length));
        return {length, sampleRate, getChannelData: ch => data[ch]};
      },
      createBufferSource() {
        const s = {...node(), start(t, offset = 0) { this.when = t; this.offset = offset; }, stop() { this.stopped = true; }};
        this.sources.push(s); return s;
      },
      advance(time) {
        this.currentTime = time;
        for (const s of this.sources) if (!s.stopped && s.onended && s.when + s.buffer.length / rate <= time) {
          s.stopped = true; s.onended();
        }
      },
      drySample(t) {
        let sample = 0;
        for (const s of this.sources) {
          if (!s.target || s.stopped || t < s.when || !s.buffer) continue;
          let position = Math.floor((t - s.when + s.offset) * rate);
          if (s.loop) position %= s.buffer.length;
          if (position >= s.buffer.length) continue;
          let gain = 1, n = s.target;
          while (n && n !== this.destination) { if (n.gain && n.type !== 'lowshelf') gain *= n.gain.at(t); n = n.target; }
          if (n) sample += gain * s.buffer.getChannelData(0)[position];
        }
        return sample;
      },
    };
    const workers = [];
    const makeWorker = () => {
      const w = {
        messages: [], postMessage(m) { this.messages.push(m); }, terminate() { this.terminated = true; },
        chunk(data, from, seconds) {
          const loadMsg = this.messages.findLast(m => m.type === 'load');
          if (!loadMsg || this.terminated) return;
          const offset = Math.round(from * rate), end = Math.min(data[0].length, offset + Math.round(seconds * rate));
          if (end <= offset) return;
          this.onmessage({data: {id: loadMsg.id, type: 'chunk', at: from, left: data[0].slice(offset, end), right: data[1].slice(offset, end), levels: [.3]}});
        },
      };
      workers.push(w);
      return w;
    };

    const playback = createPlayback({
      context, worker: makeWorker(), createWorker: makeWorker,
      onTrace: (action, state) => assertDeckInvariants(state, `run ${run} (${action})`),
    });

    try {
      playback.load(scoreA);
      workers[0].chunk(pcmA, 0, 5);
      await playback.play();
      assertDeckInvariants(playback.snapshotState(), `run ${run} (init)`);

      for (let step = 0; step < 12; step++) {
        const op = int(rng, 0, 6);
        if (op === 0 && playback.playing && !playback.transitionState) {
          const strategy = pick(rng, ['blend', 'echo', 'cut']);
          const at = Math.min(4.2, playback.time + 1.2 + rng() * 1.6);
          playback.transition(scoreB, {version: 1, strategy, at, duration: 0.5, incomingAt: 0.25, outgoingBpm: 120, incomingBpm: 120}, {origin: 'auto'}).catch(() => {});
        } else if (op === 1 && playback.playing) {
          const strategy = pick(rng, ['blend', 'echo', 'cut']);
          const at = Math.min(4.2, playback.time + 0.6 + rng() * 0.8);
          playback.transition(scoreC, {version: 1, strategy, at, duration: 0.4, incomingAt: 0.25, outgoingBpm: 120, incomingBpm: 128}, {origin: 'explicit', replace: true}).catch(() => {});
        } else if (op === 2 && workers.length > 1) {
          const w = workers.at(-1);
          const partial = rng() < 0.4;
          w.chunk(rng() < 0.5 ? pcmB : pcmC, 0.25, partial ? 0.2 : 2.5);
        } else if (op === 3) {
          const nextTime = context.currentTime + 0.15 + rng() * 0.65;
          context.advance(nextTime);
          for (let probe = 0; probe < 8; probe++) {
            const sample = context.drySample(nextTime - probe * 0.01);
            assert(Number.isFinite(sample) && Math.abs(sample) <= 1.05, `run ${run} step ${step}: finite sample ${sample}`);
          }
        } else if (op === 4 && playback.transitionState) {
          playback.cancelTransition();
        } else if (op === 5 && context.state === 'running' && rng() < 0.25) {
          context.setState('interrupted');
          assert.equal(playback.playing, false);
          workers.at(-1).chunk(pcmA, 0, 5);
          await playback.play();
        } else if (op === 6 && playback.playing && rng() < 0.2) {
          await playback.pause();
          workers[0].chunk(pcmA, 0, 5);
          await playback.play();
        }
        assertDeckInvariants(playback.snapshotState(), `run ${run} step ${step}`);
      }
    } finally {
      playback.dispose();
    }
  }
});

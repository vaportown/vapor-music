// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack, perform, instruments} from '../track/index.mjs';
import {renderAll, createRenderer, renderNote, shapePatch, loudness, encodeWav, insertOrder, spaces} from '../audio/index.mjs';
import {createStream} from '../audio/stream.mjs';
import {noteCache} from '../audio/mixer.mjs';
import {shaperChanges} from '../audio/patches.mjs';
import {delayLine} from '../audio/dsp.mjs';
import {createEcho, createSpace} from '../audio/fx.mjs';
import {check} from '../check.mjs';
import {generate, evolve} from '../compose/index.mjs';
import {render} from '../index.mjs';

const peak = data => { let p = 0; for (let i = 0; i < data.length; i++) { assert.ok(Number.isFinite(data[i]), 'finite sample'); p = Math.max(p, Math.abs(data[i])); } return p; };

test('every instrument makes a finite, audible, bounded note', () => {
  for (const entry of instruments) {
    const pitch = entry.kind === 'kit' ? 36 : entry.center ?? 60;
    const note = {pitch, hz: 440 * 2 ** ((pitch - 69) / 12), vel: .8, dur: .4, lane: entry.kind === 'kit' ? 'k' : undefined, seed: 7};
    const out = renderNote(shapePatch(entry.id, new Map()), note, 44100), left = Array.isArray(out) ? out[0] : out;
    const p = peak(left);
    assert.ok(p > .001 && p < 4, `${entry.id} peaks at ${p}`);
    let dc = 0; for (let i = 0; i < left.length; i++) dc += left[i];
    assert.ok(Math.abs(dc / left.length) < .02, entry.id + ' carries no offset');
  }
});

test('finished mixes land in a narrow loudness window and never clip', () => {
  for (const style of ['club', 'jazz', 'ambient', 'dnb', 'chamber', 'folk', 'minimal', 'trap']) {
    const mix = render(generate({style, seed: 3}), {tail: 2});
    const p = Math.max(peak(mix.left), peak(mix.right)), lufs = loudness(mix.left, mix.right, mix.rate).integrated;
    assert.ok(p <= 1, style + ' peaks at ' + p);
    assert.ok(lufs > -18 && lufs < -13, style + ' is ' + lufs + ' LUFS');
  }
});

test('every effect word and every space renders without blowing up', () => {
  const words = insertOrder.map(e => e.name + (e.example ?? 50)).join('.');
  for (const space of Object.keys(spaces)) {
    const mix = render(`v19.Fx/tempo=120/space=${space}/echo=8d.fb40/cloud=size120.mix40/master=glue40.sat20.tape20/drums:k909/keys:saw.${words}/A=chords:Am,F;drums:~house;keys:x-x-`, {tail: 1});
    assert.ok(Math.max(peak(mix.left), peak(mix.right)) <= 1, space);
  }
});

test('no space runs away, whatever its settings', () => {
  for (const space of ['shimmer', 'shimmer.decay300.shim100.damp0.size120', 'hall.shim100', 'cathedral.decay300.mod100.damp0', 'bloom.shim80']) {
    const rest = Array(24).fill('B').join('.');
    const mix = render(`v19.Tail/tempo=60/space=${space}/keys:saw.rev100/A=chords:C;keys:x---/B=chords:C;keys:./form=A.A.${rest}`, {tail: 1});
    const energy = from => { let sum = 0; for (let i = from * 44100; i < (from + 8) * 44100; i++) sum += mix.left[i] ** 2; return sum; };
    peak(mix.left);
    assert.ok(energy(90) < energy(10) * .05, space + ' is still ringing as loud after 80 seconds');
  }
});

test('rendering in slices, or from the middle, gives the same audio as rendering whole', () => {
  const performance = perform(parseTrack(generate({style: 'club', seed: 5})));
  const whole = renderAll(performance, {tail: 1});
  const sliced = createRenderer(performance, {tail: 1});
  let worst = 0;
  for (;;) { const at = sliced.position, c = sliced.render(7001); if (!c) break; for (let i = 0; i < c[0].length; i += 3) worst = Math.max(worst, Math.abs(c[0][i] - whole.left[at + i])); }
  assert.ok(worst < .02, 'slices differ by ' + worst);
  // A seek starts with empty delay lines, so compare after its tails have had time to fill.
  const from = createRenderer(performance, {tail: 1, from: 30});
  for (let i = 0; i < 6; i++) from.render(44100);
  const at = from.position, c = from.render(44100);
  let far = 0; for (let i = 0; i < c[0].length; i += 3) far = Math.max(far, Math.abs(c[0][i] - whole.left[at + i]));
  assert.ok(far < .03, 'a seek differs by ' + far);
});

test('a long echo keeps its repeats through silence and never brings back a stale one', () => {
  const rate = 44100, echo = createEcho(rate, {fb: 90}), length = rate * 12, out = new Float32Array(length);
  for (let at = 0; at < length; at += 128) {
    const l = new Float32Array(128), r = new Float32Array(128), oL = new Float32Array(128), oR = new Float32Array(128);
    for (let i = 0; i < 128; i++) { const t = at + i; if (t < rate * .05) l[i] = r[i] = Math.sin(t * .05) * .5; if (t === rate * 9) l[i] = r[i] = 1e-3; }
    echo.process(l, r, oL, oR, 128, {time: at / rate, secondsPerBeat: .5});
    out.set(oL.subarray(0, Math.min(128, length - at)), at);
  }
  const loudest = second => { let p = 0; for (let i = second * rate; i < (second + 1) * rate; i++) p = Math.max(p, Math.abs(out[i])); return 20 * Math.log10(p + 1e-30); };
  for (let second = 1; second < 11; second++) {
    assert.ok(loudest(second) > -60, `the repeats are still there at ${second} s`);
    assert.ok(loudest(second + 1) < loudest(second) + 1, `the repeats keep dying away after ${second} s`);
  }
  const mix = render('v19.T/tempo=120/echo=8d.fb90.rev0/drums:k909.dly100.rev0/A=drums.s:x---;bars:1/B=drums:.;bars:1/form=A.B.B.B.B', {tail: 1});
  let late = 0; for (let i = Math.round(8.5 * rate); i < 9.5 * rate; i++) late = Math.max(late, Math.abs(mix.left[i]));
  assert.ok(late > 1e-4, 'the echo tail is still sounding in the last bar, at ' + late);
});

test('a shimmer room sounds the same whatever blocks it is rendered in, across a quiet gap', () => {
  const rate = 44100, length = rate * 11;
  const run = sizes => {
    const room = createSpace(rate, {type: 'shimmer'}), left = new Float32Array(length);
    for (let at = 0, k = 0; at < length;) {
      const n = Math.min(sizes[k++ % sizes.length], length - at), l = new Float32Array(n), r = new Float32Array(n), oL = new Float32Array(n), oR = new Float32Array(n);
      for (let i = 0; i < n; i++) { const t = at + i; if (t < 2000 || (t >= 9 * rate && t < 9 * rate + 2000)) l[i] = r[i] = Math.sin(t * .1) * .3; }
      room.process(l, r, oL, oR, n, {time: at / rate});
      left.set(oL, at); at += n;
    }
    return left;
  };
  const even = run([256]), ragged = run([7, 333, 1, 129, 64]);
  let worst = 0; for (let i = 0; i < length; i++) worst = Math.max(worst, Math.abs(even[i] - ragged[i]));
  assert.ok(worst < 1e-5, 'the two renders differ by ' + worst);
});

test('a held pad ducks on the first pickup kick even when the kick is inside a render block', () => {
  const p = perform(parseTrack('v19.Pickup/tempo=113/human=0/d:k909/p:warm.duck90/A=chords:C;d.k:---x;p:x'));
  const firstKick = Math.ceil(44100 * p.events.find(e => e.lane === 'k').t);
  const together = createRenderer(p, {solo: 1}), split = createRenderer(p, {solo: 1});
  together.render(firstKick - 100);
  split.render(firstKick - 100);
  const acrossKick = together.render(256)[0].subarray(100);
  split.render(100);
  const afterKick = split.render(156)[0];
  for (let i = 0; i < afterKick.length; i++) assert.ok(Math.abs(afterKick[i] - acrossKick[i]) < 1e-6);
});

test('a worker bounds a clock request and returns to its normal window after the overlap', () => {
  const text = 'v19.Beat/tempo=120/drums:k808/A=drums.k:x;bars:32';
  const queue = [], out = [];
  const stream = createStream(m => out.push(m), {rate:8000, ahead:1, defer:fn => queue.push(fn)});
  const send = message => {
    stream.handle(message);
    while (queue.length) queue.shift()();
    return out.at(-1).at;
  };
  assert.equal(send({type:'load', id:1, text}), 1);
  assert.equal(send({type:'clock', time:1, prebuffer:Infinity}), 2);
  assert.equal(send({type:'clock', time:1, prebuffer:1e9}), 35);
  assert.equal(send({type:'clock', time:10}), 35);
  assert.equal(send({type:'clock', time:35}), 36);
});

test('a continuation replays the changed ending even when the last scene keeps its name and length', () => {
  const first = 'v19.Out/tempo=120/keys:piano/A=keys:x;bars:1/B=A;into:fade/form=A.B';
  const next = first.replace('into:fade', 'into:none').replace('form=A.B', 'C=A/form=A.B.C');
  const queue = [], out = [];
  const stream = createStream(m => out.push(m), {rate:8000, ahead:3, defer:fn => queue.push(fn)});
  stream.handle({type:'load', id:1, text:first});
  while (queue.length) queue.shift()();
  assert.equal(out.at(-1).at,3);
  const sent = out.length;
  stream.handle({type:'extend', text:next, epoch:1});
  while (queue.length) queue.shift()();
  assert.equal(out[sent]?.type, 'rewind');
  assert.equal(out[sent].at, 2);
  assert.equal(out[sent+1].at, 2);
});

test('a fully rendered tail does not rewind a listener in a moving fade', () => {
  const first = 'v19.Out/tempo=120/keys:piano/A=keys:x;bars:1/B=A;into:fade/form=A.B';
  const next = first.replace('into:fade', 'into:none').replace('form=A.B', 'C=A/form=A.B.C');
  const extendAt = time => {
    const queue = [], out = [];
    const stream = createStream(m => out.push(m), {defer:fn => queue.push(fn)});
    const send = message => {
      stream.handle(message);
      while (queue.length) queue.shift()();
    };
    send({type:'load', id:1, text:first});
    send({type:'clock', time});
    assert.deepEqual([out.at(-1).type, out.at(-1).at], ['end', 8]);
    const sent = out.length;
    send({type:'extend', text:next, epoch:1});
    const [edit, chunk] = out.slice(sent);
    assert.deepEqual([edit.type, edit.epoch, chunk.type, chunk.at], ['rewind', 1, 'chunk', edit.at]);
    assert.equal(edit.blend, edit.jump ? 0 : Math.round(.008 * 44100));
    return [edit.jump, (Math.round(edit.at * 44100) + edit.blend) / 44100];
  };
  // Bar 2 can change ahead of us. Keep the first attack of bar 3 even
  // if less than a second remains, and resume there after the tail.
  assert.deepEqual(extendAt(2.6), [false, 3.6]);
  assert.deepEqual(extendAt(3.5), [false, 4]);
  assert.deepEqual(extendAt(8), [true, 4]);
});

test('the stream carries on into a grown score without a gap', () => {
  const text = generate({style: 'club', seed: 5}), grown = evolve(text).text;
  const queue = [], out = [];
  // Post the way a worker does: the listed buffers are moved, and the sender's views of them are left empty.
  const stream = createStream((m, transfer) => out.push(structuredClone(m, {transfer})), {defer: fn => queue.push(fn), ahead: 1e9});
  const drain = (limit = 1e9) => { let n = 0; while (queue.length && n++ < limit) queue.shift()(); };
  stream.handle({type: 'load', id: 1, text, from: 0});
  drain(100);
  stream.handle({type: 'extend', text: grown, epoch: 1});
  drain();
  const chunks = out.filter(m => m.type === 'chunk');
  assert.equal(out.at(-1).type, 'end');
  assert.equal(out.at(-1).epoch, 1, 'the end names the growth it follows');
  // One stream, one id: a slice posted just before the score grew is still part of it.
  assert.ok(chunks.every(m => m.id === 1), 'growing does not orphan slices already on their way');
  let at = 0;
  for (const c of chunks) { assert.ok(Math.abs(c.at - at) < 1e-6, 'chunks are contiguous'); at += c.left.length / 44100; }
  const length = perform(parseTrack(grown)).seconds;
  assert.ok(at >= length, 'the stream reaches the end of the grown score');
  stream.handle({type: 'load', id: 3, text: 'not a score'});
  drain();
  assert.ok(out.some(m => m.type === 'error' && m.id === 3), 'a broken score reports an error instead of hanging');
});

test('a mix encodes as a WAV file', () => {
  const mix = render('v19.Short/keys:piano/A=chords:C;keys:x---', {tail: .5}), wav = encodeWav(mix.left, mix.right, mix.rate);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + mix.left.length * 4);
});

const level = (data, from = 0, to = data.length) => { let sum = 0; for (let i = from; i < to; i++) sum += data[i] ** 2; return 10 * Math.log10(sum / (to - from) + 1e-20); };

test('a bus setting that is not a number is left at its default and reported, and none can mute or flood the mix', () => {
  const base = 'v19.T/keys:piano.grain40/bass:sub/A=chords:C,F,G,C;keys:x-x-x-x-;bass:1-1-1-1-';
  const mixed = bus => { const text = base.replace('/keys', '/' + bus + '/keys'), mix = render(text, {tail: 1}); return {peak: Math.max(peak(mix.left), peak(mix.right)), lufs: loudness(mix.left, mix.right, mix.rate).integrated, warnings: check(text).warnings}; };
  const plain = mixed('seed=1');
  for (const bus of ['space=hall.decay=long', 'space=hall.size80~20', 'echo=8d.tone=dark', 'cloud=size=big', 'master=gain=x', 'master=wide=x']) {
    const m = mixed(bus);
    assert.ok(Math.abs(m.lufs - plain.lufs) < 1.5, bus + ' plays at ' + m.lufs.toFixed(1) + ' LUFS');
    assert.equal(m.warnings.length, 1, bus + ': ' + m.warnings.join(' | '));
  }
  // Numbers far outside a setting's range are held to it.
  for (const bus of ['master=gain400', 'master=low2000.air-900', 'master=wide1e9', 'cloud=fb400.dens100.size300.scatter0', 'master=gain-1e9']) {
    const m = mixed(bus);
    assert.ok(m.peak <= .9 && m.lufs > -45 && m.lufs < -8, bus + ': peak ' + m.peak.toFixed(2) + ', ' + m.lufs.toFixed(1) + ' LUFS');
  }
  // The cloud fed back as hard as a score can ask keeps sounding instead of running away and being muted.
  const cloud = render('v19.T/cloud=fb400.dens100.size300/pad:warm.grain100/A=chords:C,F;pad:x;bars:8', {tail: 1});
  let silent = 0; for (const v of cloud.left) if (v === 0) silent++;
  assert.ok(silent < cloud.left.length * .01, 'the mix was muted for ' + silent + ' samples');
});

test('sound-design words reshape the instrument on every engine that has the control, and the check names the ones that do nothing', () => {
  const solo = part => { const mix = render(`v19.T/human=0/lead:${part}.rev0/A=chords:C;lead:K1-3-5-3-`, {tail: 1}); return mix.left; };
  // An envelope word on a plain oscillator, which leaves its envelope to the engine.
  const sharp = solo('saw'), slow = solo('saw.atk400');
  assert.ok(level(slow, 0, 2000) < level(sharp, 0, 2000) - 12, 'atk400 softens the first 45 ms of a saw');
  // `env` is a filter depth; on an instrument with no filter it must not replace the loudness envelope.
  for (const inst of ['violin', 'trumpet', 'choir']) assert.ok(level(solo(inst + '.env50')) > -40, inst + '.env50 is silent');
  // The sampled-style voices take an attack and a release.
  assert.ok(level(solo('epiano.atk300'), 0, 2000) < level(solo('epiano'), 0, 2000) - 12);
  assert.ok(shaperChanges('epiano', 'rel') && !shaperChanges('epiano', 'cut') && shaperChanges('saw', 'cut') && shaperChanges('violin', 'vib'));
  assert.ok(shaperChanges('strings', 'det') && shaperChanges('drone', 'dec'), 'a word that needs another to be heard is tried with it');
  for (const inst of ['sine', 'tri', 'chip', 'shimmer']) assert.ok(shaperChanges(inst, 'env'), inst + '.env');
  assert.ok(shaperChanges('muted', 'rel'), 'muted.rel');
  const warnings = check('v19.T/lead:epiano.cut800.atk50/pad:warm.cut900/A=chords:C;lead:K1-3-5-3-;pad:x;lead.res:40;pad.res:40').warnings;
  assert.deepEqual(warnings, ['lead: “cut” does not change a epiano; lp and hp filter any instrument', 'Scene A: lead.res does not change a epiano; lp and hp filter any instrument']);
  // Envelope times far outside what an instrument can use are held to a range instead of failing or taking minutes.
  const started = Date.now();
  for (const word of ['rel600000', 'rel-100000', 'rel1e308', 'atk1e9', 'dec-5', 'uni400', 'cut-50', 'cut1e12']) peak(render(`v19.T/p:strings.${word}/q:saw.${word}/r:nylon.${word}/A=chords:C;p:x;q:x;r:x`, {tail: 1}).left);
  assert.ok(Date.now() - started < 20000);
});

test('a held note is as loud as the same note restruck, however long it is held', () => {
  for (const inst of ['warm', 'strings', 'organ']) {
    const lufs = text => { const mix = render(text, {tail: 1}); return loudness(mix.left, mix.right, mix.rate).integrated; };
    const restruck = lufs(`v19.T/tempo=60/pad:${inst}/A=chords:C;pad:x;bars:1/form=${'A.'.repeat(12)}`);
    const held = lufs(`v19.T/tempo=60/pad:${inst}/A=chords:C;pad:x,-,-,-,-,-,-,-,-,-,-,-;bars:12`);
    assert.ok(Math.abs(held - restruck) < 1.5, `${inst}: held ${held.toFixed(1)}, restruck ${restruck.toFixed(1)} LUFS`);
  }
});

test('a long note sounds the same whatever shorter notes were rendered before it', () => {
  // A plucked synth or sustained house voice left to ring holds a note for as long as it is written, so two lengths are two sounds.
  for (const voice of ['pluck', 'airpad']) {
    const one = scene => render(`v19.T/tempo=120/human=0/arp:${voice}.gate0.rev0.dly0/${scene}`, {tail: 1}).left;
    const alone = one('B=chords:C;arp:1'), after = one('A=chords:C;arp:1...............,1/B=chords:C;arp:1');
    const offset = after.length - alone.length;
    assert.ok(Math.abs(level(after, offset + 22050, offset + 66150) - level(alone, 22050, 66150)) < 1, voice + ': the bar-long note was replaced by a sixteenth');
  }
});

test('the note cache forgets the notes used longest ago', () => {
  const cache = noteCache(1), pcm = () => ({L: new Float32Array(65536), R: null});     // a quarter megabyte each
  for (const key of ['a', 'b', 'c', 'd']) cache.set(key, pcm());
  assert.equal(cache.size, 4);
  cache.get('a');
  cache.set('e', pcm());
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map(key => !!cache.get(key)), [true, false, true, true, true]);
  assert.ok(cache.bytes <= 1048576);
  // One stream that plays score after score stays inside its cache.
  const small = noteCache(8), queue = [];
  const stream = createStream(() => {}, {defer: fn => queue.push(fn), ahead: 1e9, cache: small});
  for (let seed = 1; seed <= 3; seed++) { stream.handle({type: 'load', id: seed, text: generate({style: 'club', seed}), from: 0}); for (let i = 0; i < 60 && queue.length; i++) queue.shift()(); }
  assert.ok(small.bytes <= 8 * 1048576 + 4e6, 'the cache holds ' + small.bytes + ' bytes');
});

test('a fractional delay reads between its two neighbours, so a moving delay is smooth', () => {
  const line = delayLine(64);
  for (let i = 0; i < 40; i++) line.write(i);              // a ramp: the sample written n steps ago is 39 - n
  for (const delay of [0, .25, 1, 2.5, 7.999, 8, 8.001, 20.75]) assert.ok(Math.abs(line.read(delay) - (39 - delay)) < 1e-4, 'delay ' + delay + ' read ' + line.read(delay));
  // With tape wow on a part that rests between hits, slices are the same as the whole render.
  const performance = perform(parseTrack('v19.T/human=0/d:k909.wow40.rev0/A=chords:C;d.k:x-------x-------;bars:4'));
  const whole = renderAll(performance, {tail: 1}), sliced = createRenderer(performance, {tail: 1});
  let worst = 0;
  for (;;) { const at = sliced.position, c = sliced.render(7001); if (!c) break; for (let i = 0; i < c[0].length; i++) worst = Math.max(worst, Math.abs(c[0][i] - whole.left[at + i])); }
  assert.ok(worst < .01, 'slices differ by ' + worst);
});

test('a score that grows too late is taken back to the join instead of switching mid-scene', () => {
  const text = generate({style: 'club', seed: 5}), grown = evolve(text).text;
  const before = perform(parseTrack(text)), after = perform(parseTrack(grown));
  const seam = after.sections.find((sec, i) => before.sections[i]?.name !== sec.name).start;
  const run = (heardAt, renderedTo) => {
    const queue = [], out = [];
    const stream = createStream((m, transfer) => out.push(structuredClone(m, {transfer})), {defer: fn => queue.push(fn), ahead: 1e9});
    const drain = until => { while (queue.length && !until()) queue.shift()(); };
    stream.handle({type: 'load', id: 1, text, from: Math.max(0, heardAt - 1)});
    const end = () => { const last = out.findLast(m => m.type === 'chunk'); return last ? last.at + last.left.length / 44100 : 0; };
    drain(() => end() >= renderedTo || out.some(m => m.type === 'end'));
    stream.handle({type: 'clock', time: heardAt});
    const sent = out.length;
    stream.handle({type: 'extend', text: grown, epoch: 1});
    drain(() => out.length > sent + 12);
    return out.slice(sent);
  };
  // The listener is three seconds before the join; the worker has rendered two seconds past it.
  const late = run(seam - 3, seam + 2);
  assert.deepEqual([late[0].type, late[0].jump], ['rewind', false]);
  assert.ok(Math.abs(late[0].at - seam) < 1 / 44100, 'the new scene starts on its downbeat: ' + late[0].at + ' for ' + seam);
  assert.ok(Math.abs(late[1].at - seam) < 1 / 44100 && late[1].type === 'chunk', 'the slices that follow begin at the join');
  let at = late[1].at;
  for (const m of late.slice(1)) if (m.type === 'chunk') { assert.ok(Math.abs(m.at - at) < 1e-6); at += m.left.length / 44100; }
  // The listener is already inside the old ending: it changes over a moment ahead of them, not behind.
  const fading = before.sections.at(-1).start < before.seconds && before.sections.at(-1).name === after.sections.at(-1).name;
  if (fading) {
    const inside = run(seam + 2, seam + 7);
    assert.equal(inside[0].type, 'rewind');
    assert.ok(inside[0].at > seam + 2 && inside[0].at < seam + 4 && !inside[0].jump);
  }
  // A score with no ending of its own, grown after it has finished: playback goes back to where the notes stopped.
  const short = 'v19.Short/tempo=120/keys:epiano/bass:sub/A=chords:C,Am,F,G;keys:x---;bass:1---', longer = evolve(short).text;
  const queue = [], out = [];
  const stream = createStream((m, transfer) => out.push(structuredClone(m, {transfer})), {defer: fn => queue.push(fn), ahead: 1e9});
  stream.handle({type: 'load', id: 1, text: short, from: 0});
  while (queue.length) queue.shift()();
  assert.equal(out.at(-1).type, 'end');
  stream.handle({type: 'clock', time: out.at(-1).at});
  const sent = out.length;
  stream.handle({type: 'extend', text: longer, epoch: 1});
  while (queue.length) queue.shift()();
  assert.deepEqual([out[sent].type, out[sent].jump, out[sent].at], ['rewind', true, 8]);
  assert.equal(out[sent + 1].at, 8);
  assert.equal(out.at(-1).type, 'end');
  assert.ok(out.at(-1).at >= perform(parseTrack(longer)).seconds);
});

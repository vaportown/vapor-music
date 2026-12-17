// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {installRecording} from '../studio/recording.mjs';

function dialog(t, seconds = 8, rate = 16000, {plan, download, open, harmony} = {}) {
  let worker;
  const sent = [], nodes = new Map();
  const getElementById = id => {
    if (!nodes.has(id)) nodes.set(id, {
      style:{}, classList:{remove() {}}, scrollIntoView() {},
      focus() { document.activeElement = this; },
      contains(item) { return item?.parent === this; },
      showModal() { this.open = true; },
      close() { this.open = false; },
      setAttribute(key, value) { this[key] = value; },
      get valueAsNumber() { return Number(this.value); },
    });
    return nodes.get(id);
  };
  const get = name => getElementById('rec' + name);
  get('Source').options = [{},{},{}];
  get('Bpm').validity = {valid:true};
  get('Cursor').hidden = true;
  for (const [key,value] of Object.entries({
    document:{getElementById}, window:new EventTarget(),
    ResizeObserver:class { observe() {} },
    requestAnimationFrame() {}, cancelAnimationFrame() {},
    WORKER:'',
    Worker:class {
      constructor() { worker = this; }
      postMessage(message) { sent.push(message); }
      terminate() { this.closed = true; }
    },
  })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis,key);
    globalThis[key] = value;
    t.after(() => saved ? Object.defineProperty(globalThis,key,saved) : delete globalThis[key]);
  }
  const audio = {};
  const show = installRecording({audio, download, open, bind:() => ({
    plan, harmony, duration:4, label:'Keys', meter:[4,4], bpm:120, kind:'melody',
  })});
  const receive = (data = {}, id = sent.at(-1).id) => worker.onmessage({data:{id,...data}});
  show();
  get('Input').onchange({target:{files:[{name:'Line.wav', size:128}]}});
  receive({rate, frames:rate * seconds, overview:new Float32Array([-.5,.5])});
  return {get, sent, worker, receive, audio};
}

for (const action of ['Try','New']) test('Save MIDI keeps the phrase until the dialog accepts ' + action, t => {
  const midi = new Uint8Array([77,84,104,100]);
  const take = {tempo:{bpm:120},notes:[{name:'G3'}],warnings:[],midi,score:'v19.Take/p:piano/A=chords:G;p:G3'};
  const saved = [];
  let accepted = false, applied = 0, opened = 0;
  const {get, sent, receive, worker} = dialog(t, 8, 16000, {
    download: (bytes, name) => saved.push({bytes,name}),
    plan: (proposal, timing) => {
      assert.equal(timing,'played');
      assert.equal(proposal,take);
      return {count:1,warnings:[],apply() { applied++; return accepted; }};
    },
    open: score => { assert.equal(score,take.score); opened++; return accepted; },
  });
  const modal = document.getElementById('recording');
  get('Find').onclick();
  assert.equal(sent.at(-1).options.timing,'played');
  receive({take});
  get('Midi').onclick();
  assert.deepEqual(saved,[{bytes:midi,name:'Recording.mid'}]);
  assert.ok(modal.open && !get('Result').hidden && !applied && !opened);
  // Refusing a change to the project must leave the download available.
  get('Try').onclick();
  get('New').onclick();
  assert.ok(modal.open && !get('Result').hidden && applied === 1 && opened === 1);
  get('Midi').onclick();
  assert.deepEqual(saved[1],saved[0]);
  accepted = true;
  get(action).onclick();
  assert.equal(applied,action === 'Try' ? 2 : 1);
  assert.equal(opened,action === 'New' ? 2 : 1);
  assert.equal(modal.open,false);
  modal.onclose();
  assert.ok(worker.closed && get('Result').hidden);
});

test('a canceled or failed second split leaves the first range available to split again', t => {
  const {get, sent, receive} = dialog(t);
  for (const cancel of [true, false]) {
    get('Split').onclick();
    receive();
    assert.equal(get('Source').value,'harmonic');
    assert.ok(get('Split').disabled);
    get('All').onclick();
    get('Split').onclick();
    const id = sent.at(-1).id;
    if (cancel) get('Cancel').onclick();
    else receive({error:'Split failed.'});
    get('Fit').onclick();
    receive({},id);
    assert.equal(get('To').value,'4');
    assert.equal(get('Split').disabled,false);
    assert.equal(get('Source').value,'original');
    assert.ok(get('Source').options.slice(1).every(item => item.disabled));
  }
});

test('range controls follow the same frame limits as the audio worker', t => {
  const {get} = dialog(t, 720);
  const range = seconds => {
    get('To').value = String(seconds);
    get('To').oninput();
    return ['Split','Play','Find','Wav'].map(name => get(name).disabled);
  };
  assert.deepEqual(range(600),[false,false,false,false]);
  assert.deepEqual(range(600.00002),[false,false,false,false]);
  assert.deepEqual(range(600.00004),[true,true,true,true]);
  assert.deepEqual(range(0),[true,true,true,true]);
  assert.deepEqual(range(4),[false,false,false,false]);
});

test('96 kHz selections fit both float channels in the WAV limit', t => {
  const rate = 96000;
  const {get} = dialog(t, 360, rate);
  get('All').onclick();
  assert.ok(get('Wav').disabled && get('Split').disabled);
  get('Fit').onclick();
  assert.ok(!get('Wav').disabled && !get('Split').disabled);
});

test('two timestamp inputs that select the same samples share their layers', t => {
  const {get, receive} = dialog(t);
  get('Split').onclick();
  receive();
  get('To').value = '4.00002';
  get('To').oninput();
  assert.equal(get('Source').value,'harmonic');
  assert.ok(get('Split').disabled);
  get('To').value = '4.00004';
  get('To').oninput();
  assert.equal(get('Source').value,'original');
  assert.equal(get('Split').disabled,false);
});

test('Fit bars spans the selected beats at the recording BPM, including near the end of the file', t => {
  const {get,sent} = dialog(t);
  const fit = (tempo, start) => {
    get('Bpm').value = tempo;
    get('Bpm').oninput();
    get('From').value = start;
    get('Fit').onclick();
    return [get('From').valueAsNumber, get('To').valueAsNumber];
  };
  assert.deepEqual(fit('60',0),[0,8]);
  assert.deepEqual(fit('180',2),[2,4.666667]);
  assert.deepEqual(fit('240',7),[6,8]);
  assert.deepEqual(fit('20',1),[0,8]);
  assert.deepEqual(fit('',1),[1,5]);
  assert.deepEqual(fit('99.5',0),[0,4.824121]);
  get('Find').onclick();
  const request = sent.at(-1);
  assert.equal(request.options.bpm,99.5);
  assert.ok(Math.abs(request.to*99.5/60 - 8)<.0001);
});

test('Fit bars leaves the selection in place for an invalid BPM', t => {
  const {get} = dialog(t);
  get('All').onclick();
  get('Bpm').value = '18';
  get('Bpm').validity.valid = false;
  get('Bpm').oninput();
  get('Fit').onclick();
  assert.equal(get('To').value,'8');
  assert.match(get('Error').textContent,/BPM/);
});

function playback(t) {
  const ui = dialog(t);
  const {audio,get,receive} = ui;
  const sources = [];
  const ctx = Object.assign(new EventTarget(), {
    state:'running', currentTime:1,
    createBuffer() { return {duration:4, copyToChannel() {}}; },
    createGain() {
      return {
        connect() {}, disconnect() {},
        gain:{setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}},
      };
    },
    createBufferSource() {
      return {
        context:ctx,
        connect(gain) { return gain; },
        start() { sources.push(this); },
        stop(when) { this.stopped = true; this.when = when; },
      };
    },
  });
  Object.assign(audio, {
    ctx, pauses:0,
    pause() { this.pauses++; },
    stopPreview() {},
    async resume() {},
  });
  const samples = id => receive({channels:[new Float32Array(100)], rate:16000, peak:.5}, id);
  async function play() {
    await get('Play').onclick();
    samples();
    assert.equal(get('Cursor').hidden,false);
  }
  return {...ui,ctx,samples,sources,play};
}

test('Listen waits for the device before pausing a project and ignores a canceled start', async t => {
  const {get,sent,audio,samples,sources,play} = playback(t);
  let reject;
  const resume = audio.resume;
  audio.resume = () => new Promise((_,fail) => { reject = fail; });
  const pending = get('Play').onclick();
  if (sent.at(-1).action === 'preview') samples();
  assert.equal(audio.pauses,0);
  assert.equal(sources.length,0);
  assert.equal(get('Progress').hidden,false);
  get('Cancel').onclick();
  audio.resume = resume;
  await play();
  reject(new Error('Canceled device'));
  await pending;
  assert.equal(audio.pauses,1);
  assert.equal(get('Error').textContent,'');
  assert.ok(!sources[0].stopped);
  assert.equal(get('Cursor').hidden,false);
});

test('interruption cancels both a queued preview and an audible preview', async t => {
  const {get,sent,audio,ctx,samples,sources,play} = playback(t);
  await get('Play').onclick();
  const first = sent.at(-1).id;
  ctx.state = 'interrupted';
  ctx.dispatchEvent(new Event('statechange'));
  samples(first);
  assert.equal(audio.pauses,0);
  assert.equal(get('Progress').hidden,true);
  assert.ok(get('Cursor').hidden);
  ctx.state = 'running';
  await play();
  ctx.state = 'closed';
  ctx.dispatchEvent(new Event('statechange'));
  assert.equal(get('Cursor').hidden,true);
  assert.equal(get('Play')['aria-pressed'],'false');
  assert.ok(sources[0].stopped && !sources[0].when);
});

test('closing the recording or leaving the page retires the active request', async t => {
  const {get,samples,sources,play,worker} = playback(t);
  const modal = document.getElementById('recording');
  await get('Play').onclick();
  modal.close();
  samples();
  assert.equal(sources.length,0);
  modal.showModal();
  get('Cancel').onclick();
  await play();
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(modal.open,false);
  assert.ok(worker.closed && get('Cursor').hidden && sources[0].stopped);
});

test('device and source failures keep the project playing and release Listen', async t => {
  const {get,audio,ctx,samples,play} = playback(t);
  const resume = audio.resume;
  audio.resume = async () => { throw new Error('No device'); };
  await get('Play').onclick();
  assert.equal(audio.pauses,0);
  assert.equal(get('Error').textContent,'No device');
  assert.equal(get('Progress').hidden,true);
  audio.resume = resume;
  await get('Play').onclick();
  const create = ctx.createBufferSource;
  ctx.createBufferSource = () => ({connect(gain) { return gain; }, start() { throw new Error('No source'); }});
  samples();
  assert.equal(audio.pauses,0);
  assert.equal(get('Error').textContent,'No source');
  assert.equal(get('Cursor').hidden,true);
  ctx.createBufferSource = create;
  await play();
  assert.equal(audio.pauses,1);
  assert.equal(get('Error').textContent,'');
});

test('starting a job ends a captured drag through the next release', t => {
  const {get,sent,receive} = dialog(t);
  const wave = get('Wave');
  Object.assign(wave, {
    clientWidth:400,
    getBoundingClientRect() { return {left:0,width:400}; },
    setPointerCapture(id) { this.pointer = id; },
    hasPointerCapture(id) { return id === this.pointer; },
    releasePointerCapture() { this.pointer = null; },
  });
  const move = clientX => ({clientX,button:0,pointerId:9,isPrimary:true});
  wave.onpointerdown(move(60));
  wave.onpointermove(move(140));
  get('Split').onclick();
  assert.deepEqual([sent.at(-1).from,sent.at(-1).to],[1.2,2.8]);
  wave.onpointermove(move(340));
  receive();
  wave.onpointermove(move(360));
  assert.deepEqual([get('From').value,get('To').value],['1.2','2.8']);
  assert.equal(get('Source').value,'harmonic');
  wave.onpointerdown(move(140));
  wave.onpointermove(move(260));
  assert.equal(get('To').value,'5.2');
});

test('a range error hides the selection and keeps the waveform', t => {
  const {get} = dialog(t);
  const colors = new Set();
  const paint = {scale() {}, fillRect() { colors.add(this.fillStyle); }};
  Object.assign(get('Wave'), {clientWidth:120, clientHeight:32, getContext:() => paint});
  get('Fit').onclick();
  assert.ok(colors.size > 1);
  colors.clear();
  get('To').value = '0';
  get('To').oninput();
  assert.equal(colors.size,1);
});

test('keyboard focus follows Cancel and returns to Find unless the player moved it', t => {
  const {get} = dialog(t);
  const button = get('Find');
  button.parent = get('Tools');
  button.focus();
  button.onclick();
  assert.equal(document.activeElement,get('Cancel'));
  get('Cancel').onclick();
  assert.equal(document.activeElement,button);
  button.onclick();
  get('Choose').focus();
  get('Cancel').onclick();
  assert.equal(document.activeElement,get('Choose'));
});

test('correcting the harmony opens the same take without running analysis again', t => {
  const take = {tempo:{bpm:120},notes:[{name:'G3'}],warnings:[],midi:new Uint8Array([42]),
    score:'v19.Take/p:piano/Take1=chords:C;bars:2;p:G3,F3'};
  const opened = [], saved = [];
  const {get,receive,sent} = dialog(t,8,16000,{
    open: score => opened.push(score), download: bytes => saved.push(bytes),
    plan: () => ({count:2,warnings:[]}),
  });
  get('Find').onclick();
  receive({take});
  const before = sent.length;
  get('Key').value = 'C.mix';
  get('Chords').value = 'I13,H';
  get('New').onclick();
  assert.match(get('Error').textContent,/chord/i);
  assert.equal(opened.length,0);
  assert.ok(!get('Result').hidden && !get('Try').disabled);
  get('Midi').onclick();
  assert.deepEqual(saved,[take.midi]);
  assert.equal(get('Harmony').open,true);
  get('Chords').value = 'I13,bVII13';
  get('Chords').oninput();
  assert.equal(get('Error').textContent,'');
  get('New').onclick();
  assert.equal(sent.length,before);
  assert.match(opened[0],/key=C\.mix\/.*chords:I13,bVII13;bars:2;p:G3,F3/);
  assert.equal(document.getElementById('recording').open,false);
  document.getElementById('recording').onclose();
  assert.equal(get('Key').value,'');
  assert.equal(get('Chords').value,'');
});

test('copying a selection into the chart leaves Try as B on the destination harmony', t => {
  const take = {tempo:{bpm:120},notes:[{name:'A3'}],warnings:[],score:'v19.Take/p:piano/Take1=chords:C;bars:2;p:G3,F3'};
  let tried;
  const {get,receive} = dialog(t,8,16000,{
    harmony: () => ({key:'D.dor',chords:'i7,IV7'}),
    plan: proposal => ({count:2,warnings:[],apply() { tried = proposal; return true; }}),
  });
  get('Find').onclick();
  receive({take});
  get('CopyChords').onclick();
  assert.deepEqual([get('Key').value,get('Chords').value],['D.dor','i7,IV7']);
  get('Chords').value = 'bad';
  get('Try').onclick();
  assert.equal(tried,take);
  assert.equal(document.getElementById('recording').open,false);
});

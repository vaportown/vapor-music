// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {defineVaporScore} from 'vapor-music/element';
import {room, score, changed} from './live-room.mjs';

// Import above runs with no document. Use a minimal host here so we can
// interleave clock ticks, device events, DOM removal, and worker messages.
function mount(t, early = {}) {
  const r = room();
  const {context} = r;
  const view = new EventTarget(), elements = new Map(), parts = {};
  const child = () => ({
    append() {},
    setAttribute(key, value) { if (key === 'part') parts[value] = this; },
  });
  class Host extends EventTarget {
    ownerDocument = {defaultView:view, createElement:child};
    isConnected = true;
    attrs = new Map();
    getAttribute(name) { return this.attrs.get(name) ?? null; }
    hasAttribute(name) { return this.attrs.has(name); }
    toggleAttribute(name, force) {
      if (!force) this.removeAttribute(name);
      else if (!this.hasAttribute(name)) this.setAttribute(name, '');
    }
    setAttribute(name, value) {
      const before = this.getAttribute(name);
      this.attrs.set(name, String(value));
      this.attributeChangedCallback(name, before, String(value));
    }
    removeAttribute(name) {
      const before = this.getAttribute(name);
      if (this.attrs.delete(name)) this.attributeChangedCallback(name, before, null);
    }
    attachShadow() { return child(); }
  }
  context.close = async () => context.change('closed');
  context.resume = async () => context.change('running');
  const mocks = {
    HTMLElement: Host,
    Worker: function(url, {type}) {
      assert.ok(url.pathname.endsWith('/audio/live-worker.mjs'));
      assert.equal(type,'module');
      return r.createWorker();
    },
    AudioContext: function() { return context; },
    customElements: {get:key=>elements.get(key), define:(key, value)=>elements.set(key,value)},
  };
  for (const [name,value] of Object.entries(mocks)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {value, configurable:true});
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, name, saved);
      else delete globalThis[name];
    });
  }
  const Player = defineVaporScore();
  assert.equal(defineVaporScore(), Player);
  assert.equal(elements.get('vapor-score'),Player);
  const element = new Player();
  // Own properties assigned to an unknown element precede its upgrade.
  for (const [key,value] of Object.entries(early))
    Object.defineProperty(element, key, {value, configurable:true, writable:true});
  const events = [];
  for (const name of ['play','pause','stop','change','bar','error','ended'])
    element.addEventListener(name, event => events.push([name,event.detail]));
  element.connectedCallback();
  function detach() {
    if (!element.isConnected) return;
    element.isConnected = false;
    element.disconnectedCallback();
  }
  t.after(detach);
  async function start() {
    element.score = score;
    const promise = element.play();
    await r.flush();
    const marker = r.sources.findLast(s => s.onended);
    r.advance(marker.when + .01);
    return (await promise).when;
  }
  return {...r, element, view, parts, events, detach, start};
}

test('upgrading a score preserves host properties and renders labels as text', t => {
  const {element, parts} = mount(t, {score, loop:true, label:'<demo>'});
  assert.equal(element.getAttribute('score'), score);
  assert.equal(element.snapshot().score, score);
  assert.equal(element.snapshot().revision, 0);
  assert.equal(element.hasAttribute('loop'), true);
  assert.equal(parts.title.textContent, '<demo>');
  assert.equal(parts.toggle.disabled, false);
  element.removeAttribute('label');
  assert.equal(parts.title.textContent,'Courtyard');
  element.score = '';
  assert.equal(parts.toggle.disabled, true);
});

test('change publishes the accepted text and revision together on the shared downbeat', async t => {
  const {element, workers, start, events, advance, flush} = mount(t);
  const when = await start();
  workers[0].chunk(1,5);
  const stale = element.edit(changed,{bar:3,expectedRevision:0});
  await assert.rejects(stale, /revision/);
  assert.equal(events.at(-1)[0], 'error');
  const result = element.edit(changed,{bar:3,expectedRevision:1});
  await flush();
  advance(when + 3.99);
  assert.equal(element.score,score);
  assert.equal(element.pending,true);
  const snapshots = [];
  element.addEventListener('change', () => snapshots.push([element.score,element.revision,element.bar]));
  advance(when + 4.01);
  assert.equal((await result).bar,3);
  assert.deepEqual(snapshots, [[changed,2,3]]);
  assert.equal(element.pending,false);
  assert.equal(element.cancelEdit(),false);
  assert.deepEqual(events.filter(([name])=>name==='bar').map(([,d])=>d.bar),[1,3]);
  assert.equal(workers[0].closed,true);
  assert.equal(workers[1].closed,undefined);
});

test('interruption while editing leaves the accepted take, a Play button, and one pause event', async t => {
  const {element, start, parts, context, workers, events} = mount(t);
  await start();
  const next = element.edit(changed);
  context.change('interrupted');
  await assert.rejects(next, {name:'AbortError'});
  assert.equal(element.state,'paused');
  assert.equal(element.score,score);
  assert.equal(parts.toggle.textContent,'Play');
  assert.equal(workers.every(w => w.closed),true);
  assert.deepEqual(events.map(([name])=>name), ['bar','play','pause']);
});

test('detaching or leaving a page rejects a pending edit and releases the context', async t => {
  for (const action of ['detach','pagehide','replace']) await t.test(action,async t => {
    const {element, start, parts, context, detach, view, workers, events, flush} = mount(t);
    await start();
    const next = element.edit(changed);
    if (action === 'detach') detach();
    else if (action === 'pagehide') view.dispatchEvent(new Event('pagehide'));
    else element.score = changed;
    await assert.rejects(next, {name:'AbortError'});
    await flush();
    assert.equal(context.state,'closed');
    assert.equal(element.state,'idle');
    assert.equal(element.revision,0);
    assert.ok(workers.every(w=>w.closed));
    assert.equal(parts.status.textContent,'');
    assert.deepEqual(events.map(([name])=>name), ['bar','play']);
    if (action === 'detach') await assert.rejects(element.play(),/page/);
  });
});

test('a host may remove the element from a bar listener without a late play event', async t => {
  const {element, start, events, detach} = mount(t);
  element.addEventListener('bar',detach);
  await start();
  assert.equal(element.state,'idle');
  assert.deepEqual(events.map(([name])=>name), ['bar']);
});

test('a reply to an earlier song cannot replace a new song on the same element', async t => {
  const {element, workers, context, sources, start, advance, flush} = mount(t);
  await start();
  const revision = element.revision;
  const second = score.replace('Courtyard','Second').replace('C3,G2,A2,F2','D3,G2,A2,F2');
  element.score = second;
  assert.equal(element.revision,0);
  context.change('running'); // The mock host hands back the same device for the next context.
  const playing = element.play();
  await flush();
  const marker = sources.findLast(s => s.onended);
  advance(marker.when + .01);
  const cue = await playing;
  workers[1].chunk(1,5);
  assert.equal(cue.revision,element.revision);
  const frame = element.snapshot();
  assert.deepEqual([frame.bar,frame.revision,frame.score],[1,cue.revision,second]);
  const delayed = element.edit(changed,{bar:3,expectedRevision:revision});
  const failed = assert.rejects(delayed,/revision/);
  await flush();
  advance(cue.when + 4.1);
  await failed;
  assert.equal(element.score,second);
  assert.notEqual(element.revision,revision);
  const revised = second.replace('C5B4A4G4','D5C5B4A4');
  const live = element.edit(revised,{bar:4, expectedRevision:cue.revision});
  await flush();
  advance(cue.when + 6.1);
  assert.equal((await live).revision, cue.revision + 1);
  assert.equal(element.revision, cue.revision + 1);
  assert.equal(element.score, revised);
});

test('reading a cue after the audio clock advances returns the accepted score and revision together',async t=>{
  const {element,start,workers,advance,flush}=mount(t);
  const when=await start();
  workers[0].chunk(1,5);
  const receipt=element.edit(changed,{bar:3,expectedRevision:1});
  await flush();
  advance(when+4.01,false); // Web Audio advanced before the marker callback.
  const {revision,score:text}=element;
  advance(when+4.01);
  await receipt;
  assert.equal(revision,2);
  assert.equal(text,changed);
});

for (const reset of ['loop','detach','pagehide','replace','restore']) {
  test('an accepted edit survives a ' + reset + ' before its event unless the host assigns a score', async t => {
    const {element,start,workers,advance,flush,detach,view} = mount(t);
    const when = await start();
    workers[0].chunk(1,5);
    const receipt = element.edit(changed,{bar:3, expectedRevision:1});
    await flush();
    advance(when+4.01,false);
    assert.equal(element.revision,2);
    const another = score.replace('Courtyard','Second');
    if (reset === 'loop') element.loop = true;
    if (reset === 'detach') detach();
    if (reset === 'pagehide') view.dispatchEvent(new Event('pagehide'));
    if (reset === 'replace') element.score = another;
    if (reset === 'restore') element.score = score;
    await receipt;
    const expected = reset === 'replace' ? another : reset === 'restore' ? score : changed;
    assert.equal(element.score, expected);
    assert.equal(element.getAttribute('score'), expected);
    assert.equal(element.revision,0);
  });
}

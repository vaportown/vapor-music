// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {demos} from './demos.mjs';
import {composeScore, starter, styles} from './composer.mjs';
import {custom, library, openingPart, sessionKey} from './library.mjs';
import {excerpt, clipFor, replaceClip, performanceFor} from './core.mjs';
import {createBrief, propose, revise, openProject} from './project.mjs';
import {Transport, timeline} from './transport.mjs';
import {createMinimap, timestamp} from './minimap.mjs';
import {drawBoard, highlight, drawDetail, changeNote} from './arrangement.mjs';
import {encodeWav} from '../audio/wav.mjs';
import {trackMidi} from '../track/midi.mjs';

const el = (id) => document.getElementById(id);
const put = (id, msg) => (el(id).textContent = msg);
const pressed = (id, y) => el(id).setAttribute('aria-pressed', y);
const report = (error) => put('error', error.message ?? error);
function handle(fn, id = 'error') {
  return async (event) => {
    put(id, '');
    try {
      await fn(event);
    } catch (error) {
      put(id, error.message);
    }
  };
}
const click = (id, fn, output) => (el(id).onclick = handle(fn, output));
const native = window.vaporStudio;
const audio = new Transport(refresh, report);
const minimap = createMinimap({
  begin() {
    const resume = audio.playing || audio.pending;
    audio.pause();
    return {resume, offset: audio.offset};
  },
  preview(time) {
    audio.offset = time;
    showPosition();
  },
  commit: seek,
  cancel({resume, offset}) {
    audio.offset = offset;
    showPosition();
    if (resume) audio.play();
  },
});
let projectId,
  versions = [],
  takes = [],
  pair = [],
  grid,
  start,
  end,
  part,
  isolated = false,
  proposal,
  request,
  shared;
const working = () => versions.at(-1);
const scene = () => pair[0].sections.findLast((s) => s.startBar <= start);
const target = () => ({section: scene().index, part});
const selected = () => takes[audio.take];
const {slots, initial, restore, published, renameSaved} = library(demos, read);
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function persist() {
  try {
    localStorage.setItem(sessionKey + '.' + projectId, JSON.stringify(versions));
    localStorage.setItem(sessionKey, projectId);
    put('storage', 'A saved on device');
  } catch {
    put('storage', 'Use Save project to keep A');
  }
}
function demoTitle(demo, title) {
  return demos.indexOf(demo) + 1 + '. ' + title;
}
function load(id, history = restore(id), resume = true) {
  const {demo} = slots.get(id);
  versions = history ?? [openProject(demo?.a ?? starter)];
  projectId = id;
  let view;
  if (history && resume) {
    try {
      view = JSON.parse(read(sessionKey + '.view.' + id));
    } catch {}
  }
  el('tracks').value = id;
  el('prevDemo').hidden = el('nextDemo').hidden = el('reset').hidden = !demo;
  isolated = false;
  const example = demo && versions.length === 1 && working().score === demo.a && view?.showExample !== false;
  el('ask').value = example ? demo.request : '';
  const alternative = example ? openProject(demo.b) : null;
  const scope = example ? {part: demo.part, section: demo.section} : null;
  if (example) alternative.credits = [{...scope, model: 'Codex', source: 'self-reported'}];
  render(alternative, scope, {reset: true, view});
  persist();
}
function commit(next, reuse) {
  versions = [...versions.slice(-11), next];
  render(null, null, {reuse});
  persist();
}
function render(other, scope, {reset = false, reuse, listen = false, view} = {}) {
  cancelRequest();
  const current = working();
  takes = other ? [current, other] : [current];
  pair = takes.map((t) => performanceFor(t.score));
  proposal = scope;
  const p = pair[0];
  grid = timeline(p);
  if (reset || !p.parts.some((v) => !v.hidden && v.id === part) || end > grid.bars) {
    part = scope?.part ?? openingPart(p);
    const s = p.sections[scope?.section ?? 0];
    start = s.startBar;
    end = start + s.bars;
    audio.loop = true;
    isolated = !!scope;
  }
  if (
    Number.isInteger(view?.start) &&
    Number.isInteger(view?.end) &&
    view.start >= 0 &&
    view.end <= grid.bars &&
    view.start < view.end &&
    p.parts.some((v) => !v.hidden && v.id === view.part)
  ) {
    start = view.start;
    end = view.end;
    part = view.part;
    isolated = !!view.isolated;
  }
  const entry = slots.get(projectId);
  const title = p.track.title || 'My project';
  if (renameSaved(projectId, title)) {
    for (const option of el('tracks').options) {
      const saved = slots.get(option.value);
      if (saved.savedName) option.textContent = saved.title;
    }
  }
  const heading = entry.demo ? demoTitle(entry.demo, title) : entry.savedName ? entry.title : title;
  put('trackTitle', heading);
  el('tracks').selectedOptions[0].textContent = heading + (entry.demo ? ' · ' + entry.demo.style : '');
  audio.render(
    takes.map((t) => t.score),
    reuse,
    grid.starts[end],
  );
  audio.start = grid.starts[start];
  audio.end = grid.starts[end];
  audio.offset = audio.start;
  if (listen) audio.choose(1);
  paint();
  if (reset || scope) showSelection();
  refresh();
}
// An edit can be far outside the first screen of a long score. Move only
// the arrangement scroller, keeping the transport and inspector in place.
function showSelection() {
  const pane = el('scroll');
  const selection = el('sel');
  const width = pane.clientWidth - el('overlay').offsetLeft;
  pane.scrollLeft = selection.offsetLeft - Math.max(0, (width - selection.offsetWidth) / 2);
  const row = document.querySelector('.track[aria-pressed="true"]');
  if (row) pane.scrollTop = Math.max(0, row.offsetTop + row.offsetHeight - pane.clientHeight);
}
function showPosition() {
  const pane = el('scroll');
  const overlay = el('overlay');
  const x = (overlay.clientWidth * grid.barAt(audio.time)) / grid.bars;
  pane.scrollLeft = x - (pane.clientWidth - overlay.offsetLeft) / 2;
  minimap.sync();
  clock();
}
function seek(seconds, gesture) {
  audio.seek(seconds);
  showPosition();
  if (gesture?.resume) audio.play();
}
function refresh() {
  if (!pair.length) return;
  const a = audio.canPlay(0);
  const b = !!proposal && audio.canPlay(1);
  const full = !!audio.buffers[audio.take];
  el('play').disabled = !(audio.playing || audio.pending || audio.canPlay(audio.take));
  put('play', audio.playing ? 'Ⅱ Pause' : audio.pending ? 'Cancel' : '▶ Play');
  el('a').disabled = !a;
  el('b').disabled = !b;
  el('keep').disabled = !b;
  el('discard').disabled = !proposal;
  el('undo').disabled = versions.length < 2;
  el('wav').disabled = !full;
  el('preview').textContent = audio.previewing ? 'Stop preview' : 'Preview link';
  pressed('loop', audio.loop);
  pressed('a', !audio.take);
  pressed('b', !!audio.take);
  let status;
  if (audio.pending) status = 'Preparing playback…';
  else if (!a) status = 'Rendering A…';
  else if (proposal && !b) status = 'Rendering B…';
  else {
    const credit = takes[1]?.credits.find((c) => c.part === proposal.part && c.section === proposal.section);
    status = proposal
      ? 'B · ' +
        proposal.part +
        ' · scene ' +
        (proposal.section + 1) +
        ' · ' +
        (credit?.model ?? 'Uncredited')
      : 'A · Working score';
    if (!full) status += ' · Rendering full song…';
  }
  put('status', status);
}
let displayedTime, displayedBar;
function clock() {
  if (!audio.loop && audio.playing && audio.time >= audio.buffers[audio.take]?.duration) {
    audio.pause();
    audio.offset = 0;
  }
  const time = audio.time,
    t = grid.barAt(time);
  put(
    'clock',
    String(Math.min(grid.bars, Math.floor(t) + 1)).padStart(2, '0') +
      '.' +
      String(grid.beatAt(time)).padStart(2, '0'),
  );
  displayedTime = time;
  el('needle').style.left = Math.min(99.8, (t * 100) / grid.bars) + '%';
  minimap.clock(time, t);
  if (audio.playing && displayedBar !== Math.floor(t)) {
    const pane = el('scroll'),
      overlay = el('overlay');
    const x = (overlay.clientWidth * t) / grid.bars - pane.scrollLeft;
    if (x < 0 || x > pane.clientWidth - overlay.offsetLeft - 12) pane.scrollLeft += x - 20;
  }
  displayedBar = Math.floor(t);
}
function frame() {
  if (audio.playing || displayedTime !== audio.time) clock();
  requestAnimationFrame(frame);
}
function range(a, b, lane, stream = false) {
  const active = stream || audio.playing || audio.pending;
  audio.pause();
  start = a;
  end = b;
  if (lane) {
    part = lane;
    isolated = true;
  }
  audio.loop = !stream;
  audio.start = grid.starts[a];
  audio.end = grid.starts[b];
  audio.offset = audio.start;
  update();
  if (active) audio.play();
}
function paint() {
  drawBoard(pair[audio.take], grid, {
    range,
    update,
    part: (id) => {
      isolated = part !== id || !isolated;
      part = id;
      update();
    },
  });
  minimap.draw(pair[audio.take], grid);
  update();
}
function update() {
  try {
    localStorage.setItem(
      sessionKey + '.view.' + projectId,
      JSON.stringify({
        start,
        end,
        part,
        isolated,
        showExample: !!takes[1] && takes[1].score === slots.get(projectId).demo?.b,
      }),
    );
  } catch {}
  const p = pair[audio.take],
    s = scene(),
    seat = p.parts.find((v) => !v.hidden && v.id === part);
  const kit = seat.kind === 'kit';
  const original = demos.find((d) => d.a === working().score);
  const cue = original?.cue ?? '';
  put('cue', cue);
  el('listen').hidden = !cue;
  minimap.selection(start, end);
  highlight(start, end, grid.bars);
  document
    .querySelectorAll('[data-part]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.part === part));
  put(
    'range',
    (end === start + 1 ? 'Bar ' + end : 'Bars ' + (start + 1) + '–' + end) +
      ' · ' +
      (isolated ? part : 'All parts'),
  );
  el('mix').disabled = !isolated;
  put(
    'meta',
    [
      s.tempo + ' bpm',
      s.keyLabel,
      p.track.meter.join('/'),
      grid.bars + ' bars',
      original ? 'Vapor Music · ' + original.style : p.track.by,
      p.parts.some((v) => v.inst === 'emma') ? 'Emma · sine guide' : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  put('which', part + ' · ' + seat.name);
  put('where', 'Edit bars ' + (s.startBar + 1) + '–' + (s.startBar + s.bars));
  put('context', audio.take ? 'B · Outlines show A' : 'A · Working');
  const text = kit ? '' : clipFor(selected().score, target());
  el('clip').value = text;
  el('clip').disabled = el('stage').disabled = kit;
  el('request').disabled = kit || !!request?.id;
  const credit = selected().credits.find((c) => c.part === part && c.section === s.index);
  put('credit', credit ? credit.model + ' · self-reported' : '');
  const direct = drawDetail(pair, audio.take, s, part, text, change);
  put(
    'note',
    kit
      ? 'Edit kit lanes in Score.'
      : direct
        ? 'Click a note to raise it one semitone. Shift-click to lower it.'
        : 'Use commas between bars, a dot for a rest, and a dash to hold.',
  );
  if (!request?.id)
    put(
      'caption',
      kit
        ? 'Choose a pitched part for a take.'
        : 'Request one scene of ' + part + ' from A. Try as B replaces the proposal. Save project keeps A.',
    );
  refresh();
  clock();
}
function change(token, pitch, i) {
  put('error', '');
  try {
    stage(changeNote(clipFor(selected().score, target()), token, pitch));
    el('detail').querySelectorAll('button')[i]?.focus({preventScroll: true});
  } catch (e) {
    report(e);
  }
}
function stage(clip) {
  const scope = target();
  if (clip === clipFor(working().score, scope)) throw new Error('Change a note in A to try a new take.');
  offer({score: replaceClip(working().score, {...scope, clip})}, scope);
}
function offer(result, scope) {
  const next = revise(working(), result, scope);
  const s = pair[0].sections[scope.section];
  start = s.startBar;
  end = start + s.bars;
  part = scope.part;
  audio.loop = true;
  render(next, scope, {reuse: audio.buffers[0], listen: true});
}
async function choose(take) {
  if (!audio.canPlay(take)) return;
  audio.choose(take);
  paint();
  if (!audio.playing && !audio.pending) await audio.play();
}
click('play', () => (audio.playing || audio.pending ? audio.pause() : audio.play()));
click('loop', () => {
  const active = audio.playing || audio.pending;
  audio.pause();
  audio.loop = !audio.loop;
  if (audio.loop) {
    if (audio.offset < audio.start || audio.offset >= audio.end) audio.offset = audio.start;
    showSelection();
    clock();
  }
  refresh();
  if (active) audio.play();
});
click('all', () => seek(0));
click('playCue', () => {
  const demo = demos.find((d) => d.a === working().score);
  if (!demo) return;
  const s = pair[0].sections[demo.section];
  range(s.startBar, s.startBar + s.bars, demo.part, true);
  showSelection();
});
function publishedLink(score) {
  const hash = published.get(score);
  return hash ? 'https://vapor.town/music/s/' + hash : '';
}
let copiedTimer;
click('copyCue', async () => {
  const track = pair[audio.take].track;
  const {demo} = slots.get(projectId);
  const title = track.title || 'Untitled';
  const link = publishedLink(selected().score);
  const stamp = [
    demo ? demoTitle(demo, title) : title,
    'Take ' + (audio.take ? 'B' : 'A'),
    timestamp(audio.time),
    'Bar ' + Math.min(grid.bars, Math.floor(grid.barAt(audio.time)) + 1),
  ].join(' · ');
  const text = link ? stamp + ' ' + link : stamp;
  try {
    await navigator.clipboard.writeText(text);
    put('copyResult', 'Copied');
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => put('copyResult', ''), 1500);
  } catch {
    put('error', text);
  }
});
click('mix', () => {
  isolated = false;
  update();
});
click('stage', () => stage(el('clip').value.trim()));
click('a', () => choose(0));
click('b', () => choose(1));
click('keep', () => commit(takes[1], audio.buffers[1]));
click('discard', () => render(null, null, {reuse: audio.buffers[0]}));
click('undo', () => {
  versions.pop();
  render();
  persist();
});
click('reset', () => {
  if (confirm('Replace this demo and its undo history with the original takes?')) load(projectId, null);
});

function cancelRequest() {
  const old = request;
  request = null;
  if (old?.id) native.cancel(old.id).catch(report);
  clearTimeout(old?.timer);
  el('stop').hidden = true;
}
async function receive(job, raw) {
  if (request !== job) return;
  const result = await propose(working().score, job.brief, raw);
  if (request !== job) return;
  offer(result, job.scope);
  el('brief').close();
}
async function poll(job) {
  if (request !== job) return;
  try {
    const raw = await native.readTake(job.id);
    if (request !== job) return;
    if (raw !== null) await receive(job, raw);
    else job.timer = setTimeout(() => poll(job), 700);
  } catch (error) {
    if (request !== job) return;
    cancelRequest();
    update();
    report(error);
  }
}
click('stop', () => {
  cancelRequest();
  update();
  put('caption', 'Stopped waiting. Close the agent in its terminal to end the session.');
});
click('request', async () => {
  const job = (request = {scope: target()});
  job.brief = await createBrief(working().score, job.scope, el('ask').value);
  if (job !== request) return;
  el('payload').value = JSON.stringify(job.brief, null, 2);
  el('reply').value = '';
  el('launch').hidden = !native;
  put('launch', 'Launch ' + el('provider').selectedOptions[0].text);
  put('briefError', '');
  el('brief').showModal();
});
click(
  'launch',
  async () => {
    const job = request;
    el('launch').disabled = true;
    try {
      const response = await native.launch(el('provider').value, el('payload').value);
      if (job !== request) {
        if (response.ok) await native.cancel(response.id);
        return;
      }
      if (!response.ok) throw new Error(response.message);
      job.id = response.id;
      el('brief').close();
      el('stop').hidden = false;
      el('request').disabled = true;
      put(
        'caption',
        'Waiting for ' + job.scope.part + ' · scene ' + (job.scope.section + 1) + '. ' + response.message,
      );
      poll(job);
    } finally {
      el('launch').disabled = false;
    }
  },
  'briefError',
);
el('brief').onclose = () => {
  if (!el('brief').open && !request?.id) cancelRequest();
};
click('import', () => receive(request, el('reply').value), 'briefError');

function download(data, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function save(text, name) {
  if (native) return native.saveScore(text);
  download(text, name);
  return true;
}
async function copy(id, message) {
  try {
    await navigator.clipboard.writeText(el(id).value);
    put(message, 'Copied.');
  } catch {
    el(id).select();
    put(message, 'Use your keyboard to copy the selected text.');
  }
}
function share(full) {
  const score = selected().score;
  shared = full ? score : excerpt(score, {start, end, part: isolated ? part : ''});
  audio.pause();
  audio.stopPreview();
  const short = full && publishedLink(shared);
  el('short').hidden = !short;
  el('short').onclick = short ? () => setLink(short) : null;
  function setLink(link) {
    el('url').value = link;
    el('go').href = link;
    el('go').hidden = link.length >= 32768;
    put('length', link.length.toLocaleString() + ' characters');
    put('message', link.length > 2000 ? 'Long link. Save the score if your chat cuts links short.' : '');
  }
  setLink(new URL('https://vapor.town/music/' + shared).href);
  put('title', full ? 'Share full song' : 'Share selection');
  put(
    'scope',
    (full
      ? 'Includes the title, byline, and any lyrics'
      : el('range').textContent + ' · Title, byline, and lyrics removed') +
      ' · Take ' +
      (audio.take ? 'B' : 'A'),
  );
  el('dialog').showModal();
}
el('dialog').onclose = () => audio.stopPreview();
click('share', () => share(true));
click('send', () => share(false));
click('preview', () => (audio.previewing ? audio.stopPreview() : audio.listen(shared)), 'message');
click('save', () => save(shared, 'Music.v19'), 'message');
click('copy', () => copy('url', 'message'), 'message');
click('copyBrief', () => copy('payload', 'briefError'), 'briefError');
click('saveProject', async () => {
  if (await save(JSON.stringify(working()), 'Music.vmusic')) put('storage', 'Saved working project');
});
click('midi', () => download(trackMidi(pair[audio.take]), 'Music.mid'));
click('wav', () => {
  const buf = audio.buffers[audio.take];
  download(encodeWav(buf.getChannelData(0), buf.getChannelData(1), buf.sampleRate), 'Music.wav');
});
click('source', () => {
  el('score').value = working().score.split('/').join('\n');
  put('scoreError', '');
  el('editor').showModal();
});
click(
  'apply',
  () => {
    const next = openProject(el('score').value);
    el('editor').close();
    commit(next);
  },
  'scoreError',
);
function open(raw) {
  const next = openProject(raw);
  const previous = projectId === custom ? versions : (restore(custom) ?? []);
  load(custom, [...previous.slice(-11), next], false);
}
const groups = new Map();
for (const {id, name} of styles) {
  const {family} = demos.find((d) => d.source.style === id);
  if (!groups.has(family)) {
    const group = document.createElement('optgroup');
    group.label = family;
    groups.set(family, group);
    el('style').add(group);
  }
  groups.get(family).append(new Option(name, id));
}
el('style').onchange = () => (el('mixChoice').hidden = !el('style').value);
click('new', () => {
  el('composeForm').reset();
  el('mixChoice').hidden = true;
  put('composeError', '');
  el('newProject').showModal();
});
el('composeForm').onsubmit = handle((event) => {
  event.preventDefault();
  const seed = el('seed').value;
  const style = el('style').value;
  open(
    composeScore({style, seed: seed ? Number(seed) : undefined, mix: !!style && el('libraryMix').checked}),
  );
  el('newProject').close();
}, 'composeError');
click(
  'starter',
  () => {
    open(starter);
    el('newProject').close();
  },
  'composeError',
);
click('open', async () => {
  if (!native) return el('pick').click();
  const raw = await native.openScore();
  if (raw !== null) open(raw);
});
el('pick').onchange = handle(async () => {
  const file = el('pick').files[0];
  el('pick').value = '';
  if (!file) return;
  if (file.size > 131072) throw new Error('Choose a project under 128 KiB');
  open(await file.text());
});
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
for (const [id, {title, demo}] of slots)
  el('tracks').add(new Option(demo ? demoTitle(demo, title) + ' · ' + demo.style : title, id));
function switchProject(id) {
  const active = audio.playing || audio.pending;
  load(id);
  // Stream the next selection while the renderer prepares its loop and WAV.
  if (active && slots.get(id).demo) {
    seek(audio.start);
    return audio.play();
  }
}
function stepDemo(delta) {
  const index = demos.indexOf(slots.get(projectId).demo);
  return switchProject(demos[(index + delta + demos.length) % demos.length].published);
}
click('prevDemo', () => stepDemo(-1));
click('nextDemo', () => stepDemo(1));
el('tracks').onchange = handle((event) => {
  switchProject(event.target.value);
  event.target.blur();
});
document.onkeydown = (event) => {
  if (
    document.querySelector('dialog[open]') ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)
  )
    return;
  if (event.repeat) return;
  if (event.code === 'Space' && (event.target.tagName !== 'BUTTON' || event.target.id === 'play')) {
    event.preventDefault();
    el('play').click();
  }
  if (event.key === '1' || event.key === '2') el(event.key === '1' ? 'a' : 'b').click();
  if (event.key.toLowerCase() === 'l') el('loop').click();
  if (event.key.toLowerCase() === 'h' && !el('listen').hidden) el('playCue').click();
  if (!el('nextDemo').hidden) {
    if (event.key === '[') el('prevDemo').click();
    if (event.key === ']') el('nextDemo').click();
  }
};
addEventListener('pagehide', () => {
  cancelRequest();
  audio.pause();
  audio.stopPreview();
  audio.worker?.terminate();
});
load(initial);
addEventListener('resize', () => (audio.loop ? showSelection() : showPosition()));
frame();

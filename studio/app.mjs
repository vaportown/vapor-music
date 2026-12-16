// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {endSession, startSession, sessionRunning} from './session.mjs';
import {demos} from './demos.mjs';
import {highlightFor} from '../examples/listening.mjs';
import {openStorage} from './storage.mjs';
import {composeScore, starter, styles} from './composer.mjs';
import {library, openingPart} from './library.mjs';
import {lanes} from '../track/catalog.mjs';
import {shelf, documentFor, addTake, commit, draftFor, editDraft, sameScope} from './workspace.mjs';
import {barLabel, pieces, cueFor, gainFor, adjustGain, monitor, nearby} from './decisions.mjs';
import {excerpt, selectedClip, replaceClip, performanceFor} from './core.mjs';
import {createBrief, propose, revise, openProject} from './project.mjs';
import {Transport, timeline} from './transport.mjs';
import {createMinimap, timestamp} from './minimap.mjs';
import {createLiveScore, writtenPosition} from './live-score.mjs';
import {drawBoard, highlight} from './arrangement.mjs';
import {drawDetail} from './inspector.mjs';
import {editorPerformance} from './roll.mjs';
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
function leaveSession() {
  return !request?.id || !sessionRunning() || confirm('End the Vapor session to continue?');
}
const click = (id, fn, output) =>
  (el(id).onclick = handle((event) => {
    if (['keep', 'discard', 'undo', 'stage', 'apply', 'reset'].includes(id) && !leaveSession()) return;
    return fn(event);
  }, output));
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
  book,
  takes = [],
  pair = [],
  grid,
  start,
  end,
  part,
  drum = 'k',
  isolated = false,
  solo = null,
  queued = 0,
  request,
  shared,
  clipBinding;
const muted = new Set();
const page = () => book.history.at(-1);
const working = () => page().project;
const scene = () => pair[0].sections.findLast((s) => s.startBar <= start);
const seat = () => pair[0].parts.find((v) => v.id === part && !v.hidden);
const target = () => ({section: scene().index, part, start, end, ...(seat().kind === 'kit' && {lane: drum})});
const selected = () => takes[audio.take];
const takeName = (n = audio.take) => (!n ? 'A' : takes.length > 2 ? 'B' + n : 'B');
const option = (n = audio.take || queued || 1) => page().takes[n - 1];
let files, slots, published, renameSaved, create;
let savedFile = '';
function showStorage() {
  const {unsaved, saving} = files;
  const warning = unsaved.length > 0;
  let status = saving ? 'Saving…' : 'Saved locally';
  if (savedFile && !saving) status = 'Saved project ' + savedFile;
  if (warning) {
    const here = unsaved.length === 1 && unsaved[0] === projectId;
    status = here ? 'Session only' : unsaved.length + ' unsaved';
    if (savedFile) status = 'File ' + savedFile + ' saved · ' + (here ? 'Drafts unsaved' : status);
  }
  put('storage', status);
  el('storage').classList.toggle('warning', warning);
  el('reviewSaves').hidden = !warning;
}
click('reviewSaves', () => {
  const rows = el('saveRows');
  el('storageProtected').hidden =
    !el('storageUnavailable').hidden || files.unsaved.every((id) => files.canRetry(id));
  rows.replaceChildren();
  for (const id of files.unsaved) {
    const row = document.createElement('div');
    row.className = 'line';
    const name = document.createElement('span');
    name.textContent = slots.get(id).title;
    const open = document.createElement('button');
    const active = id === projectId;
    const retry = files.canRetry(id);
    open.textContent = !active ? 'Open' : retry ? 'Retry save' : el('saveLabel').textContent;
    open.onclick = handle(() => {
      el('saveIssues').close();
      if (!active) return switchProject(id);
      if (retry) persist();
      else el('saveProject').click();
    });
    row.append(name, open);
    rows.append(row);
  }
  el('saveIssues').showModal();
});
function persist() {
  book.view = {
    start,
    end,
    part,
    drum,
    isolated,
    take: audio.take,
    loop: audio.loop,
    queued,
    clip: !el('textEdit').hidden,
  };
  savedFile = '';
  files.save(projectId, book).then(showStorage);
  showStorage();
  el('savedDrafts').hidden = !book.drafts.length;
  put('savedDrafts', 'Clip drafts (' + book.drafts.length + ')');
}
function demoTitle(demo, title) {
  return demos.indexOf(demo) + 1 + '. ' + title;
}
function load(id, history) {
  const {demo} = slots.get(id);
  const old = history === undefined && files.load(id);
  book = old || documentFor(history || [openProject(demo?.a ?? starter)]);
  projectId = id;
  el('tracks').value = id;
  el('prevDemo').hidden = el('nextDemo').hidden = el('reset').hidden = !demo;
  isolated = false;
  solo = null;
  muted.clear();
  clipBinding = null;
  put('error', '');
  const example = demo && book.history.length === 1 && working().score === demo.a;
  if (example && !page().takes.length && (!old || old.view?.showExample === true || !old.view)) {
    const s = performanceFor(demo.a).sections[demo.section];
    const scope = {part: demo.part, section: demo.section, start: s.startBar, end: s.startBar + s.bars};
    const alternative = openProject(demo.b);
    alternative.credits = [{part: demo.part, section: demo.section, model: 'Codex', source: 'self-reported'}];
    addTake(book, {project: alternative, scope});
  }
  el('ask').value = book.prompt ?? (example ? demo.request : '');
  el('textEdit').hidden = !book.view?.clip;
  el('syntax').setAttribute('aria-expanded', !el('textEdit').hidden);
  queued = option(book.view?.queued || -1) ? book.view.queued : 0;
  render({reset: true, view: book.view, take: book.view?.take});
}
function accept(next, {alternatives = [], take = 0, reset = false} = {}) {
  commit(book, next);
  page().takes = alternatives;
  queued = 0;
  render({remember: !reset, reset, take});
}
function menuLabels() {
  for (const item of el('tracks').options) {
    const saved = slots.get(item.value);
    if (saved.savedName) item.textContent = saved.title;
  }
}
function render({
  reset = false,
  remember = false,
  take = 0,
  view,
  live = false,
  reveal = false,
  background = false,
} = {}) {
  if (!live) cancelRequest();
  const oldGrid = grid;
  const prior = new Map(takes.map((t, i) => [t.score, pair[i]]));
  takes = [working(), ...page().takes.map((t) => t.project)];
  pair = takes.map((t) => prior.get(t.score) ?? editorPerformance(t.score));
  if (!Number.isInteger(take) || !takes[take]) take = 0;
  const p = pair[0];
  grid = timeline(p);
  const compatible =
    !reset &&
    oldGrid &&
    oldGrid.starts.length === grid.starts.length &&
    grid.starts.every((x, i) => Math.abs(x - oldGrid.starts[i]) < 1e-6);
  if (!compatible || !seat() || end > grid.bars) {
    const scope = option(take || 1)?.scope;
    part = scope?.part ?? openingPart(p);
    start = scope?.start ?? 0;
    end = scope?.end ?? p.sections[0].bars;
    drum = scope?.lane ?? 'k';
    audio.loop = false;
    isolated = !!scope;
    muted.clear();
    solo = null;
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
    drum = Object.hasOwn(lanes, view.drum) ? view.drum : 'k';
    isolated = !!view.isolated;
    audio.loop = !!view.loop;
  }
  const entry = slots.get(projectId);
  const title = p.track.title || 'My project';
  if (renameSaved(projectId, title)) menuLabels();
  const heading = entry.demo ? demoTitle(entry.demo, title) : entry.savedName ? entry.title : title;
  put('trackTitle', heading);
  el('tracks').selectedOptions[0].textContent = heading + (entry.demo ? ' · ' + entry.demo.style : '');
  const preserve = compatible && audio.start === grid.starts[start] && audio.end === grid.starts[end];
  audio.render(
    takes.map((t, i) => monitor(t.score, pair[i], muted, solo)),
    null,
    grid.starts[end],
    {preserve, take, remember},
  );
  audio.start = grid.starts[start];
  if (!preserve) audio.offset = audio.loop ? audio.start : 0;
  if (reveal && take && !audio.playing && !audio.pending) audio.offset = cue(take);
  // A live reply may arrive while a pointer owns a note or the user is
  // composing text. Keep the current controls and focus until audition.
  if (background) {
    persist();
    refresh();
    return;
  }
  paint();
  if (reset && !view) showPosition();
  else if (reset || reveal) showSelection();
  refresh();
}
function cue(n) {
  return cueFor(pair[0], pair[n], option(n).scope);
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
  if (!audio.previewing)
    for (const button of el('alternatives').querySelectorAll('[aria-pressed="true"]')) {
      button.textContent = 'Preview';
      button.removeAttribute('aria-pressed');
    }
  const a = audio.canPlay(0);
  const alt = option();
  put('context', alt ? takeName(audio.take || queued || 1) + ' · ' + scopeLabel(alt.scope) : '');
  const full = !!audio.buffers[audio.take];
  const monitoring = !!solo || muted.size > 0;
  el('play').disabled = !(
    audio.playing ||
    audio.pending ||
    (audio.jobs[audio.take] && !audio.jobs[audio.take].error)
  );
  put('play', audio.playing ? 'Pause' : audio.pending ? 'Cancel' : 'Play');
  el('play').toggleAttribute('data-playing', audio.playing);
  el('play').toggleAttribute('data-busy', audio.pending);
  el('a').disabled = !a;
  el('c').hidden = !takes[2];
  for (const [i, id] of ['a', 'b', 'c'].entries()) {
    el(id).disabled = !takes[i] || !!audio.jobs[i]?.error;
    el(id).classList.toggle('incoming', !!queued && queued === i);
    pressed(id, audio.take === i);
  }
  put('bName', takeName(1));
  el('b').querySelector('span').textContent = takes[2] ? '' : queued ? ' Hear take' : ' Proposal';
  el('keep').disabled = !audio.take || audio.switching || !audio.canPlay(audio.take);
  put('keep', 'Keep ' + takeName(audio.take || 1));
  el('discard').disabled = el('difference').disabled = !takes[1];
  el('discard').title = 'Discard ' + takeName(audio.take || queued || 1);
  el('undo').disabled = book.history.length < 2;
  el('wav').disabled = !full || monitoring;
  put('wav', monitoring ? 'Reset monitor for WAV' : 'Export WAV · ' + takeName());
  put('midi', 'Export MIDI · ' + takeName());
  put('saveLabel', 'Save project ' + takeName() + '…');
  put('share', 'Share ' + takeName());
  put('send', 'Share selection · ' + takeName());
  el('preview').textContent = audio.previewing ? 'Stop preview' : 'Preview link';
  pressed('loop', audio.loop);
  let status = '';
  if (audio.pending || audio.switching) status = 'Preparing ' + takeName() + '…';
  else if (queued) status = takeName(queued) + ' ready';
  else if (!a) status = 'Rendering A…';
  else if (monitoring) status = solo ? 'Solo · ' + solo : 'Muted · ' + [...muted].join(', ');
  else if (!full) status = 'Rendering WAV…';
  put('status', status);
}
const liveScore = createLiveScore(() => {
  if (grid) clock();
});
let displayedTime, displayedBar;
function clock() {
  if (!audio.loop && audio.playing && audio.time >= audio.buffers[audio.take]?.duration) {
    audio.pause();
    audio.offset = 0;
  }
  const time = audio.time,
    t = grid.barAt(time);
  // The needle measures elapsed time. The clock and the score count written beats.
  const performance = pair[audio.take];
  const position = writtenPosition(performance, time);
  put('clock', String(position.bar + 1).padStart(2, '0') + '.' + String(position.beat).padStart(2, '0'));
  displayedTime = time;
  el('needle').style.left = Math.min(99.8, (t * 100) / grid.bars) + '%';
  minimap.clock(time, t);
  liveScore(performance, time, position, {part, drum, muted, solo});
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
function range(a, b, lane) {
  const active = audio.playing || audio.pending;
  audio.pause();
  start = a;
  end = b;
  if (lane) {
    part = lane;
    isolated = true;
  }
  audio.loop = true;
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
  labels();
  update();
}
function update() {
  const p = pair[audio.take],
    s = scene(),
    instrument = seat();
  const kit = instrument.kind === 'kit',
    crossed = end > s.startBar + s.bars;
  const original = demos.find((d) => d.a === working().score);
  const cue = original?.cue ?? '';
  put('cue', cue);
  el('listen').hidden = !cue;
  minimap.selection(start, end);
  highlight(start, end, grid.bars);
  document
    .querySelectorAll('[data-part]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.part === part));
  put('range', barLabel({start, end}) + ' · ' + (isolated ? part : 'All parts'));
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
  put('which', part + ' · ' + instrument.name);
  put('where', barLabel({start, end}));
  el('meta').title = el('meta').textContent;
  el('range').title = el('range').textContent;
  const scope = target();
  put('askScope', scopeLabel(scope));
  el('syntax').disabled = crossed;
  if (crossed) showClip(false);
  el('drum').hidden = !kit;
  el('drum').value = drum;
  el('ask').disabled = crossed;
  el('split').hidden = !crossed;
  el('split').replaceChildren();
  if (crossed) {
    el('split').append('Edit one scene at a time. ');
    for (const choice of pieces(p, start, end)) {
      const button = document.createElement('button');
      button.textContent = barLabel(choice);
      button.onclick = () => range(choice.start, choice.end, part);
      el('split').append(button);
    }
  }
  const demo = slots.get(projectId).demo;
  if (
    demo &&
    el('ask').value === demo.request &&
    (part !== demo.part || s.index !== demo.section || start !== s.startBar || end !== s.startBar + s.bars)
  )
    el('ask').value = '';
  const text = crossed ? '' : selectedClip(p, scope);
  clipBinding = crossed ? null : {scope, source: text};
  const draft = !crossed && draftFor(book, scope, text);
  el('clip').defaultValue = text;
  if (el('clip').value !== (draft?.text ?? text)) el('clip').value = draft?.text ?? text;
  el('clearDraft').hidden = !draft;
  el('clip').disabled = el('stage').disabled = crossed;
  el('request').disabled = crossed || !!request?.id;
  const credits = selected().credits.filter(
    (c) =>
      c.part === part &&
      c.section === s.index &&
      c.lane === scope.lane &&
      (c.start === undefined || (c.start < end && c.end > start)),
  );
  const labels = credits.map((c) => c.model + (c.start === undefined ? '' : ' · ' + barLabel(c)));
  put('credit', labels.length ? labels.join(', ') + ' · self-reported' : '');
  el('credit').title = el('credit').textContent;
  put('gain', gainFor(p, part) + ' dB');
  pressed('mute', muted.has(part));
  pressed('solo', solo === part);
  el('unmute').hidden = !solo && !muted.size;
  const direct = drawDetail(pair, audio.take, {...scope, crossed}, text, {
    refresh: update,
    lane: (id) => {
      drum = id;
      update();
    },
    edit: editNote,
  });
  put(
    'note',
    kit
      ? 'Each x plays a hit. Use X for accents, o for ghosts, and . for silence.'
      : direct
        ? 'Edit this occurrence. Keep the take to update A.'
        : 'Use commas between bars, a dot for a rest, and a dash to hold.',
  );
  put(
    'caption',
    crossed
      ? 'Choose bars within one scene to request a take.'
      : 'Edits ' + scopeLabel(scope) + ' in A. Review the request before sending.',
  );
  persist();
  refresh();
  clock();
}
function showClip(visible) {
  el('textEdit').hidden = !visible;
  el('syntax').setAttribute('aria-expanded', visible);
}
function rememberClip() {
  if (!clipBinding) return;
  const {scope, source} = clipBinding;
  editDraft(book, scope, source, el('clip').value);
  el('clearDraft').hidden = source === el('clip').value;
  persist();
}
el('clip').oninput = rememberClip;
el('ask').oninput = () => {
  book.prompt = el('ask').value;
  persist();
};
click('clearDraft', () => {
  el('clip').value = el('clip').defaultValue;
  rememberClip();
});
click('savedDrafts', () => {
  const rows = el('draftRows');
  rows.replaceChildren();
  for (const draft of book.drafts.toReversed()) {
    const row = document.createElement('div');
    const text = document.createElement('textarea');
    text.readOnly = true;
    text.value = draft.text;
    text.setAttribute('aria-label', scopeLabel(draft.scope));
    const remove = document.createElement('button');
    remove.textContent = 'Delete draft';
    remove.onclick = () => {
      if (!confirm('Delete this clip draft?')) return;
      book.drafts.splice(book.drafts.indexOf(draft), 1);
      row.remove();
      update();
      if (!book.drafts.length) el('draftList').close();
    };
    row.append(scopeLabel(draft.scope), text, remove);
    rows.append(row);
  }
  el('draftList').showModal();
});
for (const [id, lane] of Object.entries(lanes)) el('drum').add(new Option(lane.name, id));
el('drum').onchange = () => {
  drum = el('drum').value;
  update();
};
function monitorChange() {
  render({take: audio.take, live: true});
}
click('solo', () => {
  solo = solo === part ? null : part;
  monitorChange();
});
click('mute', () => {
  if (solo === part) solo = null;
  if (muted.has(part)) muted.delete(part);
  else muted.add(part);
  monitorChange();
});
click('unmute', () => {
  muted.clear();
  solo = null;
  monitorChange();
});
function gain(delta) {
  const move = (project) =>
    openProject(JSON.stringify({...project, score: adjustGain(project.score, part, delta)}));
  const next = move(working());
  const alternatives = page().takes.map((t) => ({...t, project: move(t.project)}));
  if (!leaveSession()) return;
  accept(next, {alternatives, take: audio.take});
}
click('lower', () => gain(-1));
click('raise', () => gain(1));
function editNote(make, scope, finish) {
  put('error', '');
  try {
    const clip = make();
    if (!leaveSession()) return;
    stage(clip, scope);
    finish?.();
  } catch (error) {
    report(error);
  }
}
function stage(clip, scope = target()) {
  if (audio.take && !sameScope(scope, option(audio.take).scope)) {
    throw new Error('Keep ' + takeName() + ' or return to A before editing a different selection.');
  }
  if (clip === selectedClip(pair[0], scope)) {
    if (option(audio.take)?.manual) {
      if (clipBinding && sameScope(clipBinding.scope, scope) && el('clip').value.trim() === clip)
        editDraft(book, scope, clipBinding.source, clipBinding.source);
      discard();
      return;
    }
    throw new Error('Change a note in A to try a new take.');
  }
  const score = replaceClip(working().score, {...scope, clip});
  if (clipBinding && sameScope(scope, clipBinding.scope) && clip.trim() === el('clip').value.trim())
    editDraft(book, scope, clipBinding.source, clipBinding.source);
  offer({score}, scope);
}
function offer(result, scope, job) {
  const project = revise(working(), result, scope);
  const demo = slots.get(projectId).demo;
  if (
    demo &&
    !audio.take &&
    page().takes.length === 1 &&
    option(1).project.score === demo.b &&
    !sameScope(option(1).scope, scope)
  )
    page().takes.pop();
  const n = addTake(book, {project, scope, ...(!job && {manual: true})}, audio.take);
  const waiting = job?.id;
  if (waiting) job.take = n;
  queued = waiting && n !== audio.take ? n : 0;
  if (!waiting && !sameScope(target(), scope)) {
    start = scope.start;
    end = scope.end;
    part = scope.part;
    drum = scope.lane ?? 'k';
  }
  if (!waiting && !audio.playing && !audio.pending) audio.loop = true;
  render({take: waiting ? audio.take : n, live: !!waiting, reveal: !waiting, background: !!waiting});
}
async function choose(take, jump = false) {
  if (!takes[take]) return;
  if (take && !replaceDraft()) return;
  const scope = option(take)?.scope;
  const paused = !audio.playing && !audio.pending;
  if (take === queued) queued = 0;
  const moved = scope && !sameScope(scope, target());
  const changedLoop = moved && audio.loop && (scope.start !== start || scope.end !== end);
  if (scope && (jump || paused || moved)) {
    if (jump || changedLoop) audio.pause();
    start = scope.start;
    end = scope.end;
    part = scope.part;
    drum = scope.lane ?? 'k';
    if (moved) isolated = true;
    audio.start = grid.starts[start];
    audio.end = grid.starts[end];
    if (jump || paused || changedLoop) audio.offset = cue(take);
  }
  audio.choose(take);
  paint();
  if (moved || jump) showSelection();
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
  persist();
  refresh();
  if (active) audio.play();
});
click('all', () => seek(0));
click('playCue', () => {
  const demo = demos.find((d) => d.a === working().score);
  if (!demo) return;
  // Audition the cue without moving the edit or changing the request.
  seek(highlightFor(demo, pair[0]).seconds, {resume: true});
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
    'Take ' + takeName(),
    timestamp(audio.time),
    'Bar ' + (writtenPosition(pair[audio.take], audio.time).bar + 1),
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
click('c', () => choose(2));
click('difference', () => choose(audio.take || queued || 1, true));
click('keep', () => {
  const scope = option(audio.take).scope;
  if (!sameScope(scope, target()) && !confirm('Keep changes to ' + scopeLabel(scope) + '?')) return;
  accept(selected());
});
function discard() {
  const n = audio.take || queued || 1;
  page().takes.splice(n - 1, 1);
  queued = 0;
  render();
}
click('discard', discard);
click('undo', () => {
  if (book.history.length <= 1) return;
  book.history.pop();
  queued = 0;
  render();
});
click('reset', () => {
  if (confirm('Restore the original takes and delete this demo’s drafts and undo history?'))
    load(projectId, null);
});

function cancelRequest() {
  request = null;
  endSession();
}
async function receive(job, raw) {
  if (request !== job) return;
  const result = await propose(working().score, job.brief, raw);
  if (request !== job) return;
  if (!job.id && !replaceDraft()) return;
  if (!job.id && book.prompt === job.brief.instruction) delete book.prompt;
  offer(result, job.scope, job);
  el('brief').close();
  if (job.take) return {take: takeName(job.take), other: takes[2] && takeName(3 - job.take)};
}
function replaceDraft() {
  if (el('clip').value === el('clip').defaultValue) return true;
  if (!confirm('Keep this draft locally and hear the proposal?')) return false;
  rememberClip();
  return true;
}
function hear(job, other) {
  if (job !== request || !job.take) return;
  return choose(other ? 3 - job.take : job.take);
}
function scopeLabel(scope) {
  return [scope.part, lanes[scope.lane]?.name, barLabel(scope)].filter(Boolean).join(' · ');
}
click('request', async () => {
  const agent = el('provider').selectedOptions[0];
  const job = (request = {scope: target(), provider: agent.value, client: agent.text});
  job.label = seat().name + ' · ' + scopeLabel(job.scope);
  job.brief = await createBrief(working().score, job.scope, el('ask').value);
  const installed = native && (await native.availability()).vapor;
  if (job !== request) return;
  if (
    !sameScope(job.scope, target()) ||
    job.provider !== el('provider').value ||
    job.brief.instruction !== el('ask').value
  ) {
    request = null;
    throw new Error('The selection or request changed. Review it again.');
  }
  put('summary', job.client + ' · ' + job.label);
  put('instruction', job.brief.instruction);
  el('payload').value = JSON.stringify(job.brief, null, 2);
  el('reply').value = '';
  el('launch').hidden = !native;
  el('launch').disabled = !installed;
  put('launch', 'Start ' + agent.text);
  el('disclosure').hidden = !installed;
  el('install').hidden = !native || installed;
  el('manual').open = !installed;
  el('requestData').open = false;
  put('briefError', '');
  el('brief').showModal();
});
click(
  'launch',
  async () => {
    const job = request;

    el('launch').disabled = true;
    try {
      const response = await native.launch(job.provider, el('payload').value);
      if (job !== request) {
        if (response.ok) await native.cancel(response.id);
        return;
      }
      if (!response.ok) throw new Error(response.message);
      job.id = response.id;
      delete book.prompt;
      persist();
      try {
        startSession({
          native,
          id: job.id,
          label: job.client,
          scope: job.label,
          receive: (raw) => receive(job, raw),
          hear: handle((other) => hear(job, other)),
          close: () => {
            cancelRequest();
            el('request').disabled = el('ask').disabled;
          },
        });
      } catch (error) {
        endSession();
        await native.cancel(job.id);
        job.id = null;
        throw error;
      }
      el('brief').close();
      el('request').disabled = true;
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
  const selection = {start, end, part: isolated ? part : ''};
  if (full) return showLink(score);
  try {
    showLink(excerpt(score, selection), selection);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    const options = nearby(score, selection);
    const rows = el('alternatives');
    rows.replaceChildren();
    put('reason', barLabel(selection) + ' · ' + (selection.part || 'All parts') + '. ' + e.message + '.');
    put(
      'recoverHint',
      options.length
        ? 'Preview each cut. Choose one to review its link. The song selection stays in place.'
        : 'Try different boundaries in the timeline or select one instrument.',
    );
    for (const choice of options) {
      const row = document.createElement('div');
      row.className = 'line';
      const listen = document.createElement('button');
      const use = document.createElement('button');
      const label = barLabel(choice) + ' · ' + (choice.part || 'All parts');
      listen.textContent = 'Preview';
      listen.setAttribute('aria-label', 'Preview ' + label);
      listen.onclick = () => {
        if (audio.previewing && listen.getAttribute('aria-pressed') === 'true') {
          audio.stopPreview();
          return;
        }
        audio.pause();
        audio.listen(choice.score);
        listen.setAttribute('aria-pressed', 'true');
        listen.textContent = 'Stop';
      };
      use.textContent = 'Use cut';
      use.setAttribute('aria-label', 'Use ' + label);
      use.onclick = () => {
        el('recover').close();
        showLink(choice.score, choice);
      };
      row.append(label, listen, use);
      rows.append(row);
    }
    el('recover').showModal();
  }
}
el('recover').onclose = () => {
  if (!el('dialog').open) audio.stopPreview();
};
function showLink(score, selection) {
  shared = score;
  const full = !selection;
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
      : barLabel(selection) +
        ' · ' +
        (selection.part || 'All parts') +
        ' · Title, byline, and lyrics removed') +
      ' · Take ' +
      takeName(),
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
  const snapshot = selected(),
    name = takeName();
  if ((await save(JSON.stringify(snapshot), 'Music.vmusic')) && selected() === snapshot) {
    savedFile = name;
    showStorage();
  }
});
click('midi', () => download(trackMidi(pair[audio.take]), 'Music.mid'));
click('wav', () => {
  const buf = audio.buffers[audio.take];
  download(encodeWav(buf.getChannelData(0), buf.getChannelData(1), buf.sampleRate), 'Music.wav');
});
function workingText() {
  return working().score.split('/').join('\n');
}
el('score').oninput = () => {
  if (el('score').value === workingText()) delete book.scoreDraft;
  else book.scoreDraft = el('score').value;
  el('revertScore').hidden = book.scoreDraft === undefined;
  persist();
};
click('revertScore', () => {
  el('score').value = workingText();
  el('score').oninput();
});
click('source', () => {
  el('score').value = book.scoreDraft ?? workingText();
  el('revertScore').hidden = book.scoreDraft === undefined;
  put('scoreError', '');
  el('editor').showModal();
});
click(
  'apply',
  () => {
    const next = openProject(el('score').value);
    el('editor').close();
    delete book.scoreDraft;
    accept(next, {reset: true});
  },
  'scoreError',
);
function open(raw) {
  const next = openProject(raw);
  if (!leaveSession()) return;
  const id = create(performanceFor(next.score).track.title);
  if (![...el('tracks').options].some((v) => v.value === id))
    el('tracks').add(new Option(slots.get(id).title, id));
  menuLabels();
  load(id, [next]);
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
function switchProject(id) {
  if (!leaveSession()) {
    el('tracks').value = projectId;
    return;
  }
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
el('commands').addEventListener('click', (event) => {
  if (event.target.closest('button')) el('commands').hidePopover();
});
click('help', () => el('shortcuts').showModal());
click('syntax', () => {
  showClip(el('textEdit').hidden);
  persist();
  if (!el('textEdit').hidden) el('clip').focus();
});
const steps = [0, 16, 24, 31, 48, 72, 108, 162, 243, 365];
let zoom = 3;
function labels() {
  const width = el('overlay').clientWidth / grid.bars;
  const stride = width < 7 ? 8 : width < 13 ? 4 : width < 25 ? 2 : 1;
  document.querySelectorAll('.time button').forEach((b, i) => {
    b.classList.toggle('tick', i % stride !== 0);
  });
}
function zoomTo(i) {
  zoom = i;
  el('desk').style.setProperty('--bar', steps[i] + 'px');
  el('zoomOut').disabled = !zoom;
  el('zoomIn').disabled = zoom === steps.length - 1;
  if (audio.loop) showSelection();
  else showPosition();
  labels();
}
click('zoomOut', () => zoomTo(zoom - 1));
click('zoomIn', () => {
  const current = el('overlay').clientWidth / grid.bars;
  const next = steps.findIndex((width) => width > current + 1);
  zoomTo(next < 0 ? steps.length - 1 : next);
});
click('fit', () => zoomTo(0));
const mod = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';
for (const key of document.querySelectorAll('[data-key]')) key.textContent = mod + key.dataset.key;
document.onkeydown = (event) => {
  if (
    !book ||
    event.defaultPrevented ||
    event.target.closest?.('#terminal') ||
    document.querySelector('dialog[open]') ||
    event.altKey ||
    event.repeat
  )
    return;
  const editing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName);
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    const command =
      event.target.id === 'ask' && key === 'enter'
        ? 'request'
        : editing || event.shiftKey
          ? null
          : {n: 'new', s: 'saveProject', o: 'open', z: 'undo'}[key];
    if (typeof command === 'string') {
      event.preventDefault();
      el(command).click();
    }
    return;
  }
  if (editing || el('commands').matches(':popover-open')) return;
  const actions = {
    1: 'a',
    2: 'b',
    3: 'c',
    f: 'difference',
    s: 'solo',
    l: 'loop',
    h: 'playCue',
    '[': 'prevDemo',
    ']': 'nextDemo',
    home: 'all',
    '-': 'zoomOut',
    '+': 'zoomIn',
    '=': 'zoomIn',
    0: 'fit',
    '?': 'help',
  };
  if (event.shiftKey && key === 'a') actions.a = 'agentToggle';
  if (event.code === 'Space' && (event.target.tagName !== 'BUTTON' || event.target.id === 'play'))
    actions[key] = 'play';
  const id = actions[key];
  if (Object.hasOwn(actions, key) && id && !el(id).hidden) {
    event.preventDefault();
    el(id).click();
  }
};

addEventListener('pagehide', () => {
  cancelRequest();
  audio.pause();
  audio.stopPreview();
  audio.worker?.terminate();
});
addEventListener('beforeunload', (event) => {
  if (!files?.busy) return;
  event.preventDefault();
  event.returnValue = false;
});
async function openWorkspace() {
  document.body.inert = true;
  const database = await openStorage().catch(() => null);
  files = shelf(() => localStorage, database);
  el('storageUnavailable').hidden = !!database;
  const projects = library(demos, files.read, files.ids());
  ({slots, published, renameSaved, create} = projects);
  for (const [id, {title, demo}] of slots)
    el('tracks').add(new Option(demo ? demoTitle(demo, title) + ' · ' + demo.style : title, id));
  load(projects.initial);
  document.body.inert = false;
  new ResizeObserver(labels).observe(el('lanes'));
  addEventListener('resize', () => (audio.loop ? showSelection() : showPosition()));
  frame();
}
openWorkspace().catch(report);

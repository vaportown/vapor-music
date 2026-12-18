// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT
import {endSession, startSession, sessionRunning, showComposer, showTakes, updateSession} from './session.mjs';
import {soundControls} from './sound-take.mjs';
import {moveTakes, replyFor, reconcile, manualTake, sessionTakes, keepWithAlternatives, changedBars, barChoices} from './live-revision.mjs';
import {admitReply, skipReply, waitingCount} from './editor-replies.mjs';
import {rememberTake, nextEdit, recall} from './history.mjs';
import {moveRequest, reviewRequest, waitForRequest} from './editor-request.mjs';
import {drawPedal} from './editor-pedal.mjs';
import {installSound} from './editor-sound.mjs';
import {installFaders} from './editor-faders.mjs';
import {reviewOverlap} from './editor-review.mjs';
import {listeningGuide} from './listening-guide.mjs';
import {installDJ} from './dj-studio.mjs';
import {installRecording} from './recording.mjs';
import {planRecording} from './recording-clip.mjs';
import {demos} from './demos.mjs';
import {highlightFor} from '../examples/listening.mjs';
import {openStorage} from './storage.mjs';
import {projectReader} from './project-reader.mjs';
import {composeScore, starter, styles} from './composer.mjs';
import {library, openingPart} from './library.mjs';
import {lanes} from '../track/catalog.mjs';
import {scoreURL} from '../track/source.mjs';
import {shelf, documentFor, addTake, commit, draftFor, editDraft, includesScope, sameScope} from './workspace.mjs';
import {barLabel, pieces, cueFor, mixDraft, monitor, nearby} from './decisions.mjs';
import {excerpt, selectedClip, selectedHarmony, performanceFor} from './core.mjs';
import {createBrief, openProject} from './project.mjs';
import {Transport, makeWorker, timeline} from './transport.mjs';
import {createMinimap, timestamp} from './minimap.mjs';
import {createLiveScore, feedbackCue, writtenPosition} from './live-score.mjs';
import {drawBoard, highlight} from './arrangement.mjs';
import {drawDetail, detailClock} from './inspector.mjs';
import {editorPerformance, readEditorProject} from './roll.mjs';
import {exportWave} from './export.mjs';
import {barTime, editLabel, instrumentChoices, instrumentId, keepList, tempoChars, tempoRefusal, setInstrument, setTempo, tempoHint, tempoSpot, tempoView} from './score-edit.mjs';
import {editStatus, fileName, keepReason, sceneTitle, takeTitle, takeWord, withTake} from './labels.mjs';
import {trackMidi} from '../track/midi.mjs';

const el = (id) => document.getElementById(id);
const put = (id, msg) => (el(id).textContent = msg);
const pressed = (id, y) => el(id).setAttribute('aria-pressed', y);
const report = (error) => put('error', error.message ?? error);
function handle(fn, id = 'error') {
  return async (event) => {
    put(id, '');
    if (id === 'briefError') put('copyStatus', '');
    try {
      await fn(event);
    } catch (error) {
      put(id, error.message);
    }
  };
}
function leaveSession() {
  const waiting = waitingCount(request);
  if (waiting) return confirm(waiting === 1 ? 'Close the session and discard the waiting reply?'
    : 'Close the session and discard ' + waiting + ' waiting replies?');
  return !request?.id || !sessionRunning() || confirm('End the Vapor session to continue?');
}
const click = (id, fn, output) =>
  (el(id).onclick = handle((event) => {
    if (['apply', 'reset'].includes(id) && !leaveSession()) return;
    return fn(event);
  }, output));
let writing, savingFile = false;
const native = window.vaporStudio;
// The agent choice only names the client a session starts.
el('provider').hidden = !native;
// The desktop app on Mac draws no title bar. The top bar takes its
// place and leaves room for the window buttons outside full screen.
if (native?.chrome) {
  document.documentElement.dataset.chrome = native.chrome;
  native.onFullScreen?.(on => document.documentElement.toggleAttribute('data-fullscreen',on));
}
const study = listeningGuide(el, seconds => seek(seconds, {resume: true}));
const audio = new Transport(refresh, report, () => {
  if (dj.active()) dj.stop();
});
const minimap = createMinimap({
  requested: () => audio.moveTo?.from ?? audio.time,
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
  pickable = [],
  grid,
  start,
  end,
  part,
  drum = 'k',
  isolated = false,
  follow = true,
  solo = null,
  queued = 0,
  request,
  reviewing,
  shared,
  clipBinding;
const muted = new Set();
const page = () => book.history.at(-1);
const working = () => page().project;
const scene = () => pair[0].sections.findLast((s) => s.startBar <= start);
const seat = () => pair[0].parts.find((v) => v.id === part && !v.hidden);
const target = () => ({section: scene().index, part, start, end, ...(seat().kind === 'kit' && {lane: drum})});
const selected = () => takes[audio.take];
const dj = installDJ({
  button: el('djSet'),
  menu: el('djMenu'),
  edit: open,
  project: selected,
  pause() {
    audio.pause();
    audio.stopPreview();
  },
  onOpen() {
    el('commands').hidePopover();
  },
  report,
  sessionRunning,
});
const takeName = (n = audio.take) => (!n ? 'A' : takes.length > 2 ? 'B' + n : 'B');
const option = (n = audio.take || queued || 1) => page().takes[n - 1];
let files, slots, published, renameSaved, create;
let savedFile = '', opening;
const reader = projectReader();
function showStorage() {
  const {unsaved} = files;
  const saving = files.saving || savingFile;
  const warning = unsaved.length > 0;
  let status = saving ? 'Saving…' : 'Saved locally';
  if (savedFile && !saving) status = 'Saved project ' + savedFile;
  if (warning) {
    const here = unsaved.length === 1 && unsaved[0] === projectId;
    status = here ? 'Session only' : unsaved.length + ' unsaved';
    if (savedFile) status = 'File ' + savedFile + ' saved · ' + (here ? 'Drafts unsaved' : status);
  }
  put('storage', opening && !warning ? 'Opening…' : status);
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
  cancelOpening();
  book.view = {
    start,
    end,
    part,
    drum,
    isolated,
    take: reviewing?.slot ?? audio.take,
    loop: reviewing?.loop ?? audio.loop,
    ...(!follow && {follow: false}),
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
function load(id, saved, browse = false) {
  cancelOpening();
  const {demo} = slots.get(id);
  book = saved ?? documentFor([openProject(demo?.a ?? starter)]);
  projectId = id;
  el('tracks').value = id;
  el('prevDemo').hidden = el('nextDemo').hidden = el('reset').hidden = !demo;
  isolated = false;
  solo = null;
  muted.clear();
  clipBinding = null;
  put('error', '');
  const example = demo && book.history.length === 1 && working().score === demo.a;
  if (example && !page().takes.length && (!saved?.view || saved.view.showExample === true)) {
    const s = performanceFor(demo.a).sections[demo.section];
    const scope = {part: demo.part, section: demo.section, start: s.startBar, end: s.startBar + s.bars};
    const alternative = openProject(demo.b);
    alternative.credits = [{part: demo.part, section: demo.section, model: 'Codex', source: 'self-reported'}];
    addTake(book, {project: alternative, scope, example: true});
  }
  el('ask').value = book.prompt ?? (example ? demo.request : '');
  toneEditor.close();
  el('textEdit').hidden = !book.view?.clip;
  el('syntax').setAttribute('aria-expanded', !el('textEdit').hidden);
  queued = option(book.view?.queued || -1) ? book.view.queued : 0;
  render({reset: true, view: book.view, take: book.view?.take, browse});
}
function accept(next, {alternatives = [], take = 0, reset = false, compiled, edit, keep} = {}) {
  commit(book, next, edit);
  page().takes = alternatives;
  if (!reset && request?.id) request.pages.add(page());
  queued = !reset && queued && request?.id ? (sessionTakes(page(), request).find((n) => n !== take) ?? 0) : 0;
  render({remember: !reset, reset, take, compiled, keep});
}
function menuLabels() {
  for (const item of el('tracks').options) {
    const saved = slots.get(item.value);
    if (saved.savedName) item.textContent = saved.title;
  }
}
function render({reset = false, remember = false, take = 0, view, reveal = false, background = false, browse = false, compiled, keep = false} = {}) {
  const priorRange = browse && audio.playing && {start: audio.start, end: audio.end, loop: audio.loop};
  if (reset) {
    cancelRequest();
    follow = view?.follow !== false;
  }
  const oldGrid = grid;
  const prior = new Map(takes.map((t, i) => [t.score, pair[i]]));
  takes = [working(), ...page().takes.map((t) => t.project)];
  pair = takes.map((t) => prior.get(t.score) ?? compiled?.get(t.score) ?? editorPerformance(t.score));
  pickable = [];
  if (!Number.isInteger(take) || !takes[take]) take = 0;
  const p = pair[0];
  grid = timeline(p);
  const compatible =
    !reset &&
    oldGrid &&
    oldGrid.starts.length === grid.starts.length &&
    grid.starts.every((x, i) => Math.abs(x - oldGrid.starts[i]) < 1e-6);
  // A new tempo moves every bar on the clock and none on the page, so the
  // selection, mutes, and solo stay where they are.
  const sameBars = keep && oldGrid?.bars === grid.bars;
  if (!(compatible || sameBars) || !seat() || end > grid.bars) {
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
  const audition = priorRange && {prior: priorRange, from: grid.starts[start]};
  playScores(take, {preserve, remember, keepPreview: background, audition});
  audio.start = grid.starts[start];
  if (!preserve && !audition) audio.offset = audio.loop ? audio.start : 0;
  if (reveal && take && !audio.playing && !audio.pending) audio.offset = cue(take);
  // An edit replaces the audio prepared for Play. Prepare the new
  // score at the same position, as a seek or a new selection does.
  if (!dj.active() && !reviewing) audio.preparePlay();
  // A live reply may arrive while a pointer owns a note or the user is
  // composing text. Keep the current controls and focus until audition.
  refreshSession();
  if (background) {
    persist();
    refresh();
    return;
  }
  paint();
  if (audition) showPosition(audition.from);
  else if (reset && !view) showPosition();
  else if (reset || reveal) showSelection();
  refresh();
}
// A blend is a monitor choice until Keep. The current project, its
// saved alternatives, and the clip editor keep their original bindings.
function playScores(take, options) {
  const scores = takes.map((t) => t.score);
  const views = pair.slice();
  if (reviewing?.mix) {
    const {mix, slot, performance} = reviewing;
    const ready = scores.indexOf(mix.score);
    take = ready < 0 ? slot : ready;
    if (ready < 0) {
      scores[take] = mix.score;
      views[take] = performance;
    }
  }
  audio.render(
    scores.map((score, i) => monitor(score, views[i], muted, solo)),
    null,
    grid.starts[end],
    {
      ...options,
      take,
      hold: reviewing?.hold,
      views: views.map((performance) => ({performance, projectId, muted: new Set(muted), solo})),
    },
  );
}
function cue(n) {
  const take = option(n);
  return Math.min(...(take.edits ?? [take]).map(row => cueFor(pair[0], pair[n], row.scope)));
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
function showPosition(seconds = audio.time) {
  const pane = el('scroll');
  const overlay = el('overlay');
  const x = (overlay.clientWidth * grid.barAt(seconds)) / grid.bars;
  pane.scrollLeft = x - (pane.clientWidth - overlay.offsetLeft) / 2;
  minimap.sync();
  clock();
}
function seek(seconds, gesture) {
  audio.seek(seconds);
  showPosition(seconds);
  if (gesture?.resume) audio.play();
  else if (!dj.active() && !reviewing) audio.preparePlay();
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
  const label = alt?.sound ? [alt.scope.part, alt.scope.lane ? 'Kit sound' : 'Sound', barLabel(alt.scope)].join(' · ')
    : alt?.edits ? alt.edits.length + ' parts · ' + barLabel(alt.scope) : alt && scopeLabel(alt.scope);
  put('context', alt ? takeName(audio.take || queued || 1) + ' · ' + label : '');
  const full = !!audio.buffers[audio.take] || audio.jobs[audio.take]?.stream;
  const failed = !!audio.jobs[audio.take]?.error;
  const monitoring = !!solo || muted.size > 0;
  el('play').disabled = !(audio.playing || audio.pending || audio.jobs[audio.take]);
  const playLabel = audio.playing ? 'Pause' : audio.pending ? 'Cancel' : 'Play';
  put('play', playLabel);
  put('reviewPlay', playLabel);
  el('reviewPlay').toggleAttribute('data-playing', audio.playing);
  if (reviewing) el('reviewListen').setAttribute('aria-busy', audio.pending || (audio.switching && !audio.switchFailed));
  el('play').toggleAttribute('data-playing', audio.playing);
  el('play').toggleAttribute('data-busy', audio.pending);
  el('c').hidden = !takes[2];
  for (const [i, id] of ['a', 'b', 'c'].entries()) {
    el(id).disabled = !takes[i];
    el(id).classList.toggle('incoming', !!queued && queued === i);
    pressed(id, audio.take === i);
  }
  put('bName', takeName(1));
  el('b').title = takeTitle(option(1), 2);
  el('c').title = takeTitle(option(2), 3);
  el('b').querySelector('span').textContent = takeWord(option(1), {queued: !!queued, two: !!takes[2]});
  el('keep').disabled = !audio.take || audio.switching || failed;
  const active = option(audio.take);
  const overlap = active?.conflicts || active?.edits || active?.sound;
  // The generated example and a reopened take have no session metadata.
  // Check their expanded notation once per take, outside the clock loop.
  const offer = active && !overlap && pair[audio.take] &&
    (pickable[audio.take] ??= barChoices(pair[0],pair[audio.take],active.scope).length > 1);
  el('pickBars').hidden = !offer;
  el('pickBars').disabled = !offer || el('keep').disabled;
  put('keep', (overlap ? 'Review ' : 'Keep ') + takeName(audio.take || queued || 1));
  el('keep').title = keepReason({selected: audio.take, takes: takes.length}) ||
    (active?.sound ? 'Choose the sound controls to keep from each take' : overlap
      ? 'Choose which parts and bars to keep from each take'
      : 'Make this take the working score');
  el('discard').disabled = el('difference').disabled = !takes[1];
  el('discard').title = 'Discard ' + takeName(audio.take || queued || 1);
  for (const [id, label] of [['undo','Undo'],['redo','Redo']]) {
    const kind = nextEdit(book, id === 'redo');
    el(id).disabled = !kind;
    el(id).title = label + editLabel(kind, (id === 'redo' ? book.redo?.at(-1) : page())?.edit) +
      ' · ' + mod + (id === 'redo' ? 'Shift+' : '') + 'Z';
  }
  el('wav').disabled = !!writing || (!full && !failed) || monitoring;
  const named = (label, joiner, end) => withTake(label, takeName(), takes.length, joiner, end);
  put('wav', writing ? 'Exporting WAV…' : monitoring ? 'Reset monitor for WAV'
    : named(failed ? 'Retry WAV' : 'Export WAV', ' · ', full || failed ? '' : ' (preparing)'));
  put('midi', named('Export MIDI', ' · '));
  put('saveLabel', named('Save project', ' ', '…'));
  put('source', withTake('Edit score', 'A', takes.length));
  put('share', named('Share'));
  put('send', 'Share selection · ' + takeName());
  el('preview').textContent = audio.previewing ? 'Stop preview' : 'Preview link';
  pressed('loop', audio.loop);
  pressed('follow', follow);
  let status = '';
  if (audio.switchFailed) status = 'Playing the previous take · Choose ' + takeName() + ' to retry';
  else if (failed) status = 'WAV unavailable';
  else if (audio.pending || audio.switching) status = 'Preparing ' + takeName() + '…';
  else if (queued) status = takeName(queued) + ' ready';
  else if (!a) status = 'Rendering A…';
  else if (monitoring) status = solo ? 'Solo · ' + solo : 'Muted · ' + [...muted].join(', ');
  else status = editStatus(option(audio.take), takeName());
  // A screen reader announces the status each time its text is set.
  if (el('status').textContent !== status) put('status', status);
  el('status').title = status;
}
const liveScore = createLiveScore(() => {
  if (grid) clock();
});
let displayedTime, displayedBar, displayedPlaying;
function clock() {
  const {time, view} = audio.display;
  // The score follows the speakers. The new editor stays at its own
  // selection until a different project reaches the output device.
  const browsing = view?.projectId && view.projectId !== projectId;
  const cursor = browsing ? audio.moveTo?.from ?? audio.offset : time;
  const t = grid.barAt(cursor);
  // The needle measures elapsed time. The clock and the score count written beats.
  const performance = view?.performance ?? pair[audio.take];
  const position = writtenPosition(performance, time);
  detailClock(position, audio.playing && !browsing);
  const label = String(position.bar + 1).padStart(2, '0') + '.' + String(position.beat).padStart(2, '0');
  if (el('clock').textContent !== label) put('clock', label);
  if (reviewing) {
    if (el('reviewClock').textContent !== label) put('reviewClock', label);
    const bar = audio.playing ? position.bar : -1;
    if (bar !== reviewing.bar) {
      reviewing.bar = bar;
      for (const row of el('reviewBars').children)
        row.setAttribute('aria-current', bar >= Number(row.dataset.start) && bar < Number(row.dataset.end));
    }
  }
  displayedTime = time;
  displayedPlaying = audio.playing;
  el('needle').style.left = Math.min(99.8, (t * 100) / grid.bars) + '%';
  minimap.clock(cursor, t);
  liveScore(performance, time, position, {part, drum, muted, solo, ...view});
  if (follow && audio.playing && displayedBar !== Math.floor(t)) {
    const pane = el('scroll'),
      overlay = el('overlay');
    const x = (overlay.clientWidth * t) / grid.bars - pane.scrollLeft;
    if (x < 0 || x > pane.clientWidth - overlay.offsetLeft - 12) pane.scrollLeft += x - 20;
  }
  displayedBar = Math.floor(t);
}
function frame() {
  if (audio.playing || displayedPlaying || displayedTime !== audio.time) clock();
  requestAnimationFrame(frame);
}
function range(a, b, lane) {
  const playingSong = (audio.playing || audio.pending) && !audio.loop;
  start = a;
  end = b;
  if (lane) {
    part = lane;
    isolated = true;
  }
  // Work on another part without moving the playhead. A ruler gesture
  // explicitly requests a new loop, even during full-song playback.
  const loop = !lane || !playingSong;
  if (!loop) follow = false;
  audio.move({start: grid.starts[a], end: grid.starts[b], loop, from: loop ? grid.starts[a] : undefined});
  if (!lane && !dj.active() && !reviewing) audio.preparePlay();
  update();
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
  minimap.draw(pair[audio.take], grid, selected());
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
  el('playCue').hidden = !cue;
  const reference = original ?? slots.get(projectId).demo;
  el('listen').hidden = !reference;
  study(reference, p.sections, original === undefined);
  minimap.selection(start, end);
  highlight(start, end, grid.bars);
  document
    .querySelectorAll('[data-part]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.part === part));
  put('range', barLabel({start, end}) + ' · ' + (isolated ? part : 'All parts'));
  el('mix').disabled = !isolated;
  // Keep a number the person is typing. Any other value follows the score.
  const typing = document.activeElement === el('tempo') && tempo && Number(el('tempo').value) !== tempo.bpm;
  tempo = tempoView(p, s.name);
  el('tempoBox').hidden = tempo.own;
  el('tempoScore').hidden = !tempo.own;
  if (!typing) showTempo();
  el('tempo').title = el('tempoScore').title = tempoHint(tempo, sceneTitle(p.track, s.name));
  put('tempoScore', tempo.bpm + ' bpm here');
  tempoScene = s.name;
  put(
    'about',
    [
      s.keyLabel,
      s.meter.join('/'),
      grid.bars + ' bars',
      original ? 'Vapor Music · ' + original.style : p.track.by,
      p.parts.some((v) => v.inst === 'emma') ? 'Emma · sine guide' : '',
    ]
      .filter(Boolean)
      .map(text => ' · ' + text)
      .join(''),
  );
  put('which', part);
  listInstruments(instrument);
  put('where', barLabel({start, end}));
  el('about').title = tempo.bpm + ' bpm' + el('about').textContent;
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
  el('newSelection').title = crossed ? 'Choose bars within one scene' : 'Edit ' + scopeLabel(scope) + ' in A';
  el('newSelection').disabled = crossed || !!request?.waiting;
  const credits = selected().credits.filter(
    (c) =>
      c.part === part &&
      c.section === s.index &&
      c.lane === scope.lane &&
      (c.start === undefined || (c.start < end && c.end > start)),
  );
  const labels = credits.map((c) => c.model + (c.start === undefined ? '' : ' · ' + barLabel(c)));
  const alt = option(audio.take);
  if (alt?.sound?.model && alt.scope.part === part && alt.scope.section === s.index)
    labels.push(alt.sound.model + ' · Sound');
  put('credit', labels.length ? labels.join(', ') + ' · self-reported' : '');
  el('credit').title = el('credit').textContent;
  showFaders(p, instrument);
  toneEditor.show(p, {...scope, crossed});
  drawPedal(p, {...scope, crossed}, changeAllTakes);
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
    hint: option(audio.take)?.manual ? 'Your edit is in ' + takeName() + '. Keep ' + takeName() + ' to update A.' : '',
  });
  put('clipError', '');
  put(
    'note',
    kit
      ? 'Use x for a hit, X for an accent, o for a ghost, and . for silence. Try v094l12x for a hit 12 ms late.'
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
  render({take: audio.take});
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
const showFaders = installFaders(audio, changeMix, report, delta => {
  if (reviewing) return;
  return monitor(mixDraft(pair[audio.take], part, 'vol', delta), pair[audio.take], muted, solo);
});
const toneEditor = installSound(changeAllTakes, update, showClip, report, (edit) => {
  if (!edit) return audio.endSound();
  if (!audio.playing || reviewing) return;
  const score = edit(selected().score);
  audio.previewSound(monitor(score, pair[audio.take], muted, solo));
});
function changeMix(word, delta) {
  const current = new Map(takes.map((take, i) => [take.score, pair[i]]));
  changeAllTakes(text => mixDraft(current.get(text) ?? performanceFor(text), part, word, delta));
}
function changeAllTakes(updateScore, options) {
  // Keep only this edit's validated scores until render binds the roll.
  const compiled = new Map();
  const move = source => {
    const {project, performance} = readEditorProject(JSON.stringify({...source, score: updateScore(source.score)}));
    compiled.set(project.score, performance);
    return project;
  };
  const next = move(working());
  const {alternatives,take} = moveTakes(page().takes,next,move,audio.take,queued);
  if (next.score === working().score && alternatives.length === page().takes.length &&
      alternatives.every((v, i) => v.project.score === page().takes[i].project.score)) return;
  accept(next, {alternatives,take,compiled,...options});
}
// The tempo belongs to the score, so a new one moves A and every take
// together, like the mixer. Takes that ran at different speeds could not
// be compared bar for bar.
let tempo, tempoScene, refusedTempo;
const fitTempo = () => (el('tempo').style.width = tempoChars(el('tempo').value) + 1.5 + 'ch');
function showTempo() {
  el('tempo').value = tempo.bpm;
  el('tempo').removeAttribute('aria-invalid');
  fitTempo();
}
el('tempo').oninput = () => {
  if (el('tempo').value !== refusedTempo) el('tempo').removeAttribute('aria-invalid');
  fitTempo();
};
function openTempo() {
  el('source').click();
  const {start, end} = tempoSpot(el('score').value.split('\n').join('/'), tempoScene);
  el('score').focus();
  el('score').setSelectionRange(start, end);
}
function changeTempo() {
  const field = el('tempo');
  if (Number(field.value) === tempo.bpm) return showTempo();
  put('error', '');
  try {
    // Rendering starts again at the new speed. Keep the bar, not the second.
    const bar = grid.barAt(audio.time);
    const resume = audio.playing || audio.pending;
    changeAllTakes(score => setTempo(score, field.value), {edit: 'tempo', keep: true});
    refusedTempo = undefined;
    showTempo();
    seek(barTime(grid.starts, bar), {resume});
  } catch (error) {
    field.setAttribute('aria-invalid', 'true');
    refusedTempo = field.value;
    const {text, score} = tempoRefusal(error.message, field.value, tempo.bpm);
    report(text);
    if (!score) return;
    // The score editor can change the tempo and the timing written for it
    // together. Clearing the message removes the button.
    const edit = document.createElement('button');
    edit.textContent = 'Edit score';
    edit.onclick = handle(openTempo);
    el('error').append(' ', edit);
  }
}
// Arrow keys step the number without applying it, so a run of them is one
// change. Enter or leaving the field applies it. A refused number goes
// back to the tempo of the score and the reason stays on screen.
el('tempo').onblur = () => {
  // A refused number has its reason on screen, with a button in it for
  // some. Asking again would replace the button under the pointer. A
  // number typed since then is a new request.
  if (el('tempo').value !== refusedTempo) changeTempo();
  showTempo();
};
el('tempo').onkeydown = event => {
  if (event.key === 'Enter') changeTempo();
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  refusedTempo = undefined;
  showTempo();
  put('error', '');
};
click('tempoScore', openTempo);
function listInstruments(current) {
  const menu = el('instrument');
  const id = instrumentId(current.inst);
  menu.hidden = !id;
  menu.setAttribute('aria-label', 'Instrument for ' + part);
  menu.title = 'Choose an instrument that takes the sound words of ' + part + '. Every take changes';
  // Finding the instruments that fit takes a moment, so wait until the
  // person reaches for the list.
  const wanted = {part, score: working().score};
  const focused = document.activeElement === menu;
  // An open list keeps its options and follows the score, as after Undo.
  // Another part gets its own list at once, since focus will not come again.
  if (keepList(listed, wanted, focused)) {
    menu.value = id;
    if (menu.value === id) return;
  }
  menu.replaceChildren(new Option(current.name, id));
  listed = wanted;
  menu.dataset.listed = '';
  if (focused) fillInstruments();
}
let listed = {};
function fillInstruments() {
  const menu = el('instrument');
  if (menu.dataset.listed) return;
  const current = menu.value;
  menu.replaceChildren(...instrumentChoices(working().score, part).map(({family, options}) => {
    const group = document.createElement('optgroup');
    group.label = family;
    group.append(...options.map(({id, name}) => new Option(name, id)));
    return group;
  }));
  menu.value = current;
  menu.dataset.listed = 'yes';
}
for (const type of ['pointerdown', 'focus', 'keydown']) el('instrument').addEventListener(type, fillInstruments);
el('instrument').onchange = handle(() => {
  const id = part;
  try {
    changeAllTakes(score => setInstrument(score, id, el('instrument').value), {edit: 'instrument'});
  } finally {
    el('instrument').value = instrumentId(seat().inst);
  }
});
click('lower', () => changeMix('vol', -1));
click('raise', () => changeMix('vol', 1));
function editNote(make, scope, finish) {
  put('error', '');
  try {
    const clip = make();
    stage(clip, scope);
    finish?.();
  } catch (error) {
    report(error);
  }
}
function stage(clip, scope = target()) {
  if (audio.take && !includesScope(option(audio.take),scope)) {
    throw new Error('Keep ' + takeName() + ' or return to A before editing a different selection.');
  }
  if (!option(audio.take)?.edits && clip === selectedClip(pair[0], scope)) {
    if (option(audio.take)?.manual) {
      if (clipBinding && sameScope(clipBinding.scope, scope) && el('clip').value.trim() === clip)
        editDraft(book, scope, clipBinding.source, clipBinding.source);
      discard();
      return;
    }
    throw new Error('Change a note in A to try a new take.');
  }
  const candidate = manualTake(working(), scope, clip, option(audio.take));
  offer(candidate, clip);
}
function offer(candidate, clip) {
  const {scope, project} = candidate;
  if (page().takes.some((t) => t.project.score === project.score))
    throw new Error('This matches another take. Select it to hear the change.');
  const finishEdit = candidate.manual && rememberTake(page(), audio.take);
  const demo = slots.get(projectId).demo;
  if (
    demo &&
    !audio.take &&
    !audio.outgoingTake &&
    page().takes.length === 1 &&
    option(1).example &&
    option(1).project.score === demo.b &&
    !sameScope(option(1).scope, scope)
  )
    page().takes.pop();
  const n = addTake(book, candidate, audio.take, [audio.outgoingTake]);
  if (!n) throw new Error('Both take slots are in use. Keep or discard B1 or B2 first.');
  if (finishEdit) finishEdit(n);
  if (clipBinding && sameScope(scope, clipBinding.scope) && clip?.trim() === el('clip').value.trim())
    editDraft(book, scope, clipBinding.source, clipBinding.source);
  queued = 0;
  if (!includesScope(candidate,target())) {
    start = scope.start;
    end = scope.end;
    part = scope.part;
    drum = scope.lane ?? 'k';
  }
  if (!audio.playing && !audio.pending) audio.loop = true;
  render({take: n, reveal: true});
}
async function choose(take, jump = false, bar) {
  if (!takes[take]) return;
  if (take && !replaceDraft()) return;
  const scope = option(take)?.scope;
  const paused = !audio.playing && !audio.pending;
  if (take === queued) queued = 0;
  const moved = scope && !sameScope(scope, target());
  const changedLoop = moved && audio.loop && (scope.start !== start || scope.end !== end);
  if (scope && (jump || paused || moved)) {
    start = scope.start;
    end = scope.end;
    part = scope.part;
    drum = scope.lane ?? 'k';
    if (moved) isolated = true;
    audio.move({
      start: grid.starts[start],
      end: grid.starts[end],
      take,
      from: bar !== undefined ? grid.starts[bar] : jump || paused || changedLoop ? cue(take) : undefined,
    });
  } else audio.choose(take);
  paint();
  if (moved || jump) showSelection();
  if (!audio.playing && !audio.pending) await audio.play();
}
function togglePlayback() {
  if (audio.playing || audio.pending) {
    audio.pause();
    // Pausing closes the monitor. Prepare the position Play resumes from.
    if (!dj.active() && !reviewing) audio.preparePlay(0);
  } else audio.play();
}
click('play', togglePlayback);
click('reviewPlay', togglePlayback);
click('loop', () => {
  audio.move({loop: !audio.loop});
  if (audio.loop) {
    showSelection();
    clock();
  }
  persist();
  refresh();
});
click('follow', () => {
  follow = !follow;
  if (follow) showPosition();
  persist();
  refresh();
});
el('scroll').addEventListener(
  'wheel',
  (event) => {
    if (follow && audio.playing && (event.deltaX || event.shiftKey)) {
      follow = false;
      pressed('follow', false);
      persist();
    }
  },
  {passive: true},
);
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
  const {projectId: playingId, take, title, time, bar} = feedbackCue(audio, pair);
  const {demo} = slots.get(playingId ?? projectId) ?? {};
  const link = take < 0 ? '' : publishedLink(takes[take].score);
  const stamp = [
    demo ? demoTitle(demo, title) : title,
    take < 0 ? 'Previous take' : 'Take ' + takeName(take),
    timestamp(time),
    'Bar ' + bar,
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
click('stage', () => stage(el('clip').value.trim()), 'clipError');
click('a', () => choose(0));
click('b', () => choose(1));
click('c', () => choose(2));
click('difference', () => choose(audio.take || queued || 1, true));
function compare(slot, take, commit) {
  const session = (reviewing = {
    slot,
    hold: audio.jobs[slot],
    loop: audio.loop,
    offset: audio.time,
    running: audio.playing || audio.pending,
  });
  function listen(mix, bar, play, seekBar) {
    if (option(slot) !== take) throw new Error('The take changed. Review it again.');
    if (session.mix?.score !== mix.score) {
      session.performance = pair[takes.indexOf(mix)] ?? editorPerformance(mix.score);
      session.mix = mix;
      playScores(slot, {preserve: true});
    }
    if (!play) return;
    const {start: a, end: b} = take.scope;
    if (seekBar || (!audio.playing && !audio.pending) || audio.time < grid.starts[a] || audio.time >= grid.starts[b]) {
      const from = grid.starts[bar];
      audio.move({from, loop: audio.loop && audio.start <= from && from < audio.end});
    }
    if (!audio.playing && !audio.pending) audio.play();
  }
  function cancel() {
    if (reviewing !== session) return;
    reviewing = null;
    if (!session.mix) return;
    if (!session.running) audio.pause();
    playScores(slot, {preserve: true});
    if (session.loop !== audio.loop) audio.move({loop: session.loop});
    if (!session.running) audio.offset = session.offset;
    clock();
  }
  put('reviewClock', el('clock').textContent);
  reviewOverlap(working(), take, takeName(slot), {commit, listen, cancel, grid, left:pair[0], right:pair[slot]});
  clock();
}
click('keep', () => keepTake(false));
click('pickBars', () => keepTake(true));
function keepTake(pick) {
  const slot = audio.take;
  const take = option(slot);
  const {scope} = take;
  const keep = (next) => {
    if (option(slot) !== take) throw new Error('The take changed. Review it again.');
    let alternatives = [];
    try {
      alternatives = keepWithAlternatives(page(), request?.id ? request : null, slot, queued, next);
    } catch (error) {
      report('The other take needs its original score. Undo to hear it. ' + error.message);
    }
    reviewing = null;
    accept(next, {alternatives});
    refreshSession(request?.waiting ? 'Kept in A. Try or skip the oldest reply.'
      : 'Kept in A. Ask for another pass on the original clip.');
    showComposer();
  };
  if (pick || take.conflicts || take.edits || take.sound) return compare(slot, take, keep);
  if (!sameScope(scope, target()) && !confirm('Keep changes to ' + scopeLabel(scope) + '?')) return;
  keep(selected());
}
function discard() {
  const n = audio.take || queued || 1;
  const finishEdit = option(n)?.manual && rememberTake(page(), audio.take);
  page().takes.splice(n - 1, 1);
  if (finishEdit) finishEdit(0);
  queued = 0;
  render();
  refreshSession('Discarded the take. A is unchanged.');
  showComposer();
}
click('discard', discard);
function revisit(forward) {
  const move = recall(book, forward, audio.take, queued, (page) => {
    if (!request?.id || request.pages.has(page)) return true;
    if (!leaveSession()) return false;
    cancelRequest();
    return true;
  });
  if (!move) return;
  queued = move.queued;
  render({take:move.take, remember:move.kind === 'score'});
  refreshSession(move.kind === 'score' ? 'Restored the score and its takes.' : 'Restored the take edit.');
}
click('undo', () => revisit(false));
click('redo', () => revisit(true));
click('reset', () => {
  if (confirm('Restore the original takes and delete this demo’s drafts and undo history?'))
    load(projectId, null);
});

function cancelRequest() {
  request = null;
  endSession();
}
function refreshSession(message, issue = false) {
  if (!request?.id) return;
  const [a, b] = sessionTakes(page(), request);
  const latest = a && option(a);
  el('newSelection').disabled = el('ask').disabled || !!request.waiting;
  updateSession({
    take: a && takeName(a),
    other: b && takeName(b),
    changed: request.base !== working().score,
    bars: changedBars(latest),
    conflicts: latest?.conflicts,
    waiting: waitingCount(request),
    message, issue,
  });
}
function queueReply(job, source) {
  const n = admitReply(book, job, source, audio.take, reviewing?.slot, audio.outgoingTake);
  el('nextNotice').hidden = true;
  if (reviewing) el('reviewIncoming').hidden = false;
  if (!n) {
    const waiting = waitingCount(job);
    refreshSession(waiting === 1 ? 'A reply is waiting. Try it after playback switches or a take slot opens.'
      : waiting + ' replies are waiting. Try the oldest after playback switches or a take slot opens.');
  } else {
    queued = n !== audio.take ? n : 0;
    render({take: audio.take, background: true});
    refreshSession('Take ' + job.version + ' ready. Hear ' + takeName(n) + (job.waiting ? '.' : ' or ask for another pass.'));
  }
  return {version: job.version};
}
async function receive(job, raw) {
  if (request !== job) return;
  await waitForRequest(job);
  const {brief,base,scope} = job;
  const source = await replyFor({brief,base,scope},raw);
  await waitForRequest(job);
  if (request !== job || !job.pages.has(page())) return;
  if (job.brief !== brief) throw new Error('The reply belongs to the previous selection.');
  return queueReply(job, source);
}
async function tryReply() {
  const job = request, raw = el('reply').value;
  if (!job || job.id) return;
  const {brief,base,scope} = job;
  // Checking the score hash yields to the editor. A paste belongs to
  // this review only, even if a live session starts in the meantime.
  const active = () => request === job && job.brief === brief && !job.id &&
    el('brief').open && !el('import').disabled && el('reply').value === raw;
  let source;
  try {
    source = await replyFor({brief,base,scope},raw);
  } catch (error) {
    if (active()) throw error;
    return;
  }
  if (!active() || working().score !== base || !replaceDraft()) return;
  offer(reconcile(working(), source));
  if (book.prompt === job.brief.instruction) delete book.prompt;
  el('brief').close();
  // A narrow window shows the request or the takes, never both. Closing
  // the dialog returns focus to a button that showTakes hides, so move it
  // to the take that arrived. Keep sits beside it and is one Tab away,
  // where Enter cannot commit a take nobody has heard.
  if (showTakes()) el(['a', 'b', 'c'][audio.take]).focus();
}
function replaceDraft() {
  if (el('clip').value === el('clip').defaultValue) return true;
  if (!confirm('Keep this draft locally and hear the proposal?')) return false;
  rememberClip();
  return true;
}
function hear(job, other, bar) {
  if (job !== request) return;
  const n = sessionTakes(page(), job)[other ? 1 : 0];
  if (n) return choose(n, bar !== undefined, bar);
}
click('copyCurrent', async () => {
  const job = request;
  if (!job?.id) return;
  const rows = job.brief.example.voices;
  const clip = job.brief.example.version === 4
    ? JSON.stringify({...soundControls(pair[0],job.scope),clip:selectedClip(pair[0],job.scope)})
    : rows ? JSON.stringify([job.scope,...rows].map(({part,lane}) => ({
    part, lane, clip:selectedClip(pair[0],{...job.scope,part,lane}),
  }))) : selectedClip(pair[0],job.scope);
  try {
    await navigator.clipboard.writeText(clip);
    if (request === job) {
      put('copyCurrent', 'Copied');
      setTimeout(() => put('copyCurrent', 'Copy current A'), 1500);
    }
  } catch {
    if (request !== job) return;
    const field = el('currentClip');
    field.value = clip;
    field.hidden = false;
    field.select();
  }
});
function scopeLabel(scope) {
  return [scope.part, lanes[scope.lane]?.name, barLabel(scope)].filter(Boolean).join(' · ');
}
// A dialog can open and close while a file, score hash, or provider check
// is pending. Retire the old choice as soon as the new one begins.
let reviewTicket;
function cancelPending() {
  reviewTicket = null;
  cancelOpening();
}
function beginReview() {
  cancelOpening();
  const ticket = reviewTicket = Symbol();
  return () => ticket === reviewTicket && !document.querySelector('dialog[open]');
}
document.addEventListener('beforetoggle', event => {
  if (event.newState === 'open' && event.target instanceof HTMLDialogElement) cancelPending();
}, true);
click('request', async () => {
  const pending = beginReview();
  const agent = el('provider').selectedOptions[0];
  const job = (request = {
    base: working().score,
    scope: target(),
    provider: agent.value,
    client: agent.text,
    pages: new WeakSet([page()]),
    tag: Symbol(),
    version: 0,
  });
  job.label = seat().name + ' · ' + scopeLabel(job.scope);
  const active = () => job === request && pending();
  let installed;
  try {
    job.brief = await createBrief(job.base, job.scope, el('ask').value);
    installed = native && (await native.availability()).vapor;
  } catch (error) {
    if (active()) throw error;
    return;
  }
  if (!active()) return;
  if (
    working().score !== job.base ||
    !sameScope(job.scope, target()) ||
    job.provider !== el('provider').value ||
    job.brief.instruction !== el('ask').value
  ) {
    request = null;
    throw new Error('The selection or request changed. Review it again.');
  }
  reviewRequest(job,pair[0],{native,installed});
  job.reviewShown = true;
});

let followUp;
click('newSelection',async () => {
  const job = request;
  if (!job?.id || !sessionRunning()) throw new Error('Start a session before adding a request.');
  if (job.waiting) throw new Error('Try or skip all waiting replies first.');
  const pending = beginReview();
  const base = working().score, scope = target();
  const label = seat().name + ' · ' + scopeLabel(scope);
  const brief = await createBrief(base,scope,'Write a new take.');
  if (!pending() || request !== job || job.waiting) return;
  if (!sessionRunning() || base !== working().score || !sameScope(scope,target()))
    throw new Error('The selection or session changed. Choose New request again.');
  followUp = {client:job.client,job,base,scope,label,brief};
  reviewRequest(followUp,pair[0],{native,installed:true,followUp:true});
},'sessionStatus');

function lockRequest() {
  const controls = el('brief').querySelectorAll('button, input, textarea');
  const lock = [...controls].map(control=>[control,control.disabled]);
  for (const control of controls) control.disabled = true;
  const unlock = () => {
    el('brief').removeEventListener('close', unlock);
    for (const [control,disabled] of lock.splice(0)) control.disabled = disabled;
  };
  el('brief').addEventListener('close', unlock);
  return unlock;
}
click('placeRequest',async () => {
  const candidate = followUp;
  if (!candidate) return;
  const {job} = candidate;
  const active = () => request === job && sessionRunning() && candidate.base === working().score &&
    sameScope(candidate.scope,target());
  const unlock = lockRequest();
  try {
    const file = await moveRequest(job,candidate,native.selection,active);
    put('sessionScope', job.label);
    el('nextPrompt').value = 'Read ' + file + ' and write the next take.json.';
    put('nextHelp','Paste this prompt in the terminal when the agent is ready.');
    el('nextNotice').hidden = false;
    el('brief').close();
    refreshSession('Waiting for a reply to ' + file + '.');
    el('copyNext').focus();
  } finally {
    unlock();
  }
},'briefError');

el('brief').oncancel = event => {
  if (request?.changing) event.preventDefault();
};
el('nextPrompt').onfocus = event => event.target.select();
click('copyNext',async () => {
  await copy('nextPrompt','nextHelp');
  if (el('nextHelp').textContent === 'Copied.') {
    put('nextHelp','Copied. Paste into the terminal when ready.');
    el('focusAgent').click();
  }
});
click(
  'launch',
  async () => {
    const job = request;
    if (!job || job.id) return;
    const active = () => job === request && el('brief').open;
    const unlock = lockRequest();
    try {
      let response;
      try {
        response = await native.launch(job.provider, el('payload').value);
      } catch (error) {
        if (active()) throw error;
        return;
      }
      if (!active()) {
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
          hear: (other, bar) => handle(() => hear(job, other, bar))(),
          retry: handle(() => {
            if (job !== request || !job.waiting) return;
            try {
              queueReply(job, job.waiting);
            } catch (failure) {
              refreshSession(failure.message, true);
            }
          }, 'sessionStatus'),
          skip: () => {
            if (job !== request || !job.waiting) return;
            skipReply(job);
            refreshSession(job.waiting ? 'Skipped the oldest reply.' : 'Skipped the waiting reply. Your takes are unchanged.');
          },
          close: () => {
            if (job.waiting && !leaveSession()) return;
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
      unlock();
    }
  },
  'briefError',
);
el('brief').onclose = () => {
  if (el('brief').open) return;
  followUp = null;
  el('nextText').oninput = el('askSound').onchange = el('withParts').onchange = el('voices').onchange = null;
  // Close events run after the dialog disappears. A new request may
  // already be waiting for its score hash or a provider check.
  if (request?.reviewShown && !request.id) cancelRequest();
};
click('import', tryReply, 'briefError');

function download(data, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// Name a file for the song and, when there is more than one, the take.
const savedName = extension =>
  fileName(pair[audio.take].track.title, takes.length > 1 ? takeName() : '', extension);
async function save(text, name) {
  if (native) {
    // The file can outlive the dialog on a slow disk. Keep a second
    // version from overtaking it and let the close guard see both saves.
    if (savingFile) return false;
    el('save').disabled = el('saveProject').disabled = savingFile = true;
    showStorage();
    try {
      return await native.saveScore(text, name);
    } finally {
      el('save').disabled = el('saveProject').disabled = savingFile = false;
      showStorage();
    }
  }
  download(text, name);
  return true;
}
async function copy(id, message) {
  try {
    await navigator.clipboard.writeText(el(id).value);
    put(message, 'Copied.');
  } catch {
    const details = el(id).closest('details');
    if (details) details.open = true;
    el(id).focus();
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
  setLink(scoreURL(shared));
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
click('save', () => save(shared, savedName('v19')), 'message');
click('copy', () => copy('url', 'message'), 'message');
click('copyBrief', () => copy('payload', 'copyStatus'), 'briefError');
click('saveProject', async () => {
  const snapshot = selected(),
    name = takeName();
  if ((await save(JSON.stringify(snapshot), savedName('vmusic'))) && selected() === snapshot) {
    savedFile = name;
    showStorage();
  }
});
click('midi', () => download(trackMidi(pair[audio.take]), savedName('mid')));
click('wav', async () => {
  if (writing || audio.retry()) return;
  const job = audio.jobs[audio.take];
  const controller = writing = new AbortController();
  const progress = fraction => {
    el('writingBar').value = fraction;
    put('writingPercent', Math.floor(100 * fraction) + '%');
  };
  const name = 'WAV ' + takeName() + ' · ' + (pair[audio.take].track.title || 'My project');
  // The take can change while the file is written.
  const wavName = savedName('wav');
  put('writingName', name);
  el('writingName').title = name;
  el('writing').hidden = false;
  progress(0);
  refresh();
  try {
    const wav = await exportWave(makeWorker(), job, controller.signal, progress);
    if (wav && !controller.signal.aborted) download(wav, wavName);
  } finally {
    writing = null;
    el('writing').hidden = true;
    refresh();
  }
});
click('cancelWav', () => writing?.abort());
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
  if (!leaveSession()) return false;
  const id = create(performanceFor(next.score).track.title);
  if (![...el('tracks').options].some((v) => v.value === id))
    el('tracks').add(new Option(slots.get(id).title, id));
  menuLabels();
  load(id, documentFor([next]));
  return true;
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
const importRecording = installRecording({
  audio, download, open,
  bind() {
    const id = projectId, original = working(), scope = target(), p = pair[0];
    const {tempo, meter} = scene();
    const check = () => {
      if (id !== projectId || original !== working() || !sameScope(scope,target()))
        throw new Error('The destination changed. Reopen the recording for this selection.');
      if (audio.take) throw new Error('Return to A before adding a recording as B.');
    };
    return {
      bpm:tempo,
      meter:meter ?? p.track.meter,
      duration:grid.starts[end] - grid.starts[start],
      label:scopeLabel(scope),
      kind:scope.lane ? 'drums' : seat().role === 'bass' ? 'bass' : 'melody',
      harmony() { return selectedHarmony(p,scope); },
      plan(take,timing) {
        check();
        const {candidate,...result} = planRecording(original,p,scope,take,timing);
        return {...result, apply() {
          check();
          if (!replaceDraft()) return false;
          // A recording is a separate proposal. Only staging the typed clip consumes its draft.
          offer(candidate);
          return true;
        }};
      },
    };
  },
});
click('importRecording', importRecording);
function openFile(raw) {
  if (raw !== null) open(raw);
}
click('open', () => {
  cancelPending();
  if (!native) return el('pick').click();
  return finishOpening(native.openScore(), openFile);
});
el('pick').onchange = handle(() => {
  const file = el('pick').files[0];
  el('pick').value = '';
  if (!file) return;
  cancelPending();
  if (file.size > 131072) throw new Error('Choose a project under 128 KiB');
  return finishOpening(file.text(), openFile);
});
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
// The current song keeps playing during a cold read. A second choice,
// an edit to the open song, or Escape supersedes that read.
function cancelOpening() {
  if (!opening) return;
  reader.cancel();
  opening = null;
  el('tracks').removeAttribute('aria-busy');
  el('tracks').value = projectId;
  showStorage();
}
// A file picker and a history worker share one pending choice. A
// superseded read cannot change the song or report another file's error.
async function finishOpening(wait, use) {
  opening = wait;
  el('tracks').setAttribute('aria-busy','true');
  showStorage();
  let result;
  try {
    result = await wait;
  } catch (error) {
    if (opening === wait) {
      cancelOpening();
      if (!document.querySelector('dialog[open]')) throw error;
    }
    return;
  }
  if (opening !== wait) return;
  cancelOpening();
  // A dialog can hold the old song's score, drafts, or edit request.
  if (!document.querySelector('dialog[open]')) return use(result);
}
async function switchProject(id) {
  cancelPending();
  const wait = files.prepare(id,reader.read);
  return wait ? finishOpening(wait, () => showProject(id)) : showProject(id);
}
function showProject(id) {
  el('tracks').value = projectId;
  const saved = files.open(id, !!slots.get(id).savedName);
  if (!leaveSession()) return;
  const browse = (audio.playing || audio.pending) && !!slots.get(id).demo;
  load(id, saved, browse);
  if (browse && !audio.playing) {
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
  const change = switchProject(event.target.value);
  event.target.blur();
  return change;
});
el('commands').addEventListener('click', (event) => {
  if (event.target.closest('button')) el('commands').hidePopover();
});
click('help', () => el('shortcuts').showModal());
click('syntax', () => {
  toneEditor.close();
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
  if (event.key === 'Escape') {
    if (opening) event.preventDefault();
    return cancelPending();
  }
  const slider = event.target.matches?.('#level, #balance, #soundFrom, #soundTo');
  const editing = !slider && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName);
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    const command =
      event.target.id === 'ask' && key === 'enter'
        ? 'request'
        : editing
          ? null
          : event.shiftKey
            ? key === 'z' ? 'redo' : null
            : {n: 'new', s: 'saveProject', o: 'open', z: 'undo', y:'redo'}[key];
    if (typeof command === 'string') {
      event.preventDefault();
      el(command).click();
    }
    return;
  }
  if (editing || (slider && (key === 'home' || key === 'end')) || el('commands').matches(':popover-open'))
    return;
  const actions = {
    1: 'a',
    2: 'b',
    3: 'c',
    f: 'difference',
    r: 'pickBars',
    t: 'toneToggle',
    s: 'solo',
    l: 'loop',
    p: 'play',
    y: 'follow',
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

addEventListener('pagehide', event => {
  cancelPending();
  reader.cancel();
  writing?.abort();
  dj.stop();
  cancelRequest();
  audio.pause();
  audio.stopPreview();
  // A cached page keeps its pending WAV block when the browser freezes it.
  if (!event.persisted) audio.worker?.terminate();
});
addEventListener('beforeunload', (event) => {
  if (!files?.busy && !writing && !savingFile && !request?.waiting) return;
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
  let issue;
  for (const id of new Set([projects.initial, demos[0].published])) {
    await files.prepare(id,reader.read);
    let saved;
    try {
      saved = files.open(id, !!slots.get(id).savedName);
    } catch (error) {
      issue = error;
      continue;
    }
    load(id, saved);
    break;
  }
  if (projectId === undefined) open(starter);
  if (issue) report(issue);
  document.body.inert = false;
  new ResizeObserver(labels).observe(el('lanes'));
  addEventListener('resize', () => (audio.loop ? showSelection() : showPosition()));
  frame();
}
openWorkspace().catch(report);

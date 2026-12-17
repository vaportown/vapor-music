// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


import {recordingHarmony, withRecordingHarmony} from '../audio/media-harmony.mjs';
import {maxBytes, recordingFrameLimit} from '../samples/wav.mjs';
import {makeWorker} from './transport.mjs';
import {recordingWave} from './recording-wave.mjs';
import {lanes} from '../track/catalog.mjs';

const decimal = n => String(Number(n.toFixed(6)));
const interruptedMessage = 'Preview interrupted. Choose Listen to try again.';
const progress = {decode:'Reading audio…', preview:'Preparing preview…', notes:'Finding notes…',
  split:'Separating sustained sounds and percussion…', wav:'Preparing WAV…'};
const get = name => document.getElementById('rec' + name);
const write = (name, message) => { get(name).textContent = message; };

function instruction(text) {
  if (text.startsWith('Skipped the score.')) return 'Use a shorter passage for a new project.';
  return text.replaceAll('--bpm', 'BPM').replaceAll('--grid', 'grid')
    .replace(/choose a matching --kind.*/, 'choose a different part, or split the layers.');
}

export function installRecording({audio, download, open, bind}) {
  const dialog = document.getElementById('recording');
  const [from, to, source, kind, bpm, steps, timing] = ['From','To','Source','Kind','Bpm','Grid','Timing'].map(get);
  let target, worker, recording, split, take, planned, pending, preview, device, serial = 0;
  const {redraw, endDrag} = recordingWave(get('Wave'), get('Notes'), () => ({recording,range:range(),take}), setRange);
  const clear = () => {
    take = planned = null;
    get('Result').hidden = true;
    write('Error','');
    redraw();
  };

  function range() {
    if (!recording) return;
    const a = from.valueAsNumber, b = to.valueAsNumber, {rate,frames} = recording;
    const start = Math.round(a * rate), end = Math.round(b * rate);
    if (a >= 0 && start < end && end <= frames) return {from:start / rate, to:end / rate};
  }

  function setRange(start, end) {
    from.value = decimal(start);
    to.value = decimal(end);
    changedRange();
  }

  function validBpm() {
    if (bpm.validity.valid) return true;
    fail('Choose 20 to 300 BPM or clear the field to estimate the tempo.');
    return false;
  }

  function fit() {
    const {seconds} = recording;
    // The recorded clip maps beats into the score at the destination tempo.
    const tempo = bpm.validity.valid && bpm.value ? bpm.valueAsNumber : target.bpm;
    const duration = target.duration * target.bpm / tempo;
    const start = Math.max(0, Math.min(from.valueAsNumber || 0, seconds - duration));
    setRange(start, Math.min(seconds, start + duration));
  }

  function changedRange() {
    stop();
    clear();
    const span = range();
    const {rate} = recording;
    const max = recordingFrameLimit(rate);
    const valid = !!span && Math.round((span.to - span.from) * rate) <= max;
    const ready = valid && split && split.from === span.from && split.to === span.to;
    if (!ready) source.value = 'original';
    for (const option of [...source.options].slice(1)) option.disabled = !ready;
    get('Split').disabled = !!ready || !valid;
    for (const name of ['Find','Play','Wav']) get(name).disabled = !valid;
    if (!span) return write('Info','Choose a start and a later end within the recording.');
    if (!valid) return write('Info','Shorten the range to ' + Math.floor(max / rate) + ' s or less.');
    const duration = span.to - span.from;
    const listen = duration > 30 ? 'Listen pauses the project and previews the first 30 s.' : 'Listen pauses the project.';
    write('Info',duration.toFixed(3) + ' s · ' + (ready ? 'Both layers ready. ' : '') + listen);
  }

  function fail(message) {
    write('Error',instruction(message));
    get('Error').scrollIntoView({block:'nearest'});
  }

  let returnFocus;
  function busy(job) {
    const tools = get('Tools'), cancel = get('Cancel');
    const restore = !job && dialog.open && document.activeElement === cancel && returnFocus;
    // A captured pointer can move through a disabled fieldset and change the range.
    if (job) endDrag();
    returnFocus = job && tools.contains(document.activeElement) ? document.activeElement : null;
    pending = job;
    get('Progress').hidden = !job;
    tools.disabled = !!job;
    write('Status',job ? progress[job.action] : '');
    if (job) {
      if (returnFocus) cancel.focus({preventScroll:true});
      get('Progress').scrollIntoView({block:'nearest'});
    } else if (restore) restore.focus({preventScroll:true});
  }

  function cancel() {
    if (pending) worker?.postMessage({type:'recording', action:'cancel', id:pending.id});
    if (pending?.action === 'decode') release();
    if (pending?.action === 'preview') stop();
    busy(null);
  }

  async function send(action, extra) {
    if (pending || !worker) return;
    write('Error','');
    stop();
    const job = {id:++serial, action};
    busy(job);
    try {
      if (action === 'preview') {
        // Keep the project playing until the device and the recording are ready.
        const ready = audio.resume();
        device = audio.ctx;
        device.addEventListener('statechange', interrupted);
        await ready;
        if (pending !== job || !dialog.open) return;
      }
      worker.postMessage({type:'recording',...job,source:source.value,...range(),...extra});
    } catch (err) {
      if (pending !== job || !dialog.open) return;
      busy(null);
      stop();
      fail(err.message);
    }
  }

  function release() {
    stop();
    endDrag();
    worker?.terminate();
    worker = recording = split = null;
    busy(null);
    clear();
    get('Harmony').open = false;
    get('Key').value = get('Chords').value = '';
    get('Intro').hidden = false;
    get('Tools').hidden = true;
    write('Name','or drop a file here');
    get('Name').title = '';
  }

  function choose(file) {
    if (!file) return;
    release();
    if (file.size > maxBytes) return fail('Choose a WAV file up to 256 MiB.');
    try {
      const next = worker = makeWorker();
      next.onmessage = ({data}) => {
        if (next !== worker || !dialog.open || !pending || data.id !== pending.id) return;
        const {action} = pending;
        busy(null);
        try {
          if (data.error) throw new Error(data.error);
          receive(action,data);
        } catch (error) {
          stop();
          fail(error.message);
        }
      };
      next.onerror = event => {
        event.preventDefault();
        if (worker !== next) return;
        release();
        fail('Reading stopped. Choose the WAV to try again.');
      };
      get('Name').title = file.name;
      write('Name',file.name);
      send('decode',{file});
    } catch (error) {
      fail(error.message);
    }
  }

  function receive(action,data) {
    if (action === 'decode') {
      const {rate, frames, stereo, overview} = data;
      recording = {rate, frames, overview, seconds:frames/rate};
      get('Tools').hidden = false;
      get('Intro').hidden = true;
      from.max = to.max = decimal(recording.seconds);
      from.value = '0';
      write('Length', [recording.seconds.toFixed(3)+' s',rate/1000+' kHz',stereo?'Stereo':'Mono','Drag to select'].join(' · '));
      fit();
    } else if (action === 'notes') {
      showTake(data.take);
    } else if (action === 'preview') {
      play(data);
    } else if (action === 'wav') {
      download(data.bytes,source.selectedOptions[0].textContent+'.wav');
    } else if (action === 'split') {
      const focus = document.activeElement === get('Split');
      split = range();
      changedRange();
      source.value = kind.value === 'drums' ? 'percussive' : 'harmonic';
      if (focus) source.focus();
    }
  }

  function interrupted(event) {
    if (event.currentTarget !== device || device.state === 'running') return;
    if (pending?.action === 'preview') cancel();
    else stop();
    fail(interruptedMessage);
  }

  function stop() {
    device?.removeEventListener('statechange', interrupted);
    device = null;
    if (!preview) return;
    const {src, gain, tick} = preview;
    preview = null;
    cancelAnimationFrame(tick);
    src.onended = null;
    if (src.context.state === 'running') {
      const at = src.context.currentTime;
      if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(at);
      else gain.gain.cancelScheduledValues(at);
      gain.gain.linearRampToValueAtTime(0,at+.006);
      src.stop(at+.008);
    } else {
      src.stop();
      gain.disconnect();
    }
    get('Cursor').hidden = true;
    write('Play','Listen');
    get('Play').setAttribute('aria-pressed','false');
  }

  function play({rate,channels,peak}) {
    const {ctx} = audio;
    if (ctx !== device || ctx.state !== 'running') throw new Error(interruptedMessage);
    const buffer = ctx.createBuffer(channels.length,channels[0].length,rate);
    channels.forEach((samples,i) => buffer.copyToChannel(samples,i));
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.connect(gain).connect(ctx.destination);
    const at = ctx.currentTime, end = at + buffer.duration;
    const ramp = Math.min(.006, buffer.duration/2);
    const level = Math.min(.9,.9/peak);
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(level,at+ramp);
    gain.gain.setValueAtTime(level,end-ramp);
    gain.gain.linearRampToValueAtTime(0,end);
    const begin = range().from;
    const cursor = get('Cursor');
    function move() {
      if (preview?.src !== src) return;
      cursor.style.left = Math.min(100,100 * (begin + ctx.currentTime - at) / recording.seconds) + '%';
      preview.tick = requestAnimationFrame(move);
    }
    src.start(at);
    src.onended = () => { if (preview?.src === src) stop(); };
    preview = {src,gain};
    audio.pause();
    audio.stopPreview();
    cursor.hidden = false;
    move();
    get('Play').setAttribute('aria-pressed','true');
    write('Play','Stop');
  }

  function showTake(result) {
    take = result;
    const {tempo, notes, warnings, score} = result;
    const label = n => n.lane ? lanes[n.lane].name : n.name;
    const labels = notes.slice(0,7).map(label).join(' ') + (notes.length > 7 ? ' …' : '');
    write('Summary',notes.length+' '+(notes.length === 1 ? 'note' : 'notes')+' · '+tempo.bpm+' BPM · '+labels);
    const detail = warnings.map(instruction);
    try {
      planned = target.plan(result,timing.value);
      detail.unshift('B has ' + planned.count + (planned.count === 1 ? ' written attack' : ' written attacks') +
        ' in ' + target.label + ' at ' + target.bpm + ' BPM.',...planned.warnings);
    } catch (error) {
      planned = null;
      detail.unshift(error.message);
    }
    write('Detail',detail.join(' '));
    get('Try').disabled = !planned;
    get('New').disabled = !score;
    get('Harmony').hidden = !score;
    get('Result').hidden = false;
    redraw();
    get('Result').scrollIntoView({block:'nearest'});
  }

  get('Choose').onclick = () => get('Input').click();
  get('Input').onchange = event => {
    choose(event.target.files[0]);
    event.target.value = '';
  };
  dialog.ondragover = event => {
    event.preventDefault();
    dialog.classList.add('dragging');
  };
  dialog.ondragleave = event => {
    if (!dialog.contains(event.relatedTarget)) dialog.classList.remove('dragging');
  };
  dialog.ondrop = event => {
    event.preventDefault();
    dialog.classList.remove('dragging');
    const {files} = event.dataTransfer;
    if (files.length !== 1) return fail('Drop one WAV file.');
    choose(files[0]);
  };
  get('All').onclick = () => setRange(0,recording.seconds);
  get('Fit').onclick = () => { if (validBpm()) fit(); };
  from.oninput = to.oninput = changedRange;
  get('Split').onclick = () => {
    // The worker frees both layers before computing the next pair, even on cancellation.
    split = null;
    send('split');
  };
  get('Cancel').onclick = cancel;
  get('Play').onclick = () => preview ? stop() : send('preview');
  for (const input of [kind,bpm,steps,timing]) input.oninput = clear;
  source.onchange = () => {
    stop();
    clear();
    if (source.value === 'percussive') kind.value = 'drums';
    else if (source.value === 'harmonic' && kind.value === 'drums') kind.value = 'melody';
  };
  get('Find').onclick = () => {
    clear();
    if (!validBpm()) return;
    send('notes',{options:{kind:kind.value,bpm:bpm.value ? bpm.valueAsNumber : undefined, grid:+steps.value,
      meter:target.meter,timing:timing.value}});
  };
  get('Wav').onclick = () => send('wav');
  get('Midi').onclick = () => download(take.midi,'Recording.mid');
  get('Key').oninput = get('Chords').oninput = () => write('Error','');
  get('CopyChords').onclick = () => {
    try {
      const {key, chords} = recordingHarmony(target.harmony());
      get('Key').value = key;
      get('Chords').value = chords ?? '';
      write('Error','');
      get('Chords').focus();
    } catch (error) { fail(error.message); }
  };
  get('New').onclick = () => {
    let harmony;
    try {
      harmony = recordingHarmony({key:get('Key').value || undefined, chords:get('Chords').value || undefined});
    } catch (error) {
      get('Harmony').open = true;
      return fail(error.message);
    }
    try {
      write('Error','');
      if (open(withRecordingHarmony(take.score, harmony))) dialog.close();
    } catch (error) { fail(error.message); }
  };
  get('Try').onclick = () => {
    try {
      if (planned.apply()) dialog.close();
    } catch (error) { fail(error.message); }
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    release();
    target = null;
    dialog.classList.remove('dragging');
  };
  window.addEventListener('pagehide', () => {
    if (dialog.open) dialog.close();
    release();
  });
  return () => {
    release();
    target = bind();
    source.value = 'original';
    bpm.value = target.bpm;
    kind.value = target.kind;
    steps.value = '4';
    timing.value = 'played';
    write('Part',target.label + ' · ' + target.meter.join('/') + ' · ' + target.bpm + ' BPM');
    get('Fit').title = 'Select ' + target.label + ' at the recording BPM. Auto fits at ' + target.bpm + ' BPM.';
    dialog.showModal();
  };
}

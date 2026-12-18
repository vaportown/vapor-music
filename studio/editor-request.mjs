// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {maxVoices, requestIssue, withAccompaniment, withVoices} from './project.mjs';
import {withSound} from './sound-take.mjs';
import {lanes} from '../track/catalog.mjs';
import {selectedClip} from './core.mjs';

const el = id => document.getElementById(id);

const partName = row => row.part + (row.lane ? '.' + row.lane : '');

// Offer the other players, including resting melodic parts. For a kit,
// list its sounding lanes first and make the rest available under More.
function voicePicker(p, scope, update) {
  const box = el('voices'), choices = [];
  const more = document.createElement('details');
  const title = document.createElement('summary');
  title.textContent = 'Other drum lanes';
  const quiet = document.createElement('div');
  more.append(title,quiet);
  box.replaceChildren();
  for (const part of p.parts) {
    if (part.hidden) continue;
    for (const lane of part.kind === 'kit' ? Object.keys(lanes) : [undefined]) {
      if (scope.part === part.id && scope.lane === lane) continue;
      const row = {part:part.id,...(lane && {lane})};
      const clip = selectedClip(p,{...scope,...row,lane});
      const silent = lane && /^[.,_]+$/.test(clip);
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.value = partName(row);
      const text = document.createElement('span');
      text.textContent = part.id + ' · ' + (lane ? lanes[lane].name : part.name);
      label.append(check,text);
      label.title = clip;
      (silent ? quiet : box).append(label);
      choices.push({row,check});
    }
  }
  if (quiet.childElementCount) box.append(more);
  const disclosure = el('arrange');
  disclosure.hidden = !choices.length;
  disclosure.open = false;
  box.onchange = update;
  return () => {
    const voices = choices.filter(v=>v.check.checked).map(v=>v.row);
    for (const {check} of choices) check.disabled = !check.checked && voices.length >= maxVoices - 1;
    return voices;
  };
}

// The JSON in the review is the file we give to the client. The checkbox
// belongs to this request only, even in a longer conversation.
export function reviewRequest(candidate, performance, {native, installed, followUp = false}) {
  const initial = candidate.brief, label = candidate.label;
  const picked = voicePicker(performance,candidate.scope,preview);
  const scene = performance.sections[candidate.scope.section];
  const canChooseParts = !el('arrange').hidden;
  const sound = el('askSound');
  sound.checked = false;
  sound.disabled = candidate.scope.start !== scene.startBar || candidate.scope.end !== scene.startBar + scene.bars;
  el('soundLabel').textContent = initial.example.lane ? 'Sound only · entire kit' : 'Sound only · this instrument';
  let withParts;
  const input = el('nextText');
  const checkbox = el('withParts');
  const next = el('placeRequest');
  const data = el('payload');
  function preview() {
    if (checkbox.checked) withParts ??= withAccompaniment(performance, candidate.scope, initial);
    const instruction = followUp ? input.value : initial.instruction;
    const tone = sound.checked && !sound.disabled;
    const voices = tone ? [] : picked();
    el('arrange').hidden = tone || !canChooseParts;
    const base = checkbox.checked ? withParts : initial;
    const ready = tone ? withSound(performance,base) : voices.length ? withVoices(performance,base,voices) : base;
    el('soundHelp').textContent = sound.disabled
      ? 'Select a scene name above the ruler to request its sound.'
      : tone ? 'The agent sees the scene settings and can propose up to eight controls. The notes stay fixed.' : '';
    const brief = candidate.brief = {...ready,instruction};
    candidate.label = label + (tone ? ' · Sound' : voices.length ? ' + ' + voices.map(partName).join(', ') : '');
    el('summary').textContent = (native ? candidate.client + ' · ' : '') + 'A · ' + (tone ? candidate.label : label);
    el('arrangeTitle').textContent = voices.length ? 'Edit ' + (voices.length+1) + ' parts' : 'Edit more parts';
    const rowsToEdit = [brief.example,...(brief.example.voices ?? [])];
    el('reviewClip').textContent = voices.length
      ? rowsToEdit.map(r=>partName(r) + '  ' + r.clip).join('\n') : brief.example.clip;
    const other = el('otherParts');
    other.hidden = !checkbox.checked;
    const rows = brief.accompaniment?.map(p => p.part + (p.lane ? '.' + p.lane : ''));
    other.textContent = rows?.length ? 'Read only · ' + rows.join(', ') : 'The other parts rest in this selection.';
    data.value = JSON.stringify(brief, null, 2);
    const issue = requestIssue(brief,data.value);
    const tooLarge = !!issue;
    const incomplete = !instruction.trim() || instruction.length > 2000;
    next.disabled = incomplete || tooLarge;
    el('launch').disabled = !installed || tooLarge;
    el('copyBrief').disabled = el('import').disabled = tooLarge;
    el('copyStatus').textContent = '';
    el('briefError').textContent = issue;
  }
  el('briefTitle').textContent = followUp ? 'New request' : 'Review edit';
  el('instruction').textContent = initial.instruction;
  el('instruction').hidden = followUp;
  el('nextInstruction').hidden = el('nextDisclosure').hidden = next.hidden = !followUp;
  el('manual').hidden = el('copyBrief').hidden = followUp;
  el('manual').open = !installed && !followUp;
  el('requestData').open = false;
  el('launch').hidden = !native || followUp;
  el('launch').textContent = 'Start ' + candidate.client;
  el('disclosure').hidden = !installed || followUp;
  el('install').hidden = !native || installed || followUp;
  el('manualHelp').hidden = !!native || followUp;
  el('reply').value = '';
  input.value = '';
  checkbox.checked = false;
  input.oninput = checkbox.onchange = sound.onchange = preview;
  preview();
  el('brief').showModal();
  el('brief').scrollTop = el('reviewBody').scrollTop = el('reviewClip').scrollTop = 0;
  if (followUp) input.focus();
}

// A reply may be in flight as the person shares the next selection. Switch
// only after the local file is complete. Retain the PTY, the score timeline,
// and any proposals already in B. Each new request has a fresh identity.
export async function moveRequest(job, candidate, save, active) {
  if (job.changing || job.waiting) throw new Error('Finish the waiting take before changing requests.');
  const {brief,base,scope,label} = candidate;
  if (!brief.instruction.trim() || brief.instruction.length > 2000)
    throw new RangeError('Describe the edit in 1 to 2,000 characters.');
  const raw = JSON.stringify(brief,null,2);
  const issue = requestIssue(brief,raw);
  if (issue) throw new RangeError(issue);
  if (!active()) throw new Error('The selection changed. Review it again.');
  const change = Promise.resolve().then(async () => {
    const file = await save(job.id,raw);
    if (!active()) throw new Error('The session or selection changed. Review it again.');
    if (typeof file !== 'string' || !/^request-[1-9][0-9]*\.json$/.test(file))
      throw new Error('Could not add the selection. Retry or start a new session.');
    Object.assign(job,{brief,base,scope,label,tag:Symbol()});
    return file;
  });
  job.changing = change;
  try { return await change; }
  finally { delete job.changing; }
}

export async function waitForRequest(job) {
  if (job.changing) {
    // A failed write leaves replies to the previous request valid.
    try { await job.changing; } catch {}
  }
}

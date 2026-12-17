// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {studies} from '../examples/studies.mjs';

// A listening jump leaves the selected bars, draft, and active take alone.
// Scene buttons follow the current edit. The text describes the published A.
export function listeningGuide(el, hear) {
  const panel = el('lesson');
  const toggle = el('lessonToggle');
  const choice = el('lessonScene');
  const copy = el('lessonCopy');
  const text = el('lessonText');
  const topics = Array.from(panel.querySelectorAll('[data-topic]'));
  let topic = 'writing', song, scenes, modified, open = false;

  function show(value) {
    open = value && !!song;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }

  function paint() {
    for (const button of topics)
      button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
    const study = studies[song.source.style];
    if (topic === 'sources') {
      // A desktop session never opens a remote site on the listener's behalf.
      text.replaceChildren(...study.sources.map(({title, url}) => {
        const row = document.createElement('p');
        const source = document.createElement('span');
        source.textContent = url;
        row.append(title, ' ', source);
        return row;
      }));
    } else text.textContent = study[topic];
    text.scrollTop = 0;
  }

  for (const button of topics) button.onclick = () => {
    topic = button.dataset.topic;
    paint();
  };
  toggle.onclick = () => show(!open);
  el('lessonClose').onclick = () => {
    show(false);
    toggle.focus();
  };
  panel.onkeydown = event => {
    if (event.key === 'Escape' && event.target !== choice) el('lessonClose').click();
  };
  el('lessonHear').onclick = () => hear(scenes[choice.selectedIndex].start);
  copy.onclick = async () => {
    const current = song;
    const {writing, sound, tryIt, sources} = studies[song.source.style];
    const notes = [song.title + ' · ' + song.style, writing, sound, tryIt, song.production,
      ...sources.map(source => source.title + '\n' + source.url)].join('\n\n');
    try {
      await navigator.clipboard.writeText(notes);
      if (song === current) copy.textContent = 'Copied';
    } catch {
      if (song === current) {
        text.textContent = notes;
        window.getSelection().selectAllChildren(text);
        copy.textContent = 'Use Copy';
      }
    }
  };

  return (reference, sections, edited) => {
    if (song === reference && scenes === sections && modified === edited) return;
    const changed = song !== reference;
    song = reference;
    scenes = sections;
    modified = edited;
    if (!song) return show(false);
    el('lessonTitle').textContent = song.title + (edited ? ' · Original' : '');
    const index = changed ? song.section : choice.selectedIndex;
    choice.replaceChildren(...scenes.map(s => new Option((s.startBar + 1) + ' · ' + s.name)));
    choice.selectedIndex = scenes[index] ? index : 0;
    if (changed || edited) copy.textContent = 'Copy notes';
    paint();
  };
}

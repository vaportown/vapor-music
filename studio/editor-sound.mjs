// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {applyRoom, applySound, rooms, sceneSound} from './sound.mjs';
import {applyBus, mixControls} from './buses.mjs';
import {barLabel} from './decisions.mjs';

const el = id => document.getElementById(id);
const title = id => id[0].toUpperCase() + id.slice(1);

export function installSound(changeAllTakes, repaint, showClip, report, listen) {
  const button = el('toneToggle'), panel = el('tonePanel'), menu = el('soundWord');
  const room = el('roomPreset'), sweep = el('sweep'), inherit = el('inheritSound');
  const from = el('soundFrom'), to = el('soundTo');
  const sceneButton = el('soundScene'), mixButton = el('soundMix'), clock = el('echoTime');
  const selected = {scene:'rev', mix:'space.decay'};
  let target, gesture, timer, mode = 'scene';

  function visibility(open) {
    if (open) showClip(false);
    else {
      cancel();
      target = null;
      mode = 'scene';
    }
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    el('inspector').classList.toggle('shaping',open);
  }

  button.onclick = () => {
    visibility(panel.hidden);
    repaint();
    if (!panel.hidden) from.focus();
  };

  function paint(input, initial = false) {
    const {valueAsNumber:n, min, max} = input;
    const percent = x => (x - Number(min)) / (Number(max) - Number(min)) * 100 + '%';
    input.style.setProperty('--from',percent(Math.max(Number(min),Math.min(0,n))));
    input.style.setProperty('--to',percent(Math.max(0,n)));
    const {word,unit,override,vowels} = target.control;
    let label = unit ? n + ' ' + unit : String(n);
    if (word === 'space.decay') label = (n / 10).toFixed(1) + ' s';
    if (word === 'echo.ping' && n === 1) label = 'Same side';
    if (word === 'master.recover' && initial && !override) label = 'Auto';
    const output = el(input.id+'Value');
    output.toggleAttribute('data-vowel', !!vowels);
    let spoken = label;
    if (vowels) {
      const position = n * (vowels.length - 1) / 100;
      const a = vowels[Math.floor(position)], b = vowels[Math.ceil(position)];
      label += ' · ' + (a === b ? a : a + '→' + b);
      spoken = n + ' percent, ' + (a === b ? a : a + ' toward ' + b);
    }
    input.setAttribute('aria-valuetext',spoken);
    output.textContent = label;
  }
  function ramp(on) {
    el('endFader').hidden = !on;
    sweep.setAttribute('aria-pressed',String(on));
    const {unit} = target.control;
    const label = unit === 'ms' || unit === 's' ? 'Time' : unit === 'Hz' ? 'Cut' : unit === 'st' ? 'Pitch' : 'Level';
    el('amountLabel').textContent = on || target.control.vowels ? 'Start' : label;
    from.setAttribute('aria-label', target.control.label + (on ? ' start' : ''));
    to.setAttribute('aria-label', target.control.label + ' end');
  }
  function display() {
    const knob = target.control = target.controls.find(k => k.word === menu.value);
    selected[mode] = knob.word;
    if (knob.bus) el('soundSpan').textContent = knob.group + ' · all takes';
    el('echoClock').hidden = !knob.choices;
    el('movement').hidden = !!knob.choices;
    inherit.title = mode === 'scene' ? 'Use the part setting in this scene' : 'Restore this mix setting to its default';
    sweep.hidden = !knob.sweep;
    inherit.disabled = !knob.override;
    if (knob.choices) {
      clock.replaceChildren(...knob.choices.map(([v,name]) => new Option(name,v)));
      if (!knob.choices.some(([v]) => v === knob.start)) {
        const custom = new Option('Score · ' + knob.start,knob.start);
        custom.disabled = true;
        clock.prepend(custom);
      }
      clock.value = knob.start;
      return;
    }
    for (const input of [from,to]) {
      input.min = knob.min;
      input.max = knob.max;
      input.value = input === from ? knob.start : knob.end ?? knob.start;
      paint(input,true);
    }
    ramp(knob.sweep && knob.start !== knob.end);
  }
  function show(p, {part, section, crossed}) {
    button.disabled = crossed;
    if (crossed) visibility(false);
    if (panel.hidden || (p === target?.p && part === target.part && section === target.section)) return;
    cancel();
    const sound = sceneSound(p,{part,section});
    target = {p,part,section,sound};
    room.replaceChildren(...rooms.map(id => new Option(title(id),id)));
    if (sound.custom) {
      const option = new Option(title(sound.room),'');
      option.disabled = true;
      room.prepend(option);
    }
    room.value = sound.custom ? '' : sound.room;
    el('roomScope').textContent = sound.custom ? 'Custom · whole mix' : 'All parts and takes';
    choose(mode);
  }
  function choose(next) {
    const {p,section,sound} = target;
    const scene = p.sections[section], mix = next === 'mix';
    mode = next;
    sceneButton.setAttribute('aria-pressed',String(!mix));
    mixButton.setAttribute('aria-pressed',String(mix));
    if (!mix) el('soundSpan').textContent = barLabel({start:scene.startBar,end:scene.startBar+scene.bars});
    target.controls = mix ? mixControls(p.track,scene.tempo) : sound.controls;
    menu.replaceChildren();
    for (const {group,word,label} of target.controls) {
      if (menu.lastChild?.label !== group) {
        const category = document.createElement('optgroup');
        category.label = group;
        menu.append(category);
      }
      menu.lastChild.append(new Option(label,word));
    }
    if (target.controls.some(k => k.word === selected[mode])) menu.value = selected[mode];
    display();
  }
  function apply(edit) {
    if (!target) return;
    const {p,part,section} = target;
    report('');
    try {
      changeAllTakes(edit);
    } catch (error) {
      target = null;
      show(p,{part,section});
      report(error);
    }
  }
  function edit(values) {
    const {section,part,control} = target;
    return control.bus
      ? text => applyBus(text,control.word,values === null ? null : values[0])
      : text => applySound(text,{section,part},control.word,values);
  }
  function movement() {
    const values = [from.valueAsNumber];
    if (!el('endFader').hidden && from.value !== to.value) values.push(to.valueAsNumber);
    return edit(values);
  }
  const commit = () => apply(movement());

  mixButton.onclick = () => choose('mix');
  sceneButton.onclick = () => choose('scene');
  menu.onchange = display;
  clock.onchange = () => apply(edit([clock.value]));
  inherit.onclick = () => apply(edit(null));
  sweep.onclick = () => {
    const on = el('endFader').hidden;
    ramp(on);
    if (on) to.focus();
    else if (target.control.start !== target.control.end) commit();
  };
  room.onchange = () => {
    const name = room.value;
    apply(text => applyRoom(text,name));
  };

  // One pointer drag or held arrow key commits one revision. A reply can
  // arrive while the pointer is down. Never retarget a drag to another take.
  function begin(input, keyboard) {
    gesture = {input, target, control:target.control, keyboard, dirty:false};
  }
  function current(input) {
    return gesture?.input === input && gesture.target === target && gesture.control === target?.control;
  }
  // Rebuilding a bore or a reverb takes more time than a gain change.
  // Wait for a pause in the drag and stage only its latest value.
  function preview(input) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!current(input)) return;
      try {
        listen(movement());
      } catch (error) {
        listen(null);
        report(error);
      }
    }, 110);
  }
  function cancel() {
    clearTimeout(timer);
    if (!gesture) return;
    gesture.target = null;
    listen(null);
  }
  function finish(input, save) {
    clearTimeout(timer);
    const changed = save && current(input) && gesture.dirty;
    gesture = null;
    try {
      if (!target) return;
      if (changed) commit();
      else display();
    } finally {
      listen(null);
    }
  }
  function interrupt() {
    if (!gesture?.target) return;
    cancel();
    if (target) display();
  }
  window.addEventListener('blur',interrupt);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interrupt();
  });
  for (const input of [from,to]) {
    const move = key => /^(Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down))$/.test(key);
    input.onpointerdown = () => begin(input,false);
    input.onkeydown = e => {
      if (move(e.key) && !e.repeat) begin(input,true);
    };
    input.oninput = () => {
      if (gesture && !current(input)) {
        if (target) display();
        return;
      }
      if (gesture) {
        gesture.dirty = true;
        preview(input);
      }
      paint(input);
    };
    input.onchange = () => {
      if (!target) return;
      if (!gesture) commit();
      else if (!gesture.keyboard) {
        // A window switch can dispatch change before blur. Wait for the
        // pointer release as well, whichever event arrives first.
        if (gesture.released) finish(input,true);
        else gesture.changed = true;
      }
    };
    input.onkeyup = e => {
      if (gesture?.keyboard && move(e.key)) finish(input,true);
    };
    input.onpointerup = () => {
      // Returning exactly to the starting value need not fire change.
      const ended = gesture;
      if (!ended || ended.keyboard) return;
      ended.released = true;
      setTimeout(() => {
        if (gesture === ended) finish(input,ended.changed);
      }, 0);
    };
    input.onpointercancel = () => finish(input,false);
    input.onblur = () => {
      if (gesture?.input !== input) return;
      if (gesture.keyboard && document.hasFocus()) finish(input,true);
      else interrupt();
    };
  }
  panel.onkeydown = e => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (gesture) interrupt();
    else {
      visibility(false);
      button.focus();
      repaint();
    }
  };
  return {show,close:() => visibility(false)};
}

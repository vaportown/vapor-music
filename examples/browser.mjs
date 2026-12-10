// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {createScore} from 'vapor-music/score';
import {createInstrument} from 'vapor-music/sound';
import {handwritten} from './handwritten.mjs';

const seedInput = document.querySelector('#seed');
const status = document.querySelector('#status');
const generated = document.querySelector('#generated'), written = document.querySelector('#written');
const stop = document.querySelector('#stop');
let playing;

function finish(run, message) {
  if (playing !== run) return;
  playing = undefined;
  clearTimeout(run.timer);
  run.sound?.close();
  void run.context.close();
  generated.disabled = written.disabled = false;
  stop.disabled = true;
  status.value = message;
}
async function play(makeBars) {
  if (playing) return;
  const run = {context: new AudioContext()};
  playing = run;
  generated.disabled = written.disabled = true;
  stop.disabled = false;
  status.value = 'Preparing instruments…';
  try {
    await run.context.resume();
    if (playing !== run) return;
    const bars = makeBars();
    run.sound = createInstrument(run.context);
    await run.sound.prepare(bars);
    if (playing !== run) return;
    let when = run.context.currentTime + .08;
    for (const bar of bars) {
      run.sound.bar(bar, when);
      when += bar.beats * 60 / bar.qpm;
    }
    status.value = 'Playing ' + bars[0].title;
    run.timer = setTimeout(() => finish(run, 'Finished'), 1000 * (when - run.context.currentTime + 2.3));
  } catch (error) { finish(run, error.message); }
}
generated.onclick = () => play(() => {
  const score = createScore({seed: seedInput.valueAsNumber});
  return [...score.nextPair(), ...score.nextPair()];
});
written.onclick = () => play(handwritten);
stop.onclick = () => finish(playing, 'Stopped');

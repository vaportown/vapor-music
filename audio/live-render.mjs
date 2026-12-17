// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {performanceFor} from '../check.mjs';
import {noteCache} from './mixer.mjs';
import {rate} from './live-clock.mjs';
import {loopStream} from './live-loop.mjs';

// One worker owns one candidate. Validate off the UI thread and
// publish only the clock. The score stays private to the host page.
export function liveRenderer(post, defer) {
  let song, text, loop, id;
  const read = loopStream(post, {cache:noteCache(48), defer, compile:score=>{
    if (!song || score !== text) throw new Error('Prepare the score before playback.');
    return song;
  }});
  return message=>{
    if (message.type!=='prepare') {
      // The single-deck clock addresses its only stream implicitly.
      // Studio also uses this reader, with an explicit id on every port.
      if (message.type==='load') id=message.id;
      read(message.type==='load' ? {...message,loop} : {id,...message});
      return;
    }
    try {
      text = message.text;
      song = performanceFor(text);
      const seconds = Math.round(song.seconds * rate) / rate;
      loop = message.loop ? [0,seconds] : undefined;
      const starts = [];
      for (const s of song.sections) {
        for (let i=0; i<s.bars; i++)
          starts.push(Math.round((s.start + (s.end-s.start) * i / s.bars) * rate) / rate);
      }
      post({type:'prepared', starts, seconds});
    } catch (error) {
      song = undefined;
      post({type:'invalid',message:error.message});
    }
  };
}

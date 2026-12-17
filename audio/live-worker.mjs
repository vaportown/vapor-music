// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {liveRenderer} from './live-render.mjs';

// Yield after each slice so a stop can interrupt a long room warm-up.
const turns = [];
const channel = new MessageChannel();
channel.port1.onmessage = () => turns.shift()();
const receive = liveRenderer((data,transfer)=>self.postMessage(data,transfer ?? []), next=>{
  turns.push(next);
  channel.port2.postMessage(null);
});
self.onmessage = event=>receive(event.data);

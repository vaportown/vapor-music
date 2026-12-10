// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The browser worker: all rendering happens here, off the main thread.
import {createStream} from './stream.mjs';
const stream = createStream((message, transfer) => self.postMessage(message, transfer ?? []));
self.onmessage = event => stream.handle(event.data);

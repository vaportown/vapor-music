// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {loadTinyStoriesAssets, verifyTinyStoriesAssets} from '../painter/tiny-assets.mjs';
import {createConductor} from './conductor.mjs';
import {rehearsePhrase} from './phrase-dialogue.mjs';

let loading;
self.onmessage = async ({data}) => {
  try {
    loading ??= (data.assets
      ? verifyTinyStoriesAssets(data.assets.model, data.assets.tokenizer)
      : loadTinyStoriesAssets(data.baseURL)).then(assets => createConductor(...assets))
      .catch(error => { loading = undefined; throw error; });
    const conduct = await loading;
    if (data.type === 'load') return self.postMessage({type: 'ready'});
    if (data.type === 'title')
      return self.postMessage({type: 'title', id: data.id, slot: conduct.title(data.cue)});
    const start = performance.now();
    const alternatives = data.rehearse ? {} : null;
    const primary = conduct(data.cue, alternatives);
    const hasTime = () => performance.timeOrigin + performance.now() + 120 < data.deadline;
    const result = rehearsePhrase(data.rehearse, data.cue, primary, alternatives, hasTime);
    self.postMessage({type: 'plan', id: data.id, ...result, ms: performance.now() - start});
  } catch (error) {
    self.postMessage({type: 'error', message: error.message});
  }
};

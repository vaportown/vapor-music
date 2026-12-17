// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {documentPath} from '../track/source.mjs';
import {performanceFor, selectedClip, sizedProject} from './core.mjs';

// The project reader runs in an audio worker. Keep it independent of
// the listening library and the text written for a composer.
export const maxVoices = 8;

export function modelName(model) {
  if (model === undefined || model === '') return null;
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._ /:+@-]{0,95}$/.test(model))
    throw new RangeError('Use a short model name or omit model');
  return model.trim();
}

export function openProject(raw) {
  return readProject(raw).project;
}

// History validation also needs the compiled score to check clips and
// scopes. Keep that performance only while reading the current revision.
export function readProject(raw, onAttack) {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 131072) throw new RangeError('Choose a project under 128 KiB');
  const project = raw.trimStart().startsWith('{') ? JSON.parse(raw) :
    {version:1, score:documentPath(raw).score, credits:[]};
  if (project?.version !== 1 || typeof project.score !== 'string' || !Array.isArray(project.credits))
    throw new RangeError('Use a version 1 Vapor Music project');
  const p = performanceFor(project.score, onAttack);
  const credits = project.credits.map(c => {
    if (!c || typeof c !== 'object' || !Number.isInteger(c.section) || !p.sections[c.section] || !p.parts.some(v => v.id === c.part)
        || c.source !== 'self-reported' || !modelName(c.model))
      throw new RangeError('Invalid clip credit');
    const {section, part, start, end, lane} = c;
    const credit = {section, part, model:modelName(c.model), source:c.source};
    if ('start' in c || 'end' in c || 'lane' in c) {
      if (!Number.isInteger(start) || !Number.isInteger(end)) throw new RangeError('Invalid clip credit');
      Object.assign(credit, {start, end, ...(lane !== undefined && {lane})});
      try { selectedClip(p,credit); } catch { throw new RangeError('Invalid clip credit'); }
    }
    return credit;
  });
  return {project:sizedProject({version:1, score:project.score, credits}),performance:p};
}

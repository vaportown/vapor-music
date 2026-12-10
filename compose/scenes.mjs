// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {lane as laneId} from '../track/catalog.mjs';

// Writing scenes as text: each scene is written as its differences from the
// earlier scene it most resembles, which keeps a long piece short to write.

const sceneDefaults = {into: 'none', energy: '100'};
/**
 * Write scenes as text, each as its differences from the earlier scene it most resembles.
 * `scenes` is [{name, fields: Map(target → value)}]; a part that rests is written `.`.
 */
export function writeScenes(scenes, earlier = [], kitIds = []) {
  const known = [...earlier], lines = [];
  const kitOfLane = key => {
    const [id, sub] = key.split('.');
    return sub && kitIds.includes(id) && laneId(sub) ? id : null;
  };
  for (const {name, fields} of scenes) {
    // A dotted lane can mute a drum from either an idiom or a literal kit clip.
    const full = [...fields].filter(([key, value]) => {
      if (value !== '.') return value !== sceneDefaults[key];
      const clip = fields.get(kitOfLane(key));
      return clip && clip !== '.';
    });
    let shortest = full.map(([key, value]) => key + ':' + value).join(';');
    for (const base of known) {
      const overrides = [base.name];
      const reset = new Set(kitIds.filter(id => fields.get(id) !== base.fields.get(id)));
      for (const key of base.fields.keys()) {
        const kit = kitOfLane(key);
        if (kit && !fields.has(key)) reset.add(kit);
      }
      // Writing a kit clip resets all inherited lanes. Restate the target's
      // overrides along with it, including any deliberately silenced lane.
      const keys = new Set([...fields.keys(), ...base.fields.keys(), ...reset]);
      for (const key of keys) {
        const mine = fields.get(key) ?? sceneDefaults[key] ?? '.', theirs = base.fields.get(key) ?? sceneDefaults[key] ?? '.';
        const kit = kitOfLane(key);
        const changed = reset.has(kit) ? fields.has(key)
          : mine !== theirs || reset.has(key) || (kit && fields.has(key) !== base.fields.has(key));
        if (changed) overrides.push(key + ':' + mine);
      }
      const line = overrides.join(';');
      if (line.length < shortest.length) shortest = line;
    }
    lines.push(name + '=' + shortest);
    known.push({name, fields});
  }
  return lines;
}


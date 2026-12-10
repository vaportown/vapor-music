// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

/**
 * The fine-tuned composer's conversation format, shared by the training data and the browser,
 * so what the model learned and what it is asked always match.
 */

export const studentSystem = 'You write plans for the vapor-music engine. Answer with one JSON object only.';

/** A plan as the student should write it: canonical, no empty or null fields, no spaces. */
export function compactPlan(plan) {
  const clean = value => {
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (v === null || v === undefined || (Array.isArray(v) && !v.length) || (k === 'title' && v === '')) continue;
        out[k] = clean(v);
      }
      return out;
    }
    return typeof value === 'number' ? Math.round(value * 100) / 100 : value;
  };
  return clean(plan);
}
export const toJson = value => JSON.stringify(value);

/** What the student sees for each kind of request. */
export const userFor = {
  compose: prompt => prompt,
  edit: (plan, request) => `PLAN ${toJson(compactPlan(plan))}\nEDIT ${request}`,
  continue: (plan) => `PLAN ${toJson(compactPlan(plan))}\nCONTINUE`
};

// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

/**
 * A frozen lookup table with no inherited keys. The language's tables are indexed by words taken
 * straight from a link, and on an ordinary object `constructor` or `__proto__` would find something.
 */
export const table = entries => Object.freeze(Object.assign(Object.create(null), entries));

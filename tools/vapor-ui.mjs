#!/usr/bin/env node
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Studio carries a copy of the vapor-ui token stylesheet, the one Vapor
// and Vapor Browser take their colors and window header from.
//   node tools/vapor-ui.mjs            compare the copy with the pin
//   node tools/vapor-ui.mjs COMMIT     fetch that vapor-ui commit and pin it
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';

const at = name => new URL('../studio/' + name, import.meta.url);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const pin = JSON.parse(readFileSync(at('vapor-ui.json'), 'utf8'));
const commit = process.argv[2];
const source = 'https://github.com/vaportown/vapor-ui', file = 'web/vapor-tokens.css';
if (pin.repository !== source || pin.path !== file) {
  console.error(`studio/vapor-ui.json must name ${file} in ${source}.`);
  process.exit(2);
}

if (commit === undefined) {
  const found = sha256(readFileSync(at('vapor-tokens.css')));
  if (found !== pin.sha256) {
    console.error(`studio/vapor-tokens.css is ${found}, and studio/vapor-ui.json pins ${pin.sha256}.\n` +
      'Change vapor-ui, then run node tools/vapor-ui.mjs COMMIT.');
    process.exit(1);
  }
  console.log(`studio/vapor-tokens.css matches vapor-ui ${pin.commit.slice(0, 12)}.`);
} else {
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    console.error('Give the full 40-character vapor-ui commit.');
    process.exit(2);
  }
  const reply = await fetch(`https://raw.githubusercontent.com/vaportown/vapor-ui/${commit}/${file}`);
  if (!reply.ok) {
    console.error(`vapor-ui ${commit} has no ${file} (HTTP ${reply.status}).`);
    process.exit(1);
  }
  const bytes = Buffer.from(await reply.arrayBuffer());
  if (!/^\/\* Copyright 2026 XTE Industries LLC · SPDX-License-Identifier: MIT\n/.test(bytes.toString('utf8'))) {
    console.error('That copy of the stylesheet is not under the MIT License. Nothing changed.');
    process.exit(1);
  }
  writeFileSync(at('vapor-tokens.css'), bytes);
  writeFileSync(at('vapor-ui.json'), JSON.stringify({...pin, commit, sha256: sha256(bytes)}, null, 2) + '\n');
  console.log(`Pinned vapor-ui ${commit.slice(0, 12)}. Run npm run studio:build.`);
}

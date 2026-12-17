#!/usr/bin/env node
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A private session for the installed CLI. Only accept files from keep's temporary directory.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync, realpathSync, writeFileSync} = require('node:fs');
const {dirname} = require('node:path');

const [command, action, arg] = process.argv.slice(2);
const panel = JSON.parse(readFileSync('panel.json', 'utf8'));
assert.equal(process.env.VAPOR_SESSION_ID, panel.id);
if (command === 'panel' && action === 'read') {
  console.log(JSON.stringify(panel));
} else if (command === 'panel' && action === 'set') {
  assert.equal(arg, '--json-stdin');
  const next = JSON.parse(readFileSync(0, 'utf8'));
  for (const key of ['host_id', 'kind', 'id', 'revision']) assert.equal(next[key], panel[key]);
  if (process.env.REJECT_PIN) process.exit(1);
  next.revision++;
  writeFileSync('panel.json', JSON.stringify(next));
  console.log(JSON.stringify(next));
} else if (command === 'files' && action === 'add') {
  const file = realpathSync(arg);
  assert.equal(dirname(dirname(file)), process.cwd());
  const bytes = readFileSync(file);
  const id = 'f_' + createHash('sha256').update(bytes).digest('hex').slice(0, 26);
  writeFileSync(id, bytes);
  console.log(id);
} else if (command === 'files' && action === 'cat') {
  assert.match(arg, /^f_[a-f0-9]{26}$/);
  process.stdout.write(readFileSync(arg));
} else {
  assert.fail('Unexpected Vapor operation');
}

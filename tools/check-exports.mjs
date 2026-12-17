// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Compare both Node.js and browser value exports. Type-only exports have no runtime counterpart.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const {exports: entries} = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const modules = [];
for (const [name, entry] of Object.entries(entries)) {
  // Worker entry points run in their own global scope. The two JSON files are data.
  if (['./worker', './live-worker', './dj/schema', './package.json'].includes(name)) continue;
  for (const target of [entry, entry.node]) {
    const implementation = typeof target === 'string' ? target : target?.import;
    if (!implementation) continue;
    const declaration = target.types ?? implementation.replace(/\.mjs$/, '.d.mts');
    modules.push({implementation, file: fileURLToPath(new URL(declaration, root))});
  }
}

const program = ts.createProgram(modules.map(m => m.file), {
  module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022, noEmit: true,
});
const checker = program.getTypeChecker();
for (const {implementation, file} of modules) {
  const source = program.getSourceFile(file);
  assert.ok(source, 'Missing declarations for ' + implementation);
  const declared = checker.getExportsOfModule(checker.getSymbolAtLocation(source)).filter(symbol => {
    const value = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    return value.flags & ts.SymbolFlags.Value;
  });
  const actual = await import(new URL(implementation, root));
  assert.deepEqual(declared.map(s => s.name).sort(), Object.keys(actual).sort(), implementation);
}

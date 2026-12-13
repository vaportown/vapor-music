// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const name = 'vapor-music';
const registry = 'https://registry.npmjs.org/' + name;
const digest = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64');
const read = url => fetch(url, {redirect: 'error', signal: AbortSignal.timeout(15000)});

function upload(file) {
  execFileSync('npm', ['publish', file, '--access', 'public', '--provenance', '--ignore-scripts'], {stdio: 'inherit'});
}

class RegistryError extends Error {
  constructor(status) {
    super('npm registry returned HTTP ' + status);
    this.retry = [404, 408, 429].includes(status) || status >= 500;
  }
}

export async function mirrorRelease({version, archive, integrity, get = read, publish = upload, wait = setTimeout}) {
  if (digest(archive) !== integrity) throw new Error('Release archive failed its integrity check');
  const file = name + '-' + version + '.tgz';
  const url = registry + '/-/' + file;
  async function listing() {
    const response = await get(registry);
    if (!response.ok) throw new RegistryError(response.status);
    const data = await response.json();
    if (data?.name !== name || !data.versions || typeof data.versions !== 'object' ||
        Array.isArray(data.versions) || !Object.keys(data.versions).length) {
      throw new Error('Unexpected npm package listing for ' + name);
    }
    if (!Object.hasOwn(data.versions, version)) return false;
    const dist = data.versions[version]?.dist;
    if (dist?.integrity !== integrity || dist.tarball !== url) {
      throw new Error('npm version failed its integrity or tarball URL check');
    }
    return true;
  }

  // Only a successful package listing can authorize a single publish.
  let listed = await listing();
  if (!listed) await publish('./' + file);

  // The index and the tarball can reach different caches minutes apart.
  for (let attempt = 0; attempt <= 18; attempt++) {
    try {
      if (listed || await listing()) {
        const response = await get(url);
        if (!response.ok) throw new RegistryError(response.status);
        if (digest(new Uint8Array(await response.arrayBuffer())) !== integrity) {
          throw new Error('Downloaded npm archive failed its integrity check');
        }
        return;
      }
    } catch (error) {
      if (!error.retry && !(error instanceof TypeError) && error.name !== 'TimeoutError') throw error;
    }
    listed = false;
    if (attempt < 18) await wait(Math.min(30000, 2000 * 2 ** attempt));
  }
  throw new Error('npm readback timed out for ' + name + '@' + version);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {PKG_VERSION: version, EXPECTED_INTEGRITY: integrity} = process.env;
  const archive = readFileSync('./' + name + '-' + version + '.tgz');
  await mirrorRelease({version, archive, integrity, wait: ms => {
    console.log('Waiting ' + ms / 1000 + 's for npm to serve ' + name + '@' + version);
    return setTimeout(ms);
  }});
  console.log('Verified npm archive for ' + name + '@' + version);
}

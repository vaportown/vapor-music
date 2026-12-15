// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const feed = 'https://vapor.town/music-updates.json';
const release = 'https://github.com/vaportown/vapor-music/releases/';
const versionPattern = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/;

function newer(version, installed) {
  if (!versionPattern.test(version) || !versionPattern.test(installed))
    throw new Error('Expected a stable desktop version.');
  const parts = installed.split('.').map(Number);
  for (const [index, part] of version.split('.').map(Number).entries()) {
    if (part !== parts[index]) return part > parts[index];
  }
  return false;
}

function asset(version, file, sha256, size) {
  if (
    !versionPattern.test(version) ||
    typeof sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > 300 * 1024 * 1024
  ) {
    throw new Error('Invalid desktop release asset.');
  }
  return {url: release + 'download/desktop-v' + version + '/' + file, sha256, size};
}

function linuxUpdate(manifest, installed) {
  if (typeof manifest?.currentRelease !== 'string') throw new Error('Invalid desktop update feed.');
  const version = manifest.currentRelease;
  if (!newer(version, installed)) return null;
  const {sha256, size} = manifest.linux ?? {};
  const file = asset(version, 'Vapor-Music-linux-x64.tar.gz', sha256, size);
  if (file.url !== manifest.linux?.url) throw new Error('Unexpected Linux download address.');
  return {version, ...file};
}

module.exports = {feed, release, newer, asset, linuxUpdate};
